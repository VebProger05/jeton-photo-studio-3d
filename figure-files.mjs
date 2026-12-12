import {clamp} from './portrait.mjs';
export const finishes={clay:[190,101,63],stone:[211,199,176],bronze:[121,107,76]};
// Only triangles on the frontal part of the head receive texture coordinates.
export function isFace(v,a,b,c) {
  const y=(v[a+1]+v[b+1]+v[c+1])/3,z=(v[a+2]+v[b+2]+v[c+2])/3;
  return y < -4.46 && z>73.96 && z<93.86;
}
export function texture(mesh,material) {
  if(!mesh.tex)return null;
  const pixels=new Uint8ClampedArray(mesh.tex.length),base=finishes[material];
  for(let i=0;i<mesh.weights.length;i++){
    const scale=mesh.tex[4*i+3]?clamp(mesh.weights[i]*1.17):0;
    for(let k=0;k<3;k++)pixels[4*i+k]=base[k]*(1-scale)+mesh.tex[4*i+k]*scale;
    pixels[4*i+3]=255;
  }
  return pixels;
}
// STL stores unindexed triangles. Validate the actual float32 positions
// at the chosen print size, including vertex merging by a slicer.
function checkSurface(v,t,m) {
  const count=v.length/3, index=new Uint32Array(count), coords=new Map(),edges=new Map();
  for(let i=0;i<count;i++){
    const p=[Math.fround(v[3*i]*m),Math.fround(v[3*i+1]*m),Math.fround(v[3*i+2]*m)];
    if(!p.every(Number.isFinite))throw Error('Некорректные координаты модели.');
    const key=p.join(',');
    if(!coords.has(key))coords.set(key,i);
    index[i]=coords.get(key);
  }
  for(let i=0;i<t.length;i+=3)for(let k=0;k<3;k++){
    const a=index[t[i+k]],b=index[t[i+(k+1)%3]],key=a*count+b;
    if(a===b||edges.has(key))throw Error('Не удалось соединить грани. Измените надпись или размер.');
    edges.set(key,1);
  }
  for(const key of edges.keys())if(!edges.has(key%count*count+Math.floor(key/count)))throw Error('Найдена незамкнутая грань. Измените параметры модели.');
}
export function stl(mesh,height) {
  const {vertices:v,triangles:t,maxZ}=mesh,m=height/maxZ;
  checkSurface(v,t,m);
  const out=new ArrayBuffer(84+t.length/3*50),data=new DataView(out);
  new Uint8Array(out).set(new TextEncoder().encode('Jeton Studio / 3D figure / units mm / height '+height));
  data.setUint32(80,t.length/3,true);
  let p=84;
  function put(x){data.setFloat32(p,x,true);p+=4}
  for(let i=0;i<t.length;i+=3) {
    const a=3*t[i],b=3*t[i+1],c=3*t[i+2];
    const x=v[b]-v[a],y=v[b+1]-v[a+1],z=v[b+2]-v[a+2];
    const X=v[c]-v[a],Y=v[c+1]-v[a+1],Z=v[c+2]-v[a+2];
    const nx=y*Z-z*Y,ny=z*X-x*Z,nz=x*Y-y*X,len=Math.hypot(nx,ny,nz);
    if(!(len>0))throw Error('В модели есть вырожденная грань. Измените надпись.');
    put(nx/len);put(ny/len);put(nz/len);
    for(const j of [a,b,c]){put(v[j]*m);put(v[j+1]*m);put(v[j+2]*m)}p+=2;
  }
  return new Blob([out],{type:'model/stl'});
}
export async function mf(mesh,height,material,encodePNG) {
  const {zipSync,strToU8}=await import('./vendor/solid/fflate.mjs');
  const {vertices:v,triangles:t,maxZ}=mesh,m=height/maxZ;
  checkSurface(v,t,m);
  const xml='<?xml version="1.0" encoding="UTF-8"?>';
  const ns='http://schemas.microsoft.com/3dmanufacturing/',pack='http://schemas.openxmlformats.org/package/2006/';
  const rel=(type,path)=>xml+'<Relationships xmlns="'+pack+'relationships"><Relationship Id="rel0" Target="'+path+'" Type="'+ns+'2013/01/'+type+'"/></Relationships>';
  const entries={
    '[Content_Types].xml':strToU8(xml+'<Types xmlns="'+pack+'content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="png" ContentType="image/png"/></Types>'),
    '_rels/.rels':strToU8(rel('3dmodel','/3D/3dmodel.model'))
  };
  const color='#'+finishes[material].map(n=>n.toString(16).padStart(2,'0')).join('').toUpperCase();
  const vertices=[],triangles=[],uv=[],ids=new Map();
  const get=id=>{
    if(ids.has(id))return ids.get(id);
    const i=uv.length;
    uv.push('<m:tex2coord u="'+clamp(.5+v[3*id]/22).toFixed(6)+'" v="'+clamp(.5+(v[3*id+2]-84)/22).toFixed(6)+'"/>');
    ids.set(id,i);return i;
  };
  const f=n=>Math.fround(n*m).toString();
  for(let i=0;i<v.length;i+=3)vertices.push('<vertex x="'+f(v[i])+'" y="'+f(v[i+1])+'" z="'+f(v[i+2])+'"/>');
  for(let i=0;i<t.length;i+=3){
    const a=t[i],b=t[i+1],c=t[i+2];
    const tex=mesh.tex && isFace(v,a*3,b*3,c*3);
    triangles.push('<triangle v1="'+a+'" v2="'+b+'" v3="'+c+'"'+(tex?' pid="4" p1="'+get(a)+'" p2="'+get(b)+'" p3="'+get(c)+'"':'')+'/>');
  }
  let props='<basematerials id="1"><base name="Studio" displaycolor="'+color+'"/></basematerials>';
  if(mesh.tex){
    const path='/3D/Textures/portrait.png';
    props+='<m:texture2d id="3" path="'+path+'" contenttype="image/png" tilestyleu="clamp" tilestylev="clamp"/><m:texture2dgroup id="4" texid="3">'+uv.join('')+'</m:texture2dgroup>';
    entries['3D/_rels/3dmodel.model.rels']=strToU8(rel('3dtexture',path));
    entries[path.slice(1)]=await encodePNG(texture(mesh,material));
  }
  const doc=xml+'<model unit="millimeter" xml:lang="ru-RU" xmlns="'+ns+'core/2015/02" xmlns:m="'+ns+'material/2015/02"><resources>'+props+'<object id="2" type="model" pid="1" pindex="0"><mesh><vertices>'+vertices.join('')+'</vertices><triangles>'+triangles.join('')+'</triangles></mesh></object></resources><build><item objectid="2"/></build></model>';
  entries['3D/3dmodel.model']=strToU8(doc);
  return new Blob([zipSync(entries,{level:3})],{type:'model/3mf'});
}
