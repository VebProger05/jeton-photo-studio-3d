import {engine,sculpt} from './sculpt.mjs';
async function json(path) {
  const request=await fetch(new URL(path,import.meta.url));
  if(!request.ok)throw Error('Не загружены файлы конструктора. Проверьте подключение и повторите.');
  return request.json();
}
self.onmessage=async({data})=>{
  try {
    const [lib,ref,font]=await Promise.all([engine(),json('models/face-mesh.json'),json('assets/stencil-glyphs.json')]);
    const mesh=sculpt(lib,ref,font,data);
    const transfer=[mesh.vertices.buffer,mesh.triangles.buffer];
    if(mesh.tex)transfer.push(mesh.tex.buffer,mesh.weights.buffer);
    self.postMessage({mesh},transfer);
  }catch(e){self.postMessage({error:e.message||'Ошибка построения фигурки.'});}
  finally{self.close();}
};
