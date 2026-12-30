"""Build the directory's SVG symbols from a downloaded lucide-static archive."""
import argparse
from base64 import b64encode
from hashlib import sha512
from html import escape
import json
from pathlib import Path
import re
import tarfile
import xml.etree.ElementTree as ET

SRC = Path(__file__).resolve().parents[1] / 'src'
VERSION = '1.97.0'
INTEGRITY = '7wm+LtQyc8zgtUk8aLjsEizjAj1wEwOjz1wPXkyJulrKFEcWXuvub2DvKUCyAvXqKhMCb/FEA9XST538kpDM7A=='


def symbol(name, source):
    svg = ET.fromstring(source)
    if svg.get('viewBox') != '0 0 24 24' or not len(svg):
        raise ValueError(f'Unexpected icon geometry for {name}')
    shapes = []
    for child in svg:
        tag = child.tag.removeprefix('{http://www.w3.org/2000/svg}')
        if tag not in {'path', 'circle', 'ellipse', 'line', 'rect', 'polygon', 'polyline'} or len(child):
            raise ValueError(f'Unexpected element for {name}')
        if child.attrib.keys() - {'d','x','y','x1','x2','y1','y2','cx','cy','r','rx','ry','width','height','points','fill'}:
            raise ValueError(f'Unexpected attributes for {name}')
        if child.get('fill') not in {None, 'none', 'currentColor'}:
            raise ValueError(f'Unexpected fill for {name}')
        child.tag = tag
        shapes.append(ET.tostring(child, encoding='unicode').strip())
    return f'<symbol id="subject-{name}" viewBox="0 0 24 24">{"".join(shapes)}</symbol>'


def build(archive):
    if b64encode(sha512(archive.read_bytes()).digest()).decode() != INTEGRITY:
        raise SystemExit(f'Expected the published lucide-static {VERSION} tarball.')
    names = set(re.findall(r'data-lucide="([^"]+)"', (SRC / 'index.html').read_text()))
    for mapping in ('law-icons.json', 'audience-icons.json'):
        names.update(json.loads((SRC / mapping).read_text()).values())
    lines = ['<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" aria-hidden="true" focusable="false" style="position:absolute">']
    with tarfile.open(archive, 'r:gz') as package:
        license_text = package.extractfile('package/LICENSE').read().decode()
        lines.append(f'<metadata>lucide-static {VERSION} · https://lucide.dev/\n{escape(license_text, quote=False)}</metadata>')
        for name in sorted(names):
            if not re.fullmatch('[a-z0-9-]+', name):
                raise ValueError(name)
            lines.append(symbol(name, package.extractfile(f'package/icons/{name}.svg').read()))
    lines.append('</svg>')
    (SRC / 'lucide.svg').write_text('\n'.join(lines) + '\n', encoding='utf-8')
    print(f'Imported {len(names)} Lucide icons.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path, help=f'Path to lucide-static-{VERSION}.tgz')
    build(parser.parse_args().archive)
