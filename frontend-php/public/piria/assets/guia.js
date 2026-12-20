(() => {
  'use strict';
  const chat = document.getElementById('assistant-dialog');
  const ask = (opener, message) => {
    let accepted=false;
    const detail={message,opener,onAccept:()=>{accepted=true}};
    chat.dispatchEvent(new CustomEvent(message.trim()?'piria:ask':'piria:open',{detail}));
    return accepted;
  };
  document.querySelectorAll('[data-ask]').forEach(button => {
    button.addEventListener('click', () => ask(button, button.dataset.ask));
  });
  const send = document.getElementById('g-send');
  send.addEventListener('submit', event => {
    event.preventDefault();
    const input = send.querySelector('input');
    if(ask(input, input.value)) input.value = '';
  });

  const story = document.querySelector('.g-story');
  const faq = document.querySelector('.g-faq-list');
  if (faq && 'IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      document.body.classList.toggle('reading-faq', entry.isIntersecting);
    }).observe(faq);
  }
  const line = story.querySelector('.g-line');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let frame = 0;
  function trace() {
    frame = 0;
    const box = story.getBoundingClientRect();
    line.style.setProperty('--read', Math.max(0,Math.min(1,(innerHeight * .57 - box.top) / box.height)));
  }
  function schedule() {
    if (!frame && !motion.matches) frame = requestAnimationFrame(trace);
  }
  addEventListener('scroll',schedule,{passive:true});
  addEventListener('resize',schedule,{passive:true});
  schedule();

  // Examples are local. No network request, scrolling or repeat autoplay.
  const wait = ms => new Promise(resolve => setTimeout(resolve,ms));
  async function play(scene) {
    const answer = scene.querySelector('.g-answer');
    const dots = document.createElement('span');
    dots.className = 'piria-wait';
    dots.setAttribute('aria-hidden','true');
    dots.append(document.createElement('i'),document.createElement('i'),document.createElement('i'));
    scene.closest('.g-chapter')?.classList.add('seen');
    scene.classList.remove('pending');
    scene.classList.add('playing','waiting');
    answer.append(dots);
    await wait(scene.classList.contains('g-demo') ? 650 : 1050);
    dots.remove();
    scene.classList.remove('waiting');
    scene.classList.add('answered');
    await window.PiriaText(answer.querySelector('p'),{speed:20});
  }
  if ('IntersectionObserver' in window && !motion.matches && window.PiriaText) {
    const observer = new IntersectionObserver(entries => entries.forEach(entry => {
      if (entry.isIntersecting) {
        observer.unobserve(entry.target);
        play(entry.target);
      }
    }),{threshold:.22});
    document.querySelectorAll('.g-scene').forEach(scene => {
      scene.classList.add('pending');
      observer.observe(scene);
    });
  } else story.querySelectorAll('.g-chapter').forEach(chapter => chapter.classList.add('seen'));
})();
