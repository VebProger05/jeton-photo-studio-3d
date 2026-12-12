'use strict';

window.JetonEditor = (() => {
  const toggle = $('customToggle');
  const form = $('customForm');
  const state = $('customStatus');
  const motif = $('customMotif');
  const size = $('customSize');
  const fileInput = $('customImage');
  const threshold = $('customThreshold');
  const lines = ['customTop', 'customBottom', 'customExtra'].map($);
  let baseTag, dataPromise, demoImagePromise, uploadedImage;
  let enabled = false, change = 0, pending, recording = false;

  function setExports(isReady) {
    $('dxf').disabled = $('pdf').disabled = $('ai').disabled = !isReady;
    $('mp4').disabled = !isReady || recording;
  }

  function showState(message, error = false) {
    state.textContent = message;
    state.classList.toggle('error', error);
  }

  function loadDesignAssets() {
    if (dataPromise) return dataPromise;
    const starItem = baseTag.art.find(item => item.id === 'd090-first-art');
    dataPromise = Promise.all([
      loadCatalogDxf(baseTag.blank), loadCatalogDxf(starItem.source),
      assembleTag(baseTag, starItem), jetonAsset('assets/stencil-glyphs.json').then(response => {
        if (!response.ok) throw Error('Не удалось загрузить шрифт.');
        return response.json();
      }),
    ]).then(([template, starFile, preview, glyphs]) => ({
      template, glyphs,
      star: { groups: starItem.indices.map(index => starFile.cuts[index]),
        rings: preview.geometry.profiles.filter(profile => profile.sourceLayer === 'CUT').map(profile => profile.ring) },
    })).catch(error => { dataPromise = null; throw error; });
    return dataPromise;
  }

  function demoImage() {
    if (demoImagePromise) return demoImagePromise;
    demoImagePromise = jetonAsset('assets/flower-ai.png').then(response => {
      if (!response.ok) throw Error('Не удалось загрузить ИИ-изображение.');
      return response.blob();
    }).then(JetonGeometry.imagePixels).catch(error => { demoImagePromise = null; throw error; });
    return demoImagePromise;
  }

  function values() {
    return { motif: motif.value, text: lines.map(input => input.value), size: Number(size.value) };
  }

  async function update(version) {
    const settings = values();
    try {
      const assets = await loadDesignAssets();
      let imageRings;
      if (settings.motif !== 'star') {
        const pixels = await (settings.motif === 'flower' ? demoImage() : uploadedImage);
        if (!pixels) throw Error('Выберите контрастное изображение для трассировки.');
        if (version !== change || !enabled) return;
        const cached = pixels.rings ??= new Map();
        const level = Number(threshold.value);
        if (!cached.has(level)) {
          if (cached.size >= 8) cached.clear();
          cached.set(level, JetonGeometry.tracePixels(pixels.gray, pixels.width, pixels.height, level));
        }
        imageRings = cached.get(level);
      }
      if (version !== change || !enabled) return;
      const { file, geometry, gap } = JetonGeometry.build({ tag: baseTag, ...assets, values: settings, imageRings });
      const label = settings.motif === 'own' ? 'Пользовательский рисунок' : motif.options[motif.selectedIndex].textContent;
      const caption = settings.text.map(line => line.trim().toUpperCase()).filter(Boolean).join(' / ');
      const design = { name: caption ? label + ' · ' + caption : label,
        movieTitle: 'Д.090  /  ' + label, islands: 0, gap };
      active = { tag: baseTag, design, file, geometry, path: shapePath(geometry.profiles),
        plateProfiles: geometry.profiles };
      viewer.clear();
      $('designName').textContent = 'Д.090 · ' + label;
      $('tagName').textContent = format(geometry.w) + ' × ' + format(geometry.h) + ' мм';
      renderViews();
      setExports(true);
      showState('Макет готов. Мин. просвет ' + format(gap) + ' мм.');
    } catch (error) {
      if (version !== change || !enabled) return;
      active = null;
      viewer.clear();
      $('product').hidden = true;
      $('message').textContent = 'Проверьте параметры своего макета.';
      showState(error.message || 'Не удалось собрать макет.', true);
    }
  }

  function schedule(delay = 120) {
    if (!enabled) return;
    clearTimeout(pending);
    setExports(false);
    showState('Собираем контуры…');
    const version = ++change;
    pending = setTimeout(() => update(version), delay);
  }

  function setMode(open) {
    if (!baseTag || enabled === open) return;
    enabled = open;
    clearTimeout(pending);
    change++;
    loadVersion++;
    viewer.clear();
    active = null;
    $('product').hidden = true;
    setExports(false);
    planZoom = 1;
    document.body.classList.toggle('custom-mode', open);
    $('catalogMain').hidden = open;
    form.hidden = !open;
    $('ai').hidden = $('mp4').hidden = !open;
    toggle.textContent = open ? 'Вернуться в каталог' : 'Свой макет';
    toggle.setAttribute('aria-expanded', String(open));
    if (open) {
      $('message').textContent = 'Собираем макет…';
      schedule(0);
    } else {
      updateTitle();
      loadSelection();
    }
  }

  toggle.onclick = () => setMode(!enabled);
  form.onsubmit = event => { event.preventDefault(); schedule(0); };
  lines.forEach(input => input.addEventListener('input', () => schedule()));
  size.oninput = () => { $('customSizeReadout').textContent = format(Number(size.value)) + ' мм'; schedule(); };
  threshold.oninput = () => { $('customThresholdReadout').textContent = threshold.value; schedule(); };
  motif.onchange = () => {
    $('customImageControl').hidden = motif.value !== 'own';
    $('customThresholdControl').hidden = motif.value === 'star';
    schedule(0);
  };
  fileInput.onchange = () => {
    const file = fileInput.files[0];
    if (!file) return;
    uploadedImage = JetonGeometry.imagePixels(file);
    uploadedImage.catch(() => {});
    schedule(0);
  };

  function filename() {
    const names = { star: 'Zvezda', flower: 'Tsvetok_II', own: 'Svoy_Risunok' };
    return 'D090_' + names[motif.value];
  }

  $('ai').onclick = () => {
    if (active && enabled) downloadFile(JetonExport.illustrator(active), filename() + '.ai');
  };

  function setup(catalog) {
    baseTag = catalog.find(tag => tag.id === 'd090');
    toggle.hidden = !baseTag;
    if (baseTag && new URLSearchParams(location.search).get('demo') === '1') setMode(true);
  }

  return { setup, filename, isEnabled: () => enabled, close: () => setMode(false) };
})();
