"""Use a play-test web export and intercept all Supabase calls before network."""
import os
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    for width in [320,390]:
        page=browser.new_page(viewport=dict(width=width,height=568))
        page.set_default_timeout(6000)
        calls=[]
        def stub(route):
            r=route.request
            headers={'access-control-allow-origin':'*','access-control-allow-methods':'POST,OPTIONS','access-control-allow-headers':'* ,authorization'}
            if r.method=='OPTIONS':
                route.fulfill(status=204,headers=headers)
                return
            name=r.url.split('/')[-1]
            calls.append(name)
            body=r.post_data_json
            if name=='otp':
                assert body['create_user'] is False
                route.fulfill(json={},headers=headers)
            elif name=='verify':
                route.fulfill(status=200 if body['token']=='123456' else 400,json={'access_token':'mock','user':{'id':'owner'}},headers=headers)
            else:
                assert name=='delete' and body=={'uid':'owner','confirm':'DELETE'}
                assert r.headers['authorization']=='Bearer mock'
                route.fulfill(status=202,json={},headers=headers)
        page.route('https://*.supabase.co/**',stub)
        page.goto(os.getenv('TEST_URL','http://127.0.0.1:3000')+'/delete-account/')
        page.get_by_label('가입 이메일').fill('qa@example.org')
        page.get_by_text('인증번호 받기',exact=True).click()
        code=page.get_by_label('삭제 인증번호')
        code.fill('000000')
        button=page.get_by_role('button',name='계정 삭제 요청')
        assert button.is_disabled()
        page.get_by_role('checkbox').click()
        button.click()
        page.get_by_text('접수 여부를').wait_for()
        code.fill('123456')
        button.click()
        page.get_by_text('삭제 요청을 접수했습니다').wait_for()
        assert calls==['otp','verify','verify','delete']
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert 'mock' not in page.evaluate('JSON.stringify(localStorage)')
        print(width,'PASS deletion, confirmation and incorrect OTP')
        page.close()
