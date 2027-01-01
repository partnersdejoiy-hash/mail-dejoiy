import os, sys, threading, types, unittest
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'server'))
import zimbra

class Reactions(unittest.TestCase):
    def setUp(self):
        self.owned = {'<a1@corp.dejoiy.com>'}
        z = types.SimpleNamespace(has_message=lambda token, mail_id, mid: {'sender':'deepak@corp.dejoiy.com','subject':'Launch plan'} if mid in self.owned else None,
                                  own_domains=(), company_domains=lambda: ('corp.dejoiy.com',))
        self.h = types.SimpleNamespace(server=types.SimpleNamespace(reactions=zimbra.AppearanceStore(None, 'reactions'), reaction_news=zimbra.AppearanceStore(None, 'news'), reactions_lock=threading.Lock(), zimbra=z))
        self.call = lambda who, data: zimbra.Handler.reactions(self.h, {'token': 't', 'user': {'email': who, 'name': who.split('@')[0]}}, data)

    def test_react_change_and_take_back(self):
        mid = '<a1@corp.dejoiy.com>'
        self.call('deepak@corp.dejoiy.com', {'op': 'set', 'id': mid, 'kind': 'love'})
        self.call('hello@corp.dejoiy.com', {'op': 'set', 'id': mid, 'kind': 'love'})
        r = self.call('deepak@corp.dejoiy.com', {'op': 'set', 'id': mid, 'kind': 'haha'})['reactions']
        self.assertEqual([p['email'] for p in r['love']], ['hello@corp.dejoiy.com'])      # one reaction per person
        self.assertEqual([p['email'] for p in r['haha']], ['deepak@corp.dejoiy.com'])
        r = self.call('deepak@corp.dejoiy.com', {'op': 'set', 'id': mid, 'kind': ''})['reactions']
        self.assertNotIn('haha', r)
        got = self.call('hello@corp.dejoiy.com', {'op': 'get', 'ids': [mid, 'not-an-id']})['reactions']
        self.assertEqual(list(got), [mid])

    def test_sender_is_told_once(self):
        mid = '<a1@corp.dejoiy.com>'
        self.call('hello@corp.dejoiy.com', {'op': 'set', 'id': mid, 'kind': 'love'})
        self.call('deepak@corp.dejoiy.com', {'op': 'set', 'id': mid, 'kind': 'like'})       # your own reaction: no news
        news = self.call('deepak@corp.dejoiy.com', {'op': 'news'})['news']
        self.assertEqual([(n['email'], n['kind'], n['subject']) for n in news], [('hello@corp.dejoiy.com', 'love', 'Launch plan')])
        self.assertEqual(self.call('deepak@corp.dejoiy.com', {'op': 'news'})['news'], [])

    def test_only_mail_you_have_and_known_kinds(self):
        with self.assertRaises(zimbra.APIError): self.call('x@corp.dejoiy.com', {'op': 'set', 'id': '<other@x>', 'kind': 'like'})
        with self.assertRaises(zimbra.APIError): self.call('x@corp.dejoiy.com', {'op': 'set', 'id': '<a1@corp.dejoiy.com>', 'kind': 'angry'})
        with self.assertRaises(zimbra.APIError): self.call('x@corp.dejoiy.com', {'op': 'set', 'id': 'no-brackets', 'kind': 'like'})

if __name__ == '__main__': unittest.main()
