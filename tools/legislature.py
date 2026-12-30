"""Read the Legislature's public session tables without downloading gigabytes of XML."""
import html
import io
from hashlib import sha256
import re
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from zipfile import ZipFile

DOWNLOADS = 'https://downloads.leginfo.legislature.ca.gov/'
AGENT = 'California-Laws-to-Know/1.0 (+https://github.com/acarva203/california-laws-to-know)'
MAX_FETCH = 64 * 1024**2


def fetch(url, start=None, end=None):
    headers = {'User-Agent': AGENT, 'Accept-Encoding': 'identity'}
    if start is not None:
        headers['Range'] = f'bytes={start}-{end-1}'
    for attempt in range(3):
        try:
            with urlopen(Request(url, headers=headers), timeout=35) as response:
                if start is not None:
                    match = re.fullmatch(r'bytes (\d+)-(\d+)/(\d+)', response.headers.get('Content-Range',''))
                    if response.status != 206 or not match or (int(match[1]), int(match[2])+1) != (start, end):
                        raise ValueError('Server did not honor the requested byte range')
                    size = int(match[3])
                else:
                    size = None
                data = response.read(MAX_FETCH+1)
                if len(data) > MAX_FETCH or (size and len(data) != end-start):
                    raise ValueError('Incomplete or oversized download')
                return data, size
        except (URLError, TimeoutError, ConnectionError) as exc:
            if attempt == 2 or (isinstance(exc, HTTPError) and exc.code < 500 and exc.code != 429):
                raise
            time.sleep(2**(attempt+1))


class SessionArchive(io.RawIOBase):
    """Seekable HTTPS byte ranges for zipfile. No remote paths are extracted."""
    def __init__(self, year):
        self.url = f'{DOWNLOADS}pubinfo_{year}.zip'
        self.offset = self.position = 0
        self.window, self.size = fetch(self.url, 0, 4096)

    def seekable(self):
        return True

    def tell(self):
        return self.position

    def seek(self, offset, whence=0):
        self.position = (0, self.position, self.size)[whence] + offset
        if self.position < 0:
            raise ValueError('Invalid archive offset')
        return self.position

    def read(self, length=-1):
        start = self.position
        end = self.size if length < 0 else min(self.size, start+length)
        if start >= end:
            return b''
        if end-start > MAX_FETCH:
            raise ValueError('Unexpectedly large ZIP member')
        if start < self.offset or end > self.offset+len(self.window):
            # zipfile reads the end marker backwards, then each table forwards.
            self.offset = max(0, start-512) if end == self.size else start
            stop = min(self.size, max(start+65536, end))
            self.window, size = fetch(self.url, self.offset, stop)
            if size != self.size:
                raise ValueError('Archive changed during check')
        self.position = end
        return self.window[start-self.offset:end-self.offset]


def rows(archive, table):
    info = archive.getinfo(table + '.dat')
    if info.file_size > 180 * 1024**2:
        raise ValueError('Unexpectedly large table')
    with archive.open(info) as stream:
        for line in stream:
            yield [field.strip('`') for field in line.decode('utf-8', errors='replace').rstrip('\r\n').split('\t')]


def sessions():
    page = fetch(DOWNLOADS)[0].decode()
    years = {int(y) for y in re.findall(r'href="pubinfo_(20\d\d)\.zip"', page)}
    if not {2025, 2027} <= years:
        raise ValueError('Session archive index changed or unavailable')
    return years


def bills(archive, wanted):
    # IDs and version pointers are stable. LOB filenames can change on every
    # export, so compare the ZIP checksum of the actual chaptered XML instead.
    chosen = {}
    for row in rows(archive, 'BILL_TBL'):
        if len(row) < 11 or row[3] not in ('AB', 'SB') or row[5] != 'Chaptered':
            continue
        if row[0] in wanted or (row[6].isdigit() and int(row[6]) >= 2026):
            chosen[row[10]] = (row[0], row[6], row[9])
    result = {}
    for version in rows(archive, 'BILL_VERSION_TBL'):
        if version[0] in chosen:
            key, year, chapter = chosen[version[0]]
            if version[1] != key or not re.fullmatch(r'\d{9}(AB|SB)\d+', key):
                raise ValueError('Unexpected session identifier')
            crc = archive.getinfo(version[14]).CRC
            result[key] = f'{year}-{chapter}-{crc:08x}'
    if len(result) != len(chosen):
        raise ValueError('Chaptered bill version missing from download')
    return result


def sections(archive, wanted):
    # A later bill can amend the code without changing the original bill.
    # Keep every version of a section, including scheduled replacements.
    selected = {}
    for row in rows(archive, 'LAW_SECTION_TBL'):
        if len(row) < 15:
            continue
        key = row[1] + ' ' + row[2].rstrip('.')
        if key in wanted:
            selected.setdefault(key, []).append((row[0], row[6], row[13], archive.getinfo(row[14]).CRC))
    if not selected or 'WIC 14199.108' not in selected:
        raise ValueError('Could not locate the guide’s code sections')
    return {key: sha256(repr(sorted(versions)).encode()).hexdigest()[:20]
            for key, versions in selected.items()}


def chapter_index(page):
    urls = re.findall(r'href="(https://admin\.cdn\.sos\.ca\.gov/bill-chapters/20\d\d/[\w.-]+\.pdf)"',
                      page, re.I)
    found = sorted({url for url in urls if int(url.split('/')[-2]) >= 2026})
    if not any('chapter-number' in url.lower() for url in found):
        raise ValueError('No chapter index found on Secretary of State page')
    return found


def wage_article(page):
    body = re.search(r'<h1\b.*?(?=<hr class="ds-footer"|</main>)', page, re.S | re.I)
    if not body:
        raise ValueError('Wage announcement unavailable')
    text = ' '.join(html.unescape(re.sub(r'<[^>]*>', ' ', body[0])).split())
    if 'minimum wage' not in text.lower() or len(text) < 500:
        raise ValueError('Unexpected wage announcement format')
    return sha256(text.encode()).hexdigest()


CHAPTERS = 'https://www.sos.ca.gov/administration/bill-chapters'


def collect(bill_ids, codes, wage_url, report=print):
    """Yield each source independently, preserving partial results on outages."""
    def check(key, read):
        try:
            result = read()
            report('Read ' + key + (f' ({len(result):,} entries)' if isinstance(result, dict) else ''))
            return result
        except Exception as error:
            report(f'Unavailable: {key} ({type(error).__name__})')
            return None

    yield 'Wage announcement', check('wage announcement', lambda: wage_article(fetch(wage_url)[0].decode()))
    links = check('chapter index', lambda: chapter_index(fetch(CHAPTERS)[0].decode()))
    yield 'Chapter lists', links
    if links:
        def pdf(url):
            raw = fetch(url)[0]
            if not raw.startswith(b'%PDF-'):
                raise ValueError('Expected a PDF')
            return sha256(raw).hexdigest()
        for url in links:
            yield url, check(url, lambda: pdf(url))
    years = check('session index', sessions)
    yield 'Sessions', sorted(years) if years else None
    used = {int(key[:4]) for key in bill_ids}
    recent = {y for y in years or [] if y >= 2027} or {2027}
    for year in sorted(used | recent, reverse=True):
        archive = check(str(year) + ' session', lambda: ZipFile(SessionArchive(year)))
        label = 'Bills ' + str(year)
        if archive is None:
            yield label, None
            if year == max(recent):
                yield 'Code sections', None
            continue
        with archive:
            yield label, check(label, lambda: bills(archive, bill_ids))
            if year == max(recent):
                yield 'Code sections', check('code sections', lambda: sections(archive, codes))
