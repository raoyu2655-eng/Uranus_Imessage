import tempfile, unittest
from pathlib import Path
from unittest.mock import patch
import deploy
class Install(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name)/'app'
        self.new=Path(tmp.name)/'overlay'
        self.backup=Path(tmp.name)/'backup'
        for root,items in [(self.root,deploy.FILES[1:]),(self.new,deploy.FILES)]:
            for n in items:
                p=root/n
                if n in ('server/src/codex-session','client/dist'):p=p/'fixture'
                p.parent.mkdir(parents=True,exist_ok=True)
                p.write_text(root.name)
        self.old=deploy.snapshot(self.root)
    def install(self):
        deploy.apply(self.root,self.new,self.backup,self.old)
    def test_restore(self):
        self.install()
        self.assertEqual(deploy.snapshot(self.root),deploy.snapshot(self.new))
        deploy.restore(self.root,self.backup)
        self.assertEqual(deploy.snapshot(self.root),self.old)
    def test_concurrent_edits(self):
        self.install()
        (self.root/'server/src/config.js').write_text('manual change')
        with self.assertRaises(RuntimeError):deploy.restore(self.root,self.backup)
        self.assertEqual((self.root/'server/src/config.js').read_text(),'manual change')
    def test_partial(self):
        original=deploy.swap
        def interrupt(root,name,source):
            if name=='server/src/llm.js' and self.new in source.parents:raise OSError('test')
            original(root,name,source)
        with patch.object(deploy,'swap',interrupt),self.assertRaises(OSError):self.install()
        self.assertEqual(deploy.snapshot(self.root),self.old)
if __name__=='__main__':unittest.main()
