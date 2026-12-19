"""Render only the verified prefix of a researched procedure."""
import argparse
import json
from pathlib import Path
from urllib.parse import urlsplit


def render(data):
    model, version = data["model"].strip(), data["version"].strip()
    if not model or not version or not data["steps"]:
        raise ValueError("缺少目标型号、版本或步骤")
    lines = [f"# {model} · {version}", ""]
    for n,s in enumerate(data["steps"],1):
        if s.get("blocked"):
            lines.append(f"**第 {n} 步待核实**　{s['blocked']}")
            break
        ref = data["sources"].get(s.get("source"))
        if not ref or ref.get("verified") is not True or (ref["model"],ref["version"]) != (model,version):
            raise ValueError(f"第 {n} 步缺少同版本来源")
        url = urlsplit(ref["url"])
        if url.scheme not in ("https","http") or not url.hostname or url.username or url.password or any(c in ref["url"] for c in "<> \r\n"):
            raise ValueError("资料链接无效")
        if not all(s.get(k,"").strip() for k in ("locator","action","check")) or not ref["title"].strip():
            raise ValueError(f"第 {n} 步证据不全")
        lines.extend([f"## {n}. {s['action']}", "", f"检查　{s['check']}", "",
                      f"[{ref['title']}](<{ref['url']}>) · {s['locator']}", ""])
    return "\n".join(lines)


if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("evidence",type=Path)
    print(render(json.loads(p.parse_args().evidence.read_bytes())))
