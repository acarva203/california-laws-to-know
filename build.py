"""Make a self-contained static directory using only Python's standard library."""
import argparse
from datetime import date
from base64 import b64encode
from hashlib import sha256
from html import escape
import json
from pathlib import Path
import re
import xml.etree.ElementTree as ET
from src.lawpages import ORIGIN, correction_link, law_path, write_pages

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--vercel', action='store_true', help='Build only the public site in dist/')
parser.add_argument('--worker', action='store_true', help='Also prepare the private form handler for Wrangler')
options = parser.parse_args()
root = Path(__file__).resolve().parent
def read(name):
    return (root / 'src' / name).read_text(encoding='utf-8')

def page(name):
    # Keep both icons available offline without starting a server.
    favicon = b64encode((root / 'src/favicon.svg').read_bytes()).decode('ascii')
    return (read(name).replace('<!--STATE_MARK-->', read('california.svg').strip())
            .replace('/*PALETTE*/', read('palette.css'))
            .replace('/*FAVICON*/', favicon))

def text_directory(data):
    """A script-free copy built from the same records, including source years."""
    topics, sections = [], []
    groups = {key: [] for key in data['topics']}
    for record in data['records']:
        groups[record['topic']].append(record)
    for key, topic in sorted(data['topics'].items(), key=lambda pair: pair[1]):
        name = escape(topic)
        anchor = 'topic-' + escape(key)
        records = groups[key]
        topics.append(f'<a href="#{anchor}">{name} ({len(records)})</a>')
        sections.append(f'<section id="{anchor}"><h2>{name}</h2>')
        for r in sorted(records, key=lambda record: record['title'].casefold()):
            title, bill = escape(r['title']), escape(r['bill'])
            kind = {'law': 'New law', 'rate': 'Wage rate', 'provision': 'Earlier law'}[r['kind']]
            sections.append(
                f'<article id="{escape(r["id"])}"><h3>{bill} · {title}</h3>'
                f'<p class="note">{kind} · {r["year"]}</p><p>{escape(r["summary"])}</p>'
                f'<a href="{escape(r["url"])}">Official source for {bill}</a> · '
                f'<a href="{law_path(r)}">Full entry for {bill} ({r["year"]})</a> · '
                f'{correction_link(r)}</article>')
        sections.append('<a href="#top">Back to topics</a></section>')
    return (read('laws.html').replace('<!--COUNT-->', f'{len(data["records"]):,}')
            .replace('<!--TOPICS-->', '\n'.join(topics)).replace('<!--ENTRIES-->', '\n'.join(sections)))

def recovery_files(data):
    shell = page('standalone.html').replace('<!--INDEXING-->', '<meta name="robots" content="noindex">')
    titles = {'404.html': '404 · Page not found', '500.html': 'Directory error',
              '502.html': 'Connection error', '503.html': 'Temporarily unavailable',
              '504.html': 'Request timed out', 'offline.html': 'Connection problem',
              'law-not-found.html': 'Law not found', 'laws.html': 'All changes by topic'}
    files = {'help.pdf': help_pdf}
    for name, title in titles.items():
        reader = name == 'laws.html'
        files[name] = (shell.replace('<!--TITLE-->', title)
                       .replace('<!--CORRECTION-->', correction_link())
                       .replace('<!--LAYOUT-->', 'reader' if reader else 'notice')
                       .replace('/*READER_CSS*/', read('laws.css') if reader else '')
                       .replace('<!--CONTENT-->', text_directory(data) if reader else read(name))).encode('utf-8')
    # Update cached fallbacks when the text, artwork or recovery logic changes.
    worker = read('recovery-worker.js')
    version = sha256(worker.encode() + b''.join(files.values())).hexdigest()[:16]
    files['recovery-worker.js'] = (worker.replace('/*REVISION*/', version)
                                  .replace('/*FILES*/', json.dumps(['/' + key for key in files]))).encode('utf-8')
    return files

help_pdf = (root / 'help.pdf').read_bytes()
directory = json.loads(read('data.json'))
if options.worker:
    # Only public labels are bundled with the handler. Never build form responses
    # or submitted content into the static site or the service worker cache.
    shell = (page('standalone.html')
             .replace('<!--INDEXING-->', '<meta name="robots" content="noindex,nofollow">')
             .replace('<!--CORRECTION-->', '')
             .replace('content="no-referrer"', 'content="same-origin"')
             .replace('<!--LAYOUT-->', 'corrections')
             .replace('/*READER_CSS*/', (root / 'cloudflare/corrections.css').read_text(encoding='utf-8')))
    labels = {r['id'].lower(): [r['bill'], r['year'], r['title']] for r in directory['records']}
    output = root / '.wrangler' / 'form.mjs'
    output.parent.mkdir(exist_ok=True)
    output.write_text('export const shell = ' + json.dumps(shell) + ';\n'
                      'export const labels = ' + json.dumps(labels, separators=(',', ':')) + ';\n'
                      'export const origin = ' + json.dumps(ORIGIN) + ';\n', encoding='utf-8')
calendar = json.loads(read('upcoming.json'))
date.fromisoformat(calendar['checked'])
events = {}
ids = {r['id'] for r in directory['records']}
for event in calendar['events']:
    key = (event['id'], date.fromisoformat(event['date']))
    if (key in events or key[0] not in ids or event['type'] not in {'Starts', 'Due by'}
            or not event['text'].strip() or not event['section'].strip()):
        raise SystemExit(f'Check the calendar entry for {key}.')
    events[key] = event
audience_icons = json.loads(read('audience-icons.json'))
icons = json.loads(read('law-icons.json'))
sprite = read('lucide.svg')
symbols = {node.get('id') for node in ET.fromstring(sprite).findall('{*}symbol')}
if audience_icons.keys() != {'Everyone', *directory['audiences'].values()}:
    raise SystemExit('Update src/audience-icons.json to match the audience labels.')
if icons.keys() != {r['id'] for r in directory['records']}:
    raise SystemExit('Update src/law-icons.json to match the directory record IDs.')
html = page('index.html').replace('<!--HELP-->', read('help.html'))
html = html.replace('/*ORIGIN*/', ORIGIN)
html = html.replace('/*NOTES*/', read('law-notes.json').replace('<', '\\u003c'))
html = html.replace('/*RECOVERY*/', read('recovery.js'))
menu_icons = set(re.findall(r'data-lucide="([^"]+)"', html))
if symbols != {'subject-' + name for name in set(icons.values()) | set(audience_icons.values()) | menu_icons}:
    raise SystemExit('Rebuild src/lucide.svg with tools/import_icons.py to match the selected icons.')
html = html.replace('/*AUDIENCE_ICONS*/', json.dumps(audience_icons, separators=(',', ':')))
html = html.replace('<!--SUBJECT_ICONS-->', sprite).replace('/*LAW_ICONS*/', json.dumps(icons, separators=(',', ':')))
for key, name in [('STYLE','style.css'),('SEARCH','search.js'),('GEMMA','gemma.js'),('ASSISTANT','assistant.js'),('REPORTING','coverage.js'),('APP','app.js'),('DATA','data.json'),('COVERAGE','coverage.json')]:
    value = read(name)
    if key in ('DATA','COVERAGE'):
        value = value.replace('<', '\\u003c')
    html = html.replace('/*' + key + '*/', value)

html = html.replace('/*CALENDAR*/', read('upcoming.json').replace('<', '\\u003c'))
html = html.replace('/*PRINTABLE_HELP*/', b64encode(help_pdf).decode('ascii'))
destination = root
if options.vercel:
    destination = root / 'dist'
    destination.mkdir(exist_ok=True)
    public = recovery_files(directory)
    allowed = {'index.html', 'laws', 'sitemap.xml', 'robots.txt', *public}
    if any(p.name not in allowed or p.is_symlink() for p in destination.iterdir()):
        raise SystemExit('Unexpected files in dist/. Use an empty output directory for deployment.')
    shell = (page('standalone.html').replace('<!--LAYOUT-->', 'law')
             .replace('/*READER_CSS*/', read('law-page.css')))
    write_pages(destination, shell, directory, json.loads(read('coverage.json')),
                calendar, json.loads(read('law-notes.json')), sprite, icons)
    for name, content in public.items():
        (destination / name).write_bytes(content)
out = destination / 'index.html'
out.write_text(html,encoding='utf-8')
print('HTML',out.stat().st_size)
