import sys, unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "Camera" / "live"))
import station

class Link(unittest.TestCase):
    def setUp(self):
        from unittest.mock import patch
        import os
        env = patch.dict(os.environ, MAIX_USB_PRIMARY="192.0.2.31", MAIX_USB_SECONDARY="192.0.2.32")
        env.start()
        self.addCleanup(env.stop)

    def test_usb_phone_uses_dedicated_capture(self):
        from unittest.mock import patch
        with patch.dict(station.state, source="droidcam-usb"):
            args,_=station.camera(None)
        self.assertTrue(args[-1].endswith("phone_usb.py"))

    def test_droidcam_only_named_video(self):
        from unittest.mock import patch
        with patch.dict(station.state, source="droidcam"):
            args, _ = station.camera(None)
        self.assertEqual(args[args.index("-i")+1],"video=DroidCam Video")
        self.assertIn("-an",args)
        self.assertIn("mjpeg",args)
        self.assertIn("1280:720",args[args.index("-vf")+1])

    def test_prefer_ncm(self):
        args = ["ssh.exe", "-o", "HostKeyAlias=192.0.2.32", "root@192.0.2.31", "remote"]
        self.assertEqual(station.usb_route(args, lambda ip: "ok"), args)

    def test_rndis_fallback_with_same_identity(self):
        args = ["ssh.exe", "-o", "HostKeyAlias=192.0.2.32", "root@192.0.2.31", "remote"]
        got = station.usb_route(args, lambda ip: "banner" if ip.endswith(".31") else "ok")
        self.assertEqual(got, args[:3] + ["root@192.0.2.32", "remote"])

    def test_distinguish_timeout_from_no_network(self):
        for result, message in [("banner", "SSH 握手超时"), ("offline", "USB 网络")]:
            with self.assertRaisesRegex(RuntimeError, message):
                station.usb_route(["ssh.exe","root@192.0.2.31","remote"],lambda ip: result)

    def test_other_host_never_redirected(self):
        args = ["ssh.exe","root@another","remote"]
        self.assertEqual(station.usb_route(args, lambda ip: self.fail()), args)

if __name__ == "__main__":
    unittest.main()
