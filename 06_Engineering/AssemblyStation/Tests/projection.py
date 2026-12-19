"""Exercise the real GLB, mobile WebGL canvas and WS commands on a loopback fixture."""
import asyncio, os, subprocess
from pathlib import Path
import cv2 as cv
import numpy as np
from playwright.async_api import async_playwright

root = Path(__file__).resolve().parents[1]

async def verify(base):
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(executable_path=os.environ.get('BROWSER_BIN'),
            args=['--enable-unsafe-swiftshader','--use-angle=swiftshader'])
        page = await browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
        errors,models=[],[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('response',lambda r:models.append(r) if r.url.endswith('/models/Assembly.glb') else None)
        await page.goto(base+'holo')
        await page.wait_for_selector('main[data-blank]',state='attached')
        await page.wait_for_function("document.querySelector('.stage canvas')?.width>700")
        pixels=cv.imdecode(np.frombuffer(await page.screenshot(),np.uint8),1)
        assert pixels.max()==0,'idle projector not black'
        r=await page.request.post(base+'action?do=1',headers={'X-Matter':'1','Origin':base.rstrip('/')})
        assert r.ok
        await page.wait_for_function("document.querySelector('.stage canvas')?.width>700 && document.querySelector('.sr')?.textContent==='组装摇杆'")
        assert len(models)==1 and await models[0].body()==(root/'Workbench/Assembly.glb').read_bytes()
        print('LAN model response', models[0].status, models[0].headers.get('content-encoding'))
        async def check(axis,width,height):
            canvas=page.locator('.stage canvas')
            await page.wait_for_function("document.querySelector('.stage canvas')?.width > document.querySelector('.stage canvas')?.height")
            rect=await canvas.bounding_box()
            assert abs(rect['width']-width)<2 and abs(rect['height']-height)<2,rect
            assert await page.locator('header').is_hidden() and await page.locator('footer').is_hidden()
            scale=await canvas.evaluate("e=>{let m=new DOMMatrix(getComputedStyle(e).transform);return [m.a,m.d]}")
            assert scale==([1,-1] if axis=='y' else [-1,1]),scale
        await check('y',390,844)
        await page.locator('.stage').tap()
        await check('y',390,844)
        for step,title in [(2,'插第一根轴'),(7,'翻面装四键'),(8,'装入摇杆')]:
            r=await page.request.post(base+'action?do='+str(step),headers={'X-Matter':'1','Origin':base.rstrip('/')})
            assert r.ok
            await page.wait_for_function("title=>document.querySelector('.stage .sr')?.textContent===title",arg=title)
        assert len(models)==1
        r=await page.request.post(base+'action?do=finish',headers={'X-Matter':'1','Origin':base.rstrip('/')})
        assert r.ok
        await page.wait_for_function("document.querySelector('.label h1')?.textContent==='拼搭完成'")
        for width,height in [(390,844),(844,390)]:
            await page.set_viewport_size({'width':width,'height':height})
            await check('y',width,height)
            await page.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())))')
            png=await page.screenshot(path=root.parent/f'holo-{width}.png')
            pixels=cv.imdecode(np.frombuffer(png,np.uint8),1)
            assert pixels.mean(axis=2)[:12].mean()<2 and (pixels.max(axis=2)>80).mean()>.025
        assert not errors, errors
        print('Black background, portrait lock, landscape, reflection, fullscreen and step sync OK')
        await browser.close()

if __name__=='__main__':
    app=subprocess.Popen([root/'mockpc.exe','-test.run=TestBrowser'],env=dict(os.environ,MOCK_PANEL='1'),stdout=subprocess.PIPE)
    try:
        app.stdout.readline()
        asyncio.run(verify(app.stdout.readline().decode().split(' ')[-1].strip()))
    finally:
        app.terminate()
        app.wait()
