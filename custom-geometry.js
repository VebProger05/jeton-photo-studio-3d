'use strict';

window.JetonGeometry = (() => {
  const nominalGap = 0.55;
  const bridgeWidth = 0.68;
  const clipScale = 10000;
  const identity = [1, 0, 0, 1, 0, 0];

  function toClip(ring) {
    return ring.map(([x, y]) => ({ X: Math.round(x * clipScale), Y: Math.round(y * clipScale) }));
  }

  function fromClip(ring) {
    return ring.map(({ X, Y }) => [X / clipScale, Y / clipScale]);
  }

  function sortedRings(rings) {
    return rings.slice().sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)));
  }

  function intervals(ring, position, axis) {
    const along = 1 - axis;
    const intersections = [];
    ring.forEach((start, i) => {
      const end = ring[(i + 1) % ring.length];
      if ((start[axis] > position) !== (end[axis] > position)) {
        const t = (position - start[axis]) / (end[axis] - start[axis]);
        intersections.push(start[along] + t * (end[along] - start[along]));
      }
    });
    intersections.sort((a, b) => a - b);
    return Array.from({ length: intersections.length / 2 }, (_, i) => intersections.slice(i * 2, i * 2 + 2));
  }

  function bridgeFor(hole, outside, preferSide) {
    const { x, y, w, h } = bounds([hole]);
    const box = [[x, w], [y, h]];
    const candidates = [];
    for (const axis of [0, 1]) {
      const [start, span] = box[axis];
      for (const position of [start + span * 0.5, start + span * 0.36, start + span * 0.64]) {
        const outerIntervals = intervals(outside, position, axis);
        for (const [lo, hi] of intervals(hole, position, axis)) {
          const exterior = outerIntervals.find(([a, b]) => a < lo && b > hi);
          if (!exterior) continue;
          const [a, b] = exterior;
          const half = bridgeWidth / 2;
          for (const [from, to, wall] of [[a - half, hi, lo - a], [lo, b + half, b - hi]]) {
            const rect = [[from, position - half], [to, position - half],
              [to, position + half], [from, position + half]];
            const directionPenalty = preferSide && axis === 0 ? .8 : 0;
            candidates.push({ score: wall + directionPenalty + Math.abs(position - (start + span / 2)) * .7,
              ring: axis === 1 ? rect : rect.map(([u, v]) => [v, u]).reverse() });
          }
        }
      }
    }
    candidates.sort((a, b) => a.score - b.score);
    if (!candidates.length) throw Error('В рисунке остался замкнутый участок. Упростите изображение.');
    return candidates[0].ring;
  }

  function stencil(rings, preferSide = false) {
    const C = window.ClipperLib;
    const fill = C.PolyFillType.pftEvenOdd;
    const paths = sortedRings(C.Clipper.SimplifyPolygons(rings.map(toClip), fill).map(fromClip));
    const bridges = [];
    paths.forEach((ring, i) => {
      const enclosing = paths.slice(0, i).filter(parent => inside(ring[0], parent));
      if (enclosing.length % 2) bridges.push(bridgeFor(ring, enclosing.at(-1), preferSide));
    });
    if (!bridges.length) return paths;

    const clipper = new C.Clipper(C.Clipper.ioStrictlySimple);
    clipper.AddPaths(paths.map(toClip), C.PolyType.ptSubject, true);
    clipper.AddPaths(bridges.map(toClip), C.PolyType.ptClip, true);
    const cut = new C.Paths();
    clipper.Execute(C.ClipType.ctDifference, cut, fill, C.PolyFillType.pftNonZero);
    return C.Clipper.CleanPolygons(cut, 3).filter(ring => ring.length >= 3).map(fromClip);
  }

  function layoutLine(value, glyphs, line) {
    const center = line.center ?? 12;
    const curveRadius = line.curveRadius ?? 10;
    const characters = Array.from(value.normalize('NFC').trim().replace(/\s+/gu, ' ').toUpperCase());
    if (!characters.length) return [];
    const letters = characters.map(char => {
      if (char === ' ') return { width: .32, rings: [], space: true };
      if (!glyphs[char]) throw Error('Символ «' + char + '» недоступен. Используйте буквы, цифры и обычные знаки.');
      return { ...glyphs[char], char };
    });
    const tracking = letters.map((glyph, i) => {
      const next = letters[i + 1];
      if (!next) return 0;
      return glyph.space || next.space ? (line.wordSpace ?? .54) : (line.tracking ?? 1.06);
    });
    const space = tracking.reduce((total, gap) => total + gap, 0);
    const outlines = letters.reduce((total, glyph) => total + glyph.width, 0);
    const available = line.width - space;
    const cap = Math.min(line.cap, available / (outlines * (line.condense ?? .86)));
    if (cap < (line.minimumCap ?? 2.45)) throw Error('Строка «' + line.label + '» слишком длинная для выбранной формы.');
    const xScale = Math.min(cap, available / outlines);
    const width = outlines * xScale + space;
    let left = -width / 2;
    const result = [];
    for (const [i, glyph] of letters.entries()) {
      const glyphWidth = glyph.width * xScale;
      const dx = left + glyphWidth / 2;
      left += glyphWidth + tracking[i];
      if (!glyph.rings.length) continue;
      const baseline = line.y + line.rise * (1 - (dx / curveRadius) ** 2);
      const angle = Math.atan(-2 * line.rise * dx / (curveRadius * curveRadius));
      const cosine = Math.cos(angle);
      const sine = Math.sin(angle);
      const glyphRings = glyph.rings.map(ring => {
        const floatingAccent = /^[ЁЙ]$/.test(glyph.char) && ring.every(point => point[1] > 1);
        const punctuationDot = /^[!?;]$/.test(glyph.char) && ring.every(point => point[1] < .3);
        const offsetY = floatingAccent ? .37 : punctuationDot ? -.34 : 0;
        const box = bounds([ring]);
        const offsetX = floatingAccent && glyph.char === 'Ё' ? .24 * Math.sign(box.x + box.w / 2 - glyph.width / 2) : 0;
        return ring.map(([x, y]) => [x * xScale - glyphWidth / 2 + offsetX, y * cap + offsetY]);
      });
      for (const ring of stencil(glyphRings, /^[АA]$/.test(glyph.char))) {
        result.push(ring.map(([x, y]) => [center + dx + x * cosine - y * sine, baseline + x * sine + y * cosine]));
      }
    }
    return result;
  }

  function pointSegmentDistance(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const lengthSq = dx * dx + dy * dy;
    const t = lengthSq ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSq)) : 0;
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
  }

  function boxDistance(a, b) {
    return Math.hypot(Math.max(a.x - b.x - b.w, b.x - a.x - a.w, 0),
      Math.max(a.y - b.y - b.h, b.y - a.y - a.h, 0));
  }

  function ringDistance(a, b, best) {
    for (let i = 0; i < a.length; i++) {
      const u = a[i], v = a[(i + 1) % a.length];
      const segment = bounds([[u, v]]);
      for (let j = 0; j < b.length; j++) {
        const p = b[j], q = b[(j + 1) % b.length];
        if (boxDistance(segment, bounds([[p, q]])) > best) continue;
        if (touch(u, v, p, q)) return 0;
        best = Math.min(best, pointSegmentDistance(u, p, q), pointSegmentDistance(v, p, q),
          pointSegmentDistance(p, u, v), pointSegmentDistance(q, u, v));
      }
    }
    return best;
  }

  function validate(geometry) {
    const [outline, ...holes] = geometry.profiles;
    let shortest = Infinity;
    const boxes = geometry.profiles.map(profile => bounds([profile.ring]));
    for (const [index, cut] of holes.entries()) {
      const ring = cut.ring;
      if (!inside(ring[0], outline.ring) || Math.abs(area(ring)) < .07) {
        throw Error('Обнаружен слишком мелкий контур или выход за край жетона.');
      }
      for (let j = 0; j <= index; j++) {
        const other = geometry.profiles[j].ring;
        if (j > 0 && (inside(ring[0], other) || inside(other[0], ring))) {
          throw Error('Один из участков металла отделён от жетона. Упростите рисунок.');
        }
        if (boxDistance(boxes[index + 1], boxes[j]) > shortest) continue;
        shortest = ringDistance(ring, other, shortest);
      }
    }
    if (shortest < nominalGap - .0001) {
      throw Error('Между контурами осталось ' + format(shortest) + ' мм. Требуется от ' + format(nominalGap) + ' мм.');
    }
    return shortest;
  }

  function placeStar(groups, rings, width) {
    const { x, y, w, h } = bounds(rings);
    const scale = width / Math.max(w, h);
    return groups.map(({ vertices }) => ({ vertices: vertices.map(point => ({ ...point,
      x: 12 + (point.x - x - w / 2) * scale,
      y: 22.25 + (point.y - y - h / 2) * scale,
    })) }));
  }

  function placeBitmap(rings, width) {
    const { x, y, w, h } = bounds(rings);
    const scale = width / Math.max(w, h);
    return stencil(rings.map(ring => ring.map(([a, b]) => [12 + (a - x - w / 2) * scale,
      22.25 - (b - y - h / 2) * scale])));
  }

  function build({ tag, template, star, glyphs, values, imageRings }) {
    const lines = [
      { y: 32.0, rise: 1.15, width: 20.2, cap: 3.45, label: 'Верхняя дуга' },
      { y: 11.9, rise: -1.35, width: 19.8, cap: 3.45, label: 'Нижняя дуга' },
      { y: 5.3, rise: -1.1, width: 19.0, cap: 3.25, label: 'Доп. строка' },
    ];
    const letters = values.text.flatMap((value, i) => layoutLine(value, glyphs, lines[i]));
    const motif = values.motif === 'star' ? placeStar(star.groups, star.rings, values.size) : [];
    const bitmap = values.motif === 'star' ? [] : placeBitmap(imageRings, values.size);
    return assembleContours(tag, template, letters.concat(bitmap), motif);
  }

  function assembleContours(tag, template, rings, fixed = []) {
    const groups = fixed.concat(rings.map(ring => ({ vertices: ring.map(([x, y]) => ({ x: number(x), y: number(y) })) })));
    const [external, ...mounts] = template.blank;
    const owner = external.owner;
    const entities = fixedEntities(mounts, tag.blankToLocal, 'BLANK', owner, template.nextHandle);
    const firstCut = template.nextHandle + mounts.length;
    entities.push(...fixedEntities(groups, identity, 'CUT', owner, firstCut));
    entities.push(...fixedEntities([external], tag.blankToLocal, 'BLANK', owner, firstCut + groups.length));
    const body = dxfPairText(entities) + dxfPairText(template.suffix);
    const geometry = readDXF(dxfPairText(template.prefix) + body);
    const gap = validate(geometry);
    const file = new Blob([dxfPairText(catalogHeader(template.prefix, geometry, firstCut + groups.length + 1)), body],
      { type: 'application/dxf' });
    return { file, geometry, gap };
  }

  function adjustCuts(rings, inset) {
    const C = window.ClipperLib;
    return rings.flatMap(ring => {
      if (!inset) return [ring];
      const path = toClip(ring);
      if (!C.Clipper.Orientation(path)) path.reverse();
      const offsetter = new C.ClipperOffset(2, 22);
      const output = new C.Paths();
      offsetter.AddPath(path, C.JoinType.jtRound, C.EndType.etClosedPolygon);
      offsetter.Execute(output, -inset * clipScale);
      return output.map(fromClip).filter(profile => Math.abs(area(profile)) > .10);
    });
  }

  function simplifyOpen(points, epsilon) {
    let far = epsilon, index = -1;
    for (let i = 1; i < points.length - 1; i++) {
      const gap = pointSegmentDistance(points[i], points[0], points.at(-1));
      if (gap > far) { far = gap; index = i; }
    }
    if (index < 0) return [points[0], points.at(-1)];
    return simplifyOpen(points.slice(0, index + 1), epsilon).slice(0, -1)
      .concat(simplifyOpen(points.slice(index), epsilon));
  }

  function simplifyClosed(points, epsilon) {
    const half = Math.floor(points.length / 2);
    return simplifyOpen(points.slice(0, half + 1), epsilon).slice(0, -1)
      .concat(simplifyOpen(points.slice(half).concat([points[0]]), epsilon).slice(0, -1));
  }

  // Marching squares joins on shared pixel edges before fitting to the blank.
  function tracePixels(values, width, height, threshold) {
    const points = new Map(), neighbors = new Map();
    const corners = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const edges = [[0, 1], [1, 2], [3, 2], [0, 3]];
    const table = [[], [[0, 3]], [[0, 1]], [[3, 1]], [[1, 2]], [[0, 3], [1, 2]], [[0, 2]], [[3, 2]],
      [[3, 2]], [[0, 2]], [[0, 1], [3, 2]], [[1, 2]], [[3, 1]], [[0, 1]], [[0, 3]], []];
    for (let y = 0; y < height - 1; y++) {
      for (let x = 0; x < width - 1; x++) {
        const id = y * width + x;
        const v = [values[id], values[id + 1], values[id + width + 1], values[id + width]];
        let flags = 0;
        v.forEach((value, i) => { if (value < threshold) flags |= 1 << i; });
        if (!table[flags].length) continue;
        const keys = [id * 2, (id + 1) * 2 + 1, (id + width) * 2, id * 2 + 1];
        for (const pair of table[flags]) {
          pair.forEach((edge, i) => {
            const key = keys[edge];
            if (!points.has(key)) {
              const [a, b] = edges[edge];
              const t = Math.max(.001, Math.min(.999, (threshold - v[a]) / (v[b] - v[a])));
              const [u, w] = corners[a], [r, s] = corners[b];
              points.set(key, [x + u + (r - u) * t, y + w + (s - w) * t]);
              neighbors.set(key, []);
            }
            neighbors.get(key).push(keys[pair[1 - i]]);
          });
        }
      }
    }

    const visited = new Set(), rings = [];
    for (const key of points.keys()) {
      if (visited.has(key)) continue;
      const ring = [];
      let previous = null, current = key;
      while (current !== undefined && !visited.has(current)) {
        visited.add(current);
        ring.push(points.get(current));
        const next = neighbors.get(current).find(id => id !== previous);
        previous = current;
        current = next;
      }
      if (current === key && ring.length >= 7 && Math.abs(area(ring)) >= 15) {
        rings.push(simplifyClosed(ring, .52));
      }
    }
    if (!rings.length) throw Error('На изображении нет контуров при этом пороге.');
    if (rings.length > 50 || rings.flat().length > 4500) throw Error('Слишком много деталей. Нужен контрастный силуэт.');
    return rings;
  }

  async function imagePixels(file) {
    if (file.size > 12 * 1024 * 1024) throw Error('Выберите PNG, JPG или WebP до 12 МБ.');
    let bitmap;
    try { bitmap = await createImageBitmap(file); }
    catch { throw Error('Не удалось открыть изображение. Выберите PNG, JPG или WebP.'); }
    try {
      const scale = Math.min(1, 420 / Math.max(bitmap.width, bitmap.height));
      const w = Math.max(1, Math.round(bitmap.width * scale));
      const h = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w + 4; canvas.height = h + 4;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      context.fillStyle = 'white'; context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 2, 2, w, h);
      const rgba = context.getImageData(0, 0, canvas.width, canvas.height).data;
      const gray = new Uint8Array(canvas.width * canvas.height);
      for (let i = 0; i < gray.length; i++) {
        gray[i] = Math.round(rgba[4 * i] * .2126 + rgba[4 * i + 1] * .7152 + rgba[4 * i + 2] * .0722);
      }
      return { gray, width: canvas.width, height: canvas.height };
    } finally { bitmap.close(); }
  }

  return { build, imagePixels, tracePixels, nominalGap, layoutLine, assembleContours, stencil, adjustCuts };
})();
