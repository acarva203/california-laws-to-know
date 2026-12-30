"""Make a self-contained static directory using only Python's standard library."""
import argparse
from base64 import b64encode
import json
from pathlib import Path
import re
import xml.etree.ElementTree as ET

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--vercel', action='store_true', help='Build only the public site in dist/')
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

help_pdf = (root / 'help.pdf').read_bytes()
directory = json.loads(read('data.json'))
audience_icons = json.loads(read('audience-icons.json'))
icons = json.loads(read('law-icons.json'))
sprite = read('lucide.svg')
symbols = {node.get('id') for node in ET.fromstring(sprite).findall('{*}symbol')}
if audience_icons.keys() != {'Everyone', *directory['audiences'].values()}:
    raise SystemExit('Update src/audience-icons.json to match the audience labels.')
if icons.keys() != {r['id'] for r in directory['records']}:
    raise SystemExit('Update src/law-icons.json to match the directory record IDs.')
html = page('index.html').replace('<!--HELP-->', read('help.html'))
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

html = html.replace('/*PRINTABLE_HELP*/', b64encode(help_pdf).decode('ascii'))
destination = root
if options.vercel:
    destination = root / 'dist'
    destination.mkdir(exist_ok=True)
    if any(p.name not in {'index.html', '404.html', 'help.pdf'} for p in destination.iterdir()):
        raise SystemExit('Unexpected files in dist/. Use an empty output directory for deployment.')
    (destination / '404.html').write_text(page('404.html'), encoding='utf-8')
    (destination / 'help.pdf').write_bytes(help_pdf)
out = destination / 'index.html'
out.write_text(html,encoding='utf-8')
print('HTML',out.stat().st_size)
