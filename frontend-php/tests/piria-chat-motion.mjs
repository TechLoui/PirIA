import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const script = readFileSync(new URL('../public/piria/assets/chat-motion.js', import.meta.url),'utf8');

function viewer(reduced=false) {
  const nodes=[{data:'Olá '},{data:'Piri 👩🏽‍💻!'}];
  const window={matchMedia:()=>Object.assign(new EventTarget(),{matches:reduced})};
  const document=Object.assign(new EventTarget(),{hidden:false,createTreeWalker(){
    let index=0;
    return { nextNode:()=>nodes[index++] };
  }});
  let frame;
  vm.runInNewContext(script, {window,document,Intl,NodeFilter:{SHOW_TEXT:4},performance:{now:()=>0},
    requestAnimationFrame:fn=>{frame=fn;return 1;},cancelAnimationFrame:()=>{frame=null;}});
  return {document,nodes,show:opts=>window.PiriaText({},opts),step:t=>frame(t),waiting:()=>Boolean(frame)};
}
test('stream preserves emphasis nodes and never splits the emoji or combines spans',async()=>{
  const ui=viewer(), result=ui.show({speed:20});
  assert.equal(ui.nodes[0].data,'O');
  ui.step(80);
  assert.equal(ui.nodes[0].data,'Olá ');
  assert.equal(ui.nodes[1].data,'');
  ui.step(200);
  assert.equal(ui.nodes[1].data,'Piri 👩🏽‍💻');
  ui.step(230);
  await result;
  assert.equal(ui.nodes[1].data,'Piri 👩🏽‍💻!');
  assert.equal(ui.waiting(),false);
});
test('skip, reduced motion and backgrounding complete the message without another frame',async()=>{
  for (const action of ['skip','reduced','hidden']) {
    const ui=viewer(action==='reduced'), ctrl=new AbortController();
    const ready=ui.show({signal:ctrl.signal});
    if(action==='skip')ctrl.abort();
    if(action==='hidden')ui.document.dispatchEvent(new Event('visibilitychange'));
    await ready;
    assert.equal(ui.waiting(),false);
    assert.equal(ui.nodes.map(n=>n.data).join(''),'Olá Piri 👩🏽‍💻!');
  }
});
