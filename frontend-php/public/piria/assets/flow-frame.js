(() => {
  'use strict';
  let active;
  const node=(tag,cls,text)=>{const n=document.createElement(tag);n.className=cls;if(text)n.textContent=text;return n;};
  function open({content,title='Sua reserva',subtitle='Uma etapa de cada vez',onClose}) {
    if(active?.content===content)return active;
    active?.close();
    const parent=content.parentNode,after=content.nextSibling,trigger=document.activeElement;
    const dialog=node('dialog','piria-flow-dialog'),header=node('header','piria-flow-header'),copy=node('div','piria-flow-brand');
    const heading=node('h2','',title);heading.id='piria-flow-title';
    copy.append(node('span','piria-flow-kicker',subtitle),heading);
    const close=node('button','piria-flow-close','×');close.type='button';close.setAttribute('aria-label','Voltar à conversa');
    header.append(copy,close);dialog.setAttribute('aria-labelledby',heading.id);
    const stage=node('div','piria-flow-stage');stage.append(content);dialog.append(header,stage);document.body.append(dialog);
    content.classList.add('is-flow-active');
    const resize=()=>{dialog.style.setProperty('--flow-vh',(window.visualViewport?.height||window.innerHeight)+'px');dialog.style.setProperty('--flow-top',(window.visualViewport?.offsetTop||0)+'px');};
    function prepare(){
      const body=content.matches('[data-flow-body]')?content:content.querySelector('.assistant-inline-body,.experience-wizard-body,[data-flow-body]');
      if(!body||body.hidden||body.querySelector(':scope > .flow-step-intro'))return;
      const intro=node('div','flow-step-intro'),fields=node('div','flow-step-fields'),actions=node('div','flow-step-actions');
      const form=[...body.children].find(n=>n.tagName==='FORM');
      for(const child of [...body.children]){
        if(child===form)continue;
        if(child.matches('ol,.assistant-inline-step,.experience-step-label,.step-count')||child.matches('h4,h2')&&!intro.querySelector('h4,h2'))intro.append(child);
        else if(child.matches('button,a.experience-checkout,a.primary'))actions.append(child);
        else fields.append(child);
      }
      if(form){
        for(const child of [...form.children])child.matches('button,input[type=submit]')?actions.append(child):fields.append(child);
        form.classList.add('flow-step-form');form.replaceChildren(fields,actions);body.replaceChildren(intro,form);
      }else{
        // Keep the final checkout action visible while its quote remains readable.
        fields.querySelectorAll('.experience-checkout').forEach(link=>actions.append(link));
        body.replaceChildren(intro,fields,actions);
      }
      body.classList.add('flow-step');
    }
    // Normalize a completed render in the mutation microtask, before the next
    // interaction. Moving a focused field in a later animation frame can cancel typing.
    const refresh=()=>prepare();
    const observer=new MutationObserver(refresh);observer.observe(content,{childList:true,subtree:true});
    const api={content,refresh,close:()=>dialog.close()};active=api;
    dialog.addEventListener('close',()=>{
      observer.disconnect();window.visualViewport?.removeEventListener('resize',resize);window.visualViewport?.removeEventListener('scroll',resize);window.removeEventListener('resize',resize);
      content.classList.remove('is-flow-active');
      if(parent?.isConnected)parent.insertBefore(content,after?.parentNode===parent?after:null);else content.remove();
      dialog.remove();if(active===api)active=null;onClose?.();
      if(trigger?.isConnected)trigger.focus({preventScroll:true});
    },{once:true});
    close.addEventListener('click',()=>api.close());
    resize();window.visualViewport?.addEventListener('resize',resize);window.visualViewport?.addEventListener('scroll',resize);window.addEventListener('resize',resize);
    dialog.showModal();prepare();return api;
  }
  window.PiriaFlow={open};
})();
