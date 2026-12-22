"""Exercise the diary using synthetic local dates, including leap day and year changes."""
import os
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    for width in (320,390):
        t=browser.new_page(viewport={'width':width,'height':568 if width==320 else 844},timezone_id='Asia/Seoul')
        t.set_default_timeout(8000)
        t.clock.set_fixed_time('2024-02-12T10:00:00+09:00')
        t.add_init_script("""localStorage.setItem('kkeujeok.demo.1', JSON.stringify({film:0,pending:0,entries:[
          {id:+new Date(2024,1,29,0,1),memo:'새벽'},
          {id:+new Date(2024,1,29,19),memo:'저녁'},
          {id:+new Date(2024,1,3),memo:'산책'},
          {id:+new Date(2023,11,31),memo:'연말'}
        ]}))""")
        t.goto(os.environ.get('TEST_URL','http://127.0.0.1:3193'))
        def click(name):t.get_by_role('button',name=name,exact=True).click()
        click('나의 그림일기')
        click('달력')
        key='2024년 2월 29일 그림일기'
        t.get_by_role('button',name=key).wait_for()
        assert t.get_by_role('button',name=key).locator('img').count()
        thumb=t.get_by_role("button",name=key).locator("img").first
        assert thumb.evaluate("img=>img.complete && img.naturalWidth>0")
        assert t.get_by_role("button",name=key).bounding_box()["height"] < 112
        assert t.evaluate('document.documentElement.scrollWidth<=innerWidth')
        t.wait_for_timeout(350)
        t.screenshot(path=f'calendar-{width}.png')
        click(key)
        assert t.get_by_role('textbox').input_value()=='저녁'
        click('뒤로')
        click('이전 달')
        click('이전 달')
        click('2023년 12월 31일 그림일기')
        assert t.get_by_role('textbox').input_value()=='연말'
        click('뒤로')
        for _ in range(3):click('다음 달')
        t.get_by_text('2024년 3월',exact=True).wait_for()
        assert not t.get_by_role('button',name=key).count()
        click('오늘의 기록')
        t.get_by_text('새벽',exact=True).wait_for()
        print(width,'calendar PASS')
        t.close()
