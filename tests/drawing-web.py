"""Real web animation and saved demo job. Run from repo root, with TEST_URL."""
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),args=['--no-sandbox'])
    for width,height in [(320,568),(390,844)]:
        page=browser.new_page(viewport=dict(width=width,height=height))
        page.set_default_timeout(10000)
        page.add_init_script("""if (!localStorage.getItem('kkeujeok.demo.1'))
          localStorage.setItem('kkeujeok.demo.1',JSON.stringify({film:1,pending:Date.now()+60000,entries:[]}))""")
        page.goto(os.environ["TEST_URL"])
        girl=page.get_by_test_id('drawing-girl')
        girl.wait_for()
        page.wait_for_function("""()=>document.querySelector('[data-testid=drawing-girl] img')?.naturalWidth===1024""")
        page.evaluate("""()=>{
          const box=document.querySelector('[data-testid=drawing-girl]');
          const img=box.querySelector('img');
          window.states=()=>{const b=box.getBoundingClientRect(),i=img.getBoundingClientRect();
            return [Math.round((b.left-i.left)/b.width),Math.round((b.top-i.top)/b.height)].join(',')};
          window.framesSeen=new Set();
          window.sample=setInterval(()=>framesSeen.add(states()),25);
        }""")
        page.wait_for_function("framesSeen.size===4")
        assert sorted(page.evaluate("Array.from(framesSeen)"))==['0,0','0,1','1,0','1,1']
        assert page.get_by_text("완성되면 자동으로 보여드려요.").bounding_box()['y']<height-20
        page.screenshot(path=f'drawing-{width}.png')
        page.emulate_media(reduced_motion='reduce')
        page.wait_for_timeout(400)
        page.evaluate('framesSeen.clear()')
        page.wait_for_timeout(850)
        assert page.evaluate('Array.from(framesSeen)')==['0,0']
        page.emulate_media(reduced_motion='no-preference')
        page.wait_for_function('framesSeen.size===4')
        page.evaluate("""()=>{Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});
                           document.dispatchEvent(new Event('visibilitychange'))}""")
        page.wait_for_timeout(350)
        page.evaluate('framesSeen.clear()')
        page.wait_for_timeout(850)
        assert page.evaluate('Array.from(framesSeen)')==['0,0']
        page.evaluate("""()=>{delete document.visibilityState;document.dispatchEvent(new Event('visibilitychange'))}""")
        page.wait_for_function('framesSeen.size===4')
        page.evaluate("""()=>{clearInterval(sample);const key='kkeujeok.demo.1';
          localStorage.setItem(key,JSON.stringify({...JSON.parse(localStorage[key]),pending:Date.now()-1}))}""")
        page.reload()
        page.get_by_text('그림 완성',exact=True).wait_for()
        assert not girl.count()
        print(width,'4 poses, reduced motion, simulated visibility change and recovery PASS')
        page.close()
