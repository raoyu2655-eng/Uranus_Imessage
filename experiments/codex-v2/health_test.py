from pathlib import Path
import unittest,tempfile,json
import http.server,threading
from health import choose,probe

class Health(unittest.TestCase):
    def test_port(self):
        with tempfile.TemporaryDirectory() as tmp:
            proc=Path(tmp)
            def process(n,args,env,children):
                d=proc/str(n)
                task=d/'task'/str(n)
                task.mkdir(parents=True)
                (task/'children').write_text(children)
                (d/'cmdline').write_bytes(args)
                (d/'environ').write_bytes(env)
            process(1,b'npm',b'OTHER_PORT=5000\0URANUS_IG_PORT=6873\0','')
            self.assertEqual(choose(1,'',proc)[0],8787)
            process(2,b'node\0server/src/index.js\0',b'PORT=9010\0SECRET=abc','')
            (proc/'1/task/1/children').write_text('2')
            self.assertEqual(choose(1,'',proc)[0],9010)
            self.assertEqual(choose(1,'9020',proc)[0],9020)
            (proc/'1/environ').write_bytes(b'PORT=9999')
            with self.assertRaises(ValueError):choose(1,'',proc)
            with self.assertRaises(ValueError):choose(1,'100000',proc)
    def test_http(self):
        class Handler(http.server.BaseHTTPRequestHandler):
            def log_message(self,*args):pass
            def do_GET(self):
                self.send_response(self.server.status)
                self.end_headers()
                self.wfile.write(self.server.payload)
        with http.server.HTTPServer(('127.0.0.1',0),Handler) as srv:
            t=threading.Thread(target=srv.serve_forever,daemon=True)
            t.start()
            try:
                for status,body,ok in [(200,b'{"ok":true,"service":"uranus-imessage"}',True),
                    (401,b'private',False),(200,b'private',False),(200,b'{"ok":true,"service":"private"}',False),
                    (200,b'{"ok":false,"service":"uranus-imessage"}',False)]:
                    srv.status=status;srv.payload=body
                    result,msg=probe(srv.server_port,'127.0.0.1')
                    self.assertEqual(result,ok)
                    self.assertNotIn('private',msg)
            finally:srv.shutdown();t.join()
if __name__=='__main__':unittest.main()
