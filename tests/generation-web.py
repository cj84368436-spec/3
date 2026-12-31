"""Run only against the isolated build from mock-export.sh. No external requests."""
import os,base64
from pathlib import Path
from playwright.sync_api import sync_playwright

url=os.environ['MOCK_URL']
assert url.startswith('http://127.0.0.1:')
job='01234567-0123-4123-8123-0123456789ab'
key='kkeujeok.live.play-test.tester'
png='data:image/png;base64,'+base64.b64encode(Path('assets/walk.png').read_bytes()).decode()
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),args=['--no-sandbox'])
    def start(context):
        page=context.new_page()
        page.set_default_timeout(14000)
        page.on('pageerror',lambda e:print('page error:',e))
        page.add_init_script('window.fixturePNG="'+png+'"')
        page.clock.install()
        page.goto(url)
        return page
    def text(label):return page.get_by_text(label,exact=True)
    for scenario in ('restart','lost-local','failed','offline','stale','missing','expired'):
        context=browser.new_context(viewport=dict(width=320,height=568))
        context.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url) else r.abort())
        page=start(context)
        text('필름 1장').wait_for()
        with page.expect_file_chooser() as f:text('앨범').click()
        f.value.set_files('assets/walk.png')
        text('그림으로 바꾸기 · 필름 1장').click()
        text('동의하고 필름 1장 사용').click()
        page.get_by_test_id('drawing-girl').wait_for()
        page.wait_for_function('localStorage.state==="running"')
        assert page.evaluate('key=>JSON.parse(localStorage[key]).job',key)==job
        if scenario in ('restart','lost-local'):
            # Discard the rendering process without React cleanup, retaining browser storage.
            with page.expect_event("crash",timeout=8000):
                try:page.goto("chrome://crash",timeout=3000)
                except Exception:pass
            page.close()
            page=context.new_page()
            page.goto(url+'/metadata.json')
            page.evaluate('localStorage.state="done"')
            if scenario=='lost-local':page.evaluate('key=>localStorage.removeItem(key)',key)
            page.close()
            page=start(context)
        elif scenario=='offline':
            page.evaluate('localStorage.state="offline"')
            text('연결과 저장 공간을 확인해 주세요. 자동으로 다시 확인할게요.').wait_for()
            assert page.get_by_test_id('drawing-girl').count()==1
            page.evaluate('localStorage.state="done"')
        elif scenario=='stale':
            page.clock.fast_forward(241000)
            text('촬영 화면으로').wait_for()
            assert not text('변환하지 못해 필름을 돌려드렸어요.').count()
            page.evaluate('localStorage.state="failed"')
        else:
            if scenario=='failed':
                page.evaluate("""()=>{const set=Storage.prototype.setItem;let once=true;
                Storage.prototype.setItem=function(k,v){if(once&&k.startsWith('kkeujeok.live.')){
                  once=false;throw Error('storage full')}return set.call(this,k,v)}}""")
            page.evaluate('state=>localStorage.state=state',scenario)
            if scenario=='failed':text('저장 공간을 확인하고 다시 시도해 주세요.').wait_for()
        if scenario in ('restart','lost-local','offline'):
            text('그림 완성').wait_for()
            page.wait_for_function('localStorage.state==="ack"')
            page.reload()
            text('그림 완성').wait_for()
            saved=page.evaluate('key=>JSON.parse(localStorage[key])',key)
            assert len(saved['entries'])==1 and saved['ack']==job
        else:
            notice={'missing':'접수된 작업이 없어요. 잔액과 연결을 확인해 주세요.',
                    'expired':'7일 보관 기간이 지나 서버 그림을 받을 수 없어요.'}
            text(notice.get(scenario,'변환하지 못해 필름을 돌려드렸어요.')).wait_for()
            text('카메라 켜기').wait_for()
            if scenario in ('failed','stale'):text('필름 1장').wait_for()
            assert not page.evaluate('key=>JSON.parse(localStorage[key]).job',key)
        assert not page.get_by_test_id('drawing-girl').count()
        assert page.evaluate('localStorage.submitCount')=='1'
        print(scenario,'PASS',flush=True)
        context.close()
