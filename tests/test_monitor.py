"""Offline checks for source selection, change reporting and failed requests."""
import io
import sys
import unittest
from datetime import date, timedelta
from pathlib import Path
from zipfile import ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
import legislature
import monitor_sources as monitor


class SourceTests(unittest.TestCase):
    def setUp(self):
        self.records = monitor.read('src/data.json')['records']
        self.bills, self.codes, self.wage = monitor.source_map(self.records)
        self.baseline = monitor.read('data/source-baseline.json')

    def diff(self, other):
        return monitor.changes(self.baseline, other, self.bills, self.codes, self.wage)

    def test_reviewed_sources(self):
        self.assertEqual(self.diff(self.baseline), ([], []))
        self.assertFalse(any(v is None for v in self.baseline.values()))
        self.assertEqual(self.codes.keys(), self.baseline['Code sections'].keys())
        self.assertEqual(len(self.bills)+2, len(self.records))
        indexed = {k: v for name, data in self.baseline.items() if name.startswith('Bills ')
                   for k, v in data.items()}
        for row in self.records:
            if 'bill_id=' in row['url']:
                bill = row['url'].split('bill_id=')[1]
                self.assertTrue(indexed[bill].startswith(f'{row["year"]}-{row["chapter"]}-'))
        self.assertIn('2024-Prop35', self.codes['WIC 14199.108'])

    def test_changed_sources_and_outages(self):
        new = dict(self.baseline)
        new['Bills 2027'] = {**new['Bills 2027'], '202720280AB99999': '2027-99999-cccccccc'}
        new['Code sections'] = {**new['Code sections'], 'WIC 14199.108': 'changed'}
        new['Wage announcement'] = 'changed'
        new['Bills 2025'] = None
        new['Chapter lists'] = None
        for url in self.baseline['Chapter lists']:
            del new[url]
        errors, diff = self.diff(new)
        self.assertEqual(len(errors), 2)
        self.assertEqual(len(diff), 3)
        self.assertIn('2024-Prop35', str(diff))
        self.assertIn('AB99999', str(diff))
        self.assertIn('Wage announcement', str(diff))

    def test_xml_content_not_location(self):
        def sample(filename, xml):
            out = io.BytesIO()
            with ZipFile(out,'w') as z:
                z.writestr('BILL_TBL.dat', '202720280AB1\t20272028\t0\tAB\t1\tChaptered\t2027\t\t\t55\tversion\n')
                z.writestr('BILL_VERSION_TBL.dat', 'version\t202720280AB1'+'\t'*13+filename+'\n')
                z.writestr(filename, xml)
            with ZipFile(out) as z:
                return legislature.bills(z, set())
        first = sample('a.lob', 'enacted')
        self.assertEqual(first, sample('b.lob', 'enacted'))
        self.assertNotEqual(first, sample('a.lob', 'revised'))

    def test_stable_text(self):
        body = '<h1>Minimum wage</h1><p>'+('source ' * 90)+'</p></main>'
        self.assertEqual(legislature.wage_article(body+'script1'), legislature.wage_article(body+'script2'))
        with self.assertRaises(ValueError):
            legislature.wage_article('<h1>Access denied</h1></main>')
        with self.assertRaises(ValueError):
            legislature.chapter_index('Please wait')

    def test_reminders_exclude_reviewed_events_and_past_dates(self):
        today = date(2027,1,15)
        records = [{'id':'2026-AB181','url':'https://example.org/',
                    'dates':['January 14, 2027','January 15, 2027','January 16, 2027','March 1, 2027']}]
        calendar = {'events':[{'id':'2026-AB181','date':'2027-01-15'}]}
        reminders = monitor.review_queue(records, calendar, today)
        self.assertEqual(len(reminders),1)
        self.assertIn('2027-01-16',reminders[0])

    def test_four_batches_cover_every_link(self):
        articles = monitor.read('src/coverage.json')
        urls = [r['url'] for r in self.records]+[s['url'].split('#')[0] for s in articles['sources'].values()]
        batches = [monitor.link_batch(self.records, articles, date(2026,12,28)+timedelta(weeks=i))
                   for i in range(4)]
        self.assertCountEqual(set(urls), [url for batch in batches for url in batch])

    def test_no_false_deletions(self):
        urls = [f'https://example.org/{i}' for i in range(6)]
        responses = iter([404, 200, 410, 410, 403, 200, 429])
        missing, unknown, deferred = monitor.check_links(urls, lambda _:next(responses), lambda _:None)
        self.assertEqual(len(missing), 1)
        self.assertIn('/1>',missing[0])
        self.assertIn('403',unknown[0])
        self.assertIn('429',unknown[1])
        self.assertEqual(deferred, 1)


if __name__ == '__main__':
    unittest.main()
