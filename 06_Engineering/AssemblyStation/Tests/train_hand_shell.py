"""Train the two oblique shell views with rotations, scale and illumination changes."""
import sys
from pathlib import Path
import cv2 as cv
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'Camera/live'))
import hand_shell as model

root=Path(sys.argv[1]) if len(sys.argv)>1 else Path(__file__).resolve().parent/"wood-samples"
def load(name):
    return cv.imdecode(np.fromfile(next(root.glob('*'+name.split('-')[0]+'*.png')),np.uint8),1)
photos=[load('954d1b3f-6809-4047-acea-8904e1ac1e74')[85:351,43:374],
        load('23d0166b-373b-4876-b840-aaa731c9b9b8')[94:345,59:315]]
scene=load('a77e0aea-0a22-451b-9aea-6efa3649881b')
negatives=[load("b39fb614-a7b9-4a43-b377-fc3702b0d1b4")[95:419,37:386],
           load("e6a27db6-342c-4e3f-8d72-e15efccefc62")[176:352,153:562],scene[466:725,314:753],scene[123:612,760:1064],
           load('e73132ba-c052-44f7-966a-06d8506d8dc1')[287:605,209:631],
           load('0dcceffb-ce9a-47a4-927a-6f04689d71c2')[300:945,200:810]]
# These three images all have TWO exposed pins. Ignore the old UI label.
if list(root.glob('*03de21dd*.png')):
    photos.append(load('03de21dd')[:325,30:550])
    negatives.extend([load('f5850e72')[50:332,43:482],load('486a746b')[103:418,107:526],
                      load('836797c9')[67:381,80:496]])
def transform(img,angle,brightness):
    h,w=img.shape[:2]
    t=cv.getRotationMatrix2D((w/2,h/2),angle,162/max(w,h))
    t[:,2]+=[128-w/2,128-h/2]
    return cv.warpAffine(cv.convertScaleAbs(img,alpha=brightness),t,(256,256),borderValue=(180,181,187))

def train(images):
    rows=[]
    for im in images:
        wood=images is photos and len(photos)>2 and im is photos[2]
        for angle in range(0,360,3 if wood else 10):
            for brightness in ([.8,1.,1.13] if wood else [.78,1.14]):
                x,_=model.describe(transform(im,angle,brightness))
                if x is not None:rows.append(x)
    return np.stack(rows)
pos,neg=train(photos),train(negatives)
model.bank=pos,neg
print(len(pos),len(neg))
for group in [photos,negatives]:
    for im in group:
        scores=[(model.match(transform(im,a,.94)) or [None])[0]=="joined" for a in range(5,360,10)]
        print('same-image rotations',sum(scores),len(scores), 'original',model.match(im))
        assert ((model.match(transform(im,0,1)) or [None])[0]=="joined") == (group is photos)
        if any(im is a for a in negatives[:2]):assert model.match(transform(im,0,1))[0]=="single"

np.savez_compressed(model.CACHE,positive=pos,negative=neg)
