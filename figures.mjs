import {makeViewer} from './figure-view.mjs';
import {stl,mf} from './figure-files.mjs';
import {analyze} from './portrait.mjs';

export function initFigures() {
  const el=id=>document.getElementById(id);
  const viewer=makeViewer(el('statue')),file=el('faceFile'),name=el('plinthName'),hair=el('hair'),height=el('height');
  const status=el('figureStatus'),faceStatus=el('faceStatus'),saveSTL=el('saveSTL'),saveMF=el('saveMF'),savePNG=el('savePNG');
  const get=group=>document.querySelector('input[name="'+group+'"]:checked').value;
  let revision=0,job=0,photo=null,mesh=null,building=false,detecting=false,packing=false,worker,pending;
  function notice(msg,error=false) {
    status.hidden=!msg;status.classList.toggle('error',error);status.textContent=msg;
  }
  function reveal(){
    if(!el('figureStudio').hidden&&matchMedia('(max-width:700px)').matches)window.scrollTo(0,0);
  }
  el('showFigure').onclick=()=>{viewer.preset('home');reveal()};
  function controls() {
    saveMF.disabled=savePNG.disabled=saveSTL.disabled=!mesh||detecting||building||packing;
    el('figureWait').hidden=!(building||detecting);
    el('figureWait').textContent=detecting?'ИИ определяет черты лица…':'Собираем 3D-модель…';
    el('faceExample').disabled=el('facePick').disabled=detecting;
    el('faceDelete').hidden=!photo&&!detecting;
    el('portraitViews').hidden=!photo;
  }
  function dimensions(){
    const h=Number(height.value);
    el('heightOut').value=h+' мм';
    if(mesh){
      const size=[46,31].map(v=>(v*h/mesh.maxZ).toLocaleString('ru-RU',{maximumFractionDigits:1}));
      el('figureDims').textContent=size.join(' × ')+' × '+h+' мм';
    }
  }
  function failure(message){
    building=false;mesh=null;controls();
    el('figureWait').textContent=message;el('figureWait').hidden=false;
    el('figureRetry').hidden=false;
    notice(message,true);
  }
  function schedule(delay=0){
    const rev=++revision;
    clearTimeout(pending);worker?.terminate();
    building=true;mesh=null;controls();notice('');
    el('figureRetry').hidden=true;el('figureDims').textContent='';
    pending=setTimeout(()=>{
      if(rev!==revision)return;
      try{
        worker=new Worker(new URL('./figure-worker.mjs',import.meta.url),{type:'module'});
        worker.onmessage=({data})=>{
          if(rev!==revision)return;
          if(data.error){
            failure(/^[А-ЯЁ]/u.test(data.error)?data.error:'Не удалось собрать фигуру. Проверьте надпись или обновите страницу.');return;
          }
          mesh=data.mesh;building=false;viewer.set(mesh);dimensions();controls();
          el('statue').hidden=false;
          el('figureLabel').textContent=({armor:'Терракотовая фигурка',robe:'Фигурка в халате',suit:'Фигурка в костюме'})[get('clothes')];
          if(photo&&mesh.profile&&!faceStatus.classList.contains('error'))faceStatus.textContent='Голова повёрнута. Для лучшего сходства попробуйте фото анфас.';
        };
        worker.onerror=()=>{if(rev===revision)failure('Модуль 3D не загрузился. Откройте сайт через интернет и повторите.')};
        worker.postMessage({name:name.value,clothes:get('clothes'),hair:hair.value,photo});
      }catch{failure('Для построения модели откройте страницу в современном браузере через HTTPS.')}
    },delay);
  }
  el('figureRetry').onclick=()=>schedule();
  el('figureForm').onsubmit=e=>{e.preventDefault();schedule()};
  for(const item of document.querySelectorAll('input[name=clothes]'))item.onchange=()=>{viewer.preset('home');schedule()};
  for(const item of document.querySelectorAll('input[name=finish]'))item.onchange=()=>viewer.material(get('finish'));
  hair.onchange=()=>schedule();name.oninput=()=>schedule(380);height.oninput=dimensions;
  el('facePick').onclick=()=>file.click();
  async function loadFace(source){
    const n=++job;detecting=true;controls();faceStatus.textContent='Готовим портрет…';faceStatus.classList.remove('error');
    let img;
    try {
      const file=typeof source==='string'?await fetch(source).then(r=>{if(!r.ok)throw Error();return r.blob()}):source;
      if(file.size>12*1024*1024||!/^image\/(png|jpeg|webp)$/i.test(file.type))throw Error('Выберите PNG, JPG или WebP до 12 МБ.');
      img=await createImageBitmap(file);
      if(n!==job)return;
      if(!img.width||!img.height)throw Error('Файл не читается. Выберите другое фото.');
      faceStatus.textContent='ИИ обрабатывает фото на этом устройстве…';
      const result=await analyze(img);if(n!==job)return;
      photo=result;
      const thumb=el('faceThumb');
      thumb.getContext('2d').putImageData(new ImageData(photo.pixels,256,256),0,0);
      thumb.hidden=false;
      el('facePickText').textContent='Заменить фото';
      faceStatus.textContent='Портрет загружен. Сравните виды «С фото» и «Рельеф».';
      viewer.color(true);viewer.preset('face');schedule();reveal();
    } catch(e) {
      if(n!==job)return;
      faceStatus.classList.add('error');
      faceStatus.textContent=(/^[А-ЯЁ]/u.test(e.message)?e.message:'Фото не обработано. Проверьте формат и подключение к интернету.')+(photo?' Оставлен предыдущий портрет.':'');
    } finally {img?.close();if(n===job){detecting=false;controls()}}
  }
  el('faceExample').onclick=()=>loadFace('examples/portrait.png');
  el('faceDelete').onclick=()=>{
    job++;photo=null;detecting=false;file.value='';
    el('facePickText').textContent='Загрузить фото';
    el('faceThumb').hidden=true;el('faceThumb').getContext('2d').clearRect(0,0,256,256);
    faceStatus.textContent='Один человек анфас. JPG, PNG или WebP до 12 МБ. Обработка в браузере.';faceStatus.classList.remove('error');
    viewer.preset('home');schedule();
  };
  file.onchange=()=>{const f=file.files[0];file.value='';if(f)loadFace(f)};
  for(const b of document.querySelectorAll('[data-pose]'))b.onclick=()=>viewer.preset(b.dataset.pose);
  el('statuePlus').onclick=()=>viewer.zoom(1.19);el('statueMinus').onclick=()=>viewer.zoom(1/1.19);
  el('colored').onclick=()=>viewer.color(true);el('plain').onclick=()=>viewer.color(false);
  viewer.onChange(state=>{
    el('colored').setAttribute('aria-pressed',String(state.colored));
    el('plain').setAttribute('aria-pressed',String(!state.colored));
    el('facePose').setAttribute('aria-pressed',String(state.focus));
  });
  const canvasBlob=c=>new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error()),'image/png'));
  async function encodePNG(pixels) {
    const c=document.createElement('canvas');c.width=c.height=256;
    c.getContext('2d').putImageData(new ImageData(pixels,256,256),0,0);
    return new Uint8Array(await (await canvasBlob(c)).arrayBuffer());
  }
  async function download(ext){
    if(!mesh||detecting||building||packing)return;
    const h=+height.value, prefix=(name.value.trim().replace(/[^\p{L}\p{N}\-]+/gu,'_')||'Фигурка')+'_'+h+'mm';
    const old=mesh;const originalFinish=get('finish');
    packing=true;controls();notice('Готовим '+ext.toUpperCase()+'…');
    try{
      let blob;
      if(ext==='stl')blob=stl(mesh,h);
      if(ext==='3mf')blob=await mf(mesh,h,get('finish'),encodePNG);
      if(ext==='png'){viewer.paint();blob=await canvasBlob(el('statue'))}
      if(mesh!==old||detecting||h!==+height.value||get('finish')!==originalFinish){notice('Параметры изменились. Скачайте новый вариант.');return;}
      downloadFile(blob,prefix+'.'+ext);notice(ext.toUpperCase()+' готов.');
    }catch(e){notice(/^[А-ЯЁ]/u.test(e.message)?e.message:'Не удалось создать файл. Повторите экспорт.',true)}
    finally{packing=false;controls()}
  }
  saveMF.onclick=()=>download('3mf');saveSTL.onclick=()=>download('stl');savePNG.onclick=()=>download('png');
  schedule();
  return viewer;
}
