'use strict';

window.JetonVision = (() => {
  const size = 320;
  const mean = [.485, .456, .406];
  const deviation = [.229, .224, .225];
  let sessionPromise;

  function load() {
    if (sessionPromise) return sessionPromise;
    sessionPromise = (async () => {
      const ort = await import('./vendor/vision/ort.wasm.min.mjs');
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.wasmPaths = new URL('./vendor/vision/', location.href).href;
      const model = await ort.InferenceSession.create('./models/u2netp.onnx', { executionProviders:['wasm'] });
      return { ort, model };
    })().catch(error => { sessionPromise = null; throw error; });
    return sessionPromise;
  }

  async function raster(blob) {
    if (blob.size > 12 * 1024 * 1024) throw Error('Размер одной картинки должен быть до 12 МБ.');
    let image;
    try { image = await createImageBitmap(blob); }
    catch { throw Error('Картинка не открылась. Попробуйте PNG, JPEG или WebP.'); }
    try {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext('2d', { willReadFrequently:true });
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, size, size);
      ctx.drawImage(image, 0, 0, size, size);
      return { rgba:ctx.getImageData(0, 0, size, size).data, aspect:image.width / image.height };
    } finally { image.close(); }
  }

  function getMask(prob) {
    let low = Infinity, high = -Infinity;
    for (const p of prob) { low = Math.min(low, p); high = Math.max(high, p); }
    if (!Number.isFinite(high - low) || high - low < .08) throw Error('ИИ не нашёл различимый объект.');
    const side = size + 4;
    const gray = new Uint8Array(side * side).fill(255);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) gray[(y+2)*side+x+2] = Math.round(255 * (high - prob[y*size+x]) / (high-low));
    }
    return { gray, side };
  }

  function vectorize(prob, aspect) {
    const { gray, side } = getMask(prob);
    for (const threshold of [121, 102, 150]) {
      try {
        const rings = JetonGeometry.tracePixels(gray, side, side, threshold).sort((a,b) => Math.abs(area(b))-Math.abs(area(a)));
        const largest = rings[0];
        const coverage = Math.abs(area(largest)) / (size * size);
        if (coverage > .91 || coverage < .004) continue;
        const ring = largest.map(([x, y]) => [x * aspect, -y]);
        const { w, h } = bounds([ring]);
        return { ring, ratio:w/h, coverage };
      } catch { /* Try the next foreground threshold. */ }
    }
    throw Error('Не удалось выделить силуэт. Лучше работает фото с заметным объектом и простым фоном.');
  }

  async function outline(blob) {
    const [{ ort, model }, { rgba, aspect }] = await Promise.all([load(), raster(blob)]);
    const pixels = size * size;
    const input = new Float32Array(pixels * 3);
    let peak = 1;
    for (let p = 0; p < pixels; p++) peak = Math.max(peak, rgba[4*p], rgba[4*p+1], rgba[4*p+2]);
    for (let c = 0; c < 3; c++) {
      for (let p = 0; p < pixels; p++) input[c*pixels+p] = (rgba[4*p+c]/peak - mean[c]) / deviation[c];
    }
    const tensor = new ort.Tensor('float32', input, [1,3,size,size]);
    const result = await model.run({ [model.inputNames[0]]:tensor });
    try { return vectorize(result[model.outputNames[0]].data, aspect); }
    finally { for (const output of Object.values(result)) output.dispose?.(); tensor.dispose?.(); }
  }

  return { load, outline };
})();
