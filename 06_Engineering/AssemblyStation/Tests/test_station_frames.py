"""Exercise capture wake-up, freshness and session isolation without physical devices."""
import sys,base64,threading,time,json,urllib.request as url
from pathlib import Path
from bench_360 import frames
import station as s
from vision import Monitor

def run():
    data=list(frames())
    srv=s.ThreadingHTTPServer(('127.0.0.1',0),s.Handler);s.PORT=srv.server_port
    threading.Thread(target=srv.serve_forever,daemon=True).start()
    threading.Thread(target=s.detect_loop,daemon=True).start()
    def emit(seq,kit='19507D',session='desktop'):
        with s.changed:
            s.latest=data[seq]
            s.state.update(seq=seq,last=time.time(),kit=kit,running=True,session=session)
            s.changed.notify_all()
    def sample(after):
        request=url.Request('http://127.0.0.1:%d/api/sample'%s.PORT,headers={'X-After-Frame':str(after)})
        with url.build_opener(url.ProxyHandler({})).open(request,timeout=4) as f:return json.load(f)
    def next_frame(after,target):
        with s.changed:
            assert s.changed.wait_for(lambda:(s.state.get('vision') or {}).get('seq',0)>=target,12)
        for _ in range(2):
            d=sample(after)
            if d.get('jpeg'):
                seq=d['vision']['seq']
                assert seq==target and base64.b64decode(d['jpeg'])==data[seq],(seq,target)
                return d
        raise AssertionError(s.state.get('vision'))
    # Warm up the hand model before measuring packet freshness. A cold
    # import can exceed a frame's TTL. Real capture continues meanwhile.
    emit(0)
    with s.changed:
        assert s.changed.wait_for(lambda:s.state.get('vision') is not None,30)
        s.state['vision']=None
    emit(1)
    a=next_frame(0,1)
    assert a['vision']['pinView'][0]=='m3'
    assert sample(1)['jpeg']==''
    t=threading.Timer(.03,emit,args=[2]);t.start()
    b=next_frame(1,2)
    assert b['vision']['shellView'][0]=='joined'
    with s.changed:
        s.state.update(vision=None,running=False)
        s.paired=None
    emit(1,'plane','aircraft')
    p=next_frame(0,1)
    assert p['session']=='aircraft' and 'planeReady' in p['vision'] and 'pinView' not in p['vision']
    with s.changed:
        s.state.update(vision=None,running=False)
        s.paired=None
    srv.shutdown();srv.server_close()
    print('New-frame wake-up, stale-frame rejection, paired data and independent kits OK')
if __name__=='__main__':run()