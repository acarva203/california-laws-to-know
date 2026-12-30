"""Make a self-contained static directory using only Python's standard library."""
from pathlib import Path

root = Path(__file__).resolve().parent
def read(name):
    return (root / 'src' / name).read_text(encoding='utf-8')

html = read('index.html')
for key, name in [('STYLE','style.css'),('SEARCH','search.js'),('GEMMA','gemma.js'),('REPORTING','coverage.js'),('APP','app.js'),('DATA','data.json'),('COVERAGE','coverage.json')]:
    value = read(name)
    if key in ('DATA','COVERAGE'):
        value = value.replace('<', '\\u003c')
    html = html.replace('/*' + key + '*/', value)

out = root / 'index.html'
out.write_text(html,encoding='utf-8')
print('HTML',out.stat().st_size)
