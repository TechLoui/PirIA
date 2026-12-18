(() => {
  'use strict';
  const entries=new Set(),motion=matchMedia('(prefers-reduced-motion: reduce)');
  const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
  const https=value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:'';}catch{return '';}};
  let clock,viewer,currentViewer,viewerIndex=0,viewerOpener,viewerParts;
  const visibility=typeof IntersectionObserver==='function'?new IntersectionObserver(rows=>{for(const row of rows){const entry=[...entries].find(e=>e.root===row.target);if(entry){entry.visible=row.isIntersecting;sync(entry);}}},{threshold:.12}):null;
  const paused=entry=>!entry.visible||document.hidden||motion.matches||entry.hover||entry.focus||entry.drag||Date.now()<entry.manualUntil||viewer?.open;
  function sync(entry){if(paused(entry))entry.animation?.pause();else entry.animation?.play();}
  function dispose(entry){entry.animation?.cancel();visibility?.unobserve(entry.root);entries.delete(entry);if(currentViewer===entry&&viewer?.open)viewer.close();if(!entries.size){clearInterval(clock);clock=null;}}
  const prune=()=>{for(const entry of entries)if(!entry.root.isConnected)dispose(entry);};
  new MutationObserver(prune).observe(document.body,{childList:true,subtree:true});
  document.addEventListener('visibilitychange',()=>{for(const entry of entries){entry.nextAt=Date.now()+5600;sync(entry);}});
  motion.addEventListener?.('change',()=>{for(const entry of entries)sync(entry);});
  window.addEventListener('resize',()=>{for(const entry of entries)entry.resize?.();},{passive:true});
  function tick(){prune();for(const entry of entries){sync(entry);if(entry.photos.length>1&&!paused(entry)&&Date.now()>=entry.nextAt){select(entry,(entry.index+1)%entry.photos.length);entry.nextAt=Date.now()+5600;}}}
  function select(entry,index){
    const previous=entry.image.getAttribute('src');entry.index=(index+entry.photos.length)%entry.photos.length;
    const photo=entry.photos[entry.index],src=https(photo.url);entry.image.src=src;entry.backdrop.src=src;entry.image.alt=photo.caption||entry.name;
    if(previous&&previous!==src&&!motion.matches)entry.image.animate?.([{opacity:.7},{opacity:1}],{duration:500,easing:'ease-out'});
    entry.counter.textContent=String(entry.index+1).padStart(2,'0')+' / '+String(entry.photos.length).padStart(2,'0');
    entry.open.setAttribute('aria-label','Abrir foto '+(entry.index+1)+' de '+entry.photos.length+' de '+entry.name);
    for(const button of entry.thumbs)button.setAttribute('aria-pressed',String(Number(button.dataset.index)===entry.index));
  }
  function manual(entry,index){entry.manualUntil=Date.now()+9000;entry.nextAt=Date.now()+5600;select(entry,index);sync(entry);}
  function makeThumb(photo,index,name,onClick,duplicate=false){const button=el('button','pg-thumb'),image=el('img');button.type='button';button.dataset.index=String(index);button.setAttribute('aria-label','Ver foto '+(index+1)+' de '+name);button.setAttribute('aria-pressed','false');if(duplicate){button.tabIndex=-1;button.setAttribute('aria-hidden','true');}image.src=https(photo.url);image.alt='';image.loading='lazy';image.decoding='async';image.referrerPolicy='no-referrer';button.append(image);button.addEventListener('click',()=>onClick(index));return button;}
  function ribbon(entry){
    const strip=el('div','pg-ribbon'),track=el('div','pg-film'),first=el('div','pg-film-set'),copy=el('div','pg-film-set');strip.setAttribute('role','group');strip.setAttribute('aria-label','Esteira de fotos de '+entry.name);
    entry.photos.forEach((photo,index)=>{const thumb=makeThumb(photo,index,entry.name,i=>manual(entry,i));first.append(thumb);entry.thumbs.push(thumb);if(entry.photos.length>1){const duplicate=makeThumb(photo,index,entry.name,i=>manual(entry,i),true);copy.append(duplicate);entry.thumbs.push(duplicate);}});
    track.append(first);if(entry.photos.length>1)track.append(copy);strip.append(track);
    let origin=0,start=0,moved=false;
    strip.addEventListener('pointerdown',event=>{if(!entry.animation)return;entry.drag=true;entry.animation.pause();origin=event.clientX;start=Number(entry.animation.currentTime)||0;moved=false;});
    strip.addEventListener('pointermove',event=>{if(!entry.drag||!entry.animation)return;const delta=event.clientX-origin;if(Math.abs(delta)>4){moved=true;strip.setPointerCapture?.(event.pointerId);}const duration=entry.duration;entry.animation.currentTime=((start-delta/.018)%duration+duration)%duration;});
    const release=()=>{if(entry.drag){entry.drag=false;entry.manualUntil=Date.now()+6000;sync(entry);}};strip.addEventListener('pointerup',release);strip.addEventListener('pointercancel',release);
    strip.addEventListener('click',event=>{if(moved){event.preventDefault();event.stopImmediatePropagation();moved=false;}},true);
    strip.addEventListener('focusin',event=>{const button=event.target.closest('.pg-thumb');if(button&&entry.animation){entry.animation.pause();const index=Number(button.dataset.index),distance=first.scrollWidth+8,stride=first.children[0].offsetWidth+8;entry.animation.currentTime=((index*stride)/distance)*entry.duration;}});
    entry.resize=()=>{if(!entry.root.isConnected)return;const distance=first.offsetWidth+8;if(entry.photos.length>1&&distance>0){const sets=Math.max(2,Math.ceil(strip.clientWidth/distance)+1);while(track.children.length<sets){const set=el('div','pg-film-set');entry.photos.forEach((photo,i)=>set.append(makeThumb(photo,i,entry.name,n=>manual(entry,n),true)));track.append(set);}while(track.children.length>sets)track.lastElementChild.remove();entry.thumbs=[...track.querySelectorAll('.pg-thumb')];entry.thumbs.forEach(button=>button.setAttribute('aria-pressed',String(Number(button.dataset.index)===entry.index)));const phase=entry.animation?(Number(entry.animation.currentTime)||0)/entry.duration:0;entry.animation?.cancel();entry.duration=distance/.018;entry.animation=track.animate([{transform:'translateX(0)'},{transform:'translateX(-'+distance+'px)'}],{duration:entry.duration,iterations:Infinity});entry.animation.currentTime=phase*entry.duration;sync(entry);}};
    requestAnimationFrame(entry.resize);
    return strip;
  }
  function buildViewer(){
    if(viewer)return;viewer=el('dialog','pg-viewer');viewer.setAttribute('aria-label','Galeria de fotos do parceiro');
    const top=el('header','pg-viewer-top'),heading=el('div'),name=el('h2','pg-viewer-name'),count=el('span','pg-viewer-count'),close=el('button','pg-viewer-close','×');close.type='button';close.setAttribute('aria-label','Fechar galeria');heading.append(el('span','pg-viewer-kicker','GALERIA DE FOTOS'),name);top.append(heading,close);
    const stage=el('div','pg-viewer-stage'),image=el('img','pg-viewer-image'),previous=el('button','pg-viewer-arrow pg-viewer-previous','‹'),next=el('button','pg-viewer-arrow pg-viewer-next','›');previous.type=next.type='button';previous.setAttribute('aria-label','Foto anterior');next.setAttribute('aria-label','Próxima foto');image.referrerPolicy='no-referrer';const backdrop=el('img','pg-viewer-background');backdrop.referrerPolicy='no-referrer';backdrop.alt='';backdrop.setAttribute('aria-hidden','true');stage.append(backdrop,image,previous,next);
    const caption=el('p','pg-viewer-caption'),strip=el('div','pg-viewer-strip');strip.setAttribute('role','group');strip.setAttribute('aria-label','Todas as fotos');const footer=el('footer','pg-viewer-footer');footer.append(count,caption,strip);viewer.append(top,stage,footer);document.body.append(viewer);
    viewerParts={name,count,image,previous,next,caption,strip,close,backdrop};
    const go=delta=>showViewer(viewerIndex+delta);previous.addEventListener('click',()=>go(-1));next.addEventListener('click',()=>go(1));close.addEventListener('click',()=>viewer.close());
    viewer.addEventListener('keydown',event=>{if(event.altKey||event.ctrlKey||event.metaKey)return;if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){event.preventDefault();showViewer(event.key==='Home'?0:event.key==='End'?currentViewer.photos.length-1:viewerIndex+(event.key==='ArrowRight'?1:-1));}});
    let touch;stage.addEventListener('pointerdown',event=>{if(event.pointerType==='touch')touch={x:event.clientX,y:event.clientY,id:event.pointerId};});stage.addEventListener('pointerup',event=>{if(!touch||event.pointerId!==touch.id)return;const dx=event.clientX-touch.x,dy=event.clientY-touch.y;touch=null;if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.5)go(dx<0?1:-1);});stage.addEventListener('pointercancel',()=>{touch=null;});
    viewer.addEventListener('close',()=>{if(viewer.open)return;const opener=viewerOpener;currentViewer=null;viewerOpener=null;for(const entry of entries){entry.nextAt=Date.now()+5600;sync(entry);}if(opener?.isConnected)opener.focus({preventScroll:true});});
  }
  function showViewer(index){
    if(!currentViewer)return;viewerIndex=(index+currentViewer.photos.length)%currentViewer.photos.length;const photo=currentViewer.photos[viewerIndex],p=viewerParts;p.image.src=p.backdrop.src=https(photo.url);p.image.alt=photo.caption||currentViewer.name;p.count.textContent=(viewerIndex+1)+' / '+currentViewer.photos.length;const credit=String(photo.attribution||'');
    const link=credit.match(/https:\/\/[^\s]+$/i)?.[0];
    const url=link&&https(link);
    const label=url?credit.slice(0,-link.length).replace(/[\s·–|-]+$/,''):credit;
    p.caption.textContent=[photo.caption,label].filter(Boolean).join(' · ');
    if(url){
      const source=el('a','pg-source','Fonte ↗');
      source.href=url;source.target='_blank';source.rel='noopener noreferrer';source.referrerPolicy='no-referrer';
      source.setAttribute('aria-label','Ver fonte da foto em outra aba');
      p.caption.append(source);
    }
    p.previous.disabled=p.next.disabled=currentViewer.photos.length<2;
    [...p.strip.children].forEach((button,i)=>button.setAttribute('aria-pressed',String(i===viewerIndex)));const active=p.strip.children[viewerIndex];if(active)p.strip.scrollTo({left:active.offsetLeft-(p.strip.clientWidth-active.clientWidth)/2,behavior:motion.matches?'auto':'smooth'});
  }
  function openViewer(entry,index){
    buildViewer();currentViewer=entry;viewerOpener=document.activeElement;viewer.classList.toggle('is-piria',!!document.querySelector('#assistant-dialog[open]'));viewerParts.name.textContent=entry.name;viewerParts.strip.replaceChildren(...entry.photos.map((photo,i)=>makeThumb(photo,i,entry.name,showViewer)));viewer.showModal();showViewer(index);viewerParts.close.focus({preventScroll:true});for(const item of entries)sync(item);
  }
  function create({name,photos}){
    photos=(Array.isArray(photos)?photos:[]).filter(p=>p?.provider==='official_website'&&p.reviewStatus==='approved'&&p.displayAllowed===true&&https(p.url)).slice(0,12).map(p=>({...p,caption:typeof p.caption==='string'?p.caption.slice(0,240):'',attribution:typeof p.attribution==='string'?p.attribution.slice(0,500):''}));if(!photos.length)return null;
    const root=el('section','pg-gallery'),open=el('button','pg-open'),backdrop=el('img','pg-backdrop'),image=el('img','pg-image'),counter=el('span','pg-count');open.type='button';open.setAttribute('aria-haspopup','dialog');backdrop.alt='';backdrop.setAttribute('aria-hidden','true');for(const img of [image,backdrop]){img.loading='lazy';img.decoding='async';img.referrerPolicy='no-referrer';}open.append(backdrop,image,counter,el('span','pg-open-label','Ver fotos ⤢'));root.append(open);
    const entry={root,open,image,backdrop,counter,photos,name:String(name||'Parceiro').slice(0,160),index:0,thumbs:[],visible:!visibility,nextAt:Date.now()+5600,manualUntil:0,hover:false,focus:false,drag:false};entries.add(entry);
    if(photos.length>1)root.append(ribbon(entry));open.addEventListener('click',()=>openViewer(entry,entry.index));
    root.addEventListener('mouseenter',()=>{entry.hover=true;sync(entry);});root.addEventListener('mouseleave',()=>{entry.hover=false;entry.nextAt=Date.now()+5600;sync(entry);});root.addEventListener('focusin',()=>{entry.focus=true;sync(entry);});root.addEventListener('focusout',event=>{if(!root.contains(event.relatedTarget)){entry.focus=false;entry.nextAt=Date.now()+5600;sync(entry);}});
    image.addEventListener('error',()=>{const next=entry.photos.findIndex((_,i)=>i!==entry.index&&!entry.failed?.has(i));entry.failed||=new Set();entry.failed.add(entry.index);if(next>=0)select(entry,next);else{root.classList.add('pg-unavailable');counter.textContent='Fotos indisponíveis';}});
    select(entry,0);visibility?.observe(root);if(!clock)clock=setInterval(tick,600);return root;
  }
  function logo(source){
    const raw=source?.logo,url=https(raw?.url);if(!url)return null;const u=new URL(url),match=u.pathname.match(/^\/painel\/api\/piria\/branding\/([A-Za-z0-9_-]{1,128})\/([a-f0-9-]{36})$/);if(!['https://piritur.com.br','https://www.piritur.com.br',location.origin].includes(u.origin)||!match||u.search||u.hash||source.id?.startsWith('tenant-')&&source.id.slice(7)!==match[1])return null;
    const badge=el('span','pg-logo'+(raw.displayTone==='dark'?' is-dark':'')),image=el('img');image.src=url;image.alt='Logo de '+source.name;image.loading='lazy';image.decoding='async';image.referrerPolicy='no-referrer';image.addEventListener('error',()=>badge.remove(),{once:true});badge.append(image);return badge;
  }
  // A room offer can open the same viewer without mounting a second carousel.
  function view({name,photos,url}){
    const approved=(Array.isArray(photos)?photos:[]).filter(p=>p?.provider==='official_website'&&p.reviewStatus==='approved'&&p.displayAllowed===true&&https(p.url)&&typeof p.attribution==='string'&&p.attribution.trim()).slice(0,12);
    const index=approved.findIndex(p=>p.url===url);
    if(index<0)return;
    openViewer({name:String(name||'').slice(0,160),photos:approved},index);
  }
  window.PiriPartnerGallery={create,logo,view};
})();
