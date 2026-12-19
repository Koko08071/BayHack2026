"""Keep a bounded, timestamped record separate from the station ring buffer."""
import argparse
import base64
import http.client
import json
import time
from pathlib import Path


def request(port, action, token=None):
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=4)
    try:
        headers = {"Origin":f"http://127.0.0.1:{port}", "X-Session":token} if token else {}
        conn.request("POST" if token else "GET", "/api/"+action, headers=headers)
        res = conn.getresponse()
        if res.status != 200:
            raise RuntimeError(f"相机服务 {action} 返回 {res.status}")
        return json.loads(res.read(4<<20))
    finally:
        conn.close()


def capture(folder, port, seconds, start=False):
    if not (0 < seconds <= 86400 and 1024 <= port <= 65535):
        raise ValueError("请检查时长或端口")
    state = request(port, "state")
    if state.get("version") != 2 or state.get("source") not in ("droidcam-usb","droidcam","local-maix","uvc"):
        raise ValueError("未确认真实相机，拒绝记录演示数据")
    if not state["running"] and not start:
        raise ValueError("相机未开，确认开始后可加 --start")
    folder.mkdir(parents=True, exist_ok=False)
    owned, session, count, prev = False, state.get("session"), 0, -1
    summary = dict(source=state["source"], reason="interrupted", frames=0, duration=0)
    try:
        if not state["running"]:
            request(port,"start",state["token"])
            session = request(port,"state")["session"]
            owned = True
        last = origin = time.monotonic()
        with (folder/"frames.jsonl").open("x",encoding="utf-8") as log:
            while time.monotonic()-origin < seconds:
                if (folder/"STOP").exists():
                    summary["reason"] = "stop"
                    break
                frame = request(port,"sample")
                now = time.monotonic()
                if not session or not frame.get("running") or frame.get("source")!=state["source"] or frame.get("session")!=session:
                    raise RuntimeError("相机已停止或来源改变")
                if now-last > (6 if count else 20):
                    raise RuntimeError("无新帧，保留已有记录")
                vision = frame.get("vision") or {}
                seq = vision.get("seq",-1)
                if vision.get("ready") and seq>prev and frame.get("jpeg"):
                    raw = base64.b64decode(frame["jpeg"],validate=True)
                    if not raw.startswith(b"\xff\xd8") or not raw.endswith(b"\xff\xd9"):
                        raise ValueError("JPEG 不完整")
                    if not count:
                        origin=now
                    prev,last = seq,now
                    name=f"{count:07d}.jpg"
                    (folder/name).write_bytes(raw)
                    stamp = round(now-origin,3)
                    print(json.dumps(dict(t=stamp, seq=seq, file=name)),file=log,flush=True)
                    count+=1
                    summary.update(frames=count,duration=stamp)
                    if count==2:
                        print("READY",flush=True)
                time.sleep(.10)
            else:
                summary["reason"]="time-limit"
        if count<2:
            summary["reason"]="insufficient"
            raise RuntimeError("有效帧不足")
    finally:
        (folder/"summary.json").write_text(json.dumps(summary,indent=2),encoding="utf-8")
        if owned:
            current=request(port,"state")
            if current.get("running") and current.get("session")==session:
                request(port,"stop",current["token"])
    return summary


if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("directory",type=Path)
    p.add_argument("--seconds",type=float,default=600)
    p.add_argument("--port",type=int,default=18769)
    p.add_argument("--start",action="store_true")
    a=p.parse_args()
    print(capture(a.directory,a.port,a.seconds,a.start))
