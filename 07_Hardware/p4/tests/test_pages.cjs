const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
for(const name of ["setup.html","main/index.html"]){
  const html=fs.readFileSync(name,"utf8"),src=html.split("<script>")[1].split("</script>")[0];
  const elements={};
  function el(){return {style:{setProperty(){}},value:"",replaceChildren(...c){this.items=c},lastElementChild:{}}}
  const scope={document:{getElementById(id){return elements[id]??=el()},createElement:el,querySelectorAll(){return []}},
    window:{addEventListener(){}},setInterval(){},TextEncoder,AbortSignal,fetch:()=>new Promise(()=>{})};
  vm.runInNewContext(src,scope);
  const parse=scope.parseInput || scope.parse;
  assert.equal(parse('{cmd: wifi, name:"测试", password:"a,b:9xyz"}').password,"a,b:9xyz");
  assert.throws(()=>parse('{cmd: wifi, name:alert(1), password:"abcdefgh"}'));
  if(scope.handle){
    scope.handle('P4:idle::0');assert.equal(elements.send.disabled,false);
    scope.handle('P4:online:192.0.2.67:1');assert.equal(elements.lan.href,'http://192.0.2.67/');
  }else{
    assert.equal(scope.groupMap({id:[1,3],color:[12,4,56]}),null);
    assert.throws(()=>parse('{id:[1,3],color:[12,4,56]}'));
    assert.equal(parse('{1：[255,0,0], 2:[0,255,0]，3:[0,0,255],4: [9,8,7]}')['4'][2],7);
    const s={ip:'',setup:true,busy:false,saved:false,groups:[[0,0,0],[0,0,0],[0,0,0],[0,0,0]]};
    scope.display(s);assert.equal(elements.send.textContent,'发送配网指令');
    s.ip='192.0.2.20';scope.display(s);assert.equal(elements.next.hidden,false);
    s.setup=false;scope.display(s);assert.equal(elements.send.textContent,'发送颜色');assert.equal(elements.groups.items.length,4);
    assert.deepEqual(Object.keys(JSON.parse(elements.json.value)),['1','2','3','4']);
  }
  console.log('PASS',name);
}
