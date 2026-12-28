"""Tests for check_raised.py and the rules in marks.py. No network. Run by site/logic/raised.test.mjs, or: python3 site/check_raised_test.py"""
import copy, datetime, os, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.dont_write_bytecode = True
import check_raised as k, marks
TODAY = datetime.date(2027, 1, 5)
ONE = {'name': 'Acme', 'what': 'Makes things', 'place': 'Pune', 'cities': ['Pune'], 'work': ['sales'], 'round': 'Seed', 'amount': '$1 million', 'date': '2026-12-01',
       'news': [{'name': 'News', 'url': 'https://news.example/a', 'checked': '2026-12-29'}], 'careers': 'https://acme.example/jobs', 'board': {'type': 'lever', 'slug': 'acme'},
       'jobs': 2, 'seen': '2026-12-29', 'titles': ['Sales Lead', 'QA Engineer']}
def but(**changes): return {**copy.deepcopy(ONE), **changes}

class Asleep(k.Web):
    """Answers from a list, and never asks the network."""
    def __init__(self, pages, shut=()): super().__init__(0); self.pages, self.shut = pages, shut
    def allowed(self, url): return url not in self.shut
    def get(self, url):
        if url not in self.pages: raise k.urllib.error.HTTPError(url, 404, 'Not Found', {}, None)
        return self.pages[url]
LEVER = 'https://api.lever.co/v0/postings/acme?mode=json'
def lever(*jobs): return k.json.dumps([{'text': t, 'country': c, 'categories': {}} for t, c in jobs])

class Rules(unittest.TestCase):
    def test_a_full_company_passes(self): self.assertEqual(marks.raised_faults(ONE, TODAY), [])
    def test_the_build_stops_on(self):
        for bad in (but(news=[]), but(news=[{'name': 'News', 'url': 'http://a.example', 'checked': '2026-12-29'}]), but(news=[{'name': 'News', 'url': 'https://a.example'}]),
                    but(date='soon'), but(date='2027-02-01'), but(seen=''), but(jobs=0), but(titles=[]), but(titles=['One']), but(careers='acme.example'),
                    but(work=['magic']), but(board={'type': 'lever'}), but(board={'type': 'fax'}), but(note='Write to a@b.in'), but(note='Call 98200 12345'), but(what='A \u2014 b'), but(amount='Reports differ')):
            self.assertTrue(marks.raised_faults(bad, TODAY), bad)
    def test_an_old_list_does_not_stop_the_build(self): self.assertEqual(marks.raised_faults(ONE, datetime.date(2028, 1, 1)), [])
    def test_the_page_says_when_it_is_old(self):
        checked = datetime.date.fromisoformat(marks.RAISED_CHECKED)
        self.assertIn('id="stale" hidden', marks.raised(checked + datetime.timedelta(14)))
        self.assertNotIn('id="stale" hidden', marks.raised(checked + datetime.timedelta(15)))
        self.assertNotIn('class="r-old" hidden', marks.raised(checked + datetime.timedelta(200)))

class Boards(unittest.TestCase):
    def test_only_jobs_that_say_india(self):
        self.assertEqual(k.read_board('lever', k.json.loads(lever(('A', 'IN'), ('B', 'US'), ('C', None)))), ['A'])
        self.assertEqual(k.read_board('greenhouse', {'jobs': [{'title': 'A', 'location': {'name': 'Bangalore'}}, {'title': 'B', 'location': {'name': 'Indiana, US'}}]}), ['A'])
        self.assertEqual(k.read_board('ashby', {'jobs': [{'title': 'A', 'location': 'Remote', 'address': {'postalAddress': {'addressCountry': 'India'}}}, {'title': 'B', 'location': 'London'}]}), ['A'])
        self.assertEqual(k.read_board('keka', [{'title': ' A  b', 'jobLocations': [{'countryName': 'India'}]}, {'title': 'B', 'jobLocations': []}, {'title': 'Talent Network', 'jobLocations': [{'countryName': 'India'}]}]), ['A b'])
    def test_kinds_of_work(self):
        self.assertEqual(k.kinds(['Sales Engineer', 'Staff Nurse', 'Data Engineer', 'Hardware Engineer', 'HR Manager']), ['engineering', 'sales', 'operations', 'hardware', 'health'])
    def test_renew(self):
        now = k.renew(ONE, ['QA Engineer', 'Tax Lead', 'Designer', 'Driver'], TODAY)
        self.assertEqual((now['jobs'], now['seen'], now['titles']), (4, '2027-01-05', ['QA Engineer', 'Tax Lead', 'Designer']))

class Check(unittest.TestCase):
    news = {'https://news.example/a': 'x'}
    def look(self, c, pages, shut=(), today=TODAY): return k.check(c, Asleep(pages, shut), today)
    def test_nothing_to_do(self):
        now, todo = self.look(ONE, {**self.news, LEVER: lever(('Sales Lead', 'IN'), ('QA Engineer', 'IN'))})
        self.assertEqual(todo, []); self.assertEqual(now['news'][0]['checked'], '2027-01-05')
    def test_old_round_dead_link_closed_job(self):
        now, todo = self.look(but(date='2026-10-06'), {LEVER: lever(('Sales Lead', 'IN'))})
        self.assertEqual(len(todo), 3); self.assertIn('91 days', todo[0]); self.assertIn('QA Engineer', todo[1]); self.assertIn('gone', todo[2])
        self.assertEqual(now['news'][0]['checked'], '2026-12-29')
    def test_a_board_that_does_not_answer_or_is_empty_keeps_the_old_day(self):
        for pages in (self.news, {**self.news, LEVER: '[]'}):
            now, todo = self.look(ONE, pages); self.assertEqual(len(todo), 1); self.assertEqual(now['seen'], '2026-12-29')
    def test_a_page_is_left_for_a_person(self):
        c = but(board={'type': 'page'})
        now, todo = self.look(c, {**self.news, c['careers']: '<b>Sales</b> Lead <script>QA Engineer</script>'})
        self.assertIn('QA Engineer', todo[0]); self.assertIn('by hand', todo[1]); self.assertEqual(now['seen'], '2026-12-29')
    def test_robots_are_respected(self):
        c = but(board={'type': 'page'})
        _, todo = self.look(c, {**self.news, c['careers']: 'Sales Lead QA Engineer'}, shut=(c['careers'],))
        self.assertIn('does not let programs', todo[0])

if __name__ == '__main__': unittest.main()
