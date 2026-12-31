"""Static, year-qualified pages for the same records used by the offline guide."""
from datetime import date
from html import escape
import re
from urllib.parse import parse_qs, quote, urlsplit

ORIGIN = 'https://guide.california-laws-to-know.workers.dev'


def law_path(record):
    key = record['id'].lower()
    if not re.fullmatch(r'[0-9]{4}-[a-z0-9]+', key):
        raise ValueError('Unsafe or missing law ID: ' + key)
    return '/laws/' + key + '/'


def correction_link(record=None):
    query = '?law=' + record['id'].lower() if record else ''
    return f'<a href="{ORIGIN}/corrections{query}">Report a correction</a>'


def metadata(title, description, path):
    url = ORIGIN + path
    return (f'<link rel="canonical" href="{url}">\n'
            f'  <meta name="description" content="{escape(description)}">\n'
            f'  <meta property="og:title" content="{escape(title)}">\n'
            f'  <meta property="og:description" content="{escape(description)}">\n'
            f'  <meta property="og:url" content="{url}">\n'
            '  <meta property="og:type" content="article">')


def link(url, label, css=''):
    if urlsplit(url).scheme != 'https':
        raise ValueError('Expected a secure source URL')
    return f'<a{css} href="{escape(url)}">{escape(label)}</a>'


def coverage(r, catalog):
    links = []
    types = {'news': 'Reporting', 'roundup': 'Roundup', 'analysis': 'Analysis',
             'guide': 'Guide', 'association': 'Association guide'}
    for item in catalog['entries'].get(r['id'], []):
        story = catalog['sources'][item['ref']]
        url = story['url']
        info = [story['publisher'], types[story['type']]]
        if story.get('date'):
            info.append(story['date'])
        if item.get('page'):
            url += '#page=' + str(item['page'])
            info.append('PDF page ' + str(item['page']))
        elif item.get('text'):
            url += '#:~:text=' + quote(item['text'], safe='').replace('-', '%2D')
        if item.get('earlier'):
            info.append('Before the vote' if r['id'] == '2024-Prop35' else 'Earlier proposal')
        links.append('<li>' + link(url, story['title']) + '<br><small>' +
                     escape(' · '.join(info)) + '</small></li>')
    bill = parse_qs(urlsplit(r['url']).query).get('bill_id')
    if bill:
        links.append('<li>' + link('https://calmatters.digitaldemocracy.org/bills/ca_' +
                     bill[0].lower(), 'Track ' + r['bill'] + ' on CalMatters') + '</li>')
    return '<ul>' + ''.join(links) + '</ul>'


def timing(r, events):
    if r['kind'] == 'provision':
        text = ('The law took effect on ' + escape(r['effective']) +
                '. The provision described here relates to January 1, 2027.')
    elif r['kind'] == 'rate':
        text = 'The statewide rate changes on January 1, 2027. Check local and industry rates for your workplace.'
    else:
        text = 'The law takes effect on ' + escape(r['effective']) + '. Individual requirements may start later.'
    rows = []
    for item in events:
        day = date.fromisoformat(item['date'])
        label = day.strftime('%B ') + str(day.day) + ', ' + str(day.year)
        rows.append(f'<li><strong>{escape(item["type"])} <time datetime="{day}">{label}</time></strong>'
                    f'<br>{escape(item["text"])}<br><small>{escape(item["section"])}</small></li>')
    return '<p>' + text + '</p>' + ('<ul>' + ''.join(rows) + '</ul>' if rows else '')


def law_page(shell, r, data, catalog, events, notes, icon):
    title = r['bill'] + ' (' + str(r['year']) + ') · ' + r['title']
    who = ', '.join(data['audiences'][k] for k in r['groups'])
    bill = escape(r['bill'])
    heading = escape(r['title'])
    chapter = f'Chapter {r["chapter"]}, Statutes of {r["year"]}' if r['chapter'] else str(r['year'])
    source = ('State wage announcement' if r['kind'] == 'rate' else
              'Read state code' if r['id'] == '2024-Prop35' else 'Official bill text')
    note = notes.get(r['id'])
    extra = ('<p>' + escape(note) + '</p>') if note else ''
    ai = '<p>Gemma drafted this summary. GPT checked it against the legislative digest.</p>' if r.get('gemma') else ''
    excerpt = ''
    if r['evidence'] != r['summary']:
        excerpt = ('<details><summary>Source excerpt</summary><p>' +
                   escape(r['evidence']) + '</p></details>')
    content = f"""
    <nav aria-label="Breadcrumb"><a href="/">All changes</a> /
      <a href="/laws.html#topic-{escape(r['topic'])}">{escape(data['topics'][r['topic']])}</a> /
      <span aria-current="page">{bill} ({r['year']})</span></nav>
    <article>
      <div>
        <h1>{heading}</h1>
        <p class="lead">{escape(r['summary'])}</p>{extra}
        <div class="actions">{link(r['url'], source, ' class="primary"')}
          <a href="/#law/{r['id']}">Open in directory</a>
          {correction_link(r)}</div>
      </div>
      <aside aria-label="Law details">
        <h2>{icon}{bill}</h2>
        <p>{chapter}<br>{escape(r['author'])}</p>
        <h2>Who’s affected?</h2><p>{escape(who)}</p>
      </aside>
      <div class="more">
        <section><h2>When it applies</h2>{timing(r, events)}{excerpt}</section>
        <section><h2>Coverage and guides</h2>{coverage(r, catalog)}</section>
        <div class="noticeText">{ai}
          <p>January 2027 edition. Records checked December 29, 2026. Check the official source for exceptions and later changes. This guide does not provide legal advice. <a href="/#about-this-guide">About this guide</a></p>
        </div>
      </div>
    </article>"""
    return (shell.replace('<!--INDEXING-->', metadata(title, r['summary'], law_path(r)))
            .replace('<!--CORRECTION-->', correction_link(r))
            .replace('<!--TITLE-->', escape(title)).replace('<!--CONTENT-->', content))


def write_pages(destination, shell, directory, catalog, calendar, notes, sprite, icons):
    # Keep the original Lucide license with each embedded subject icon.
    license_text = re.search(r'<metadata>.*?</metadata>', sprite, re.S).group()
    image = {name: '<svg aria-hidden="true" viewBox="0 0 24 24">' + license_text + shape + '</svg>'
             for name, shape in re.findall(r'<symbol id="subject-([^"]+)"[^>]*>(.*?)</symbol>', sprite, re.S)}
    paths = [law_path(r) for r in directory['records']]
    if len(set(paths)) != len(paths):
        raise ValueError('Duplicate permanent URL')
    # Never silently publish a stale, orphaned or unrelated file from an old build.
    folder = destination / 'laws'
    allowed = {destination / path.strip('/') / 'index.html' for path in paths}
    if folder.is_symlink() or any(p.is_symlink() or (p.is_file() and p not in allowed)
                                  for p in folder.rglob('*')):
        raise ValueError('Unexpected files in dist/laws. Start with a clean build directory.')
    for r, path in zip(directory['records'], paths):
        target = destination / path.strip('/')
        target.mkdir(parents=True, exist_ok=True)
        events = sorted((e for e in calendar['events'] if e['id'] == r['id']), key=lambda e: e['date'])
        html = law_page(shell, r, directory, catalog, events, notes, image[icons[r['id']]])
        (target / 'index.html').write_text(html, encoding='utf-8')
    locations = ['/', *sorted(paths)]
    sitemap = ('<?xml version="1.0" encoding="UTF-8"?>\n'
               '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
               ''.join(f'<url><loc>{ORIGIN}{path}</loc></url>\n' for path in locations) + '</urlset>\n')
    (destination / 'sitemap.xml').write_text(sitemap, encoding='utf-8')
    (destination / 'robots.txt').write_text('User-agent: *\nAllow: /\nSitemap: ' + ORIGIN + '/sitemap.xml\n', encoding='utf-8')
