'use strict';

function jetonVectorSvg({ w, h, profiles }) {
  const mm = n => Number(n.toFixed(3));
  const layer = (name, items) => `<g id="${name}">` + items.map(({ ring }) => {
    const points = ring.map(([x, y]) => `${mm(x)} ${mm(h - y)}`).join(' L ');
    return `<path d="M ${points} Z"/>`;
  }).join('\n') + '</g>';
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${mm(w)}mm" height="${mm(h)}mm" viewBox="0 0 ${mm(w)} ${mm(h)}" fill="none" stroke="#000000" stroke-width="0.08" stroke-linejoin="round">
${layer('BLANK', profiles.filter(profile => profile.sourceLayer === 'BLANK'))}
${layer('CUT', profiles.filter(profile => profile.sourceLayer !== 'BLANK'))}
</svg>`;
}

if (typeof module !== 'undefined') module.exports = jetonVectorSvg;
