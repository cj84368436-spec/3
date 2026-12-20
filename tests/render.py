from playwright.sync_api import sync_playwright
import base64
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 data=b.new_page().evaluate(open('tests/art.js').read())
 open('assets/walk.png','wb').write(base64.b64decode(data.split(',')[1]))
