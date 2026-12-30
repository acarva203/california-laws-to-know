"""Refresh the printable guide after editing src/help.html. Requires ReportLab 4."""
from datetime import date
import os
from pathlib import Path
import xml.etree.ElementTree as ET

from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import Paragraph

ROOT = Path(__file__).resolve().parents[1]
HELP = ET.parse(ROOT / 'src/help.html')
SITE = 'https://guide.california-laws-to-know.workers.dev/'
LAW = SITE + 'laws/2025-ab435/'
TARGET = ROOT / 'help.pdf'
W, H = letter
LEFT, RIGHT = 46, W - 46
WIDTH = RIGHT - LEFT
# Anchor reproducible PDF metadata to the edition's record-check date.
edition = date(2026, 12, 29)
os.environ.setdefault('SOURCE_DATE_EPOCH', str((edition - date(1970, 1, 1)).days * 86400))
pdf = Canvas(str(TARGET), pagesize=letter, invariant=True, pageCompression=1)
pdf.setCreator('California Laws to Know')
pdf.setTitle('How to use California Laws to Know')
pdf.setAuthor('California Laws to Know')
pdf.setSubject('Help for the January 1, 2027 California law directory')


def label(x, top, text, size, bold=False, right=False):
    pdf.setFont('Helvetica-Bold' if bold else 'Helvetica', size)
    draw = pdf.drawRightString if right else pdf.drawString
    draw(x, H - top, text)


def rule(y, shade=0):
    pdf.setStrokeGray(shade)
    pdf.setLineWidth(.65)
    pdf.line(LEFT, H - y, RIGHT, H - y)
    pdf.setStrokeGray(0)


def link(text, url, x, y, size=10):
    label(x, y, text, size)
    end = x + pdf.stringWidth(text, 'Helvetica', size)
    pdf.setLineWidth(.5)
    pdf.line(x, H - y - 2, end, H - y - 2)
    pdf.linkURL(url, (x, H - y - 4, end, H - y + size), relative=0)


def frame(page, heading):
    label(LEFT, 39, 'California Laws to Know', 13, True)
    label(RIGHT, 39, 'January 1, 2027', 11, right=True)
    rule(49)
    label(LEFT, 85, heading, 27, True)
    rule(741)
    link('guide.california-laws-to-know.workers.dev', SITE, LEFT, 762)
    label(RIGHT, 762, f'Help     {page} / 2', 10, right=True)


def inner(element):
    s = (element.text or '') + ''.join(ET.tostring(child, encoding='unicode') for child in element)
    return s.replace('<strong>', '<b>').replace('</strong>', '</b>')


def paragraph(element, y, size, leading, indent=0, marker=None):
    style = ParagraphStyle('guide', fontName='Helvetica', fontSize=size, leading=leading)
    para = Paragraph(inner(element), style)
    _, height = para.wrap(WIDTH - indent, H)
    if marker:
        label(LEFT + 1, y + size, marker, size, True)
    para.drawOn(pdf, LEFT + indent, H - y - height)
    return y + height


def topic_blocks(page, y, size, leading, spacing):
    for topic in HELP.findall(f".//details[@data-print-page='{page}']"):
        y += spacing
        rule(y, .72)
        y += 19
        label(LEFT, y, topic.findtext('summary'), 14, True)
        y += 2
        for item in topic:
            if item.tag == 'p':
                y = paragraph(item, y + 4, size, leading)
            if item.tag == 'ul':
                for point in item:
                    y = paragraph(point, y + 2, size, leading, 15, '•')
    return y


def finish(page, y):
    if y > 731:
        raise ValueError(f'Page {page} exceeds the text area by {y-731:.1f} points')
    print(f'Help page {page} ends at {y:.1f} pt')
    pdf.showPage()


frame(1, 'Find a law')
pdf.setLineWidth(1)
pdf.rect(LEFT, H - 136, WIDTH, 33)
label(LEFT + 11, 124, 'Does my child need a booster seat?', 12)
pdf.rect(RIGHT - 77, H - 136, 77, 33, fill=1)
pdf.setFillGray(1)
label(RIGHT - 58, 124, 'Search', 11.5, True)
pdf.setFillGray(0)
pdf.linkURL(SITE, (LEFT, H - 136, RIGHT, H - 103))
bottom = 146
for i, step in enumerate(HELP.findall('.//ol/li'), 1):
    bottom = paragraph(step, bottom + 4, 11.5, 15, 20, f'{i}.')
link('Open the AB 435 example', LAW, LEFT + 20, bottom + 17, 10.5)
finish(1, topic_blocks(1, bottom + 20, 11.5, 15, 12))

frame(2, 'Read a result')
label(LEFT, 109, 'AB 435', 11, True)
label(LEFT + 51, 109, 'Driving & transit     /     Earlier law · 2025', 11)
label(LEFT, 129, 'When kids can ride without a booster seat', 13, True)
path = pdf.beginPath()
path.moveTo(RIGHT - 17, H - 105)
for dx, dy in [(4, 105), (4, 124), (10.5, 119.5), (17, 124)]:
    path.lineTo(RIGHT - dx, H - dy)
path.close()
pdf.setLineWidth(1.1)
pdf.drawPath(path)
pdf.linkURL(LAW, (LEFT, H - 132, RIGHT, H - 99))
bottom = topic_blocks(2, 132, 11.25, 14.5, 12)
bottom = paragraph(HELP.find(".//p[@class='small helpNotice']"), bottom + 12, 10, 13)
finish(2, bottom)
pdf.save()
