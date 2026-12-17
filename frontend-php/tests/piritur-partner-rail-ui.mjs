import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source = readFileSync(new URL('../public/assets/piritur/partner-rail.js', import.meta.url), 'utf8');
function page({reduced = false, count = 9} = {}) {
  const frames = new Map(), windowEvents = {}, documentEvents = {};
  let now = 0, nextFrame = 0, mutation, visibility;
  const classes = () => {
    const values = new Set();
    return {add:name=>values.add(name), remove:name=>values.delete(name), contains:name=>values.has(name), toggle(name,on){if(on)values.add(name);else values.delete(name);}};
  };
  const style = () => ({values:new Map(), setProperty(name,value){this.values.set(name,value);}});
  const rail = {
    children:[], scrollLeft:0, clientWidth:900, listeners:{}, classList:classes(), style:style(),
    get scrollWidth(){return this.children.length * 277 + 9;},
    get firstElementChild(){return this.children[0];}, get lastElementChild(){return this.children.at(-1);},
    querySelectorAll(){return this.children;},
    append(node){this.children=this.children.filter(item=>item!==node);this.children.push(node);},
    insertBefore(node,before){this.children=this.children.filter(item=>item!==node);this.children.splice(this.children.indexOf(before),0,node);},
    replaceChildren(...nodes){this.children=nodes;},
    contains(node){return node===this||this.children.includes(node);},
    addEventListener(name,fn){this.listeners[name]=fn;},
    scrollTo({left}){this.scrollLeft=left;},
    setPointerCapture(){}, hasPointerCapture(){return false;}, releasePointerCapture(){},
  };
  const makeCard = id => ({id, style:style(), offsetWidth:260, get offsetLeft(){return 13+rail.children.indexOf(this)*277;}});
  rail.children = Array.from({length:count},(_,index)=>makeCard(index));
  const originals = [...rail.children], meter={hidden:true,style:style()}, hint={hidden:true};
  const media={matches:reduced,addEventListener(_name,fn){media.change=fn;}};
  const document={hidden:false,activeElement:null,getElementById:id=>({'discover-results':rail,'partner-rail-hint':hint})[id]||null,querySelector:selector=>selector==='[data-rail-meter]'?meter:null,addEventListener:(name,fn)=>{documentEvents[name]=fn;}};
  class MutationObserver {constructor(fn){mutation=fn;}observe(){}}
  class IntersectionObserver {constructor(fn){visibility=fn;}observe(){}}
  vm.runInNewContext(source,{
    document,window:{IntersectionObserver,addEventListener:(name,fn)=>{windowEvents[name]=fn;}},
    MutationObserver,IntersectionObserver,matchMedia:()=>media,performance:{now:()=>now},
    requestAnimationFrame:fn=>{frames.set(++nextFrame,fn);return nextFrame;},
  });
  const step = () => {now+=16;const pending=[...frames.values()];frames.clear();pending.forEach(fn=>fn(now));};
  return {rail, originals, meter, hint, frames, document,
    step, tick(count=1){for(let i=0;i<count;i++)step();},
    show(){visibility([{isIntersecting:true}]);},
    hover(on){rail.listeners[on?'pointerenter':'pointerleave']({pointerType:'mouse'});},
    focus(on){document.activeElement=on?rail:null;documentEvents[on?'focusin':'focusout']();},
    drag(from,to){rail.listeners.pointerdown({target:{closest:()=>null},pointerType:'mouse',button:0,pointerId:1,clientX:from});windowEvents.pointermove({pointerId:1,clientX:to,preventDefault(){}});windowEvents.pointerup({pointerId:1});},
    key(key,target=rail){const event={key,target,preventDefault(){this.prevented=true;}};rail.listeners.keydown(event);return event;},
    replace(count){rail.children=Array.from({length:count},(_,index)=>makeCard('new-'+index));mutation();},
  };
}

test('the belt loops its actual cards without cloning or losing their identity',()=>{
  const ui=page();ui.show();ui.tick(2000);
  assert.equal(ui.rail.classList.contains('is-looping'),true);
  assert.equal(ui.rail.children.length,ui.originals.length);
  assert.equal(new Set(ui.rail.children).size,ui.originals.length);
  assert.ok(ui.originals.every(card=>ui.rail.children.includes(card)));
  assert.ok(ui.rail.scrollLeft>=277&&ui.rail.scrollLeft<=831);
  assert.notEqual(ui.rail.children[2],ui.originals[0]);
  assert.equal(ui.meter.hidden,true);
});

test('hover and keyboard focus pause autoplay, then leaving resumes it',()=>{
  const ui=page();ui.show();ui.tick(150);
  ui.hover(true);ui.tick(3);const stopped=ui.rail.scrollLeft;ui.tick(100);
  assert.equal(ui.rail.scrollLeft,stopped);assert.equal(ui.frames.size,0);
  ui.hover(false);ui.tick(100);assert.notEqual(ui.rail.scrollLeft,stopped);
  ui.focus(true);ui.tick(3);const focused=ui.rail.scrollLeft;ui.tick(100);
  assert.equal(ui.rail.scrollLeft,focused);assert.equal(ui.frames.size,0);
  ui.focus(false);ui.tick(100);assert.notEqual(ui.rail.scrollLeft,focused);
});

test('dragging across either boundary keeps a continuous rail and the same cards',()=>{
  const ui=page();ui.drag(100,900);ui.tick(2);
  assert.ok(ui.rail.scrollLeft>=277&&ui.rail.scrollLeft<=831);
  ui.drag(900,100);ui.tick(2);
  assert.ok(ui.rail.scrollLeft>=277&&ui.rail.scrollLeft<=831);
  assert.equal(new Set(ui.rail.children).size,9);
});

test('keyboard navigation respects descendant controls and source endpoints',()=>{
  const ui=page();
  assert.equal(ui.key('ArrowRight',ui.originals[0]).prevented,undefined);
  assert.equal(ui.key('End').prevented,true);assert.equal(ui.rail.children[2],ui.originals.at(-1));
  ui.key('Home');assert.equal(ui.rail.children[2],ui.originals[0]);
});

test('reduced motion and short filtered lists stay manual and do not run an autoplay loop',()=>{
  const ui=page({reduced:true});ui.show();ui.tick(100);
  assert.equal(ui.rail.classList.contains('is-looping'),false);assert.equal(ui.frames.size,0);
  assert.deepEqual(ui.rail.children,ui.originals);
  const filtered=page();filtered.show();filtered.tick(150);filtered.replace(3);filtered.tick(3);
  assert.equal(filtered.rail.classList.contains('is-looping'),false);assert.equal(filtered.frames.size,0);
  assert.equal(filtered.rail.children.length,3);
});
