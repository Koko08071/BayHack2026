"""Check the shipped models with generated frames only, without opening devices."""
import sys
import unittest
from pathlib import Path

import cv2 as cv

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "Camera" / "live"))
import capture
import poses
from vision import Monitor


class RuntimeAssetTests(unittest.TestCase):
    def test_main_and_occlusion_models(self):
        self.assertTrue(poses.load().isTrained())
        auxiliary = poses.occlusion_model()
        self.assertIsNotNone(auxiliary)
        self.assertTrue(auxiliary.isTrained())
        self.assertEqual(poses.load().getVarCount(), auxiliary.getVarCount())

    def test_vision_on_synthetic_frames(self):
        monitor = Monitor()
        self.addCleanup(monitor.model.close)
        monitor.reset()
        for second in (0, 2, 4):
            ok, frame = cv.imencode(".jpg", capture.demo(second))
            self.assertTrue(ok)
            report = monitor.observe(frame.tobytes())
            self.assertTrue(report["ready"])
            self.assertIn("zoneParts", report)
            self.assertIn("fittedViews", report)


if __name__ == "__main__":
    unittest.main()
