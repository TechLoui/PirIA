(() => {
  'use strict';
  function initialize(root) {
    const track=root.querySelector('[data-pc-track]'),slides=[...root.querySelectorAll('[data-pc-slide]')],tabs=[...root.querySelectorAll('[data-pc-to]')];
    const previous=root.querySelector('[data-pc-prev]'),next=root.querySelector('[data-pc-next]'),counter=root.querySelector('[data-pc-current]');
    if(!track||!slides.length||!counter)return;
    const reduced=matchMedia('(prefers-reduced-motion:reduce)');
    let active=0,frame=null,opener=null;
    const make=(tag,cls,content)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(content!==undefined)e.textContent=content;return e;};
    const viewer=make('dialog','pc-viewer'),top=make('div','pc-viewer-top'),title=make('h3','pc-viewer-title'),close=make('button','pc-viewer-close','×'),image=make('img','pc-viewer-image'),bottom=make('div','pc-viewer-bottom'),credit=make('a','pc-viewer-credit'),controls=make('div','pc-viewer-controls');
    title.id=(root.id||'piri-gallery')+'-viewer-title';viewer.setAttribute('aria-labelledby',title.id);close.type='button';close.setAttribute('aria-label','Fechar foto');image.decoding='async';credit.target='_blank';credit.rel='noopener noreferrer';
    const back = previous ? previous.cloneNode(true) : make('button', 'pc-button', '←');
    const forward = next ? next.cloneNode(true) : make('button', 'pc-button', '→');
    back.removeAttribute('data-pc-prev');
    forward.removeAttribute('data-pc-next');
    back.type = forward.type = 'button';
    back.setAttribute('aria-label', 'Foto anterior');
    forward.setAttribute('aria-label', 'Próxima foto');
    back.disabled = forward.disabled = false;
    controls.append(back, forward);
    top.append(title, close);
    bottom.append(credit, controls);
    viewer.append(top, image, bottom);
    root.append(viewer);
    const offset=slide=>slide.getBoundingClientRect().left-track.getBoundingClientRect().left+track.scrollLeft;
    function syncViewer(){if(!viewer.open)return;const slide=slides[active],original=slide.querySelector('img'),source=slide.querySelector('.pc-credit');image.src=original.currentSrc||original.src;image.alt=original.alt;title.textContent=slide.querySelector('h3').textContent;credit.href=source.href;credit.textContent=source.textContent;back.disabled=active===0;forward.disabled=active===slides.length-1;}
    function revealActiveTab() {
      const tab = tabs[active], strip = tab?.parentElement;
      if (strip && typeof strip.scrollTo === 'function') {
        strip.scrollTo({ left: tab.offsetLeft - (strip.clientWidth - tab.offsetWidth) / 2, behavior: reduced.matches ? 'auto' : 'smooth' });
      }
    }
    function paint(index) {
      const previousActive = active;
      active = Math.max(0, Math.min(slides.length - 1, index));
      counter.textContent = String(active + 1).padStart(2, '0');
      if (previous) previous.disabled = active === 0;
      if (next) next.disabled = active === slides.length - 1;
      tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(i === active)));
      slides.forEach((slide, i) => slide.setAttribute('data-pc-active', String(i === active)));
      if (previousActive !== active) revealActiveTab();
      syncViewer();
    }
    function go(index) {
      const last = active;
      paint(index);
      track.scrollTo({ left: offset(slides[active]), behavior: 'auto' });
      if (last !== active && !reduced.matches) slides[active].animate?.([{ opacity: .35 }, { opacity: 1 }], { duration: 650, easing: 'cubic-bezier(.22,.61,.36,1)' });
    }
    function measure(){frame=null;let closest=0,distance=Infinity;slides.forEach((slide,i)=>{const delta=Math.abs(offset(slide)-track.scrollLeft);if(delta<distance){distance=delta;closest=i;}});if(track.scrollLeft>=track.scrollWidth-track.clientWidth-3)closest=slides.length-1;paint(closest);}
    track.addEventListener('scroll',()=>{if(frame===null)frame=requestAnimationFrame(measure);},{passive:true});
    previous?.addEventListener('click', () => go(active - 1));
    next?.addEventListener('click', () => go(active + 1));
    tabs.forEach((tab,i)=>tab.addEventListener('click',()=>go(i)));
    const keyboard=event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)||event.altKey||event.ctrlKey||event.metaKey)return;if(event.target!==track&&!viewer.open)return;event.preventDefault();go(event.key==='Home'?0:event.key==='End'?slides.length-1:active+(event.key==='ArrowRight'?1:-1));};
    track.addEventListener('keydown',keyboard);viewer.addEventListener('keydown',keyboard);back.addEventListener('click',()=>go(active-1));forward.addEventListener('click',()=>go(active+1));
    function hide(){viewer.close();}
    close.addEventListener('click',hide);viewer.addEventListener('close',()=>{if(opener?.isConnected)opener.focus({preventScroll:true});opener=null;});
    viewer.addEventListener('click',event=>{if(event.target!==viewer)return;const box=viewer.getBoundingClientRect();if(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom)hide();});
    root.querySelectorAll('[data-pc-open]').forEach((button,i)=>{button.hidden=false;button.addEventListener('click',()=>{paint(i);opener=button;viewer.showModal();syncViewer();close.focus({preventScroll:true});});});
    window.addEventListener('resize',()=>{if(frame===null)frame=requestAnimationFrame(()=>{measure();revealActiveTab();});},{passive:true});
    tabs.forEach(tab=>{tab.disabled=false;});paint(0);root.classList.add('pc-ready');
  }
  document.querySelectorAll('[data-photo-carousel]').forEach(initialize);
})();
