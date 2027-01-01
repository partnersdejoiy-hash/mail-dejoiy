import os, sys, unittest
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'server'))
import security

FAKE_LOGIN = dict(subject='Verify your account', text_body='Your password will expire. Click here to verify your account within 24 hours.',
                  auth={'spf': 'fail', 'dmarc': 'fail'}, spam_flag='YES', spam_score='9')

class TrustedDomains(unittest.TestCase):
    def test_own_domains_are_never_marked(self):
        for sender in ('deepak.sharma@dejoiy.com', 'hello@corp.dejoiy.com', 'team@raghvyon.co.in'):
            r = security.risk(sender=sender, recipient='deepak.sharma@corp.dejoiy.com', trusted_domains=('raghvyon.co.in',), **FAKE_LOGIN)
            self.assertIsNone(r['level'], sender)

    def test_lookalikes_and_others_still_are(self):
        for sender in ('it@dejoiy-secure.com', 'x@notdejoiy.com', 'a@raghvyon.co.in.evil.io'):
            r = security.risk(sender=sender, recipient='deepak.sharma@corp.dejoiy.com', trusted_domains=('raghvyon.co.in',), **FAKE_LOGIN)
            self.assertEqual(r['level'], 'phishing', sender)

if __name__ == '__main__': unittest.main()
