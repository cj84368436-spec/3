"""Run with npm run dev on loopback. Only the official SDK 3 mock is allowed."""
from playwright.sync_api import sync_playwright
import hashlib, os, pathlib, struct
out=pathlib.Path(os.environ.get("CAPTURE_DIR","/tmp"))
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),args=['--no-sandbox'])
 page=b.new_page(viewport={'width':390,'height':844})
 page.set_default_timeout(7500)
 errors=[]
 page.on('pageerror',lambda x:errors.append(str(x)))
 page.route('**/*',lambda r:r.continue_() if r.request.url.startswith('http://127.0.0.1:5173/') else r.abort())
 page.goto('http://127.0.0.1:5173/')
 def visible(s):page.get_by_text(s,exact=True).first.wait_for()
 def click(s):page.get_by_role('button',name=s,exact=True).click()
 def snap(s):page.screenshot(path=str(out/('toss-'+s+'.png')))
 visible('필름 1장')
 page.wait_for_function('document.querySelector(".pill:enabled")!==null')
 page.evaluate('document.fonts.ready')
 snap('home')
 click('설정')
 visible('이용약관')
 click('환불 규정')
 assert '3영업일' in page.locator('.rules').inner_text()
 snap('policy')
 click('환불 신청')
 assert '환불받기' in page.locator('.rules').inner_text()
 assert 'reportaproblem.apple.com' in page.locator('.rules').inner_text()
 snap('refund')
 click('필름과 로그인 확인')
 assert page.locator('.checkout').is_visible()
 page.get_by_text('결제 전 환불 규정 보기').click()
 assert '미성년자' in page.locator('.checkout').inner_text()
 click('홈')
 print('terms + withdrawal + market instructions + pre-purchase disclosure PASS',flush=True)
 for s in ['촬영','앨범']:
  click(s);visible('사진 확인');assert page.locator('.photo').evaluate('i=>i.naturalWidth>0')
  click('다시 고르기')
 print('camera + album PASS',flush=True)
 click('필름 1장');click('토스로 로그인')
 visible('필름 10장 · 1,903원')
 snap('shop')
 # Use SDK outcomes directly so the panel's language and rendering don't affect checkout.
 page.evaluate("""async()=>{const {aitState}=await import('/tests/mock.ts');
 window.mock=aitState;aitState.setSurfaceMode('auto')}""")
 for n,price,result,expected in [(10,'1,903','Cancel',1),(10,'1,903','Success',11),(25,'3,905','Success',36)]:
  page.evaluate("value=>window.mock.patch('iap',{nextResult:value})",'USER_CANCELED' if result=='Cancel' else 'success')
  click(f'필름 {n}장 · {price}원')
  visible(f'필름 {expected}장')
  if result=='Cancel': visible('모의 결제를 취소했거나 완료하지 못했어요.')
 print('login + IAP PASS',flush=True)
 click('홈');click('샘플로 체험하기')
 girl=page.locator('.girl')
 girl.wait_for()
 frames=set()
 for _ in range(10):
  frames.add(girl.evaluate('e=>getComputedStyle(e).backgroundPosition'))
  page.wait_for_timeout(100)
 assert len(frames)==4,frames
 snap('girl')
 page.reload()
 visible('일기 저장')
 snap('detail')
 page.get_by_label('일기',exact=True).fill('산책한 날')
 click('홈');click('계속 쓰기');assert page.locator('textarea').input_value()=='산책한 날'
 def chip(group,name):
  return page.get_by_role('group',name=group).get_by_role('button',name=name,exact=True)
 rain=chip('날씨','비')
 rain.click()
 assert rain.get_attribute('aria-pressed')=='true' and '비' in page.locator('.sheet h2').inner_text()
 rain.click()
 assert rain.get_attribute('aria-pressed')=='false' and '비' not in page.locator('.sheet h2').inner_text()
 chip('날씨','맑음').click()
 memo=page.get_by_label('일기',exact=True)
 sentence='오늘은 비가 왔다 흠 이거 칸을 넘어가네'
 memo.fill(sentence)
 for paper,tag in [('원고지','grid'),('줄노트','lined'),('그림만','plain')]:
  chip('종이',paper).click()
  assert chip('종이',paper).get_attribute('aria-pressed')=='true'
  assert page.locator('.paper').text_content()==sentence
  assert page.locator('.paper').evaluate('el=>el.scrollWidth<=el.clientWidth')
  if tag=='grid':
   cells=page.locator('.manuscript span')
   assert cells.all_text_contents()==list(sentence)+['']*(30-len(sentence))
   assert cells.evaluate_all("""cs=>cs.every((c,i)=>{
    const box=c.getBoundingClientRect(), grid=c.parentElement.getBoundingClientRect()
    return box.right<=grid.right+0.1 && box.bottom<=grid.bottom+0.1 &&
      Math.abs(box.top-cs[Math.floor(i/10)*10].getBoundingClientRect().top)<0.1
   })""")
  elif tag=='lined':
   assert page.locator('.paper').evaluate('el=>getComputedStyle(el).lineHeight')=='32px'
  page.evaluate('window.scrollTo(0,0)')
  snap(tag)
  with page.expect_download(timeout=12000) as image:
   click('이미지 저장')
  image.value.save_as(str(out/f'toss-{tag}-export.png'))
  if tag=='grid':
   page.evaluate("""() => {
    navigator.canShare = () => true
    navigator.share = async ({files}) => {
     const bytes = await files[0].arrayBuffer()
     window.shared = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)))
    }
   }""")
   click('이미지 공유')
   page.wait_for_function('!!window.shared')
   assert bytes(page.evaluate('window.shared'))==hashlib.sha256(image.value.path().read_bytes()).digest()
   page.evaluate('() => {delete navigator.share; delete navigator.canShare}')
 chip('종이','원고지').click()
 memo.fill('가\n🌧'+'나'*28)
 assert cells.count()==40 and cells.all_text_contents()[:3]==['가',' ','🌧']
 page.set_viewport_size({'width':320,'height':568})
 memo.fill('한'*300)
 assert cells.count()==300 and page.locator('.manuscript').evaluate('el=>el.scrollWidth<=el.clientWidth')
 page.set_viewport_size({'width':390,'height':844})
 memo.fill('')
 assert cells.count()==30
 memo.fill('산책한 날')
 chip('종이','줄노트').click()
 print('paper + weather + export PASS',flush=True)
 click('일기 저장');click('홈');visible('필름 35장');page.reload();visible('필름 35장')
 click('그림일기');click('달력 보기');click('이전 달')
 assert page.locator('.grid img').count()==0
 click('다음 달');snap('calendar')
 page.locator('.grid img').click()
 assert page.locator('textarea').input_value()=='산책한 날'
 page.locator('textarea').fill('강아지와 산책한 날')
 click('일기 저장')
 page.locator('.grid img').click()
 assert page.locator('textarea').input_value()=='강아지와 산책한 날'
 print('animation + reload + calendar + edit PASS',flush=True)
 with page.expect_download(timeout=12000) as d:
  click('이미지 저장')
 png=d.value.path().read_bytes()
 assert png[:8]==b'\x89PNG\r\n\x1a\n' and struct.unpack('>I',png[16:20])[0]>=600
 (out/'toss-export.png').write_bytes(png)
 print('PNG PASS',len(png),flush=True)
 click('이미지 공유');visible('이 기기에서는 이미지를 저장한 뒤 앨범에서 공유해 주세요.')
 click('삭제');click('취소');click('삭제');click('일기 삭제')
 # The diary opens only after the asynchronous encrypted write commits.
 visible('목록 보기');click('목록 보기');visible('아직 그림일기가 없어요.')
 page.reload();click('그림일기');visible('아직 그림일기가 없어요.')
 page.set_viewport_size({'width':320,'height':568})
 click('홈');visible('필름 35장')
 assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
 snap('small')
 page.evaluate('''async()=>{const {aitState}=await import('/tests/mock.ts')
 window.mock=aitState;aitState.patch('permissions',{camera:'denied'})}''')
 click('촬영')
 page.get_by_role('alert').wait_for()
 click('앨범');visible('사진 확인')
 page.evaluate("mock.trigger('backEvent')")
 visible('필름 35장')
 click('그림일기')
 page.evaluate("mock.trigger('homeEvent')")
 visible('필름 35장')
 page.route('http://127.0.0.1:5173/', lambda r:r.fulfill(content_type="text/html",body='''<!DOCTYPE html><meta charset="utf-8"><div id="root"></div><script type="module">
 import {aitState} from "/tests/mock.ts"
 aitState.patch("auth",{anonymousKeyHash:"other-toss-test"})
 await import("/main.tsx")
 </script>'''))
 page.reload()
 page.wait_for_function('document.querySelector(".pill:enabled")!==null')
 visible('필름 1장')
 print('denied camera + navigation + account switch PASS')
 assert not errors,errors
 print('share fallback + delete + 320px PASS')
 b.close()
