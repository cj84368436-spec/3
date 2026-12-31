"""Run against tests/mock-export.sh with the real shop and a mock signed-in session."""
import os
from playwright.sync_api import sync_playwright

url=os.environ["MOCK_URL"]
assert url.startswith("http://127.0.0.1:")
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),args=["--no-sandbox"])
    for width in (320,390):
        page=browser.new_page(viewport={"width":width,"height":568 if width==320 else 844})
        page.route("**/*",lambda r:r.continue_() if r.request.url.startswith(url) else r.abort())
        page.set_default_timeout(12000)
        page.goto(url)
        page.get_by_text("필름 1장",exact=True).click()
        for label in ("필름 10장 · 예정가 1,900원","필름 25장 · 예정가 3,900원"):
            button=page.get_by_role("button",name=label,exact=True)
            button.wait_for()
            assert button.is_disabled()
            box=button.bounding_box()
            assert box["x"]>=0 and box["x"]+box["width"]<=width
        assert not page.get_by_text("필름 12장").count()
        assert not page.get_by_text("필름 30장").count()
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        if os.environ.get("CAPTURE_DIR"):
            page.screenshot(path=os.path.join(os.environ["CAPTURE_DIR"],f"film-{width}.png"))
        page.close()
        print(width,"PASS")
    browser.close()
