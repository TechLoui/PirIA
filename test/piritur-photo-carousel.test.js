import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../frontend-php/public/assets/piritur/carousel.js',import.meta.url),'utf8');
function fixture({reduced=false,count=6,headerControls=true}={}){
  class Element{
    constructor(tag='div'){this.tagName=tag;this.children=[];this.attrs={};this.events={};this.className='';this._text='';this.disabled=false;this.hidden=false;this.isConnected=true;this.scrollLeft=0;this.clientWidth=800;this.scrollWidth=count*600-20;}
    set textContent(value){this.children=[];this._text=String(value);}get textContent(){return this._text+this.children.map(child=>child.textContent).join('');}
    set innerHTML(value){throw Error('Raw HTML is forbidden');}
    setAttribute(key,value){this.attrs[key]=String(value);}removeAttribute(key){delete this.attrs[key];}
    get classList(){return{add:name=>{this.className+=' '+name;}};}
    append(...children){this.children.push(...children);}all(){return this.children.flatMap(child=>[child,...child.all()]);}
    matches(selector){return selector.startsWith('[')?Object.hasOwn(this.attrs,selector.slice(1,-1)):selector.startsWith('.')?this.className.split(' ').includes(selector.slice(1)):this.tagName===selector;}
    querySelectorAll(selector){return this.all().filter(child=>child.matches(selector));}querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
    addEventListener(type,callback){(this.events[type]||=[]).push(callback);}dispatch(type,extra={}){const event={target:this,key:'',preventDefault(){this.prevented=true;},...extra};for(const callback of this.events[type]||[])callback(event);return event;}
    cloneNode(){const clone=new Element(this.tagName);clone.className=this.className;clone.attrs={...this.attrs};return clone;}
    scrollTo(options){this.lastScroll=options;this.scrollLeft=Math.min(Math.max(0,options.left),this.scrollWidth-this.clientWidth);this.dispatch('scroll');}
    getBoundingClientRect(){return{left:this.slot===undefined?0:this.slot*600-track.scrollLeft,top:0,right:800,bottom:600};}
    showModal(){this.open=true;}close(){this.open=false;this.dispatch('close');}focus(){this.focused=true;}
  }
  const make=(tag,attribute,cls='')=>{const element=new Element(tag);if(attribute)element.setAttribute(attribute,'');element.className=cls;return element;};
  const root=make('section','data-photo-carousel'),track=make('div','data-pc-track'),previous=make('button','data-pc-prev'),next=make('button','data-pc-next'),counter=make('strong','data-pc-current');root.id='gallery-test';if(headerControls)root.append(previous,next);root.append(track,counter);
  const slides=[],opens=[],tabs=[];for(let i=0;i<count;i++){const slide=make('figure','data-pc-slide'),image=make('img'),heading=make('h3'),credit=make('a',null,'pc-credit'),open=make('button','data-pc-open'),tab=make('button','data-pc-to');slide.slot=i;heading.textContent='Lugar '+i;image.src='/photo-'+i+'.webp';image.alt='Foto '+i;credit.href='https://source.example/'+i;credit.textContent='Foto: autor '+i;slide.append(image,heading,credit,open);track.append(slide);root.append(tab);slides.push(slide);opens.push(open);tabs.push(tab);}
  const frames=[],document={createElement:tag=>new Element(tag),querySelectorAll:()=>[root]},window={addEventListener(){}};
  vm.runInNewContext(source,{document,window,matchMedia:()=>({matches:reduced}),requestAnimationFrame:callback=>{frames.push(callback);return frames.length;},setTimeout(){throw Error('No automatic rotation or background timers');}});
  const flush=()=>{while(frames.length)frames.shift()();};
  return{root,track,slides,previous,next,counter,tabs,opens,flush,viewer:root.querySelector('dialog')};
}
test('carousel initializes without automatic rotation and exposes keyboard and zoom controls',()=>{const h=fixture();assert.equal(h.counter.textContent,'01');assert.equal(h.previous.disabled,true);assert.equal(h.next.disabled,false);assert.ok(h.opens.every(button=>!button.hidden));assert.equal(h.tabs[0].attrs['aria-pressed'],'true');assert.equal(h.viewer.open,undefined);});
test('thumbnail choices change one photo directly while native swipes keep selection coherent',()=>{const h=fixture();h.next.dispatch('click');h.flush();assert.equal(h.counter.textContent,'02');assert.equal(h.track.lastScroll.behavior,'auto');h.track.scrollLeft=1200;h.track.dispatch('scroll');h.flush();assert.equal(h.counter.textContent,'03');h.tabs[5].dispatch('click');h.flush();assert.equal(h.counter.textContent,'06');assert.equal(h.next.disabled,true);assert.equal(h.tabs.filter(tab=>tab.attrs['aria-pressed']==='true').length,1);});
test('reduced motion and keyboard boundaries work without hijacking keys from descendants',()=>{const h=fixture({reduced:true});const end=h.track.dispatch('keydown',{key:'End'});h.flush();assert.equal(end.prevented,true);assert.equal(h.counter.textContent,'06');assert.equal(h.track.lastScroll.behavior,'auto');h.track.dispatch('keydown',{key:'Home'});h.flush();assert.equal(h.counter.textContent,'01');const child=h.track.dispatch('keydown',{key:'ArrowRight',target:h.slides[0]});assert.equal(child.prevented,undefined);assert.equal(h.counter.textContent,'01');});
test('expanded photo keeps its original caption, credit and focus return',()=>{const h=fixture();h.opens[2].dispatch('click');assert.equal(h.viewer.open,true);assert.equal(h.viewer.querySelector('h3').textContent,'Lugar 2');assert.equal(h.viewer.querySelector('img').src,'/photo-2.webp');assert.equal(h.viewer.querySelector('a').href,'https://source.example/2');h.viewer.querySelector('.pc-viewer-close').dispatch('click');assert.equal(h.viewer.open,false);assert.equal(h.opens[2].focused,true);});
test('one-photo galleries keep navigation safely disabled',()=>{const h=fixture({count:1});assert.equal(h.previous.disabled,true);assert.equal(h.next.disabled,true);h.track.dispatch('keydown',{key:'End'});h.flush();assert.equal(h.counter.textContent,'01');});
test('gallery without heading arrows keeps thumbnail navigation and enlarged preview controls',()=>{const h=fixture({headerControls:false});h.tabs[2].dispatch('click');h.flush();assert.equal(h.counter.textContent,'03');assert.equal(h.slides[2].attrs['data-pc-active'],'true');h.opens[2].dispatch('click');assert.equal(h.viewer.open,true);const next=h.viewer.querySelectorAll('.pc-button')[1];next.dispatch('click');h.flush();assert.equal(h.viewer.querySelector('h3').textContent,'Lugar 3');assert.equal(h.root.querySelectorAll('[data-pc-next]').length,0);});
