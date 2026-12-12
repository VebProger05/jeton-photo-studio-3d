'use strict';
(() => {
  const modes=[...document.querySelectorAll('[data-mode]')];
  const names={photo:'Макет по фото',compose:'Готовые сюжеты',custom:'Свой рисунок',catalog:'Каталог жетонов'};
  let recording=false,figureModule;
  function mode(){
    return JetonPhoto.isActive()?'photo':JetonAI.isActive()?'compose':JetonEditor.isEnabled()?'custom':'catalog';
  }
  function exports() {
    const ready=!!active&&!$('product').hidden&&!$('dxf').disabled;
    $('ai').hidden=mode()!=='custom';
    $('mp4').hidden=$('corel').hidden=false;
    $('mp4').disabled=!ready||recording;
    $('corel').disabled=!ready;
    $('corel').textContent='SVG';$('corel').title='Векторный SVG 1:1 для CorelDRAW';
    $('corel').setAttribute('aria-label','Скачать SVG для CorelDRAW');
    $('tagExports').classList.toggle('not-ready',!ready);
    if(!ready)$('tagFeedback').hidden=true;
  }
  function sync(){
    const m=mode();
    $('tagModes').hidden=false;
    $('catalogHeading').textContent=names[m];
    modes.forEach(b=>b.setAttribute('aria-pressed',String(m===b.dataset.mode)));
    exports();
  }
  function choose(key){
    const old=mode();if(old===key)return;
    if(old!=='catalog')$(old+'Toggle').click();
    if(key!=='catalog')$(key+'Toggle').click();
    $('tagFeedback').hidden=true;
    sync();
  }
  modes.forEach(b=>b.onclick=()=>choose(b.dataset.mode));
  window.studioTagsReady=sync;
  new MutationObserver(exports).observe($('dxf'),{attributes:true,attributeFilter:['disabled']});
  $('openPetersburg').onclick=()=>{
    choose('compose');$('composeShape').value='oval';$('composeTheme').value='petersburg';$('composePhrase').value='Я люблю Россию';
    $('composeForm').requestSubmit();window.scrollTo(0,0);
  };
  $('corel').onclick=()=>{
    if(active)downloadFile(new Blob([jetonVectorSvg(active.geometry)],{type:'image/svg+xml'}),exportName()+'.svg');
  };
  $('mp4').onclick=async()=>{
    if(!active||recording)return;
    const selection=active,filename=exportName(),box=$('tagFeedback');
    recording=true;exports();
    function note(value,error=false){
      if(selection!==active)return;
      box.hidden=false;box.textContent=value;box.classList.toggle('error',error);
    }
    note('Готовим видео…');
    try{
      const data=await JetonSoftware3D.movie(selection,p=>note('Создаём MP4 · '+Math.round(p*100)+'%'));
      downloadFile(data,filename+'.mp4');note('Видео MP4 готово.');
    }catch{note('Не удалось создать видео. Проверьте подключение и повторите.',true)}
    finally{recording=false;exports();if(selection!==active)box.hidden=true}
  };
  function route(){
    const figure=location.hash==='#figures';
    $('figureStudio').hidden=$('figureExports').hidden=!figure;
    $('tagStudio').hidden=$('tagExports').hidden=figure;
    document.body.classList.toggle('figure-mode',figure);
    $('tagTab').setAttribute('aria-current',figure?'false':'page');
    $('figureTab').setAttribute('aria-current',figure?'page':'false');
    if(figure){
      figureModule??=import('./figures.mjs').then(mod=>mod.initFigures()).catch(()=>{
        $('figureWait').textContent='Не удалось открыть модуль фигурки. Обновите страницу.';
        figureModule=null;
      });
      figureModule.then(view=>view?.draw());
    }
    window.scrollTo(0,0);
  }
  window.addEventListener('hashchange',route);route();
})();
