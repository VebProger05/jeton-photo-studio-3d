// Local inference. Nothing from the input image is sent to a service.
let models;
async function load() {
  const ort=await import('./vendor/vision/ort.wasm.min.mjs');
  ort.env.wasm.numThreads=1;
  ort.env.wasm.wasmPaths=new URL('./vendor/vision/',import.meta.url).href;
  const open=name=>ort.InferenceSession.create(new URL('./models/'+name+'.onnx',import.meta.url).href,{executionProviders:['wasm']});
  return {ort, locate:await open('locate'), face:await open('portrait')};
}
export function inference() {
  models??=load().catch(e=>{models=null;throw e;});
  return models;
}
async function run(ort,model,data,n,range) {
  const s=n*n, a=new Float32Array(3*s);
  for(let i=0;i<s;i++)for(let c=0;c<3;c++)a[i+c*s]=data[i*4+c]*(range/255)-(range-1);
  const x=new ort.Tensor('float32',a,[1,3,n,n]);
  let result;
  try {
    result=await model.run({[model.inputNames[0]]:x});
    return model.outputNames.map(key=>result[key].data.slice());
  } finally {x.dispose?.();if(result)Object.values(result).forEach(y=>y.dispose?.())}
}
function patch(img,cx,cy,side,size,angle=0) {
  const c=document.createElement('canvas');c.width=c.height=size;
  const ctx=c.getContext('2d',{willReadFrequently:true});
  ctx.fillStyle='#777';ctx.fillRect(0,0,size,size);
  ctx.translate(size/2,size/2);ctx.scale(size/side,size/side);ctx.rotate(-angle);
  ctx.imageSmoothingQuality='high';ctx.drawImage(img,-cx,-cy);
  return ctx.getImageData(0,0,size,size).data;
}
// Decode the 896 short-range BlazeFace anchors (2 per 16x16, 6 per 8x8).
export function locatePerson(boxes,scores,width,height){
  let j=0;
  for(let i=0;i<scores.length;i++) if(scores[i]>scores[j]) j=i;
  if(scores[j]<.10)throw Error('Лицо не найдено. Выберите более крупный портрет анфас при хорошем освещении.');
  const s=Math.max(width,height),d=boxes.slice(j*16,j*16+16);
  const k=j<512?Math.floor(j/2):Math.floor((j-512)/6),n=j<512?16:8;
  const x=(width-s)/2+s*((k%n+.5)/n+d[0]/128),y=(height-s)/2+s*((Math.floor(k/n)+.5)/n+d[1]/128);
  const side=Math.max(d[2],d[3])*1.55*s/128,angle=Math.atan2(d[7]-d[5],d[6]-d[4]);
  if(side<48 || !Number.isFinite(side))throw Error('Лицо слишком мелкое. Выберите более крупный портрет.');
  return {x,y,side,angle};
}
export async function analyze(img) {
  const {ort,locate,face}=await inference();
  const {width:w,height:h}=img;
  const [boxes,scores]=await run(ort,locate,patch(img,w/2,h/2,Math.max(w,h),128),128,2);
  const {x,y,side,angle}=locatePerson(boxes,scores,w,h);
  const pixels=patch(img,x,y,side,256,angle);
  const [landmarks,conf]=await run(ort,face,pixels,256,1);
  if(conf[0]<0.7)throw Error('Не удалось выделить черты лица. Попробуйте снимок анфас без очков и сильных теней.');
  const points=Array.from({length:468},(_,i)=>[landmarks[3*i],256-landmarks[3*i+1],-landmarks[3*i+2]]);
  return {points,pixels};
}

// Normalize yaw/tilt and project the measured depth and source UVs into a
// common face plane. Keep the individual's feature proportions.
const sub=(a,b)=>a.map((v,i)=>v-b[i]),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const unit=a=>a.map(v=>v/Math.hypot(...a));
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
export function align(p) {
  const X=unit(sub(p[454],p[234])), Z=unit(cross(X,sub(p[10],p[152]))),Y=cross(Z,X);
  const center=p[10].map((v,i)=>(v+p[152][i])*.5);
  const ratio=20/dot(sub(p[10],p[152]),Y);
  const w=dot(sub(p[454],p[234]),X)*ratio;
  const sx=ratio*clamp(17.65/w,.87,1.14);
  const width=clamp(w*sx/ratio/17.65,.91,1.08);
  const map=p.map(v=>{
    const d=sub(v,center);
    return [dot(d,X)*sx, dot(d,Y)*ratio,12.1+dot(sub(v,p[1]),Z)*ratio*.85,v[0],256-v[1]];
  });
  return {map,width,profile:Math.abs(X[2])>.44};
}

const N=256;
function fillGrid(grid,coords,vertices,tri) {
  const [a,b,c]=vertices;
  const step=N/22;
  const [x0,y0]=[128+a[0]*step,128-a[1]*step];
  const dx1=(b[0]-a[0])*step,dy1=(a[1]-b[1])*step,dx2=(c[0]-a[0])*step,dy2=(a[1]-c[1])*step;
  const det=dx1*dy2-dx2*dy1;
  if(Math.abs(det)<.001) return;
  const left=Math.max(0,Math.floor(x0+Math.min(0,dx1,dx2))),right=Math.min(255,Math.ceil(x0+Math.max(0,dx1,dx2)));
  const top=Math.max(0,Math.floor(y0+Math.min(0,dy1,dy2))),bottom=Math.min(255,Math.ceil(y0+Math.max(0,dy1,dy2)));
  for (let y=top;y<=bottom;y++) for(let x=left;x<=right;x++){
    const u=((x-x0)*dy2-(y-y0)*dx2)/det,v=((y-y0)*dx1-(x-x0)*dy1)/det;
    if(u<-.00001||v<-.00001||u+v>1.00001)continue;
    const i=y*N+x,z=a[2]+(b[2]-a[2])*u+(c[2]-a[2])*v;
    if(z<grid[i])continue;
    grid[i]=z;
    for(let k=3;k<=4;k++) coords[i*2+k-3]=clamp(a[k]+(b[k]-a[k])*u+(c[k]-a[k])*v,0,255);
  }
}
function soften(a,runs=1){
  const b=a.slice();
  while(runs-->0){
    for(let i=N+1;i<a.length-N-1;i++) b[i]=a[i]*.5+(a[i-1]+a[i+1]+a[i-N]+a[i+N])*.125;
    a.set(b);
  }
}
// Interpolate the landmark surface, filling the two eyes and mouth, which
// are open in the reference topology. Edge blending joins it to the skull.
export function faceField(reference,photo) {
  const {map,width,profile}=align(photo?.points||reference.points);
  const grid=new Float32Array(N*N).fill(-100),coords=new Float32Array(N*N*2);
  const faces=reference.triangles;
  for(let i=0;i<faces.length;i+=3)fillGrid(grid,coords,[map[faces[i]],map[faces[i+1]],map[faces[i+2]]]);
  for(const ids of [[33,246,161,160,159,158,157,173,133,155,154,153,145,144,163,7],[263,466,388,387,386,385,384,398,362,382,381,380,374,373,390,249],[78,191,80,81,82,13,312,311,310,415,308,324,318,402,317,14,87,178,88,95]]){
    const c=map[0].map((_,k)=>ids.reduce((sum,id)=>sum+map[id][k],0)/ids.length);
    c[2]+=ids[0]===78?-.24:.48;
    ids.forEach((v,i)=>fillGrid(grid,coords,[map[v],map[ids[(i+1)%ids.length]],c]));
  }
  const weights=new Float32Array(N*N),tex=new Uint8ClampedArray(N*N*4),light=new Float32Array(N*N);
  const mask=grid.map(v=>v>-50?1:0);
  for(let i=0;i<grid.length;i++){
    if(!mask[i]){grid[i]=8;continue;}
    const x=(i%N-128)*22/N,y=(128-(i>>8))*22/N;
    const rr=(x/(8.75*width))**2+((y-.15)/10.05)**2;
    weights[i]=clamp((1-rr)*4.5);
    if(photo){
      const o=(Math.round(coords[2*i+1])*N+Math.round(coords[2*i]))*4;
      for(let k=0;k<3;k++)tex[4*i+k]=photo.pixels[o+k];
      light[i]=(.3*tex[4*i]+.58*tex[4*i+1]+.12*tex[4*i+2])/255;
      tex[4*i+3]=255;
    }
  }
  soften(weights,10);soften(grid,5);
  if(photo){const local=light.slice();soften(local,60);soften(light,8);for(let i=0;i<grid.length;i++)grid[i]+=clamp((light[i]-local[i])*.84,-.23,.23);}
  const eyes=[[33,133,159,145,52],[362,263,386,374,282]].map(([l,r,t,b,h])=>[
    (map[l][0]+map[r][0])*.5,(map[t][1]+map[b][1])*.5,clamp((map[r][0]-map[l][0])*.5,1.25,2.1),clamp((map[t][1]-map[b][1])*.5,.34,.8),map[h][1]]);
  function detail(x,z) {
    let v=0;
    for(const [a,b,w,h,brow] of eyes){
      const u=(x-a)/w,y=z-b,k=1-u*u;
      if(k>0){
        const edge=h*Math.sqrt(k);
        v+=Math.sqrt(k)*(.29*Math.exp(-(((y-edge-.16)/.18)**2))-.36*Math.exp(-(((y-edge+.08)/.14)**2))-.19*Math.exp(-(((y+edge)/.13)**2)));
        v-=.44*Math.exp(-((x-a)**2+y*y)/.13);
      }
      if(Math.abs(u)<1.36)v+=.43*(1-(u/1.36)**2)*Math.exp(-(((z-brow+.36*u*u)/.25)**2));
    }
    const a=map[61],b=map[291],m=map[13],n=map[14];
    const u=(x-(a[0]+b[0])*.5)/Math.max(1,(b[0]-a[0])*.5);
    if(Math.abs(u)<1.07) {
      const mid=(m[1]+n[1])*.5,y=mid+((a[1]+b[1])*.5-mid)*u*u+.06*Math.cos(8*u);
      v-=.38*Math.exp(-(((z-y)/.135)**2));
    }
    for(const j of [98,327])v-=.31*Math.exp(-(((x-map[j][0]*.72)/.28)**2+((z-map[j][1])/.23)**2));
    return v;
  }
  function depth(x,z,d){
    const u=128+x*N/22,v=128-z*N/22, a=Math.floor(u),b=Math.floor(v);
    if(a<0||b<0||a>=N-1||b>=N-1)return d;
    const i=b*N+a, tx=u-a,ty=v-b;
    const sample=g=>(g[i]*(1-tx)+g[i+1]*tx)*(1-ty)+(g[i+N]*(1-tx)+g[i+N+1]*tx)*ty;
    const weight=sample(weights);
    if(!weight)return d;
    return d+(clamp(sample(grid),d-1.6,d+4.4)+detail(x,z)-d)*weight;
  }
  return {width,profile,depth,tex,weights};
}

