from pathlib import Path
import json,re
root=Path(__file__).resolve().parent
src=root.parent/'Source'
original=(src/'console.html').read_text(encoding='utf8')
def read(n):return (root/n).read_text(encoding='utf-8-sig')
def between(s,a,b):return s[s.index(a):s.index(b,s.index(a))]
viewer=read('viewer.html')
style=between(viewer,'<style>','</style>')
stage=between(viewer,'<section id="stage"','<section id="feedback"')
html=style+read('model.css')+'</style><main>'+stage+'</main>'
stagecode=between(read('p3.html'),'const $=','const shadow=').replace('document.getElementById','root.getElementById').replace('2048,2048','1024,1024')
model=stagecode+between(viewer,'const cfg=','const gate=')+between(viewer,'function setPose','function icons()')+between(viewer,'const ease=','function info()')+between(viewer,'function tick(now)',"$('prev').onclick")+between(viewer,"$('reset').onclick=",'const pen=')
model+=between(viewer,'function icons(){',' stock.forEach((ids,i)=>')+' bindModels(thumbnail)\n}\n'
model=model.replace('if(playing&&now-prev','if(!view.clientWidth){prev=now;requestAnimationFrame(tick);return}\n if(playing&&!finished&&!hold&&now-prev')
import base64,gzip
# Keep the network projection and the console on the same geometry and tracks.
glb=(root/'Assembly.glb').read_bytes()
asset=src/'mobile/src/models/controller.bin.gz'
if not asset.exists() or gzip.decompress(asset.read_bytes())!=glb:
    asset.write_bytes(gzip.compress(glb,mtime=0))
model=model.replace('/*MODEL*/',base64.b64encode(glb).decode('ascii'))
script=';(()=>{const root=document.getElementById("rightSide").attachShadow({mode:"open"});root.innerHTML='+json.dumps(html,ensure_ascii=False)+';\n'+model+read('model.js')+'\n})()'
(src/'assembly.js').write_text('/*'+read('LICENSE')+'*/\n'+read('three.min.js')+'\n'+script,encoding='utf8')
page=original.replace('Matter · 现场联调','Matter · 实时组装台').replace('<main>',read('layout.html')+'<main hidden id="original"><button id="backHome">← 返回组装台</button>',1)
page=page.replace("el('payload').textContent=JSON.stringify(d.state,null,2)","el('payload').textContent=JSON.stringify(d.state,null,2)\n window.onSnapshot?.(d)")
page=page.replace('</html>','<script>'+read('subject.js')+'\n'+read('layout.js')+'</script><script defer src="/assembly.js"></script><script defer src="/plane.js"></script></html>')
(src/'dashboard.html').write_text(page,encoding='utf8')
