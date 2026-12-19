"""Read the current kit and optional Matter state without issuing commands."""
import argparse
import json
import re
import struct
from pathlib import Path
from urllib.request import build_opener, ProxyHandler, HTTPRedirectHandler


def find_app(directory=None):
    if directory:
        return Path(directory)
    for start in (Path.cwd(), Path(__file__).resolve().parent):
        for parent in (start, *start.parents):
            for path in (parent, parent / "Matter-Integration/App", parent / "App"):
                if (path / "Source/queue.go").is_file():
                    return path
    raise ValueError("请用 --app 指定服务器 App 目录")


def glb(path):
    with path.open("rb") as fp:
        magic, version, length, n, kind = struct.unpack("<4sIII4s", fp.read(20))
        if (magic, version, kind) != (b"glTF", 2, b"JSON") or length != path.stat().st_size or n > length - 20:
            raise ValueError("GLB 头或长度异常")
        doc = json.loads(fp.read(n))
    return {"nodes": [node.get("name", "") for node in doc.get("nodes", [])],
            "clips": [a.get("name", "") for a in doc.get("animations", [])], "extras": doc.get("extras", {})}


def kit(app):
    model = glb(app / "Workbench/Assembly.glb")
    src = (app / "Source/queue.go").read_text(encoding="utf-8")
    states = json.loads((app / "Source/steps.json").read_bytes())
    viewer = (app / "Workbench/viewer.html").read_text(encoding="utf-8")
    pairs = re.findall(r'\{"(\w+)",\s*"(\w+)"\}', src.split("var queueRecipes =")[1].split("var assembledNames")[0])
    plan = re.findall(r"^\s*\[\[([\d,]+)\],\[([\d,]+)\],\d+,'([^']+)','([^']+)','[^']+','([^']+)'\]", viewer, re.M)
    nodes = model["nodes"]
    checks = model["extras"]["checks"]
    if len(nodes) != 9 or len(checks) != 7 or len(plan) != 8 or len(pairs) != 8 or not model["clips"]:
        raise ValueError("资源与 19507D 的动作数量不一致，需重新核对")
    kinds = ["shell","wheel","dial","shell","base","keys","cap","axle","axle"]
    stock = {(i,): k for i, k in enumerate(kinds)}
    actions = []
    for i, (a, b, left, right, how) in enumerate(plan, 1):
        groups = [tuple(map(int, group.split(","))) for group in (a, b)]
        if tuple(stock.pop(group, None) for group in groups) != pairs[i-1]:
            raise ValueError(f"动作 {i} 的节点与服务器物料不匹配")
        result = f"m{i}"
        stock[groups[0]+groups[1]] = result
        state = states[f"{i}-ready"]["state"]
        section = (1,2,2,3,4,5,6,7)[i-1]
        if state["step"] != i or state["modelId"] != "19507D":
            raise ValueError("型号或步骤不符")
        check = "腰部仅一根橙轴，另一个腰孔和两端孔仍空。" if i == 2 else checks[section-1]
        actions.append(dict(step=i, section=section, animation=state["animationId"], inputs=pairs[i-1],
                            parts=[left,right], output=result, action=how, check=check))
    if len(stock) != 1 or sorted(next(iter(stock))) != list(range(9)):
        raise ValueError("物料未闭合")
    return dict(model="19507D", nodes=nodes, steps=actions)


def aircraft(app):
    model = glb(app/"Source/Plane.glb")
    config = json.loads((app/"Source/plane.json").read_bytes())
    if config != model["extras"] or len(config["steps"]) != 15 or len(model["nodes"]) != 15:
        raise ValueError("飞机模型与动作表不对应")
    actions=[]
    for i,row in enumerate(config["steps"],1):
        key=row["kind"]
        actions.append(dict(step=i, inputs=([f"a{i-1}"] if i>1 else [])+[key], output=f"a{i}",
                            animation=f"plane-{i:02d}", title=row["title"], action=row["action"],
                            part=config["parts"][key][:2], page=i+1))
    return dict(model="plane",nodes=model["nodes"],steps=actions)


def current(plan, data):
    state = data["state"]
    q = state.get("queue") or {}
    i = data["step"]
    phase = q.get("Phase")
    if state.get("modelId", plan["model"]) != plan["model"] or state.get("step",i) != i:
        raise ValueError("快照不对应当前模型或步骤")
    revision = state["revision"]
    panel = data.get("panel", {})
    ack = [c.get("Revision") == revision for c in data.get("clients", [])]
    result = dict(step=i, phase=phase, revision=revision, status=data["status"],
                  camera=data.get("vision",{}).get("Health"), feedback=q.get("Message"),
                  displayAck=ack, lightAck=bool(panel.get("Active") and panel.get("Confirmed")
                  and data.get("target") and panel.get("Groups") == data["target"]))
    if phase == "load":
        result.update(box=q["Next"], remaining=5-sum(p["Box"]==q["Next"] for p in q["Items"]))
    if (phase in ("pick","join") and data["status"] not in ("waiting","incorrect")
            and state.get("showAssembly") and 1 <= i <= len(plan['steps'])):
        step = plan["steps"][i-1]
        if state.get("animationId") != step["animation"]:
            raise ValueError("动画与步骤不一致")
        result["guide"] = step
        result["carry"] = q.get("Carry")
        result["inputs"] = [next(p for p in q["Items"] if p["Kind"] == k) for k in step["inputs"]]
    return result


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--app")
    ap.add_argument("--kit",choices=["plane","19507D"])
    mode = ap.add_mutually_exclusive_group()
    mode.add_argument("--model", type=Path)
    mode.add_argument("--live", type=int)
    mode.add_argument("--snapshot", type=Path)
    args = ap.parse_args()
    if args.model:
        result = glb(args.model)
    else:
        app=find_app(args.app)
        data=None
        if args.live is not None:
            class LocalOnly(HTTPRedirectHandler):
                def redirect_request(self, *args, **kwargs):
                    return None
            opener = build_opener(ProxyHandler({}), LocalOnly())
            with opener.open(f"http://127.0.0.1:{args.live}/state", timeout=5) as response:
                data=json.load(response)
        elif args.snapshot:
            data=json.loads(args.snapshot.read_bytes())
        name=args.kit or (data["state"].get("modelId") if data else None) or "19507D"
        if name not in ("plane","19507D"):
            raise ValueError("未知型号，请核对原始资料")
        result=aircraft(app) if name=="plane" else kit(app)
        if data:
            result=current(result,data)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
