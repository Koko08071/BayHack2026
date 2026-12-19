"""Validate an observed disassembly tree, then reverse only supported actions."""
import argparse
import json
import math
from pathlib import Path


def restore(data):
    if not data["source"].strip() or not data["root"].strip() or not data["events"]:
        raise ValueError("缺少来源、主体或拆解动作")
    active = {data["root"]}
    seen = active.copy()
    end = 0
    for event in data["events"]:
        a,b = event["time"]
        parent,children = event["parent"], event["children"]
        if not math.isfinite(b) or not end <= a < b or b > data["duration"]:
            raise ValueError("动作时间越界或乱序")
        if parent not in active or not isinstance(children,list) or len(children)<2 or len(set(children))!=len(children) or seen.intersection(children) or not all(x.strip() for x in children):
            raise ValueError("物料重复、缺失或组件依赖断裂")
        if not event["observed"].strip():
            raise ValueError("缺少可见证据")
        active.remove(parent)
        active.update(children)
        seen.update(children)
        end=b
    steps=[]
    for event in reversed(data["events"]):
        item=dict(step=len(steps)+1,inputs=event["children"],output=event["parent"],
                  evidence=event["time"],observed=event["observed"])
        if event.get("verified") is not True or not all(event.get(k,"").strip() for k in ("action","check")):
            item["blocked"]=event.get("reason") or "补拍接口或复核装配方法"
            steps.append(item)
            break
        steps.append(dict(item,action=event["action"],check=event["check"]))
    return dict(source=data["source"],parts=sorted(active),steps=steps,completePlan="blocked" not in steps[-1])


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("events", type=Path)
    print(json.dumps(restore(json.loads(parser.parse_args().events.read_bytes())),ensure_ascii=False,indent=2))
