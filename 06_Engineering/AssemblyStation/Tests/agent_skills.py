"""Offline checks for the server's project skills. Never access live devices."""
import base64
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

app = Path(__file__).resolve().parents[1]
skills = app / ".agents/skills"
for directory in skills.glob("bayhack-*/scripts"):
    sys.path.insert(0,str(directory))
import manual
import guide
import capture
import restore


class SkillTests(unittest.TestCase):
    def test_manual(self):
        data=json.loads((skills/"bayhack-manual-guide/references/sources.json").read_bytes())
        data["steps"].append({"action":"unreachable"})
        result=manual.render(data)
        self.assertNotIn("unreachable",result)
        self.assertIn(data["sources"]["manual"]["url"],result)
        data["version"]="different"
        with self.assertRaises(ValueError):manual.render(data)
        data["version"]="2023"
        del data["steps"][0]["locator"]
        with self.assertRaises(ValueError):manual.render(data)

    def test_model(self):
        plan=guide.kit(app)
        self.assertEqual([s["section"] for s in plan["steps"]],[1,2,2,3,4,5,6,7])
        state={"revision":5,"showAssembly":False,"queue":{"Phase":"load","Next":1,"Items":[{"Box":1}]*4}}
        data={"state":state,"step":1,"status":"ready","clients":[{"Revision":4}]}
        s=guide.current(plan,data)
        self.assertEqual(s["remaining"],1)
        self.assertNotIn("guide",s)
        self.assertFalse(s["displayAck"][0])

    def test_record(self):
        seq=iter([1,1,2,3])
        with tempfile.TemporaryDirectory() as temp:
            folder=Path(temp)/"record"
            def local(port, action, token=None):
                info=dict(source="droidcam-usb",session="sim",running=True,version=2)
                if action=="state":return info
                self.assertEqual(action,"sample")
                n=next(seq)
                if n==3:(folder/"STOP").touch()
                return dict(info,vision={"seq":n,"ready":True},jpeg=base64.b64encode(b"\xff\xd8\xff\xd9"))
            with patch.object(capture,"request",local):
                result=capture.capture(folder,18769,8)
            self.assertEqual(result["reason"],"stop")
            self.assertEqual([json.loads(l)["seq"] for l in (folder/"frames.jsonl").read_text().splitlines()],[1,2,3])
            with patch.object(capture,"request",return_value={"source":"demo","version":2}):
                with self.assertRaises(ValueError):capture.capture(folder,18769,1)

    def test_restore(self):
        data=json.loads((skills/"bayhack-disassembly/references/events.json").read_bytes())
        result=restore.restore(data)
        self.assertEqual(len(result["parts"]),9)
        self.assertEqual(result["steps"][-1]["output"],data["root"])
        self.assertTrue(result["completePlan"])
        data["events"][-2]["verified"]=False
        held=restore.restore(data)
        self.assertFalse(held["completePlan"])
        self.assertEqual(len(held["steps"]),2)
        self.assertNotIn("action",held["steps"][-1])
        data["events"][-1]["children"]=["a","a"]
        with self.assertRaises(ValueError):restore.restore(data)


if __name__=="__main__":
    unittest.main()
