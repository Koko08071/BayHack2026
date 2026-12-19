"""Train the small side-seam classifier from labelled samples and synthetic controls.

Run from App. --features reuses only the saved numeric descriptors. To add
examples, pass --closed and --open with individual cropped housing filenames.
The optional capture bank contains only the red channel inside a housing mask.
"""
import argparse,base64,json,subprocess
from pathlib import Path
import cv2 as cv
import numpy as np

raw_shape=(272,320)
path=Path('Tests/seam-features.npz')
rng=np.random.default_rng(19507)

def centered(red,width=215):
 y,x=np.nonzero(red)
 assert len(x)
 u,v=x.min(),y.min()
 crop=red[v:y.max()+1,u:x.max()+1]
 k=width/max(crop.shape)
 return cv.warpAffine(crop,np.array([[k,0,160-k*crop.shape[1]/2],[0,k,136-k*crop.shape[0]/2]]),(320,272))

def pink(im):
 b,g,r=cv.split(im.astype(np.int16))
 mask=((r>65)&(r-g>42)&(b-g>13)&(r>b-15)).astype('uint8')
 cs=cv.findContours(mask,cv.RETR_EXTERNAL,cv.CHAIN_APPROX_SIMPLE)[0]
 assert cs
 blob=np.zeros_like(mask)
 cv.drawContours(blob,[max(cs,key=cv.contourArea)],0,1,-1)
 return (r*mask*blob).astype(np.uint8)

def training_view(red):
 h,w=raw_shape
 m=cv.getRotationMatrix2D((w/2,h/2),rng.uniform(-180,180),rng.uniform(.78,1.085))
 m[0,1]+=rng.uniform(-.07,.07)
 m[:,2]+=rng.uniform(-4,4,2)-np.array([(m[0,1]-(-m[1,0]))*h/2,0])
 a=cv.warpAffine(red,m,(w,h))
 a=np.where(a>0,a*rng.uniform(.78,1.22)+rng.normal(0,rng.uniform(.3,3.2),a.shape),0)
 return cv.GaussianBlur(np.uint8(np.clip(a,0,255)),(5,5),rng.uniform(.32,1.1))

yy,xx=np.indices(raw_shape,dtype=np.float32)
def synthetic(kind):
 length=rng.uniform(168,237)
 angle=rng.uniform(-np.pi,np.pi)
 c,s=np.cos(angle),np.sin(angle)
 u,v=(xx-160)*c+(yy-136)*s,(yy-136)*c-(xx-160)*s
 width=length/rng.uniform(2.18,2.92)
 mask=(np.abs(u)<length/2)&(np.abs(v)<width*(.5-.05*np.cos(u/length*6)))
 z=v-rng.uniform(-.105,.105)*width-u*rng.uniform(-.034,.034)
 a=rng.uniform(126,197)+rng.uniform(-.16,.16)*u+rng.uniform(-.35,.35)*v
 for i in range(3):
  radius=rng.uniform(2,8)
  a+=rng.uniform(10,68)*np.exp(-((u-rng.uniform(-80,80))**2+(v-rng.uniform(-23,23))**2)/radius**2)
 if kind=='closed':
  a-=rng.uniform(15,53)*np.exp(-.5*(z/rng.uniform(.85,2.3))**2)
 elif kind=='partial':
  a-=rng.uniform(15,50)*np.exp(-.5*(z/1.7)**2)*(u<rng.uniform(-14,18))
 elif kind=='gap':
  # A split or a wide shadow between separated halves.
  a-=rng.uniform(65,145)*(np.abs(z)<rng.uniform(.056,.105)*width)*(np.abs(u)<.425*length)
 elif kind=='ridge':
  a+=rng.uniform(12,45)*(z>0)
 elif kind=='rim':
  a-=rng.uniform(20,44)*np.exp(-.5*((v-width*.32)/2)**2)
 a+=rng.normal(0,rng.uniform(1,4),a.shape)
 return np.uint8(np.clip(a*mask,0,255))

def describe(rows):
 proc=subprocess.Popen(['node','Tests/seam.cjs'],stdin=subprocess.PIPE,stdout=subprocess.PIPE)
 packets=[]
 for i,a in enumerate(rows):
  small=cv.resize(a,(120,102),interpolation=cv.INTER_LINEAR if i%2 else cv.INTER_AREA)
  packets.append(base64.b64encode(a.tobytes()+small.tobytes()))
 out,_=proc.communicate(b'\n'.join(packets)+b'\n')
 if proc.returncode: raise RuntimeError('feature extraction failed')
 records=[json.loads(x) for x in out.splitlines()]
 assert len(records)==len(rows)
 return records

def dataset(args):
 from datetime import datetime
 examples=[]
 def put(split,label,source,img):
  examples.append((split,label,source,img))
 if args.captures:
  bank=np.load(args.captures)
  for key in bank:
   time=int(datetime.fromtimestamp(int(key.split('-')[1])/1000).strftime('%H%M%S'))
   if 203426<=time<=203437 or 203441<=time<=203510:
    a=centered(bank[key],max(np.ptp(np.nonzero(bank[key]),axis=1))+1)
    split='train' if time<203433 or 203441<=time<203459 else 'check'
    put(split,1,'capture',a)
    if split=='train':
     for _ in range(5):put(split,1,'augmented',training_view(a))
   elif time in (203423,203424):
    put('check',1,'other-angle',centered(bank[key],218))
 for label,files in [(1,args.closed),(0,args.open)]:
  for f in files:
   red=centered(pink(cv.imdecode(np.fromfile(f,np.uint8),cv.IMREAD_COLOR)))
   for _ in range(10):put('train',label,'photo',training_view(red))
 for kind,n in [('closed',155),('plain',75),('partial',70),('gap',80),('rim',65),('ridge',70)]:
  for i in range(n):put('train' if i%4 else 'check',int(kind=='closed'),kind,synthetic(kind))
 # Additional hard negatives are generated separately so the evaluation split stays fixed.
 for kind,n in [('gap',120),('partial',90),('ridge',200),('plain',80),('closed',85)]:
  for i in range(n):put('train',int(kind=='closed'),kind,synthetic(kind))
 records=describe([a for _,_,_,a in examples])
 x=np.array([f if f else [0]*11 for f,_ in records])
 np.savez_compressed(path,x=x,valid=np.array([f is not None for f,_ in records]),
  y=[r[1] for r in examples],source=[r[2] for r in examples],train=[r[0]=='train' for r in examples])

def fit():
 data=np.load(path)
 x,y,valid,train,src=[data[k] for k in ('x','y','valid','train','source')]
 use=train&valid
 mean=x[use].mean(0)
 scale=x[use].std(0).clip(.01)
 z=np.column_stack(((x[use]-mean)/scale,np.ones(use.sum())))
 # L2-regularised logistic regression. Keep the input descriptors interpretable.
 w=np.zeros(z.shape[1])
 reg=np.eye(len(w))*.7
 reg[-1,-1]=0
 for _ in range(25):
  prob=1/(1+np.exp(-(z@w).clip(-40,40)))
  w-=np.linalg.solve(z.T@((prob*(1-prob))[:,None]*z)+reg,z.T@(prob-y[use])+reg@w)
 weights=w[:-1]/scale
 bias=w[-1]-mean@weights
 threshold=float(np.log(4))  # Minimum 4:1 model odds, followed by a multi-frame check.
 model=dict(weights=weights.round(7).tolist(),bias=round(float(bias),7),threshold=threshold)
 Path('Source/seam-model.json').write_text(json.dumps(model)+'\n',encoding='utf8')
 scores=x@weights+bias
 pred=valid&(x[:,2]>=.25)&(scores>=threshold)
 stats={'training':int(use.sum()),'trainBySource':{str(k):int((use&(src==k)).sum()) for k in sorted(set(src[use]))},'validation':{}}
 for k in sorted(set(src)):
  rows=(src==k)&~train
  if not rows.any():continue
  stats['validation'][str(k)]=dict(total=int(rows.sum()),closed=int(pred[rows].sum()),expected=int(y[rows].sum()))
 print(json.dumps(stats,indent=2))
 Path('Tests/seam-report.json').write_text(json.dumps(stats,indent=2)+'\n',encoding='utf8')
if __name__=='__main__':
 parser=argparse.ArgumentParser()
 parser.add_argument('--captures')
 parser.add_argument('--features',action='store_true')
 parser.add_argument('--closed',nargs='*',default=[])
 parser.add_argument('--open',nargs='*',default=[])
 args=parser.parse_args()
 if not args.features:dataset(args)
 fit()
