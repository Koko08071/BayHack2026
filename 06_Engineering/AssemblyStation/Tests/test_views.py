import unittest,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'Camera/live'))
import numpy as np, cv2 as cv
from views import classify, features
class TestViews(unittest.TestCase):
 def test_module_rotations(self):
  for deg in (0,39,77,127,169):
   im=np.zeros((100,100),np.uint8);cv.circle(im,(50,50),35,2,-1)
   cv.fillConvexPoly(im,cv.boxPoints(((50,50),(49,13),deg)).astype(np.int32),3)
   self.assertEqual(classify(im)[0],'wheel')
 def test_blank(self):
  self.assertEqual(classify(np.zeros((70,70),np.uint8))[0],'')

