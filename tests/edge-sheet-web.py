import os
from playwright.sync_api import sync_playwright
from pathlib import Path
from PIL import Image
from tempfile import TemporaryDirectory

with sync_playwright() as p:
    for width in [320,390]:
        browser=p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH","/usr/bin/chromium"),headless=True,args=["--no-sandbox","--disable-dev-shm-usage","--single-process","--no-zygote"])
        page=browser.new_page(viewport={"width":width,"height":844},accept_downloads=True)
        errors=[]
        page.on("pageerror",lambda e:errors.append(str(e)))
        page.goto(os.environ.get("TEST_URL","http://127.0.0.1:3172"))
        page.get_by_text("샘플로 체험하기",exact=True).click()
        page.get_by_text("그림으로 바꾸기 · 필름 1장",exact=True).click()
        page.get_by_text("그림 완성",exact=True).wait_for(timeout=15000)
        page.get_by_label("한 줄 메모",exact=True).fill("오늘도 같이 산책해서 좋았다.")
        page.get_by_text("줄노트",exact=True).click()
        page.get_by_role("button",name="맑음",exact=True).click()
        page.context.set_offline(True)
        for style in ["줄노트","원고지"]:
            page.get_by_text(style,exact=True).click()
            with page.expect_download(timeout=10000) as download:
                page.get_by_role("button",name="저장",exact=True).click()
            with TemporaryDirectory() as temp:
                path=Path(temp)/"diary.png"
                download.value.save_as(path)
                with Image.open(path) as im:
                    assert im.format=="PNG" and im.width==1080 and im.height>1200
                    assert len(im.getcolors(10_000_000))>10
            assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
        page.context.set_offline(False)
        page.get_by_role("button",name="그림일기",exact=True).click()
        page.reload()
        page.get_by_role("button",name="나의 그림일기").click()
        page.get_by_text("오늘도 같이 산책해서 좋았다.",exact=True).click()
        assert page.get_by_label("한 줄 메모",exact=True).input_value()=="오늘도 같이 산책해서 좋았다."
        assert page.get_by_text("☀ 맑음",exact=True).is_visible(), page.get_by_role("button",name="맑음",exact=True).evaluate("e=>e.outerHTML")
        unexpected=[e for e in errors if not ("importScripts" in e and "cdn.jsdelivr.net/npm/jsqr" in e)]
        assert not unexpected,unexpected
        if errors: print("Existing camera QR CDN blocked in test environment; diary flow unaffected.")
        page.close()
        print(f"{width}px: lined/grid PNG export, saved entry and preferences OK")
        browser.close()
