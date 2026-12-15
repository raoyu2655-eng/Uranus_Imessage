"""Runs as the U service user. Build from local sources before touching installed files."""
import os,sys,shutil,subprocess,json,hashlib,tempfile,fcntl
from pathlib import Path
from contextlib import contextmanager

def check(ok,msg):
    if not ok: raise RuntimeError(msg)

def digest(p):
    if not p.exists():return None
    if p.is_file():return hashlib.sha256(p.read_bytes()).hexdigest()
    h=hashlib.sha256()
    for f in sorted(p.rglob('*')):
        check(not f.is_symlink(),'Unexpected symlink '+str(f))
        if f.is_file():h.update(str(f.relative_to(p)).encode()+digest(f).encode())
    return h.hexdigest()

def copy(src,dst):
    dst.parent.mkdir(parents=True,exist_ok=True)
    if src.is_dir():shutil.copytree(src,dst)
    else:shutil.copy2(src,dst)

FILES=['server/src/'+n for n in ['codex-session','codex-auth.mjs','codex-chat.mjs','config.js','prompt.js','llm.js','imessage.js']]+['client/src/panels/api.jsx','client/dist']

def snapshot(root):
    for name in FILES:
        p=root/name
        check(not p.is_symlink() and p.resolve()==p,'Unsafe path '+name)
    return {n:digest(root/n) for n in FILES}

def build(root,stage):
    def run(*cmd,cwd=stage):
        subprocess.run(cmd,cwd=cwd,check=True)
    for name in FILES[1:-1]:copy(root/name,stage/Path(name).name)
    for name in ['stage.mjs','render-stage.mjs','web-stage.mjs','release.mjs']:run('node',name)
    overlay=stage/'overlay'
    for f in (overlay/'server/src').rglob('*'):
        if f.is_file():
            with f.open('rb') as src:subprocess.run(['node','--input-type=module','--check'],stdin=src,check=True)
    # Use installed, local Vite only. No package downloads or lifecycle hooks.
    client=stage/'client'
    shutil.copytree(root/'client',client,ignore=shutil.ignore_patterns('node_modules','dist','.git'))
    shutil.copy2(overlay/'client/src/panels/api.jsx',client/'src/panels/api.jsx')
    for path in ['node_modules','client/node_modules','shared','package.json']:
        if (root/path).exists() and not (stage/path).exists():(stage/path).symlink_to(root/path)
    vite=next((root/p/'vite/bin/vite.js' for p in ['client/node_modules','node_modules'] if (root/p/'vite/bin/vite.js').is_file()),None)
    check(vite,'No installed Vite. Nothing installed.')
    run('node',str(vite),'build','--logLevel','error',cwd=client)
    check((client/'dist/index.html').is_file(),'No client build')
    check(any(b'codexSessionV2' in f.read_bytes() for f in (client/'dist').rglob('*.js')),'Missing switch in bundle')
    shutil.move(client/'dist',overlay/'client/dist')
    print('PASS U V2 backend syntax and frontend build',flush=True)
    return overlay

def swap(root,name,source):
    target=root/name
    with tempfile.TemporaryDirectory(dir=target.parent,prefix='.v2-') as d:
        new=Path(d)/'new'
        previous=Path(d)/'previous'
        if source.exists():copy(source,new)
        if target.is_dir():target.rename(previous)
        try:
            if new.exists():new.replace(target)
            elif target.is_file():target.unlink()
        except BaseException:
            if previous.exists():previous.rename(target)
            raise

def restore(root,backup):
    manifest=json.loads((backup/'manifest').read_text())
    current=snapshot(root)
    for n in FILES:
        check(current[n] in [manifest['old'][n],manifest['new'][n]],'Files changed since install; preserved '+n)
        check(digest(backup/'original'/n)==manifest['old'][n],'Backup mismatch '+n)
    for n in reversed(FILES):
        if current[n]!=manifest['old'][n]:swap(root,n,backup/'original'/n)
    check(snapshot(root)==manifest['old'],'Restore verification failed')
    (backup/'active').unlink(missing_ok=True)
    print('RESTORED original U files',flush=True)

def apply(root,overlay,backup,old):
    check(snapshot(root)==old,'U changed during build')
    new=snapshot(overlay)
    check(all(new.values()),'Incomplete overlay')
    backup.mkdir(mode=0o700)
    for n in FILES[1:]:copy(root/n,backup/'original'/n)
    (backup/'manifest').write_text(json.dumps(dict(old=old,new=new)))
    (backup/'active').touch()
    try:
        for n in FILES:swap(root,n,overlay/n)
        check(snapshot(root)==new,'Installation mismatch')
    except BaseException:
        restore(root,backup)
        raise
    print('Installed. Backup:',backup,flush=True)

def diagnostic(root,backup,stage,undo):
    check((backup/'active').is_file(),'No active V2 backup')
    folder=FILES[0]
    rel=folder+'/sessions.mjs'
    path=backup/'manifest'
    manifest=json.loads(path.read_text())
    before=snapshot(root)
    check(before==manifest['new'],'Installed source differs from V2 backup manifest')
    previous=backup/'before-diagnostic.mjs'
    if undo:
        check(previous.is_file() and digest(root/rel)==manifest.get('diagnostic'),'No matching diagnostic patch')
        src=previous
    else:
        check('diagnostic' not in manifest,'Diagnostic already installed')
        check(digest(root/rel)=='b80fd9b03e5cfd00b4ec66e33cf5f7b4d7e6517ca54b6e0fbd6b62249b1c70a1','Unexpected V2 module')
        src=stage/'sessions.mjs'
        copy(root/rel,previous)
    check(digest(previous)=='b80fd9b03e5cfd00b4ec66e33cf5f7b4d7e6517ca54b6e0fbd6b62249b1c70a1','Original module mismatch')
    copy(root/folder,stage/'check')
    copy(src,stage/'check/sessions.mjs')
    subprocess.run(['node','--input-type=module','-e',"import './sessions.mjs'"],cwd=stage/'check',check=True)
    manifest['new'][folder]=digest(stage/'check')
    if undo:manifest.pop('diagnostic')
    else:manifest['diagnostic']=digest(src)
    tmp=backup/'manifest.tmp'
    tmp.write_text(json.dumps(manifest))
    check(snapshot(root)==before,'Concurrent change')
    copy(root/rel,stage/'prior.mjs')
    try:
        swap(root,rel,src)
        check(snapshot(root)==manifest['new'],'Diagnostic verification failed')
        tmp.replace(path)
    except BaseException:
        swap(root,rel,stage/'prior.mjs')
        raise
    print('PASS diagnostic module update',flush=True)

def refresh(root,backup,stage,undo):
    check((backup/'active').is_file(),'No active V2 backup')
    folder=FILES[0]
    path=backup/'manifest'
    manifest=json.loads(path.read_text())
    before=snapshot(root)
    check(before==manifest['new'],'Installed U differs from manifest')
    previous=backup/'before-rotation'
    candidate=stage/'check'
    if undo:
        check(previous.is_dir() and digest(previous)==manifest.get('rotation'),'Missing matching rotation backup')
        copy(previous,candidate)
        manifest.pop('rotation')
    else:
        check('rotation' not in manifest,'Rotation already installed')
        check(manifest.get('diagnostic')==digest(root/folder/'sessions.mjs')=='789e0df1e61995d6667fd1c93a43b02979ddacf856c9d496277b8ded8be0b057','Expected previous diagnostic version')
        check(digest(root/folder/'codex-v2.mjs')=='8ce2fda0499a352180c961a3b1718ac520c765397f2287075dba34b130e0ff62','Unknown adapter')
        copy(root/folder,candidate)
        for name in ['sessions.mjs','codex-v2.mjs']:copy(stage/name,candidate/name)
        if not previous.exists():copy(root/folder,previous)
        check(digest(previous)==before[folder],'Rotation backup mismatch')
        manifest['rotation']=before[folder]
    subprocess.run(['node','--input-type=module','-e',"import './sessions.mjs'"],cwd=candidate,check=True)
    manifest['new'][folder]=digest(candidate)
    tmp=backup/'manifest.tmp'
    tmp.write_text(json.dumps(manifest))
    copy(root/folder,stage/'prior')
    check(snapshot(root)==before and digest(stage/'prior')==before[folder],'Concurrent change')
    try:
        swap(root,folder,candidate)
        check(snapshot(root)==manifest['new'],'Rotation verification failed')
        tmp.replace(path)
    except BaseException:
        swap(root,folder,stage/'prior')
        raise
    print('PASS U session modules',flush=True)

def window_update(root,backup,stage,mode):
    check((backup/'active').is_file(),'No active V2 backup')
    path=backup/'manifest'
    manifest=json.loads(path.read_text())
    notes=mode in ('--notes','--notes-check','--undo-notes')
    writer='server/src/memory.js'
    if not notes:check('notes' not in manifest,'Use --undo-notes first')
    def tracked():
        state=snapshot(root)
        if notes:
            p=root/writer
            check(p.is_file() and p.resolve()==p,'Unexpected memory module')
            state[writer]=digest(p)
        return state
    if notes and 'notes' not in manifest:
        manifest['new'][writer]=tracked()[writer]
    before=tracked()
    check(before==manifest['new'],'Installed U differs from manifest')
    folder=FILES[0]
    names=[folder,'server/src/prompt.js','server/src/imessage.js']
    recent=notes or mode in ('--recent','--recent-check','--undo-recent')
    if not recent:check('recent' not in manifest,'Use --undo-recent first')
    menu=recent or mode in ('--menu','--menu-check','--undo-menu')
    if not menu:check('menu' not in manifest,'Use --undo-menu first')
    delta=menu or mode in ('--delta','--delta-check','--undo-delta')
    if not delta:check('delta' not in manifest,'Use --undo-delta first')
    budget=delta or mode in ('--budget','--budget-check','--undo-budget')
    if not budget:check('budget' not in manifest,'Use --undo-budget first')
    continuity=budget or mode in ('--continuity','--continuity-check','--undo-continuity')
    if not continuity:check('continuity' not in manifest,'Use --undo-continuity first')
    placement=continuity or mode in ('--placement','--placement-check','--undo-placement')
    if not placement:check('placement' not in manifest,'Use --undo-placement first')
    errors=mode in ('--errors','--errors-check','--undo-errors')
    if menu:
        names=[folder,'server/src/prompt.js']+([writer] if notes else [])
    elif placement:
        names=[folder]
    elif errors:
        names=[folder,'server/src/llm.js']
    else:
        check('errors' not in manifest,'Use --undo-errors first')
    memory=mode in ('--memory','--memory-check','--undo-memory')
    upgrading=memory or mode in ('--window-fix','--window-fix-check','--undo-window-fix')
    key='notes' if notes else 'recent' if recent else 'menu' if menu else 'delta' if delta else 'budget' if budget else 'continuity' if continuity else 'placement' if placement else 'errors' if errors else 'memory' if memory else 'window-fix' if upgrading else 'window'
    previous=backup/('before-'+key+('-from-recent' if notes and 'recent' in manifest else '')+('-from-budget' if delta and 'budget' in manifest else ''))
    candidate=stage/'window'
    undo=mode in ('--undo-notes','--undo-recent','--undo-menu','--undo-delta','--undo-budget','--undo-continuity','--undo-placement','--undo-errors','--undo-window','--undo-window-fix','--undo-memory')
    if undo:
        check(key in manifest,'No matching window patch')
        for n in names:
            check(digest(previous/n)==manifest[key][n],'Window backup mismatch')
            copy(previous/n,candidate/n)
        manifest.pop(key)
        if not placement and not errors and not upgrading:manifest.pop('window-fix',None)
        if not placement and not errors and not memory:manifest.pop('memory',None)
    elif recent:
        check('menu' in manifest and (notes or 'recent' not in manifest) and 'notes' not in manifest,'Expected installed menu patch')
        for n in names:copy(root/n,candidate/n)
        if 'recent' not in manifest:
            copy(stage/'recent.mjs',candidate/folder/'recent.mjs')
            subprocess.run(['node',str(stage.resolve()/'recent-stage.mjs'),'--recent-stage',str(root.resolve()/'server/src/memory.js')],cwd=candidate/'server/src',check=True,timeout=20)
        if notes:
            copy(stage/'notes.mjs',candidate/folder/'notes.mjs')
            subprocess.run(['node',str(stage.resolve()/'notes-stage.mjs'),'--notes-stage',str(root.resolve()/'server/src/memorystore.js')],cwd=candidate/'server/src',check=True,timeout=20)
        for smoke in (['notes-smoke.mjs'] if notes else [])+['recent-smoke.mjs','menu-smoke.mjs','delta-smoke.mjs']:
            copy(stage/smoke,candidate/folder/smoke)
            subprocess.run(['node',smoke],cwd=candidate/folder,check=True,timeout=20)
            (candidate/folder/smoke).unlink()
        if 'errors' in manifest:
            copy(stage/'errors-smoke.mjs',candidate/'server/src/errors-smoke.mjs')
            subprocess.run(['node','errors-smoke.mjs'],cwd=candidate/'server/src',check=True,timeout=20)
    elif menu:
        check('delta' in manifest and 'menu' not in manifest,'Expected installed delta patch')
        for n in names:copy(root/n,candidate/n)
        copy(stage/'menu.mjs',candidate/folder/'menu.mjs')
        subprocess.run(['node',str(stage.resolve()/'menu-stage.mjs'),'--menu-stage'],cwd=candidate/'server/src',check=True,timeout=20)
        for smoke in ['menu-smoke.mjs','delta-smoke.mjs']:
            copy(stage/smoke,candidate/folder/smoke)
            subprocess.run(['node',smoke],cwd=candidate/folder,check=True,timeout=20)
            (candidate/folder/smoke).unlink()
        if 'errors' in manifest:
            copy(stage/'errors-smoke.mjs',candidate/'server/src/errors-smoke.mjs')
            subprocess.run(['node','errors-smoke.mjs'],cwd=candidate/'server/src',check=True,timeout=20)
    elif budget:
        check('continuity' in manifest and (delta or 'budget' not in manifest),'Expected installed continuity patch')
        copy(root/folder,candidate/folder)
        if 'budget' not in manifest:
            copy(stage/'budget.mjs',candidate/folder/'budget.mjs')
            subprocess.run(['node',str(stage.resolve()/'budget-stage.mjs'),'--budget-stage'],cwd=candidate/folder,check=True,timeout=20)
            copy(stage/'budget-smoke.mjs',candidate/folder/'budget-smoke.mjs')
            subprocess.run(['node','budget-smoke.mjs'],cwd=candidate/folder,check=True,timeout=20)
            (candidate/folder/'budget-smoke.mjs').unlink()
        if delta:
            copy(stage/'delta.mjs',candidate/folder/'delta.mjs')
            subprocess.run(['node',str(stage.resolve()/'delta-stage.mjs'),'--delta-stage'],cwd=candidate/folder,check=True,timeout=20)
            copy(stage/'delta-smoke.mjs',candidate/folder/'delta-smoke.mjs')
            subprocess.run(['node','delta-smoke.mjs'],cwd=candidate/folder,check=True,timeout=20)
            (candidate/folder/'delta-smoke.mjs').unlink()
        if 'errors' in manifest:
            copy(stage/'errors-smoke.mjs',candidate/'server/src/errors-smoke.mjs')
            subprocess.run(['node','errors-smoke.mjs'],cwd=candidate/'server/src',check=True,timeout=20)
    elif continuity:
        check('placement' in manifest and 'continuity' not in manifest,'Expected installed placement patch')
        check(digest(root/folder/'window.mjs')=='4777c5372da61bacca53057c6856841cbe1a4a72d5a8116862260f98c9a41dc1','Unknown window version')
        copy(root/folder,candidate/folder)
        copy(stage/'continuity.mjs',candidate/folder/'continuity.mjs')
        subprocess.run(['node',str(stage.resolve()/'continuity-stage.mjs'),'--continuity-stage',str(root.resolve()/'server/src/sessions.js')],cwd=candidate/folder,check=True,timeout=20)
        copy(stage/'placement.test.mjs',candidate/folder/'placement.test.mjs')
        subprocess.run(['node','--test','placement.test.mjs'],cwd=candidate/folder,check=True,timeout=20,stdout=subprocess.DEVNULL)
        (candidate/folder/'placement.test.mjs').unlink()
        if 'errors' in manifest:
            copy(stage/'errors-smoke.mjs',candidate/'server/src/errors-smoke.mjs')
            subprocess.run(['node','errors-smoke.mjs'],cwd=candidate/'server/src',check=True,timeout=20)
    elif placement:
        check('memory' in manifest and 'placement' not in manifest,'Expected current memory version')
        check(digest(root/folder/'window.mjs')=='8dc5115f4d276ab99b1f9973c29518d8ba7f42e6b3df5e54738ea06e7a85b9b3','Unexpected installed window.mjs')
        copy(root/folder,candidate/folder)
        copy(stage/'window.mjs',candidate/folder/'window.mjs')
        copy(stage/'placement.test.mjs',candidate/folder/'placement.test.mjs')
        subprocess.run(['node','--test','placement.test.mjs'],cwd=candidate/folder,check=True,timeout=20,stdout=subprocess.DEVNULL)
        (candidate/folder/'placement.test.mjs').unlink()
        if 'errors' in manifest:
            copy(stage/'errors-smoke.mjs',candidate/'server/src/errors-smoke.mjs')
            subprocess.run(['node','errors-smoke.mjs'],cwd=candidate/'server/src',check=True,timeout=20)
    elif errors:
        check('window' in manifest and 'errors' not in manifest,'Expected active U window version without diagnostics')
        for n in names:copy(root/n,candidate/n)
        copy(stage/'failure.mjs',candidate/folder/'failure.mjs')
        copy(stage/'errors-smoke.mjs',candidate/'server/src/errors-smoke.mjs')
        subprocess.run(['node',str(stage.resolve()/'errors-stage.mjs'),'--stage'],cwd=candidate/'server/src',check=True)
        subprocess.run(['node','errors-smoke.mjs'],cwd=candidate/'server/src',check=True,timeout=20)
    else:
        source=root
        if upgrading:
            check('window' in manifest and key not in manifest,'Expected installed first window version')
            if memory:
                check('window-fix' in manifest and digest(root/folder/'window.mjs')=='b7cf96eb0488e0f15261d563a2c6f172660656bddf86cceef6469866acbf8624','Expected installed 854d507 window fix')
            else:check(digest(root/folder/'window.mjs')=='e0e8c8fdb0f1e5f41e1fc22cd19fb5e22c36d09569032bd47665e00950580775','Unexpected window module')
            source=backup/'before-window'
            for n in names:check(digest(source/n)==manifest['window'][n],'Base backup mismatch')
        else:
            check('window' not in manifest and 'rotation' in manifest,'Expected installed --refresh version')
        check(digest(source/folder/'sessions.mjs')=='4a8fd84bae982e8293d44a0ea6ad5e70c94e0841a24e84fd431b9eaf7122a8b6','Unknown session adapter')
        for n in names:copy(source/n,candidate/n)
        copy(stage/'window.mjs',candidate/folder/'window.mjs')
        subprocess.run(['node',str(stage.resolve()/'window-stage.mjs'),'--stage'],cwd=candidate/'server/src',check=True)
    for n in names[1:]:
        with (candidate/n).open('rb') as f:subprocess.run(['node','--input-type=module','--check'],stdin=f,check=True)
    subprocess.run(['node','--input-type=module','-e',"import './sessions.mjs'"],cwd=candidate/folder,check=True)
    check(tracked()==before,'Concurrent U update')
    if mode in ('--window-check','--window-fix-check','--memory-check','--errors-check','--placement-check','--continuity-check','--budget-check','--delta-check','--menu-check','--recent-check','--notes-check'):
        print('PASS window staging only, no live changes',flush=True)
        return
    if not undo:
        for n in names:
            if not (previous/n).exists():copy(root/n,previous/n)
            check(digest(previous/n)==before[n],'Window backup mismatch')
        manifest[key]={n:before[n] for n in names}
    for n in names:
        copy(root/n,stage/'prior'/n)
        manifest['new'][n]=digest(candidate/n)
    tmp=backup/'manifest.tmp'
    saved={**manifest,'new':dict(manifest['new'])}
    if notes and undo:saved['new'].pop(writer)
    tmp.write_text(json.dumps(saved))
    check(tracked()==before,'Concurrent change')
    done=[]
    try:
        for n in names:
            swap(root,n,candidate/n)
            done.append(n)
        check(tracked()==manifest['new'],'Window verification failed')
        tmp.replace(path)
    except BaseException:
        for n in reversed(done):swap(root,n,stage/'prior'/n)
        raise
    print('PASS window modules',flush=True)

def main():
    import pwd
    check(os.getuid()==pwd.getpwnam('uranus-ai').pw_uid,'Run with deploy.sh')
    root=Path('/opt/uranus-ai/app')
    base=root.parent if os.access(root.parent,os.W_OK) else root
    backup=base/'.u-codex-v2-backup'
    mode=sys.argv[1]
    with (base/'.u-codex-v2.lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        if mode in ('--notes','--notes-check','--undo-notes','--recent','--recent-check','--undo-recent','--menu','--menu-check','--undo-menu','--delta','--delta-check','--undo-delta','--budget','--budget-check','--undo-budget','--continuity','--continuity-check','--undo-continuity','--placement','--placement-check','--undo-placement','--errors','--errors-check','--undo-errors','--memory','--memory-check','--undo-memory','--window','--window-check','--undo-window','--window-fix','--window-fix-check','--undo-window-fix'):
            return window_update(root,backup,Path.cwd(),mode)
        if mode in ('--refresh','--undo-refresh','--diagnose','--undo-diagnose'):
            check('window' not in json.loads((backup/'manifest').read_text()),'Use --undo-window first')
        if mode in ('--refresh','--undo-refresh'):
            return refresh(root,backup,Path.cwd(),mode=='--undo-refresh')
        if mode in ('--diagnose','--undo-diagnose'):
            return diagnostic(root,backup,Path.cwd(),mode=='--undo-diagnose')
        if mode=='--rollback':
            check((backup/'active').is_file(),'No active V2 backup')
            if 'notes' in json.loads((backup/'manifest').read_text()):
                window_update(root,backup,Path.cwd(),'--undo-notes')
            return restore(root,backup)
        check(mode in ('--check','--apply'),'Unknown mode')
        old=snapshot(root)
        check(old[FILES[0]] is None and all(old[n] for n in FILES[1:]),'V2 present or required U files unavailable')
        overlay=build(root,Path.cwd())
        if mode=='--check':return
        if backup.exists():
            check(not (backup/'active').exists(),'Active V2 backup already present')
            backup.rename(backup.with_name(backup.name+'-'+os.urandom(6).hex()))
        apply(root,overlay,backup,old)
if __name__=='__main__':main()
