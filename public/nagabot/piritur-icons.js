(() => {
  'use strict';
  const names=['overview','city','clients','crm','broadcast','users','finance','boleto','subscription','plug','chat','leads','phone','home','calendar','checkout','chart'];
  const aliases={contacts:'crm',card:'finance',reports:'chart',booking:'calendar',accommodations:'home',integrations:'plug',inbox:'chat',whatsapp:'phone'};
  window.PiriturIcons=Object.freeze({
    has(name){return name==='brain'||names.includes(name)||Object.hasOwn(aliases,name);},
    create(name,classes=''){
      if(name==='brain'){const image=document.createElement('img');image.src=window.PiriturPanelPaths?.asset('/assets/brand/piria-avatar.webp')||'/assets/brand/piria-avatar.webp';image.alt='';image.className='piritur-piria-art '+classes;image.width=48;image.height=48;image.decoding='async';image.setAttribute('aria-hidden','true');return image;}
      const resolved=aliases[name]||name,index=names.indexOf(resolved),element=document.createElement('span');
      element.className='piritur-art piritur-art--'+(index<0?'overview':resolved)+(classes?' '+classes:'');element.setAttribute('aria-hidden','true');return element;
    },
  });
})();
