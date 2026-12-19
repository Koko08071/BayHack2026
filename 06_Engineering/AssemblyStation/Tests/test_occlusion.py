"""Small deterministic regressions for the camera's auxiliary occlusion pass."""
from pathlib import Path
import sys
import unittest
import cv2 as cv
import numpy as np
root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/'Camera/live'))
import wood,poses

class TestOcclusion(unittest.TestCase):
    def test_models(self):
        self.assertTrue(poses.occlusion_model().isTrained())
        self.assertEqual(poses.occlusion_model().getVarCount(),poses.load().getVarCount())

    def test_empty_table(self):
        source=root/'Tests/wood-samples/b58c0a70.png'
        if source.is_file():
            img=cv.imread(str(source))[8:207,113:641]
        else:
            # The captured desk image stays local. Use reproducible grain for clean clones.
            y,x=np.indices((199,528))
            grain=5*np.sin(y*.43+np.sin(x*.04))+3*np.cos(.07*y+.013*x)
            grain+=np.random.default_rng(19507).normal(0,1.8,y.shape)
            img=np.clip(grain[...,None]+[164,186,207],0,255).astype(np.uint8)
        for gain in (.73,1.,1.15):
            crop=cv.convertScaleAbs(cv.resize(img,(288,216)),alpha=gain)
            cv.ellipse(crop,(160,85),(22,68),15,0,360,(130,161,201),-1)
            fitted=[]
            self.assertFalse(wood.predict(crop,assemblies=fitted,batch=[]))
            self.assertFalse(fitted)

    def test_same_item(self):
        batch=[['cap',448,246,61,72,.91]]
        box=['dial',430,230,98,101,.99]
        wood.reconcile(batch,box)
        self.assertEqual(batch,[box])
        for changed in (['cap',571,246,61,72,.91],['keys',435,229,98,101,.88]):
            batch=[changed.copy()]
            wood.reconcile(batch,box)
            self.assertEqual(batch,[changed])
        weak=[['keys',435,229,98,101,.58]]
        wood.reconcile(weak,box)
        self.assertEqual(weak,[box])

    def test_hidden(self):
        for name in ('m5','m6','m7','m8'):
            self.assertFalse(poses.seated(name,[[0.]*9,[0.]*9],np.zeros((100,80),np.uint8)))
        self.assertIsNone(wood.pin_view(np.full((216,288,3),180,np.uint8)))

if __name__=='__main__':unittest.main()
