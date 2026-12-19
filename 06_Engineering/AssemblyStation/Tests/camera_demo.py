"""Test the shipped camera adapter, including MediaPipe, with generated pixels only."""
import asyncio,os,sys,socket,subprocess as sp,tempfile,shutil,time
from pathlib import Path
from playwright.async_api import async_playwright
root=Path(__file__).resolve().parents[1]
async def run(addr):
 async with async_playwright() as pw:
  browser=await pw.chromium.launch(executable_path=os.environ.get('BROWSER_BIN'),args=['--enable-unsafe-swiftshader','--use-angle=swiftshader'])
  try:
   pc=await browser.new_page(viewport={'width':951,'height':593})
   errors=[]
   pc.on('pageerror',lambda e:errors.append(str(e)))
   await pc.goto(addr)
   assert await pc.locator('#workbench').is_visible()
   await pc.locator('#rightSide #stage canvas').wait_for()
   await pc.locator('#cameraStart').click()
   await pc.wait_for_function("window.currentSnapshot?.step===2", timeout=45000)
   assert await pc.locator('#rightSide #tray img').first.get_attribute('alt')=='摇杆组件'
   assert await pc.locator('#rightSide #stage').get_attribute('data-step')=='2'
   assert await pc.evaluate("document.documentElement.scrollWidth<=innerWidth+1 && document.documentElement.scrollHeight<=innerHeight+1")
   await pc.screenshot(path=str(root.parent/'demo-951.png'))
   await pc.locator('#cameraEnd').click()
   await pc.wait_for_function("window.currentSnapshot?.vision.Mode===''",timeout=15000)
   await pc.locator('#rightSide #stage header button').click()
   await pc.wait_for_function("!!document.fullscreenElement")
   await pc.keyboard.press('Escape')
   await pc.evaluate("document.fullscreenElement?document.exitFullscreen():Promise.resolve()")
   assert not errors,errors
   print('Demo to server auto-advance, shutdown, projection, compact layout passed')
  finally:await browser.close()
if __name__=='__main__':
 with tempfile.TemporaryDirectory() as tmp:
  folder=Path(tmp)
  for name in ['station.py','vision.py','hand_landmarker.task','capture.py']:
   shutil.copyfile(root/'Camera/live'/name,folder/name)
  with socket.socket() as sock:
   sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
  env=dict(os.environ,MOCK_PANEL='1',MAIX_PORT=str(port),MAIX_SOURCE='demo',MAIX_SAVE_FRAMES='0')
  cam=sp.Popen([sys.executable,'-B',str(folder/'station.py'),'--quiet'],env=env)
  app=sp.Popen([str(root/'mockpc.exe'),'-test.run=TestBrowser'],env=env,stdout=sp.PIPE)
  try:
   app.stdout.readline()
   addr=app.stdout.readline().decode().split()[-1]
   assert addr=='http://127.0.0.1:8001/'
   asyncio.run(run(addr))
  finally:
   app.terminate();app.wait();cam.terminate();cam.wait()
