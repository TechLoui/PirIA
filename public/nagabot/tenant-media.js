(() => {
  'use strict';
  const MAX_BYTES = 8 * 1024 * 1024, formats = ['image/jpeg', 'image/png', 'image/webp'];
  function el(tag, attributes = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attributes)) {
      if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2).toLowerCase(), value);
      else if (key === 'class') node.className = value;
      else if (value !== undefined && value !== null && value !== false) { if (key in node && !key.startsWith('aria-')) node[key] = value; else node.setAttribute(key, String(value)); }
    }
    for (const child of children.flat(Infinity)) if (child !== null && child !== undefined && child !== false) node.append(child instanceof Node ? child : document.createTextNode(String(child)));
    return node;
  }
  const button = (text, action, primary = false) => el('button', { type: 'button', class: 'button ' + (primary ? 'primary' : 'secondary'), onClick: action }, text);
  const field = (label, input) => el('label', {}, label, input);
  const base64 = file => new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1] || ''); reader.onerror = () => reject(Error('Não foi possível ler a foto. Escolha o arquivo novamente.')); reader.readAsDataURL(file); });

  function create({ api, tenantId, profile = null, canEdit = false, toast = () => {}, isCurrent = () => true, onSaved = async () => {} } = {}) {
    let disposed = false, busy = false, model = null, currentProfile = profile, showRemoved = false;
    const dialogs = new Set(), root = el('section', { class: 'tenant-media', 'aria-label': 'Galeria do estabelecimento' });
    const active = () => !disposed && isCurrent();
    const endpoint = '/tenants/' + encodeURIComponent(tenantId) + '/media';
    const title = el('div', { class: 'tm-heading' }, el('div', {}, el('p', { class: 'eyebrow' }, 'A IMAGEM DO SEU NEGÓCIO'), el('h2', {}, 'Galeria de fotos'), el('p', {}, 'Mostre seu espaço com imagens do seu acervo.')));
    const add = button('Adicionar foto', () => uploadDialog(), true); if (canEdit) title.append(add);
    const status = el('div', { class: 'tm-status', role: 'status', 'aria-live': 'polite' });
    const toolbar = el('div', { class: 'tm-toolbar' }), grid = el('div', { class: 'tm-grid' });
    root.append(title, status, toolbar, grid);
    const setBusy = value => { busy = value; root.setAttribute('aria-busy', String(value)); add.disabled = value || !model?.storage?.configured || !model?.profileVersion || model?.photoCount >= 12; };
    const fail = error => { if (active()) { status.replaceChildren(el('p', { class: 'tm-warning', role: 'alert' }, error.message || 'Não foi possível carregar a galeria.'), button('Tentar novamente', load)); toast(error.message || 'Confira a conexão e tente novamente.', true); } };
    function dialog(titleText, content) {
      const overlay = el('dialog', { class: 'tm-dialog' });
      const close = () => { overlay.close(); overlay.remove(); dialogs.delete(overlay); };
      overlay.append(el('div', { class: 'tm-dialog-heading' }, el('h3', {}, titleText), el('button', { type: 'button', class: 'tm-close', 'aria-label': 'Fechar', onClick: () => { if (!busy) close(); } }, '×')), content);
      overlay.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
      overlay.addEventListener('click', event => { if (event.target === overlay && !busy) close(); });
      root.append(overlay); dialogs.add(overlay); overlay.showModal(); return { overlay, close };
    }
    async function load() {
      if (!active()) return; setBusy(true); status.textContent = 'Carregando suas fotos…';
      try { const data = await api(endpoint); if (!active()) return; model = data; render(); }
      catch (error) { fail(error); }
      finally { if (active()) setBusy(false); }
    }
    function render() {
      if (!active() || !model) return;
      const rows = Array.isArray(model.media) ? model.media : [], uploadedUrls = new Set(rows.map(row => row.url));
      const manual = (currentProfile?.photos || []).filter(photo => !uploadedUrls.has(photo.url)).map((photo, index) => ({ ...photo, id: 'manual-' + index, attached: true, manual: true, previewUrl: photo.url }));
      const attached = [...rows.filter(row => row.attached), ...manual], removed = rows.filter(row => !row.attached), visible = showRemoved ? removed : attached;
      status.replaceChildren();
      if (model.storage?.configured !== true) status.append(el('p', { class: 'tm-warning' }, model.storage?.message || 'O envio de fotos será liberado após a configuração do armazenamento pela gestão.'));
      else if (model.storage?.ephemeral) status.append(el('p', { class: 'tm-note' }, 'Galeria de demonstração · fotos temporárias.'));
      if (!model.profileVersion && canEdit) status.append(el('p', { class: 'tm-note' }, 'Salve os dados do negócio antes de adicionar fotos.'));
      toolbar.replaceChildren(el('span', { class: 'tm-count' }, String(model.photoCount || 0).padStart(2, '0'), el('small', {}, ' / 12 fotos no perfil')),
        el('div', { class: 'tm-tabs', 'aria-label': 'Fotos da galeria' }, button('No perfil', () => { showRemoved = false; render(); }), removed.length ? button('Removidas · ' + removed.length, () => { showRemoved = true; render(); }) : null));
      grid.replaceChildren(...visible.map(photo => {
        const previewUrl = window.PiriturPanelPaths?.resource(photo.previewUrl) || photo.previewUrl;
        const image = el('img', { src: previewUrl, alt: photo.caption || 'Foto do estabelecimento', loading: 'lazy', decoding: 'async' });
        const card = el('article', { class: 'tm-photo' }, el('div', { class: 'tm-photo-image' }, image, el('span', { class: 'tm-photo-label' }, photo.manual ? 'Link externo' : photo.attached ? 'No perfil' : 'Removida')),
          el('div', { class: 'tm-photo-copy' }, el('h3', {}, photo.caption || 'Foto do estabelecimento'), el('p', {}, photo.attribution || ''), el('div', { class: 'tm-photo-actions' }, button('Ampliar', () => dialog(photo.caption || 'Foto do estabelecimento', el('img', { class: 'tm-lightbox', src: previewUrl, alt: photo.caption || 'Foto do estabelecimento' }))), canEdit ? button(photo.attached ? 'Remover' : 'Restaurar', () => confirmChange(photo)) : null)));
        return card;
      }));
      if (!visible.length) grid.append(el('div', { class: 'tm-empty' }, el('strong', {}, showRemoved ? 'Nenhuma foto removida.' : 'Seu espaço em imagens.'), el('p', {}, showRemoved ? 'As fotos retiradas do perfil ficam aqui para restaurar.' : 'Adicione fotos reais da fachada, dos ambientes e dos detalhes.'), canEdit && !showRemoved && model.storage?.configured === true ? button('Escolher uma foto', uploadDialog, true) : null));
      setBusy(busy);
    }
    function confirmChange(photo) {
      if (busy || !active()) return;
      const error = el('p', { class: 'tm-error', role: 'alert', hidden: true }), confirm = button(photo.attached ? 'Remover do perfil' : 'Restaurar foto', async () => {
        if (busy || !active()) return; setBusy(true); confirm.disabled = true; error.hidden = true;
        try {
          let data;
          if (photo.manual) data = await api('/tenants/' + encodeURIComponent(tenantId) + '/profile', { method: 'PUT', data: { expectedVersion: model.profileVersion, photos: (currentProfile?.photos || []).filter(row => row.url !== photo.url) } });
          else data = await api(endpoint + '/' + encodeURIComponent(photo.id) + (photo.attached ? '/detach' : '/attach'), { method: 'POST', data: { confirm: true, expectedVersion: model.profileVersion } });
          if (!active()) return; if (data.profile) currentProfile = data.profile; modal.close(); await onSaved(data.profile); if (active()) await load();
        } catch (caught) { if (active()) { error.textContent = caught.message || 'Não foi possível atualizar a galeria.'; error.hidden = false; } }
        finally { if (active()) setBusy(false); confirm.disabled = false; }
      }, true);
      const modal = dialog(photo.attached ? 'Remover esta foto?' : 'Restaurar esta foto?', el('div', { class: 'tm-confirm' }, el('p', {}, photo.attached ? photo.manual ? 'A foto será retirada do perfil em edição.' : 'A foto sai do perfil em edição e continua disponível para restaurar.' : 'A foto volta à galeria do perfil em edição.'), error, el('div', { class: 'tm-dialog-actions' }, button('Voltar', () => { if (!busy) modal.close(); }), confirm)));
    }
    function uploadDialog() {
      if (busy || !active() || model?.storage?.configured !== true || !model?.profileVersion || model.photoCount >= 12) return;
      let step = 0, file = null, objectUrl = '', sending = false;
      const error = el('p', { class: 'tm-error', role: 'alert', hidden: true });
      const image = el('img', { class: 'tm-selected-preview', alt: 'Prévia da foto escolhida', hidden: true });
      const input = el('input', { type: 'file', accept: formats.join(','), 'aria-label': 'Escolher uma foto', class: 'tm-file' });
      const caption = el('input', { type: 'text', maxLength: 240, placeholder: 'Ex.: Jardim e área de descanso' }), attribution = el('input', { type: 'text', maxLength: 500, required: true, placeholder: 'Ex.: Acervo do estabelecimento' }), rights = el('input', { type: 'checkbox', required: true });
      const picker = button('Escolher foto', () => input.click(), true), fileInfo = el('p', { class: 'tm-file-info' }, 'JPEG, PNG ou WebP · até 8 MB');picker.className+=' tm-upload-picker';
      const panels = [el('div', { class: 'tm-step' }, el('p', {}, 'Escolha uma imagem que apresente o seu espaço.'), image, input, picker, fileInfo), el('div', { class: 'tm-step' }, field('O que aparece na foto?', caption), field('Crédito da foto', attribution), el('label', { class: 'tm-rights' }, rights, el('span', {}, 'Tenho autorização para usar esta foto na apresentação do negócio.')))];
      const progress = el('ol', { class: 'tm-progress' }), back = button('Voltar', () => { if (!sending) show(0); }), next = el('button', { type: 'submit', class: 'button primary' }, 'Continuar');
      const form = el('form', { class: 'tm-upload-form', noValidate: true }, progress, ...panels, error, el('div', { class: 'tm-dialog-actions' }, back, next));
      const modal = dialog('Nova foto', form);
      const release = () => { if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = ''; } }; modal.overlay.addEventListener('close', release);
      function show(value) { step = value; panels.forEach((panel, index) => { panel.hidden = index !== step; }); progress.replaceChildren(...['Foto', 'Apresentação'].map((label, index) => el('li', { class: index === step ? 'current' : '' }, el('span', {}, String(index + 1)), label))); back.hidden = step === 0; next.textContent = step ? 'Enviar para a galeria' : 'Continuar'; error.hidden = true; }
      input.addEventListener('change', () => { file = input.files?.[0] || null; release(); if (!file) return; if (!formats.includes(file.type) || file.size > MAX_BYTES || !file.size) { file = null; error.textContent = 'Escolha uma foto JPEG, PNG ou WebP de até 8 MB.'; error.hidden = false; return; } objectUrl = URL.createObjectURL(file); image.src = objectUrl; image.hidden = false; fileInfo.textContent = file.name + ' · ' + (file.size / 1024 / 1024).toFixed(1) + ' MB'; error.hidden = true; });
      form.addEventListener('submit', async event => {
        event.preventDefault(); if (sending || !active()) return;
        if (!file) { error.textContent = 'Escolha a foto para continuar.'; error.hidden = false; return; }
        if (!step) { show(1); return; }
        if (attribution.value.trim().length < 2 || !rights.checked) { error.textContent = 'Informe o crédito e confirme a autorização de uso da foto.'; error.hidden = false; return; }
        sending = true; setBusy(true); next.disabled = true; back.disabled = true; next.textContent = 'Preparando a foto…'; error.hidden = true;
        try {
          const data = await base64(file); if (!active()) return; next.textContent = 'Enviando foto…';
          const result = await api(endpoint, { method: 'POST', data: { base64: data, mime: file.type, caption: caption.value.trim(), attribution: attribution.value.trim(), rightsConfirmed: true, expectedVersion: model.profileVersion } });
          if (!active()) return; model = result; currentProfile = result.profile || currentProfile; modal.close(); release(); toast('Foto adicionada ao perfil.'); await onSaved(result.profile); if (active()) render();
        } catch (caught) { if (active()) { error.textContent = caught.message || 'Não foi possível enviar. Sua foto continua selecionada.'; error.hidden = false; } }
        finally { sending = false; if (active()) setBusy(false); next.disabled = false; back.disabled = false; next.textContent = 'Enviar para a galeria'; }
      }); show(0);
    }
    root.dispose = () => { disposed = true; for (const modal of dialogs) { modal.close(); modal.remove(); } dialogs.clear(); };
    queueMicrotask(load); return root;
  }
  window.PiriturMedia = Object.freeze({ create });
})();
