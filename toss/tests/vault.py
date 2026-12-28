"""Run from toss with Python Playwright and Chromium, after compiling vault.ts to build/vault.js."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM', '/usr/bin/chromium'))
    page = browser.new_page()
    page.route('http://localhost/**', lambda r: r.fulfill(
        body=Path('build/vault.js').read_text(), content_type='text/javascript'
    ) if r.request.url.endswith('/vault.js') else r.fulfill(body='<html></html>',content_type='text/html'))
    page.goto('http://localhost/')
    page.evaluate("""async () => {
      const {openVault} = await import('/vault.js');
      const check = b => {if (!b) throw Error("check failed")};
      const rejects = async f => {try {await f()} catch {return} throw Error("expected rejection")};
      const open = s => openVault(s, d => typeof d.memo === 'string');
      localStorage.setItem('A',JSON.stringify({memo:'비밀'}));
      const a = await open('A'), stale = await open('A');
      check(a.initial.memo==='비밀' && !localStorage.getItem('A'));
      check(!(await open('B')).initial);
      await a.write({memo:'새 기록'});
      await rejects(()=>stale.write({memo:'old'}));
      check((await open('A')).initial.memo==='새 기록');
      localStorage.setItem('bad','{}');
      await rejects(()=>open('bad'));
      check(localStorage.getItem('bad')==='{}');
      const db=await new Promise(ok=>{const req=indexedDB.open('doodlet-vault'); req.onsuccess=()=>ok(req.result)});
      await new Promise((ok,no)=>{
        const tx=db.transaction('diaries','readwrite'), t=tx.objectStore('diaries'), r=t.get('A');
        tx.oncomplete=ok; tx.onabort=no;
        r.onsuccess=()=>{
          check(!r.result.key.extractable);
          t.put(r.result,'B');
        };
      });
      await rejects(()=>open('B'));
      await a.erase();
      check(!(await open('A')).initial);
      await rejects(()=>stale.write({memo:'revive'}));
      const first = await open('test'), second = await open('test');
      await second.write({memo:'latest'});
      await first.erase();
      await rejects(()=>first.write({memo:'closed'}));
      await rejects(()=>second.write({memo:'stale'}));
      const fresh = await open('test');
      check(!fresh.initial);
      await fresh.write({memo:'new account'});
      await second.erase();
      check((await open('test')).initial.memo==='new account');
      const interrupted = await open('retry');
      await interrupted.write({memo:'remove'});
      localStorage.setItem('retry.cleanup','original');
      check(!(await open('retry')).initial && !localStorage.getItem('retry.cleanup'));
      for(let i=0;i<10;i++){
        const a=await open('race'), b=await open('race');
        await Promise.all([a.erase(), b.write({memo:'in flight'}).catch(()=>{})]);
        check(!(await open('race')).initial);
      }
    }""")
    browser.close()
    print('vault OK')
