from pathlib import Path
import sys, unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'Camera'/'live'))
import vision
import numpy as np

class ContactTests(unittest.TestCase):
    def test_warm_white_table_is_not_a_hand(self):
        im=np.full((360,640,3),(168,181,201),np.uint8)
        self.assertFalse(vision.contacts(im)(('shell',240,92,65,108)))

    def test_skin_beside_shell(self):
        im=np.full((360,640,3),(108,141,194),np.uint8)
        self.assertTrue(vision.contacts(im)(('shell',240,92,65,108)))

if __name__=='__main__':unittest.main()
