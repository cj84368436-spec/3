"""Check EXIF orientation in the web album preview with synthetic non-personal images."""
from io import BytesIO
import os
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    page = browser.new_page(viewport={'width':320,'height':568})
    page.set_default_timeout(8000)
    page.goto(os.environ.get('TEST_URL','http://127.0.0.1:3172'))
    for orientation, expected in [(1,'left'),(3,'right'),(6,'top'),(8,'bottom')]:
        source=Image.new('RGB',(2400,1200),'blue')
        ImageDraw.Draw(source).rectangle((0,0,1199,1199),fill='red')
        exif=Image.Exif()
        exif[274]=orientation
        stream=BytesIO()
        source.save(stream,'JPEG',exif=exif)
        with page.expect_file_chooser() as fc:
            page.get_by_text('앨범',exact=True).click()
        fc.value.set_files({'name':'exif.jpg','mimeType':'image/jpeg','buffer':stream.getvalue()})
        page.get_by_text('사진 확인',exact=True).wait_for()
        page.wait_for_function("Array.from(document.images).some(i=>i.naturalWidth>1000)")
        im=Image.open(BytesIO(page.screenshot())).convert('RGB')
        pixels=[(x,y) for y in range(im.height) for x in range(im.width)
                if im.getpixel((x,y))[0]>200 and im.getpixel((x,y))[2]<50]
        assert pixels
        xs,ys=zip(*pixels)
        x0,y0,x1,y1=min(xs),min(ys),max(xs),max(ys)
        dx=x1-x0
        dy=y1-y0
        assert abs(dx-dy)<4
        fx,fy={'left':(1,0),'right':(-1,0),'top':(0,1),'bottom':(0,-1)}[expected]
        assert im.getpixel(((x0+x1)//2+fx*dx,(y0+y1)//2+fy*dy))[2]>200
        print(orientation,expected,dx,dy)
        page.get_by_text('취소 · 다시 찍기',exact=True).click()
    browser.close()
