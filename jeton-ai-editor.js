'use strict';

window.JetonAI = (() => {
  const form = $('composeForm'), toggle = $('composeToggle'), run = $('composeRun');
  const corel = $('corel'), mp4 = $('mp4'), state = $('composeStatus');
  const fields = [$('composeShape'), $('composeTheme'), $('composePhrase')];
  let base, assets, enabled = false, request, recording = false, converting = false;


  function show(message, error = false) {
    state.hidden = !message;
    state.textContent = message;
    state.classList.toggle('error', error);
  }

  function availability() {
    run.textContent = 'Создать макет';
    $('composeAvailability').textContent = 'Готовый рисунок объединится с вашей надписью.';
    corel.textContent = 'SVG';
    corel.title = 'Векторный SVG 1:1 для CorelDRAW';
  }

  function exportState(ready) {
    $('pdf').disabled = $('dxf').disabled = !ready;
    corel.disabled = !ready || converting;
    mp4.disabled = !ready || recording;
  }

  function discard() {
    request?.abort();
    request = null;
    run.disabled = false;
    viewer.clear();
    active = null;
    $('product').hidden = true;
    exportState(false);
  }

  function switchMode(open) {
    if (!base || enabled === open) return;
    if (open) JetonEditor.close();
    enabled = open;
    loadVersion++;
    discard();
    planZoom = 1;
    document.body.classList.toggle('custom-mode', open);
    document.body.classList.toggle('compose-mode', open);
    $('catalogMain').hidden = open;
    $('customToggle').hidden = open;
    $('ai').hidden = true;
    form.hidden = corel.hidden = mp4.hidden = !open;
    toggle.textContent = open ? 'Вернуться в каталог' : 'ИИ-макет';
    toggle.setAttribute('aria-expanded', String(open));
    show('');
    if (open) {
      availability();
      $('message').textContent = 'Выберите форму, изображение и надпись.';
    } else {
      updateTitle();
      loadSelection();
    }
  }

  async function getImage(selection, signal) {
    const response = await jetonAsset('assets/' + JetonComposition.themes[selection.theme].file, {signal});
    if (!response.ok) {
      const error = await response.json().catch(() => null);
      throw Error(error?.error || 'Рисунок не удалось загрузить. Повторите попытку.');
    }
    return JetonGeometry.imagePixels(await response.blob());
  }

  function getAssets() {
    assets ??= Promise.all([loadCatalogDxf(base.blank), jetonAsset('assets/stencil-glyphs.json').then(response => {
      if (!response.ok) throw Error('Не удалось загрузить шрифт.');
      return response.json();
    })]).catch(error => { assets = null; throw error; });
    return assets;
  }

  async function generate(event) {
    event.preventDefault();
    if (!enabled) return;
    const [shape, image, phrase] = fields;
    const selection = { form: shape.value, theme: image.value, phrase: phrase.value.trim() };
    if (!selection.phrase) { show('Введите надпись.', true); return; }
    discard();
    request = new AbortController();
    const current = request;
    run.disabled = true;
    show('Собираем макет…');
    $('message').textContent = 'Подготавливаем контуры и 3D-просмотр…';
    try {
      const [[template, glyphs], pixels] = await Promise.all([getAssets(), getImage(selection, current.signal)]);
      if (current !== request || !enabled) return;
      active = JetonComposition.compose({ ...selection, base, template, glyphs, pixels });
      $('designName').textContent = active.design.name;
      $('tagName').textContent = format(active.geometry.w) + ' × ' + format(active.geometry.h) + ' мм';
      renderViews();
      exportState(true);
      if(matchMedia('(max-width:700px)').matches)$('product').scrollIntoView({block:'start'});
      show('Макет готов. Мин. просвет ' + format(active.gap) + ' мм.');
    } catch (error) {
      if (current !== request || !enabled) return;
      $('message').textContent = 'Проверьте параметры макета.';
      show(error.message || 'Не удалось собрать макет.', true);
    } finally {
      if (current === request) { request = null; run.disabled = false; }
    }
  }

  toggle.onclick = () => switchMode(!enabled);
  form.onsubmit = generate;
  form.oninput = () => {
    if (!active && !request) return;
    discard();
    $('message').textContent = 'Соберите макет с новыми параметрами.';
    show('');
  };

  function setup(catalog) {
    base = catalog.find(tag => tag.id === 'd090');
    toggle.hidden = !base;
    if (!base) return;
    if (window.JetonOffline || new URLSearchParams(location.search).get('ai') === '1') switchMode(true);
    availability();
  }

  return { setup, isActive: () => enabled, close: () => switchMode(false) };
})();
