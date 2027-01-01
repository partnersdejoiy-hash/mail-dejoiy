import io, sys, tempfile, unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'server'))
import zimbra

class FileDropTest(unittest.TestCase):
    def test_save_and_get(self):
        with tempfile.TemporaryDirectory() as d:
            drop = zimbra.FileDrop(d)
            data = b'x' * (3 * 1024 * 1024 + 7)
            fid = drop.save('a@x.com', 'big.zip', 'application/zip', io.BytesIO(data), len(data))
            path, meta = drop.get(fid)
            self.assertEqual(path.read_bytes(), data)
            self.assertEqual((meta['name'], meta['size'], meta['owner']), ('big.zip', len(data), 'a@x.com'))
            self.assertIsNone(drop.get('../etc/passwd'))
            self.assertIsNone(drop.get('0' * 40))

    def test_short_upload_leaves_nothing(self):
        with tempfile.TemporaryDirectory() as d:
            drop = zimbra.FileDrop(d)
            with self.assertRaises(zimbra.APIError):
                drop.save('a@x.com', 'f', 'x', io.BytesIO(b'abc'), 10)
            self.assertEqual(list(Path(d).iterdir()), [])

    def test_caps(self):
        with tempfile.TemporaryDirectory() as d:
            drop = zimbra.FileDrop(d, per_account_bytes=10)
            drop.save('a@x.com', 'f', 'x', io.BytesIO(b'123456'), 6)
            with self.assertRaises(zimbra.APIError):
                drop.save('a@x.com', 'g', 'x', io.BytesIO(b'123456'), 6)
            with self.assertRaises(zimbra.APIError):
                drop.save('b@x.com', 'h', 'x', io.BytesIO(b''), 0)

if __name__ == '__main__':
    unittest.main()

class FluidImages(unittest.TestCase):
    def test_wide_picture_shrinks_to_the_column(self):
        import zimbra
        out = zimbra.fluid_images('<img src="https://a/b.gif" width="600" height="200" alt="">')
        self.assertIn('width="520"', out); self.assertNotIn('height=', out); self.assertIn('max-width:100%', out)
        small = zimbra.fluid_images('<img src="https://a/c.png" width="40" height="40" alt="">')
        self.assertIn('width="40" height="40"', small)
