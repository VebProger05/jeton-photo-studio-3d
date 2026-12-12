'use strict';

window.JetonExport = (() => {
  // Illustrator 3 path operators in a self-contained editable PostScript file.
  function illustrator({ geometry }) {
    const pt = 72 / 25.4, margin = 5 * pt;
    const xMax = geometry.w * pt + 2 * margin, yMax = geometry.h * pt + 2 * margin;
    const mm = value => (value * pt + margin).toFixed(4);
    const lines = [
      '%!PS-Adobe-3.0 EPSF-3.0', '%%Creator: Jeton Constructor', '%%Title: Laser cut paths',
      '%%BoundingBox: 0 0 ' + Math.ceil(xMax) + ' ' + Math.ceil(yMax),
      '%%HiResBoundingBox: 0 0 ' + xMax.toFixed(5) + ' ' + yMax.toFixed(5),
      '%%DocumentNeededResources: procset Adobe_Illustrator_AI3 1.0 0',
      '%%DocumentSuppliedResources: procset Adobe_Illustrator_AI3 1.0 0',
      '%%TemplateBox: 0 0 ' + Math.ceil(xMax) + ' ' + Math.ceil(yMax),
      '%AI3_Margin:0 0 0 0', '%%EndComments', '%%BeginProlog',
      '%%BeginResource: procset Adobe_Illustrator_AI3 1.0 0',
      '/m {moveto} bind def /l {lineto} bind def /s {closepath stroke} bind def',
      '/G {setgray} bind def /w {setlinewidth} bind def /j {setlinejoin} bind def',
      '%%EndResource', '%%EndProlog', '%%Page: 1 1', '0 G 0.3 w 1 j',
    ];
    for (const { ring } of geometry.profiles) {
      ring.forEach(([x, y], i) => lines.push(mm(x) + ' ' + mm(y) + (i ? ' l' : ' m')));
      lines.push('s');
    }
    lines.push('showpage', '%%Trailer', '%%EOF', '');
    return new Blob([lines.join('\n')], { type: 'application/postscript' });
  }

  return { illustrator };
})();
