"""Run an isolated Matter instance. Drive its full 15 actions with synthetic overhead scenes."""
import asyncio,base64,json,os,subprocess,threading,time
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from playwright.async_api import async_playwright
from plane_views import board,stamp,loose,detect,cv
from plane_vision import PLAN
root=Path(__file__).resolve().parents[1]
sample={}
def present(parts=(),stage=0):
    global sample
    im=board()
    if stage:
        stamp(im,stage,116,108,17)
        for k in parts:loose(im,k,211,69)
    else:
        for i,k in enumerate(parts):loose(im,k,15+i%3*90,20+i//3*95)
    ready,rows=detect(im)
    scene=cv.copyMakeBorder(im,72,72,176,176,cv.BORDER_CONSTANT,value=(40,40,40))
    jpg=base64.b64encode(cv.imencode(".jpg",cv.resize(scene,(1280,720)))[1]).decode()
    print("present",stage,parts,[r[0] for r in rows],flush=True)
    sample={"running":True,"source":"uvc","session":"plane-test","jpeg":jpg,"vision":{"ready":True,"plane":rows,"planeReady":ready,"hands":0,"inventory":[],"held":[],"views":[],"boxes":[]}}
class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def do_GET(self):
        frame=sample
        if self.path=="/api/state":
            data=dict(running=True,source="uvc",session="plane-test",token="test")
        else:
            data=dict(frame,vision=dict(frame["vision"],seq=time.monotonic_ns()//1000000))
        self.send_response(200);self.end_headers();self.wfile.write(json.dumps(data).encode())
    def do_POST(self):
        self.send_response(200);self.end_headers();self.wfile.write(b"{}")
async def run(url):
    async with async_playwright() as pw:
        browser=await pw.chromium.launch(executable_path=os.environ.get("BROWSER_BIN"),args=["--enable-unsafe-swiftshader","--use-angle=swiftshader","--disable-background-timer-throttling","--disable-renderer-backgrounding"])
        pc=await browser.new_page(viewport={"width":1200,"height":740})
        phone=await browser.new_page(viewport={"width":680,"height":360})
        errors=[]
        def fail(e):
            errors.append(str(e))
            if len(errors)<4:print("pageerror",e,flush=True)
        for p in (pc,phone):
            p.on("pageerror",fail)
            p.set_default_timeout(80000)
        async def state():return await (await pc.request.get(url+"state")).json()
        async def wait(fn):
            until=time.monotonic()+56
            while time.monotonic()<until:
                d=await state()
                if fn(d,d["state"].get("queue",{})):return d
                await asyncio.sleep(.16)
            await pc.screenshot(path=str(root.parent/"plane-failed.png"))
            raise AssertionError((d["step"],d["state"].get("queue"),d["vision"].get("Health"),errors[:3]))
        async def switch(k):
            result=await pc.request.post(url+"api/model",headers={"Origin":url.rstrip("/"),"X-Matter":"1"},data={"modelId":k})
            assert result.ok,await result.text()
        await pc.goto(url,wait_until="domcontentloaded")
        print("PC ready",flush=True)
        await pc.locator("#rightSide canvas").first.wait_for(state="attached")
        await phone.goto(url+"display/19507D?relay=1&clean=1&holo=y")
        print("phone ready",flush=True)
        await switch("plane")
        await phone.wait_for_url("**/display/plane*")
        await pc.locator("#planeView canvas").wait_for(state="attached")
        print("both switched",flush=True)
        await pc.bring_to_front()
        await pc.locator("#cameraStart").click()
        await wait(lambda d,q:q.get("Phase")=="load" and not q.get("Release"))
        assert await phone.locator("#planeView canvas").is_hidden()
        present(["white23","wing","corner","tail","slope","tile"])
        await wait(lambda d,q:q.get("OverLimit")==6 and all(rgb==[255,0,0] for rgb in d["target"].values()))
        for n,batch in enumerate([["white23","wing","corner","slope","curve"],["white23","wing","corner","slope","curve"],["white23","tail","jumper","tile"],["curve"]]):
            present(batch)
            await wait(lambda d,q:q.get("Release") and d["status"]=="ready")
            present()
            await wait(lambda d,q:not q.get("Release"))
            if n==1:await pc.screenshot(path=str(root.parent/"plane-bins.png"))
        for i,row in enumerate(PLAN["steps"],1):
            await wait(lambda d,q:d["step"]==i and q["Phase"]=="pick")
            if i==3:
                await switch("19507D")
                await wait(lambda d,q:d["state"].get("modelId")=="19507D")
                await phone.wait_for_url("**/display/19507D*")
                await switch("plane")
                await phone.wait_for_url("**/display/plane*")
                await wait(lambda d,q:d["step"]==3 and q.get("Phase")=="pick")
            if i==4:
                present(["tile"],i-1)
                await wait(lambda d,q:d["status"]=="incorrect")
            present([row["kind"]],i-1)
            await wait(lambda d,q:q.get("Phase")=="join" or i==1 and d["step"]==2)
            if i in (6,12,15):
                await pc.screenshot(path=str(root.parent/f"plane-step-{i}.png"))
            present(stage=i)
            result=await wait(lambda d,q:d["step"]==i+1)
            assert len(result["state"]["queue"]["Items"])==16-i
            print("OK step",i,flush=True)
        await wait(lambda d,q:q["Phase"]=="done" and any(c["Revision"]==d["state"]["revision"] for c in d["clients"]))
        await phone.screenshot(path=str(root.parent/"plane-phone.png"))
        await pc.screenshot(path=str(root.parent/"plane-final.png"))
        assert not errors,errors[:2]
        await browser.close()
        print("PLANE E2E OK",flush=True)

if __name__=="__main__":
    present()
    http=ThreadingHTTPServer(("127.0.0.1",0),Handler)
    threading.Thread(target=http.serve_forever,daemon=True).start()
    app=subprocess.Popen([root/"mockpc.exe","-test.run=TestBrowser"],env=dict(os.environ,MOCK_PANEL="1",MAIX_PORT=str(http.server_port)),stdout=subprocess.PIPE)
    try:
        app.stdout.readline()
        url=app.stdout.readline().decode().split()[-1]
        asyncio.run(run(url))
    finally:app.terminate();app.wait();http.shutdown()
