"""Isolated review UI on local Vite. No provider or real purchase."""
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    page=b.new_page(viewport={'width':320,'height':600})
    page.set_default_timeout(5000)
    page.route('**/*',lambda r:r.continue_() if r.request.url.startswith('http://127.0.0.1:5173/') else r.abort())
    page.route('**/bridge.ts*',lambda r:r.fulfill(content_type='application/javascript',body="""
      let receipt;
      export async function refundReview(body){
        if(body){
          if(body.reason!=='partial'||body.lot!=='test')throw Error();
          receipt='TEST-1'; return {status:'review'};
        }
        return {orders:[{id:'test',units:10,used:2,reserved:0,remaining:8,recovered:0,
          credited:'2026-08-01',status:receipt?'review':null,receipt}]}
      }"""))
    page.route('http://127.0.0.1:5173/',lambda r:r.fulfill(content_type='text/html',body="""
    <meta charset="utf-8"><script type=module>
    const {Refunds}=await import('/Refunds.tsx')
    const {createRoot}=(await import('/node_modules/.vite/deps/react-dom_client.js')).default
    const {default:React}=await import('/node_modules/.vite/deps/react.js')
    createRoot(document.body).render(React.createElement(Refunds,{connected:true}))
    </script><body></body>"""))
    page.on('pageerror',lambda e:print(e))
    page.goto('http://127.0.0.1:5173/')
    page.get_by_text('잔여 8장').wait_for()
    page.get_by_text('환불 검토 신청',exact=True).click()
    assert page.get_by_label('환불 사유').input_value()=='partial'
    page.get_by_text('검토 신청 접수',exact=True).click()
    page.get_by_text('검토 접수 · TEST-1').wait_for()
    assert page.get_by_text('환불 검토 신청',exact=True).count()==0
    print('Mock partial request and receipt PASS')
    b.close()
