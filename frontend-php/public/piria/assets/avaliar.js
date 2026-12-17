(() => {
  const get = selector => document.querySelector(selector);
  const heading = get('h1'), form = get('form'), company = get('#company'), submit = get('[type=submit]');
  const error = get('#error'), retry = get('#retry'), decline = get('#decline');
  // A fragment keeps the one-use credential out of access logs and referrers.
  const token = location.hash.slice(1);
  window.addEventListener('hashchange',()=>location.reload());
  let pending = false;
  function finish(title, message) {
    history.replaceState(null,'',location.pathname);
    form.hidden = retry.hidden = true;
    heading.textContent = title;
    company.textContent = message;
    company.hidden = false;
    heading.focus();
  }
  function paint(value) {
    document.querySelectorAll('#stars label').forEach((label,index)=>label.classList.toggle('filled',index<value));
    get('#score').textContent = ['Toque nas estrelas para avaliar','Muito ruim','Ruim','Regular','Boa','Excelente'][value];
    submit.disabled = !value || pending;
  }
  async function send(action) {
    if (pending) return;
    pending = true;
    error.hidden = retry.hidden = true;
    submit.disabled = decline.disabled = true;
    const controller = new AbortController();
    const timer = setTimeout(()=>controller.abort(),15000);
    try {
      const body = {action,token};
      if (action==='submit') Object.assign(body,{rating:Number(form.elements.rating.value),comment:get('#comment').value.trim()});
      const response = await fetch('/painel/api/nagabot/booking-review',{
        method:'POST', credentials:'omit', cache:'no-store', referrerPolicy:'no-referrer',
        headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:controller.signal
      });
      if (response.status===410) return finish('Convite encerrado','Este link já foi usado, expirou ou foi cancelado.');
      const data = await response.json();
      if (!response.ok) throw Error();
      if (action==='open' && data.company) {
        heading.textContent='Como foi sua experiência?';
        company.textContent=data.company;
        form.hidden=company.hidden=false;
      } else if (data.received) {
        if (action==='decline') finish('Tudo bem!','Não vamos pedir outra avaliação desta reserva.');
        else finish('Obrigado por compartilhar!', 'A equipe recebeu sua avaliação.');
      } else throw Error();
    } catch {
      error.textContent='Não conseguimos concluir agora. Confira a conexão e tente de novo.';
      error.hidden=false;
      retry.hidden=action!=='open';
    } finally {
      clearTimeout(timer);
      pending=false;
      decline.disabled=false;
      submit.disabled=!form.elements.rating.value;
    }
  }
  form.addEventListener('change',event=>{if(event.target.name==='rating')paint(Number(event.target.value));});
  form.addEventListener('submit',event=>{event.preventDefault();if(form.elements.rating.value)send('submit');});
  decline.addEventListener('click',()=>send('decline'));
  retry.addEventListener('click',()=>send('open'));
  if (/^[a-f0-9]{64}\.[A-Za-z0-9_-]{43}$/.test(token)) send('open');
  else finish('Abra o link da PirIA','Use o convite que você recebeu pelo WhatsApp para avaliar sua reserva.');
})();
