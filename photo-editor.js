'use strict';

window.JetonPhoto = (() => {
  const form = $('photoForm'), files = $('photoFiles'), upload = $('photoUpload'), list = $('photoItems');
  const example = $('photoExample'), toggle = $('photoToggle'), empty = $('photoEmpty'), message = $('message');
  const run = $('photoGenerate'), shape = $('photoShape'), caption = $('photoCaption'), status = $('photoStatus');
  const svgButton = $('corel'), mp4Button = $('mp4');
  const items = [];
  let base, cachedAssets, activeMode = false, change = 0, processing = false, recording = false, filling = false;

  function show(text, error = false) {
    status.hidden = !text;
    status.textContent = text;
    status.classList.toggle('error', error);
  }

  function exports(ready) {
    $('dxf').disabled = $('pdf').disabled = svgButton.disabled = !ready;
    mp4Button.disabled = !ready || recording;
  }

  function discard() {
    change++;
    active = null;
    viewer.clear();
    $('product').hidden = true;
    exports(false);
    empty.hidden = false;
    message.textContent = '';
    show('');
  }

  function controls() {
    upload.disabled = processing || filling || items.length >= 4;
    example.disabled = processing || filling;
    run.disabled = processing || filling;
    shape.disabled = caption.disabled = processing;
    list.querySelectorAll('input,button').forEach(element => { element.disabled = processing; });
  }

  function redrawItems() {
    const nodes = items.map((item, index) => {
      const row = document.createElement('div');
      row.className = 'photo-item';
      const thumbnail = document.createElement('img');
      thumbnail.src = item.src; thumbnail.alt = '';
      const label = document.createElement('input');
      label.type = 'text'; label.value = item.name; label.placeholder = 'Имя или подпись';
      label.maxLength = 16; label.setAttribute('aria-label', 'Подпись к фото ' + (index + 1));
      label.oninput = () => { item.name = label.value; discard(); };
      const remove = document.createElement('button');
      remove.type = 'button'; remove.textContent = '×';
      remove.setAttribute('aria-label', 'Удалить фото ' + (index + 1));
      remove.onclick = () => {
        items.splice(items.indexOf(item), 1);
        URL.revokeObjectURL(item.src);
        redrawItems(); discard();
      };
      row.append(thumbnail, label, remove);
      return row;
    });
    list.replaceChildren(...nodes);
    controls();
  }

  function add(file, name = '') {
    const src = URL.createObjectURL(file);
    items.push({ file, name, src, silhouette:null });
  }

  upload.onclick = () => files.click();
  files.onchange = () => {
    if (processing) return;
    discard();
    let message = '';
    for (const file of files.files) {
      if (items.length >= 4) { message = 'На один жетон можно добавить до четырёх изображений.'; break; }
      if (file.size > 12 * 1024 * 1024 || !/\.(?:png|jpe?g|webp)$/i.test(file.name)) {
        message = 'Выберите PNG, JPEG или WebP до 12 МБ.'; continue;
      }
      add(file);
    }
    files.value = '';
    redrawItems();
    if (message) show(message, true);
  };

  example.onclick = async () => {
    if(items.length && !confirm('Заменить текущие фотографии и надпись тестовым примером?'))return;
    filling = true;
    controls();
    try {
      const sources = ['anna.webp', 'ivan.webp'];
      const result = await Promise.all(sources.map(async file => {
        const response = await fetch('examples/' + file);
        if (!response.ok) throw Error('Тестовые фото недоступны.');
        return response.blob();
      }));
      if (!activeMode) return;
      items.forEach(item => URL.revokeObjectURL(item.src));
      items.length = 0;
      add(result[0], 'Анна'); add(result[1], 'Иван');
      caption.value = 'Вместе';
      discard(); redrawItems();
    } catch (error) { if (activeMode) show(error.message, true); }
    finally { filling = false; controls(); }
  };

  function assets() {
    const json = async url => {
      const response = await fetch(url);
      if (!response.ok) throw Error('Не удалось загрузить модель компоновки или шрифт.');
      return response.json();
    };
    cachedAssets ??= Promise.all([loadCatalogDxf(base.blank), json('assets/stencil-glyphs.json'), json('models/layout.json')])
      .catch(error => { cachedAssets = null; throw error; });
    return cachedAssets;
  }

  function normalize(value) { return value.normalize('NFC').trim().replace(/\s+/gu, ' '); }

  form.onsubmit = async event => {
    event.preventDefault();
    if (processing || filling) return;
    const inscription = normalize(caption.value);
    if (!items.length && !inscription) { show('Добавьте фотографии или введите надпись.', true); return; }
    discard();
    const revision = change, selection = shape.value, inputs = items.slice();
    processing = true; controls();
    try {
      show(inputs.some(item => !item.silhouette) ? 'Загружаем нейросеть для обработки фото…' : 'Создаём новую композицию…');
      const [source, glyphs, model] = await assets();
      if (inputs.some(item => !item.silhouette)) await JetonVision.load();
      for (const [index, item] of inputs.entries()) {
        if (!activeMode || revision !== change) return;
        if (!item.silhouette) {
          show('ИИ выделяет силуэт на фото ' + (index + 1) + ' из ' + inputs.length + '…');
          try { item.silhouette = await JetonVision.outline(item.file); }
          catch (error) { throw Error('Фото ' + (index + 1) + '. ' + error.message); }
        }
      }
      if (!activeMode || revision !== change) return;
      show('Создаём новую композицию и проверяем контуры…');
      await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
      if (!activeMode || revision !== change) return;
      active = JetonPhotoCompose.build({ shape:selection, model, glyphs, source, caption:inscription,
        inputs:inputs.map(item => ({ name:normalize(item.name), silhouette:item.silhouette })) });
      $('designName').textContent = active.design.name;
      $('tagName').textContent = format(active.geometry.w) + ' × ' + format(active.geometry.h) + ' мм';
      empty.hidden = true;
      renderViews();
      exports(true);
      show('Готово. Мин. просвет между контурами ' + format(active.gap) + ' мм.');
      if(matchMedia('(max-width:700px)').matches)$('product').scrollIntoView({block:'start'});
    } catch (error) {
      if (activeMode && revision === change) show(error.message || 'Не удалось сгенерировать макет.', true);
    } finally { processing = false; controls(); }
  };

  caption.oninput = shape.onchange = discard;

  function switchMode(open) {
    if (!base || activeMode === open) return;
    if (open) { JetonAI.close(); JetonEditor.close(); }
    activeMode = open;
    loadVersion++;
    discard();
    document.body.classList.toggle('custom-mode', open);
    document.body.classList.toggle('photo-mode', open);
    $('catalogMain').hidden = $('composeToggle').hidden = $('customToggle').hidden = open;
    $('catalogHeading').textContent = open ? 'Макет по фото' : 'Каталог';
    form.hidden = svgButton.hidden = mp4Button.hidden = !open;
    $('ai').hidden = true;
    empty.hidden = !open;
    toggle.textContent = open ? 'Открыть каталог' : 'Макет по фото';
    toggle.setAttribute('aria-expanded', String(open));
    if (open) {
      svgButton.textContent = 'SVG';
      svgButton.title = 'Векторный SVG 1:1 для CorelDRAW';
      planZoom = 1;
    } else { updateTitle(); loadSelection(); }
  }

  toggle.onclick = () => switchMode(!activeMode);

  function setup(catalog) {
    base = catalog.find(tag => tag.id === 'd090');
    toggle.hidden = !base;
    const params = new URLSearchParams(location.search);
    if (base && !params.has('catalog') && !params.has('demo') && !params.has('ai')) switchMode(true);
  }

  return { setup, isActive: () => activeMode };
})();
