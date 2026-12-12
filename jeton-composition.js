'use strict';

window.JetonComposition = (() => {
  const themes = {
    petersburg: { name: 'Санкт-Петербург', file: 'petersburg-ai.png', title: ['САНКТ-', 'ПЕТЕРБУРГ'], slug: 'Sankt_Peterburg' },
    flower: { name: 'Полевой цветок', file: 'flower-ai.png', title: ['ПОЛЕВОЙ', 'ЦВЕТОК'], slug: 'Tsvetok' },
  };
  const shapeNames = { oval: 'Жетон · круглое отверстие', d090: 'Д.090 · прорезь' };

  function formatShape(id, base, template) {
    if (id === 'd090') return { tag: base, template };
    const width = 33, height = 58, shoulder = 4.65;
    const owner = template.blank[0].owner;
    const bulge = 2 * shoulder / width;
    const outline = { owner, vertices: [{ x: width, y: shoulder }, { x: width, y: height - shoulder, bulge },
      { x: 0, y: height - shoulder }, { x: 0, y: shoulder, bulge }] };
    const hole = { owner, vertices: [{ x: 14.5, y: 53.55, bulge: 1 }, { x: 18.5, y: 53.55, bulge: 1 }] };
    return { tag: { name: shapeNames.oval, width, height, blankToLocal: [1, 0, 0, 1, 0, 0] },
      template: { ...template, blank: [outline, hole] } };
  }

  function splitPhrase(text) {
    const words = text.split(/\s+/u);
    if (words.length < 2) return [text, ''];
    const splits = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')]);
    return splits.reduce((best, candidate) => Math.abs(best[0].length - best[1].length) <=
      Math.abs(candidate[0].length - candidate[1].length) ? best : candidate);
  }

  function placePicture(rings, w, h, theme) {
    const box = bounds(rings);
    const maxW = w * (theme === 'petersburg' ? .804 : .66);
    const maxH = h * .305;
    const scale = Math.min(maxW / box.w, maxH / box.h);
    return JetonGeometry.stencil(rings.map(ring => ring.map(([x, y]) => [
      w / 2 + (x - box.x - box.w / 2) * scale,
      h * .460 - (y - box.y - box.h / 2) * scale,
    ]))).filter(ring => Math.abs(area(ring)) > .13);
  }

  function separatePicture(rings, scale) {
    return rings.map(ring => {
      const {x, y, w, h} = bounds([ring]);
      const cx = x + w / 2, cy = y + h / 2;
      return ring.map(([a, b]) => [cx + (a - cx) * scale, cy + (b - cy) * scale]);
    });
  }

  function compose({ form, theme, phrase, base, template, glyphs, pixels }) {
    if (!themes[theme] || !shapeNames[form]) throw Error('Выберите форму и изображение.');
    const inscription = phrase.normalize('NFC').trim().replace(/\s+/gu, ' ');
    if (!inscription) throw Error('Введите надпись.');
    const { tag, template: blank } = formatShape(form, base, template);
    const w = tag.width, h = tag.height;
    const compact = form === 'd090';
    const [upper, lower] = splitPhrase(inscription);
    const [first, second] = themes[theme].title;
    const slots = [
      { text:first, baseline: .754, cap: 4.85, width: .80, rise: .52 },
      { text:second, baseline: .661, cap: 3.89, width: .861, rise: 0, condense:.70, tracking:compact ? .94 : 1.04 },
      { text:upper, baseline: lower ? .213 : .155, cap: 4.15, width: .82, rise: -.34 },
      { text:lower, baseline: .109, cap: 4.6, width: .81, rise: -.35 },
    ];
    const letters = slots.flatMap(row => JetonGeometry.layoutLine(row.text, glyphs, {
      y: row.baseline * h, center: w / 2, curveRadius: w * .46, rise: row.rise * w / 33,
      cap: row.cap * w / 33, width: row.width * w, tracking: row.tracking ?? (compact ? .89 : 1.12),
      wordSpace: .58, condense: row.condense ?? .79, minimumCap: compact ? 2.1 : 2.55, label: row.text,
    }));
    let failure;
    for (const threshold of [128, 112, 145]) {
      try {
        const rings = JetonGeometry.tracePixels(pixels.gray, pixels.width, pixels.height, threshold);
        const motif = placePicture(rings, w, h, theme);
        if (!motif.length) throw Error('Рисунок получился слишком мелким.');
        const adjustments = [[1,0],[.955,0],[.93,0],[1,.13],[1,.20],[1,.28],[1,.36]];
        for (const [scale, inset] of adjustments) {
          const cuts = inset ? JetonGeometry.adjustCuts(motif, inset) : scale === 1 ? motif : separatePicture(motif, scale);
          if (!cuts.length) continue;
          try {
            const result = JetonGeometry.assembleContours(tag, blank, letters.concat(cuts));
            const name = themes[theme].name + ' · ' + inscription;
            return { ...result, tag, filename: themes[theme].slug + '_' + (compact ? '24x43' : '33x58'),
              design: { name, movieTitle: name, islands:0, gap:result.gap },
              path: shapePath(result.geometry.profiles), plateProfiles: result.geometry.profiles };
          } catch (error) { failure = error; }
        }
      } catch (error) { failure = error; }
    }
    throw Error(failure?.message || 'Рисунок не удалось разместить на заготовке.');
  }

  return { themes, shapeNames, compose };
})();
