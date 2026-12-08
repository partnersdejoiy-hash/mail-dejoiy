"""Link names in Compose: a page's own title, fetched only from the public internet."""
import os, sys, unittest
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'server'))
import zimbra as z

class Page:
    def __init__(self, body, kind='text/html'): self.body, self.headers = body, {'Content-Type': kind}
    def read(self, n): return self.body[:n]
    def __enter__(self): return self
    def __exit__(self, *a): pass

class Opener:
    def __init__(self, body, kind='text/html'): self.page = Page(body, kind)
    def open(self, req, timeout): return self.page

class LinkTitle(unittest.TestCase):
    def setUp(self):
        z.LINK_TITLES.clear()
        self.real, z.public_host = z.public_host, (lambda h: h not in ('localhost', '10.0.0.5'))
    def tearDown(self): z.public_host = self.real

    def test_title_and_og_title(self):
        self.assertEqual(z.page_title('https://forms.dejoiy.com', Opener(b'<title>Dejoiy Forms &amp; Surveys</title>')), 'Dejoiy Forms & Surveys')
        self.assertEqual(z.page_title('https://a.com/x', Opener(b'<meta property="og:title" content="Claude"><title>x</title>')), 'Claude')

    def test_nothing_for_files_or_inside_addresses(self):
        self.assertEqual(z.page_title('https://a.com/f.pdf', Opener(b'%PDF', 'application/pdf')), '')
        self.assertEqual(z.page_title('http://localhost/admin', Opener(b'<title>secret</title>')), '')
        self.assertEqual(z.page_title('http://10.0.0.5/', Opener(b'<title>secret</title>')), '')
        self.assertEqual(z.page_title('file:///etc/passwd'), '')

if __name__ == '__main__': unittest.main()
