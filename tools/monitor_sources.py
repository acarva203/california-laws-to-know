"""Read-only weekly comparison of public sources with a reviewed baseline."""
import argparse
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta
import json
import os
from pathlib import Path
import sys
import time
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlsplit
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

from legislature import AGENT, CHAPTERS, DOWNLOADS, collect

ROOT = Path(__file__).resolve().parents[1]
GUIDE = 'https://guide.california-laws-to-know.workers.dev/laws/'
BILL = 'https://leginfo.legislature.ca.gov/faces/billTextClient.xhtml?bill_id='


def read(name):
    return json.loads((ROOT / name).read_text(encoding='utf-8'))


def record_link(key):
    return f'[{key}]({GUIDE}{key.lower()}/)'


def source_map(records):
    bills, codes = {}, defaultdict(list)
    wage = None
    for record in records:
        query = parse_qs(urlsplit(record['url']).query)
        if 'bill_id' in query:
            bills[query['bill_id'][0]] = record['id']
        if record['kind'] == 'rate':
            wage = record['url']
        for code in record['codes']:
            codes[code].append(record['id'])
    if not bills or not codes or not wage:
        raise ValueError('Missing source records')
    return bills, codes, wage


def changes(before, after, ids, codes, wage):
    """Unavailable sources are errors, never mass deletions."""
    errors, findings = [], []
    sources = {'Wage announcement': wage, 'Sessions': DOWNLOADS, 'Chapter lists': CHAPTERS,
               'Code sections': DOWNLOADS}
    for key in sorted(before.keys() | after.keys()):
        link = key if key.startswith('https://') else sources.get(key, DOWNLOADS)
        name = key.split('/bill-chapters/')[-1]
        old, new = before.get(key), after.get(key)
        if key in after and new is None:
            errors.append(f'Could not read [{name}]({link}). Retry before updating the baseline.')
            continue
        if key not in after and (after.get('Chapter lists') is None and key.startswith('https://')):
            continue
        if key.startswith('Bills ') or key == 'Code sections':
            if new is None:
                errors.append(f'No comparison for {name}')
                continue
            old = old or {}
            for item in sorted(new.keys() | old.keys()):
                if old.get(item) == new.get(item):
                    continue
                what = 'Added' if item not in old else 'Missing' if item not in new else 'Changed'
                if key == 'Code sections':
                    affected = ', '.join(record_link(x) for x in codes.get(item, []))
                    findings.append(f'{what} code section {item} · {affected}')
                else:
                    label = record_link(ids[item]) if item in ids else item[9:] + ' (' + item[:4] + ' session)'
                    findings.append(f'{what} chapter record for {label} · [State text]({BILL}{item})')
        elif old != new:
            findings.append(f'Review [{name}]({link})')
    return errors, findings


def review_queue(records, calendar, today):
    """Digest mentions are internal reminders only, never public calendar entries."""
    known = {(e['id'], e['date']) for e in calendar['events']}
    reminders = []
    for r in records:
        for text in r['dates']:
            day = datetime.strptime(text, '%B %d, %Y').date()
            if today <= day < today+timedelta(days=45) and (r['id'], day.isoformat()) not in known:
                reminders.append(f'{day} · {record_link(r["id"])} · [Check the text]({r["url"]})')
    if not any(today <= date.fromisoformat(e['date']) < today+timedelta(days=90) for e in calendar['events']):
        reminders.append('No reviewed dates in the next 90 days. Check for new provisions and agency updates.')
    return sorted(reminders)


def link_batch(records, coverage, today):
    # Divide the primary and publisher links into four cohorts. Day boundaries
    # are Pacific, and a manual rerun in the same week checks the same cohort.
    week = (today.toordinal()-1)//7 % 4
    official = {r['url'] for r in records}
    articles = {s['url'].split('#')[0] for s in coverage['sources'].values()}
    return sorted(official)[week::4] + sorted(articles)[week::4]


def http_status(url):
    # Some publishers reject HEAD. Read only response headers and never
    # interpret paywalls, throttling, TLS failures or timeouts as 404s.
    try:
        with urlopen(Request(url, headers={'User-Agent': AGENT}), timeout=8) as response:
            return response.status
    except HTTPError as error:
        error.close()
        return error.code
    except (OSError, ValueError):
        return 0


def check_links(urls, status=http_status, pause=time.sleep):
    by_host = defaultdict(list)
    for url in urls:
        by_host[urlsplit(url).hostname].append(url)

    def check_host(group):
        missing, unknown, deferred, failures = [], [], 0, 0
        for i, url in enumerate(group):
            if i:
                pause(0.6)
            code = status(url)
            if code in (404, 410):
                pause(1)
                code = status(url)
                if code in (404, 410):
                    missing.append(f'HTTP {code} twice · <{url}>')
                    continue
            if 200 <= code < 300:
                failures = 0
                continue
            unknown.append(f'{code or "Network error"} · <{url}>')
            failures += 1
            if code == 429 or failures >= 2:
                deferred = len(group)-i-1
                if deferred:
                    print(f'Stopped after access errors at {urlsplit(url).hostname}. {deferred} links deferred.')
                break
        return missing, unknown, deferred

    broken, unverified, deferred = [], [], 0
    with ThreadPoolExecutor(max_workers=6) as pool:
        for missing, unknown, skipped in pool.map(check_host, by_host.values()):
            broken.extend(missing)
            unverified.extend(unknown)
            deferred += skipped
    return broken, unverified, deferred


def report(today, counts, groups):
    lines = [f'# Source review for {today}', '', counts, '',
             'Compare each flagged item with the enacted text before updating the guide. '
             'No entries or links were changed.']
    for label, items in groups:
        lines.extend(['', f'## {label} ({len(items)})', ''])
        lines.extend('- ' + item for item in items[:100])
        if len(items) > 100:
            lines.append('See the job log for the complete list.')
        for item in items:
            print(f'{label} | {item}')
    summary = '\n'.join(lines) + '\n'
    if os.getenv('GITHUB_STEP_SUMMARY'):
        with open(os.environ['GITHUB_STEP_SUMMARY'], 'a', encoding='utf-8') as out:
            out.write(summary)
    print(counts)
    print(' · '.join(f'{label}: {len(items)}' for label, items in groups))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--candidate', type=Path, help='Save a complete proposed baseline to a new file for review')
    parser.add_argument('--links', action='store_true', help='Also check this week’s share of cited links')
    args = parser.parse_args()
    today = datetime.now(ZoneInfo('America/Los_Angeles')).date()
    records = read('src/data.json')['records']
    ids, codes, wage = source_map(records)
    before = read('data/source-baseline.json')
    after = dict(collect(ids, codes, wage))
    errors, findings = changes(before, after, ids, codes, wage)
    current = {key for label, rows in after.items() if label.startswith('Bills ') and rows for key in rows}
    if not errors and (ids.keys()-current or codes.keys()-after['Code sections'].keys()):
        errors.append('The downloads do not cover every tracked bill or code section. Review the missing items.')
    if args.candidate and not errors:
        with args.candidate.open('x', encoding='utf-8') as f:
            json.dump(after, f, ensure_ascii=False, sort_keys=True, indent=2)
            f.write('\n')
    reminders = review_queue(records, read('src/upcoming.json'), today)
    counts = (f'{len(ids.keys() & current):,} of {len(ids):,} directory bills matched. '
              f'{len(after.get("Code sections") or {}):,} code sections read. '
              f'{len(after.get("Chapter lists") or [])} chapter lists found.')
    groups = [('Unavailable sources', errors), ('Changes to review', findings),
              ('Editorial reminders only', reminders)]
    broken = []
    if args.links:
        batch = link_batch(records, read('src/coverage.json'), today)
        broken, unknown, deferred = check_links(batch)
        reached = len(batch)-len(broken)-len(unknown)-deferred
        counts += (f' {reached} of {len(batch)} URLs in this week’s batch responded successfully. '
                   f'{deferred} deferred after access errors.')
        groups.extend([('Repeated 404 or 410', broken), ('Unverified responses', unknown)])
    report(today, counts, groups)
    if errors or findings or broken:
        print('Review needed. Check the job summary for details.', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
