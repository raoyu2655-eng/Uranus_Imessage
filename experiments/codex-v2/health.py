"""Check only the configured local U health endpoint. Never print response or environment data."""
import http.client
import json
import os
from pathlib import Path
import sys

def choose(pid, override, proc=Path('/proc')):
    if override:
        if not override.isascii() or not override.isdecimal() or not 0<int(override)<65536:
            raise ValueError('invalid U_HEALTH_PORT')
        return int(override),'override'
    if pid<=0:raise ValueError('no active U process')
    # A systemd main process may be npm. A child node may have its own PORT.
    todo=[pid]
    visited=set()
    ports=set()
    read_main=False
    while todo and len(visited)<32:
        n=todo.pop()
        if n in visited:continue
        visited.add(n)
        folder=proc/str(n)
        try:
            if folder.stat().st_uid!=os.getuid():continue
            argv=(folder/'cmdline').read_bytes().split(b'\0')
            child=n!=pid
            if not child or any(a.endswith((b'src/index.js',b'server/index.js')) for a in argv):
                env=(folder/'environ').read_bytes().split(b'\0')
                if not child:read_main=True
                port=next((v[5:].strip() for v in env if v.startswith(b'PORT=')),b'')
                if port.isdigit() and len(port)<=5 and 0<int(port)<65536:ports.add(int(port))
            todo.extend(int(x) for x in (folder/'task'/str(n)/'children').read_text().split())
        except OSError:continue
    if len(ports)>1:raise ValueError('conflicting U PORT settings; set U_HEALTH_PORT')
    if ports:return ports.pop(),'U PORT'
    if not read_main:raise ValueError('cannot read U process settings; set U_HEALTH_PORT')
    return 8787,'U default'

def probe(port,host):
    conn=http.client.HTTPConnection(host,port,timeout=3)
    try:
        conn.request('GET','/api/health',headers={'Accept':'application/json'})
        res=conn.getresponse()
        if res.status!=200:return False,'HTTP '+str(res.status)
        try:data=json.loads(res.read(8192))
        except (ValueError,RecursionError):return False,'HTTP 200, invalid JSON'
        if not isinstance(data,dict) or data.get('service')!='uranus-imessage':
            return False,'HTTP 200, unexpected service'
        if data.get('ok') is not True:return False,'U returned ok != true'
        if str(data.get('port',port))!=str(port):return False,'U reported a different port'
        return True,'HTTP 200 uranus-imessage ok'
    except (OSError,http.client.HTTPException) as exc:return False,type(exc).__name__
    finally:conn.close()

if __name__=='__main__':
    try:
        startup=sys.argv[3] if len(sys.argv)>3 else ''
        port,source=choose(int(sys.argv[1]),sys.argv[2] or startup)
        if startup and not sys.argv[2]:source='U startup'
    except ValueError as e:sys.exit('U health: '+str(e))
    for host in ('127.0.0.1','::1'):
        ok,info=probe(port,host)
        print(f'U health [{host}]:{port} ({source}) {info}',flush=True)
        if ok:sys.exit(0)
        if info.startswith(('HTTP','U ')):break
    sys.exit(1)
