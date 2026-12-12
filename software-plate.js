'use strict';

window.JetonSoftware3D = (() => {
  const canvas = $('softwareSurface');
  const angles = [...$('scene').querySelectorAll('[data-view]')];
  const spinButton = $('spin');
  const views = { front:[0,.015], side:[Math.PI/2,0], top:[0,.86], bottom:[0,-.86], back:[Math.PI,0], light:[0,0] };
  let plate, yaw = .27, pitch = -.10, zoom = 1, spinning = false, frame, lastFrame, pointer, encoderScript;

  function projectPlate(value) {
    const {w,h} = value.geometry;
    const rings = value.plateProfiles.map(({ring}, i) => ({
      vertices:ring.map(([x,y]) => [x-w/2,y-h/2]),
      orientation:Math.sign(area(ring)) * (i ? -1 : 1),
    }));
    return {w,h,rings};
  }

  function paint(ctx, model, width, height, yaw, pitch, zoom = 1, backlit = false, limits = null) {
    const scene = ctx.createRadialGradient(width*.43,height*.36,0,width*.50,height*.51,Math.max(width,height)*.72);
    scene.addColorStop(0,'#fafdfb'); scene.addColorStop(1,'#d4e1da');
    ctx.fillStyle = scene; ctx.fillRect(0,0,width,height);
    const free=limits ? height-limits.top-limits.bottom : height;
    const scale = Math.min(width*.69/model.w,height*.68/model.h,free*.94/model.h)*zoom;
    const centerX = width*.50, centerY = limits ? limits.top+free*.5 : height*.51;
    const c = Math.cos(yaw), s = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const project = ([x,y], z) => {
      const depth = -x*s + z*c;
      return [centerX+(x*c+z*s)*scale, centerY-(y*cp-depth*sp)*scale, y*sp+depth*cp];
    };
    const near = c*cp >= 0 ? .6 : -.6;
    const wall = [];
    const face = new Path2D();
    for (const {vertices,orientation} of model.rings) {
      const front = vertices.map(point => project(point,near));
      const back = vertices.map(point => project(point,-near));
      face.moveTo(front[0][0],front[0][1]);
      front.slice(1).forEach(([x,y]) => face.lineTo(x,y));
      face.closePath();
      for (let i=0;i<vertices.length;i++) {
        const j=(i+1)%vertices.length;
        const [ax,ay]=vertices[i], [bx,by]=vertices[j];
        const distance=Math.hypot(bx-ax,by-ay);
        if (distance<1e-8) continue;
        const nx=(by-ay)*orientation/distance, ny=(ax-bx)*orientation/distance;
        if (-nx*s*cp+ny*sp<=1e-7) continue;
        const points=[front[i],front[j],back[j],back[i]];
        const depth=points.reduce((sum,point)=>sum+point[2],0)/4;
        const shade=Math.round(68+27*(ny*.45-nx*.45));
        wall.push({points,depth,shade});
      }
    }
    wall.sort((a,b)=>a.depth-b.depth);
    for (const {points,shade} of wall) {
      ctx.beginPath(); ctx.moveTo(points[0][0],points[0][1]);
      points.slice(1).forEach(([x,y])=>ctx.lineTo(x,y)); ctx.closePath();
      ctx.fillStyle=`rgb(${shade-15} ${shade} ${shade-5})`; ctx.strokeStyle=ctx.fillStyle;
      ctx.lineWidth=.55; ctx.fill(); ctx.stroke();
    }
    const reflection = ctx.createLinearGradient(centerX-width*.27,centerY-height*.32,centerX+width*.28,centerY+height*.37);
    const gloss = Math.round(32*Math.abs(c));
    reflection.addColorStop(0,backlit ? '#38554d' : `rgb(${166+gloss} ${181+gloss} ${177+gloss})`);
    reflection.addColorStop(.42,backlit ? '#1f3830' : `rgb(${128+gloss} ${146+gloss} ${141+gloss})`);
    reflection.addColorStop(.46,backlit ? '#283e37' : `rgb(${147+gloss} ${165+gloss} ${160+gloss})`);
    reflection.addColorStop(1,backlit ? '#19332b' : '#688078');
    ctx.fillStyle=reflection; ctx.fill(face,'evenodd');
    ctx.strokeStyle='#405a51'; ctx.lineWidth=.85; ctx.stroke(face);
  }

  function draw() {
    if (!plate || canvas.hidden) return;
    const rect=canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr=Math.min(devicePixelRatio || 1,1.5);
    const w=Math.round(rect.width*dpr), h=Math.round(rect.height*dpr);
    if (canvas.width!==w || canvas.height!==h) { canvas.width=w; canvas.height=h; }
    const compact=rect.width<565||rect.height<535;
    const limits=compact?{top:($('scene').querySelector('.scene-info').offsetHeight+19)*dpr,bottom:($('scene').querySelector('.angles').offsetHeight+18)*dpr}:null;
    paint(canvas.getContext('2d'),plate,w,h,yaw,pitch,zoom,canvas.dataset.backlit==='1',limits);
  }

  function spin(now) {
    if (!spinning || !plate) return;
    if (document.body.classList.contains('figure-mode')) {stopSpin();return;}
    yaw+=Math.min(45,now-lastFrame)*.00057;
    lastFrame=now; draw(); frame=requestAnimationFrame(spin);
  }

  function stopSpin() { spinning=false; cancelAnimationFrame(frame); spinButton.setAttribute('aria-pressed','false'); }

  angles.forEach(button => button.addEventListener('click', () => {
    if (!plate) return;
    stopSpin();
    [yaw,pitch]=views[button.dataset.view];
    canvas.dataset.backlit=button.dataset.view==='light'?'1':'0';
    angles.forEach(other=>other.setAttribute('aria-pressed',String(other===button)));
    draw();
  }));
  spinButton.addEventListener('click', () => {
    if (!plate) return;
    if (spinning) { stopSpin(); return; }
    angles.forEach(other=>other.setAttribute('aria-pressed','false'));
    canvas.dataset.backlit='0'; spinning=true; spinButton.setAttribute('aria-pressed','true');
    lastFrame=performance.now(); frame=requestAnimationFrame(spin);
  });
  canvas.onpointerdown = event => {
    angles.forEach(button=>button.setAttribute('aria-pressed','false'));
    stopSpin(); canvas.setPointerCapture(event.pointerId);
    pointer=[event.clientX,event.clientY]; canvas.dataset.backlit='0';
  };
  canvas.onpointermove = event => {
    if (!pointer) return;
    yaw+=(event.clientX-pointer[0])*.012;
    pitch=Math.max(-1.3,Math.min(1.3,pitch+(event.clientY-pointer[1])*.009));
    pointer=[event.clientX,event.clientY]; draw();
  };
  canvas.onpointerup = canvas.onlostpointercapture = canvas.onpointercancel = () => { pointer = null; };
  canvas.addEventListener('wheel', event => {
    event.preventDefault(); zoom=Math.max(.65,Math.min(1.35,zoom*Math.exp(-event.deltaY*.0011))); draw();
  }, {passive:false});
  new ResizeObserver(draw).observe(canvas);

  function show(data) {
    plate=projectPlate(data); yaw=.27; pitch=-.10; zoom=1;
    canvas.hidden=false; canvas.dataset.backlit='0';
    angles.forEach(button=>button.setAttribute('aria-pressed','false'));
    draw();
  }

  function clear() {
    if (!plate) return;
    plate=null; pointer=null; stopSpin(); canvas.hidden=true;
  }

  function loadEncoder() {
    encoderScript ??= new Promise((resolve,reject) => {
      const script=document.createElement('script');
      script.src='vendor/h264-mp4-encoder.web.js';
      script.onload=()=>window.HME ? resolve(window.HME) : reject(Error('Кодировщик MP4 не загрузился.'));
      script.onerror=()=>reject(Error('Кодировщик MP4 не загрузился.'));
      document.head.append(script);
    }).catch(error=>{encoderScript=null;throw error;});
    return encoderScript;
  }

  async function movie(data, progress) {
    const HME=await loadEncoder();
    const encoder=await HME.createH264MP4Encoder();
    const model=projectPlate(data), side=640, frames=120;
    const surface=document.createElement('canvas'); surface.width=surface.height=side;
    const ctx=surface.getContext('2d',{willReadFrequently:true});
    try {
      encoder.outputFilename='jeton.mp4'; encoder.width=encoder.height=side;
      encoder.frameRate=24; encoder.quantizationParameter=22; encoder.speed=8; encoder.initialize();
      for (let i=0;i<frames;i++) {
        const u=i/(frames-1), angle=.20+u*2*Math.PI;
        paint(ctx,model,side,side,angle,-.11*Math.sin(u*Math.PI)-.08);
        ctx.fillStyle='#243c34'; ctx.font='600 23px Arial,sans-serif'; ctx.fillText(data.design.name||'Жетон',34,48,side-68);
        ctx.font='16px Arial,sans-serif'; ctx.fillText(`${format(model.w)} × ${format(model.h)} мм   ·   толщина в 3D 1,2 мм`,34,side-30);
        const pixels=ctx.getImageData(0,0,side,side).data;
        encoder.addFrameRgba(new Uint8Array(pixels.buffer,pixels.byteOffset,pixels.byteLength));
        if (i%10===0) { progress?.(i/frames); await new Promise(resolve=>setTimeout(resolve,0)); }
      }
      encoder.finalize();
      const output=encoder.FS.readFile(encoder.outputFilename);
      if (output.length<100) throw Error('Записано пустое видео.');
      return new Blob([output],{type:'video/mp4'});
    } finally { encoder.delete(); }
  }

  return {show,clear,movie};
})();
