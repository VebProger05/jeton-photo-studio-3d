'use strict';

window.JetonPhotoCompose = (() => {
  const formats = {
    standard:{ w:33, h:58, name:'Жетон · 33 × 58 мм' },
    wide:{ w:46, h:66, name:'Широкий жетон · 46 × 66 мм' },
  };

  function propose(plates, caption, w, h, model) {
    const aspects = plates.map(item => Math.min(1, item.silhouette.ratio / 1.5));
    const average = aspects.reduce((sum, ratio) => sum + ratio, 0) / Math.max(1, aspects.length);
    const minimum = aspects.length ? Math.min(...aspects) : 0;
    const longest = Math.max(0, ...plates.map(item => item.name.length));
    const random = Array.from(crypto.getRandomValues(new Uint32Array(7)), value => value / 4294967296);
    let values = [plates.length / 4, w / 46, h / 66, average, minimum, longest / 16, caption.length / 36, ...random];
    model.layers.forEach(({ weights, bias }, index) => {
      values = bias.map((offset, node) => {
        const sum = values.reduce((total, value, input) => total + value * weights[input][node], offset);
        return index === model.layers.length - 1 ? Math.max(0, Math.min(1, sum)) : Math.tanh(sum);
      });
    });
    const [columns, captionSide, fill, turn, shiftX, shiftY, rhythm] = values;
    return { columns, captionSide, fill, turn, shiftX, shiftY, rhythm };
  }

  function blank(template, format) {
    const {w, h, name} = format;
    const shoulder = w * .141;
    const bulge = 2 * shoulder / w;
    const owner = template.blank[0].owner;
    const outline = { owner, vertices:[{x:w,y:shoulder},{x:w,y:h-shoulder,bulge},
      {x:0,y:h-shoulder},{x:0,y:shoulder,bulge}] };
    const radius = 2, holeY = h - 4.5;
    const mount = { owner, vertices:[{x:w/2-radius,y:holeY,bulge:1},{x:w/2+radius,y:holeY,bulge:1}] };
    return { tag:{name, width:w, height:h, blankToLocal:[1,0,0,1,0,0]}, template:{...template, blank:[outline,mount]} };
  }

  function measure(value, glyphs, height = 2.5) {
    return Array.from(value.toUpperCase()).reduce((sum, char, i) => {
      const advance = char === ' ' ? .32 : glyphs[char]?.width ?? .9;
      return sum + advance * height + (i ? .79 : 0);
    }, 0);
  }

  function wrap(text, glyphs, width) {
    if (!text) return [];
    const words = text.split(' ');
    const rows = [];
    let line = '';
    for (const word of words) {
      const candidate = line ? line + ' ' + word : word;
      if (line && measure(candidate, glyphs, 2.58) > width) { rows.push(line); line = word; }
      else line = candidate;
    }
    if (line) rows.push(line);
    if (rows.length > 3) throw Error('Для этой заготовки сократите общую надпись или выберите широкий жетон.');
    return rows;
  }

  function letterLine(text, glyphs, { x, y, width, cap, raise = 0 }) {
    return JetonGeometry.layoutLine(text, glyphs, {
      y, width, center:x, cap, minimumCap:2.16, condense:.75, tracking:.85, wordSpace:.58,
      curveRadius:width*.61, rise:raise, label:text,
    });
  }

  function portraitRows(inputs, glyphs, width, design) {
    const canShare = (a,b) => [a,b].every(item => measure(item.name, glyphs, 2.25) < width*.54-1.6);
    if (inputs.length < 2) return inputs.map(item => [item]);
    if (inputs.length === 2) return design.columns > .45 && canShare(...inputs) ? [inputs] : [[inputs[0]], [inputs[1]]];
    if (inputs.length === 3 && design.columns < .5 && canShare(inputs[1], inputs[2])) return [[inputs[0]], inputs.slice(1)];
    if (inputs.length === 4 && design.columns < .40 && canShare(inputs[1], inputs[2])) {
      return [[inputs[0]], inputs.slice(1,3), [inputs[3]]];
    }
    const rows = [];
    for (let i = 0; i < inputs.length; i++) {
      if (inputs[i+1] && canShare(inputs[i], inputs[i+1])) { rows.push(inputs.slice(i,i+2)); i++; }
      else rows.push([inputs[i]]);
    }
    return rows;
  }

  function placeSilhouette(ring, cell, angle, fill, moveX, moveY) {
    const before = bounds([ring]);
    const cx = before.x + before.w/2, cy = before.y + before.h/2;
    const cosine = Math.cos(angle), sine = Math.sin(angle);
    const rotated = ring.map(([x, y]) => [(x-cx)*cosine-(y-cy)*sine, (x-cx)*sine+(y-cy)*cosine]);
    const after = bounds([rotated]);
    const scale = fill * Math.min(cell.w / after.w, cell.h / after.h);
    const x = cell.x + cell.w/2 + (cell.w - after.w*scale)*moveX;
    const y = cell.y + cell.h/2 + (cell.h - after.h*scale)*moveY;
    return rotated.map(([a, b]) => [x + (a - after.x - after.w/2)*scale, y + (b - after.y - after.h/2)*scale]);
  }

  function composition(inputs, caption, glyphs, shape, design) {
    const {w,h} = shape;
    const width = w - 6, lineStep = 5.85;
    const rows = wrap(caption, glyphs, width);
    const portraits = portraitRows(inputs, glyphs, width, design);
    const captionAtTop = design.captionSide > .49;
    const reserved = rows.length ? rows.length * lineStep + .55 : 0;
    const low = 5.3, high = h - 10.1;
    const baseLine = portraits.length ? (captionAtTop ? high - 4.5 : low + (rows.length-1)*lineStep) :
      h * (.50 + (design.shiftY - .5) * .14) + (rows.length-1)*lineStep/2;
    const cut = rows.flatMap((line, i) => letterLine(line, glyphs, { x:w/2, y:baseLine-i*lineStep, width,
      cap:3.85 + .48*design.rhythm, raise:(design.turn-.5)*.8 }));
    if (!portraits.length) return cut;

    const start = low + (captionAtTop ? 0 : reserved);
    const end = high - (captionAtTop ? reserved : 0);
    const rowHeight = (end - start) / portraits.length;
    if (rowHeight < 8.5) throw Error('Для этих исходников выберите широкий жетон или сократите общую надпись.');
    for (const [rowIndex, row] of portraits.entries()) {
      const y = end - rowHeight * (rowIndex + 1);
      const cellWidth = width / row.length;
      const placed = row.map((item, index) => {
        const x = 3 + index * cellWidth;
        const labelSpace = item.name ? (rowHeight > 13 ? 4.4 : 3.65) : .5;
        const inset = (item.silhouette.coverage > .5 ? 1.3 : .9);
        const cell = {x:x+inset, y:y+labelSpace+.5, w:cellWidth-2*inset, h:rowHeight-labelSpace-1.2};
        const sign = (rowIndex + index)%2 ? -1 : 1;
        const angle = sign * (design.turn-.5) * .31;
        const fill = .78 + design.fill*.18;
        const image = placeSilhouette(item.silhouette.ring, cell, angle, fill, sign*(design.shiftX-.5)*.60, (design.shiftY-.5)*.42);
        return { image, name:item.name, center:x+cellWidth/2 };
      });
      const cap = rowHeight > 13 ? 3.02 : 2.55;
      const labelY = Math.max(y+.48, Math.min(...placed.map(item=>bounds([item.image]).y))-cap-1.12);
      for (const {image,name,center} of placed) {
        cut.push(...JetonGeometry.stencil([image]));
        if (name) cut.push(...letterLine(name, glyphs, {x:center, y:labelY, width:cellWidth-2.32, cap, raise:0}));
      }
    }
    return cut;
  }

  function build({ shape, inputs, caption, model, glyphs, source }) {
    const format = formats[shape];
    if (!format) throw Error('Выберите форму жетона.');
    const {tag, template} = blank(source, format);
    let failure;
    for (let attempt = 0; attempt < 5; attempt++) {
      const design = propose(inputs, caption, format.w, format.h, model);
      try {
        const cut = composition(inputs, caption, glyphs, format, design);
        const result = JetonGeometry.assembleContours(tag, template, cut);
        const title = caption || inputs.map(item => item.name).filter(Boolean).join(' · ') || 'Жетон по фото';
        return { ...result, tag, filename:'Jeton_' + format.w + 'x' + format.h,
          design:{name:title, movieTitle:'Жетон по фото', islands:0, gap:result.gap},
          path:shapePath(result.geometry.profiles), plateProfiles:result.geometry.profiles };
      } catch (error) { failure = error; }
    }
    throw failure;
  }

  return { build };
})();
