import moduleFactory from './vendor/solid/manifold.mjs';
import {faceField,clamp} from './portrait.mjs';
const {cos,sin,PI,abs,sqrt}=Math;
const TAU=2*PI,sgn=(x,p)=>Math.sign(x)*Math.pow(abs(x),p);
const within=(a,b,x)=>a+(b-a)*x;
function profile(rows,z) {
  let i=1;
  while(i<rows.length-1 && z>rows[i][0])i++;
  const a=rows[i-1],b=rows[i],u=clamp((z-a[0])/(b[0]-a[0]));
  return a.slice(1).map((v,j)=>within(v,b[j+1],u));
}
function labelGeometry(text,font) {
  const name=text.trim().normalize('NFC').replace(/\s+/gu,' ').toUpperCase();
  if(!name)return [];
  const chars=Array.from(name);
  if(chars.length>20)throw Error('На подставке поместится до 20 знаков.');
  const letters=chars.map(c=>{
    if(c===' ')return {width:.45,rings:[]};
    if(!Object.hasOwn(font,c))throw Error('Для знака «'+c+'» нет контура. Используйте буквы или цифры.');
    return font[c];
  });
  const length=seq=>seq.reduce((a,b)=>a+b.width+.135,0)-.135;
  let lines=[letters];
  if(length(letters)>10.55) {
    const spaces=chars.map((c,i)=>c===' '?i:-1).filter(i=>i>0);
    const mid=letters.length*.5;
    const split=spaces.sort((a,b)=>abs(a-mid)-abs(b-mid))[0]??Math.ceil(mid);
    if(split>2 && split<letters.length-2) lines=[letters.slice(0,split),letters.slice(split+(chars[split]===' '?1:0))];
  }
  const cap=Math.min(lines.length===1?4.8:2.55,36.5/Math.max(...lines.map(length)));
  return lines.flatMap((line,j)=>{
    let x=-length(line)*cap/2;
    const segs=line.flatMap(g=>{
      const shape=g.rings.map(r=>r.map(([a,b])=>[x+a*cap,b*cap]));x+=(g.width+.135)*cap;return shape;
    });
    const zs=segs.flat().map(p=>p[1]),h=(Math.max(...zs)+Math.min(...zs))/2;
    return segs.map(r=>r.map(([a,z])=>[a,z-h+5.10+(lines.length===1?0:(j?-1.71:1.71))]));
  });
}
export async function engine(){
  const lib=await moduleFactory();lib.setup();return lib;
}
// All dimensions before height adjustment are millimetres. +Z points up.
// A worker handles one complete union, then closes and releases its WASM heap.
export function sculpt(lib,reference,font,{photo=null,clothes='armor',hair='knot',name='Александр'}={}) {
  const {Manifold:M,Mesh,CrossSection:CS}=lib;
  const field=faceField(reference,photo),solids=[];
  function solid(m){solids.push(m);return m}
  function oval(x,y,z,w,d,h,n=32,tilt=0) {
    const m=M.sphere(1,n).scale([w,d,h]);return solid((tilt?m.rotate([0,tilt,0]):m).translate([x,y,z]));
  }
  function roundBox(x,y,z,w,d,h,r=1.5) {
    return solid(CS.square([w-2*r,d-2*r],true).offset(r,'Round',2,32).extrude(h).translate([x,y,z]));
  }
  function slice(path,y,thick){
    return solid(new CS(path,'EvenOdd').extrude(thick).rotate([90,0,0]).translate([0,y,0]));
  }
  function loft(n,count,point){
    const v=[],idx=[];
    for(let i=0;i<count;i++){
      for(let j=0;j<n;j++){
        const a=i*n+j,b=i*n+(j+1)%n;
        v.push(...point(i,j*TAU/n,j));
        if(i>0)idx.push(a-n,b-n,b,a-n,b,a);
      }
    }
    const last=n*(count-1);
    for(let j=1;j<n-1;j++)idx.push(0,j+1,j,last,last+j,last+j+1);
    const mesh=new Mesh({numProp:3,vertProperties:new Float32Array(v),triVerts:new Uint32Array(idx)});
    return solid(new M(mesh));
  }
  // [elevation, semi-width, semi-depth, x offset, y offset]
  function garment(rows,n=56,power=1,fn=null){
    return loft(n,rows.length,(i,t,j)=>{
      const [z,w,d,x=0,y=0]=rows[i],f=fn?.(z,t,i,j)||0;
      return [x+(w+f)*sgn(sin(t),power),y-(d+f)*sgn(cos(t),power),z];
    });
  }
  roundBox(0,0,0,46,31,1.3,5.2);
  roundBox(0,0,1.1,44.65,29.3,8.05,4.05);
  roundBox(0,0,8.96,45.55,30.26,1.19,4.61);
  roundBox(0,0,10.05,43.32,28.22,.58,4.6);
  const relief=labelGeometry(name,font);
  if(relief.length)slice(relief,-14.26,1.22);

  const armor=clothes==='armor',robe=clothes==='robe',suit=clothes==='suit';
  for(const s of [-1,1]){
    const x=6.47*s;
    // Outsole, toe, boot shaft, cuff and folds in the trousers.
    garment([[10.39,4.59,8.4,x,-2.16],[10.78,4.82,8.62,x,-2.16],[11.68,4.82,8.62,x,-2.16],[11.95,4.57,8.37,x,-2.16]],44,.72);
    garment([[11.48,4.44,8.05,x,-2.14],[12.35,4.69,8.32,x,-2.14],[13.46,4.59,8.21,x,-2.1],[14.58,4.29,7.58,x,-1.92],[15.18,4.13,6.17,x,-.92],[16.65,3.98,5.21,x,.05],[18.3,3.85,4.35,x,.36],[21.5,4.03,4.69,x,.4],[25.3,4.36,5.09,x,.43],[26.5,4.31,5.09,x,.43]],36,.87);
    if(!suit)for(const z of [18.3,22.55,25.44]){
      const r=z>24?4.73:z>20?4.46:4.15;
      garment([[z-.25,r-.32,r+.35,x,.38],[z,r,r+.7,x,.38],[z+.66,r,r+.7,x,.38],[z+1,r-.32,r+.35,x,.38]],36,.88);
    }
    garment([[suit?15.83:25.85,4.74,5.41,x,.29],[suit?17.45:27.5,5.04,5.65,x,.22],[30.2,4.96,5.51,x,.02],[31.27,5.25,5.87,x,-.09],[32.12,5.05,5.7,x,-.21],[33.5,5.54,6.1,x,-.2],[36,5.31,6.24,x,.07],[42.08,5.88,6.72,x*.92,.33],[49.17,6.23,7.02,x*.81,.32],[50.91,5.55,6.2,x*.81,.3]],36,.88);
    if(suit)garment([[16.3,5.1,5.8,x,.18],[16.6,5.36,6.1,x,.18],[17.78,5.34,6.1,x,.18],[18,5,5.69,x,.18]],36,.85);
  }
  // A cut-and-sewn silhouette. The folds are in the printable surface.
  const skirtBottom=robe?21.9:armor?36.24:41.5;
  const sw=robe?14.12:12.87,sd=robe?9.1:8.86;
  garment([[skirtBottom,sw-.64,sd-.4],[skirtBottom+.36,sw,sd],[skirtBottom+1.31,sw,sd],[skirtBottom+1.56,sw-.41,sd-.4],[skirtBottom+1.85,sw-.25,sd-.24],[47.62,10.47,7.25],[51.21,10.1,7.27],[57.38,11.67,8.29],[62.8,12.54,8.02],[65.1,12.85,7.24],[67.15,11.9,6.16],[69.5,6.76,5.3],[70.26,5.91,5.05]],112,.93,(z,t)=>suit?0:(z<48?.29:.12)*cos(16*t+.06*z));
  // Sleeves and hands hang naturally at the sides, inset thumbs on front.
  for(const s of [-1,1]){
    const x=s*13.8,g=robe?5.4:4.06;
    garment([[45.01,g,5.2,x,-1.85],[45.42,g+.43,5.48,x,-1.85],[46.9,g+.39,5.41,x,-1.78],[47.4,g-.04,5.01,x,-1.62],[49.86,g-.18,4.92,x*1.03,-1.24],[53.54,4.36,5.1,x*1.04,-.15],[55.03,4.62,5.34,x*1.02,.08],[56.17,4.32,5.15,x*1.04,.23],[60.43,4.75,5.75,x*.97,.26],[63.63,4.9,5.77,x*.93,.24],[65.71,4.35,5.26,x*.89,.14],[67.31,3.41,4.3,x*.78,.15],[68.5,1.9,2.77,x*.64,.21]],44,.94,(z,t)=>robe?.17*cos(t*11):0);
    oval(x,-2.37,43.21,2.95,3.44,4.94,28);
    oval(x-s*1.39,-5.18,42.57,1.2,1.42,2.46,24,-s*12);
    for(let i=0;i<4;i++)oval(x+s*1.14,-4.41+1.35*i,40.5+(i===3?.62:0),1.48,.91,2.57-(i===3?.53:0),16,-s*7);
    if(armor) {
      for(let j=0;j<3;j++){
        const z=58.6+j*2.6,k=j===2?-.34:.02;
        garment([[z,5.53+k,6.23+k,x*.97,.16],[z+.38,5.93+k,6.64+k,x*.97,.16],[z+1.64,5.79+k,6.56+k,x*.943,.16],[z+3.1,4.61,5.45,x*.886,.16]],40,.91);
      }
      oval(s*11.8,.12,65.41,5.57,6.26,3.21,32,14*s);
    }
  }
  if(armor) {
    // Layered sculpted lamellae. Raised rivets and recessed panel seams.
    const panel=(start,end,w1,d1,w2,d2,cols)=>{
      const rows=[[start,w1-.91,d1-.95],[start+.33,w1+.45,d1+.45],[start+.67,w1+.47,d1+.47],[end-.22,w2+.16,d2+.16],[end,w2-.2,d2-.2]];
      garment(rows,cols*8,.98,(z,t,i,j)=>j%8===4?-.5:j%8===3||j%8===5?-.06:0);
      for(let j=0;j<cols;j++){
        const t=TAU*j/cols,x=(w1+.24)*sgn(sin(t),.98),y=-(d1+.24)*sgn(cos(t),.98);
        oval(x,y,start+1.18,.44,.44,.44,12);
      }
    };
    for(let j=0;j<3;j++)panel(38.33+3.02*j,41.76+3.02*j,13.13-.62*j,9.21-.49*j,12.79-.62*j,9.02-.49*j,16);
    for(let j=0;j<4;j++)panel(51.34+j*3.13,54.89+j*3.13,11.43+.5*j,8.13+.2*j,12+.41*j,8.42+.2*j,16);
    garment([[63.76,13.2,9.01],[64.37,13.4,9.2],[65.16,12.86,8.63],[67.42,10.71,7.19],[69.85,6.06,5.43]],64);
    for(const s of [-1,1])slice([[[s*6,68.7],[s*7.9,67.59],[s*4.44,64.16],[s*2.02,64.33]]],-4.1,3.75);
  } else if(robe) {
    slice([[[-6.74,67.9],[-4.7,69.09],[7.25,51.58],[4.4,50.66]]],-3.66,4.92);
    slice([[[6.62,67.9],[4.62,69.1],[-6.95,51.81],[-4.15,50.66]]],-3.9,5.11);
    slice([[[-5.65,48.95],[-2.93,49.12],[-.85,23.1],[-3.14,23.12]]],-5.22,4.36);
    oval(-3.92,-8.99,48.96,2,1.3,1.86,24);
  } else {
    slice([[[-4.67,68.76],[4.67,68.76],[.02,54.8]]],-4.01,4.46);
    for(const s of [-1,1])slice([[[s*.34,53.62],[s*4.5,69.36],[s*8.15,65.69],[s*5.41,64.38],[s*7.47,63.26]]],-4.86,4.01);
    slice([[[-1.28,66.77],[1.28,66.77],[.7,64.63],[1.52,57.82],[0,56.59],[-1.52,57.82],[-.7,64.63]]],-7.03,2.26);
    for(const z of [45.55,49.04,52.46])oval(0,-7.77,z,.8,.69,.8,20);
    for(const s of [-1,1])slice([[[s*4.96,47.43],[s*9.85,48.65],[s*9.88,47.19],[s*5,45.99]]],-3.91,3.59);
  }
  if(!suit){
    garment([[47.42,11.12,8.12],[47.77,11.89,8.59],[48.32,11.81,8.54],[48.63,11.56,8.29],[50.41,11.54,8.24],[50.77,11.86,8.62],[51.36,11.78,8.55],[51.66,11.03,8.1]],64,.94);
    if(armor){roundBox(0,-8.61,47.53,6.8,2.72,4.11,.61);slice([[[0,48.02],[2.12,49.63],[0,51.25],[-2.12,49.63]]],-9.71,1.02);}
  }
  garment([[67.55,5.25,4.9],[68.35,6.74,6.37],[69.42,6.95,6.62],[70.31,6.62,6.35],[70.66,6.13,5.89],[71.21,6.09,5.84],[71.65,6.31,6.04],[72.58,5.88,5.57],[72.88,5.31,5.25]],52);
  garment([[69.53,4.77,4.77],[73.25,4.82,4.63],[76.92,5.69,5.08],[79.4,6.01,5.52]],48);
  // One continuous head, with a front rebuilt from the measured face.
  const skull=[[-10.46,1.51,3.4,-5.02],[-10,3.34,5.2,-4.05],[-9,5.55,6.44,-3.11],[-7.4,7.16,7.44,-1.62],[-5,8.25,8.36,-.49],[-3,8.76,8.81,.02],[0,9.39,9.18,.32],[3.3,9.47,9.56,.36],[6.02,9.35,9.38,.22],[8.93,8.46,8.83,.21],[10.52,7.4,7.73,.34],[11.91,4.33,4.79,.39],[12.44,1.4,1.52,.38]];
  const n=176,rows=133;
  loft(n,rows,(i,t)=>{
    const z=within(-10.46,12.44,i/(rows-1));
    const [w,d,y]=profile(skull,z),x=sin(t)*w*field.width,base=y-d*cos(t);
    const front=cos(t)>.08?-field.depth(x,z,-base):base;
    return [x,front,84+z];
  });
  for(const s of [-1,1]){
    oval(s*9.15*field.width,-.53,84.43,1.66,1.97,3.14,32,9*s);
    oval(s*9.05*field.width,-2.04,83.96,.79,.78,1.67,24,11*s);
  }
  const hairRows=27;
  loft(112,hairRows,(i,t)=>{
    const u=i/(hairRows-1),front=clamp((cos(t)+.24)/1.15), wave=hair==='crop'?.96*sin(t*3+.4):.25*cos(4*t);
    const lo=78.33+14.28*front+wave;
    const high=hair==='crop'?98.04:97.74;
    const z=within(lo,high,u);
    const arc=sqrt(Math.max(.008,1-((z-86.28)/12.1)**2));
    const groove=.29*cos(24*t+u*(hair==='crop'?6:1.86))+.13*cos(12*t+u*3);
    const r=(10.65+groove)*(i===0?.78:1)*arc;
    return [r*sin(t)*field.width,.51-(r+.62*arc)*cos(t),z];
  });
  if(hair==='knot') {
    garment([[95.26,4.43,4.5,0,2.52],[97.53,4.95,5.02,0,2.52],[98.44,4.71,4.68,0,2.52],[98.77,4.92,4.91,0,2.52],[99.22,4.63,4.63,0,2.52],[100.44,4.19,4.23,0,2.51]],44);
    garment([[98.78,3.89,3.9,0,2.47],[99.68,5.12,4.76,0,2.43],[101.33,5.23,4.92,0,2.43],[103.03,4.31,4.2,0,2.31],[104.2,1.63,1.6,0,2.21]],72,1,(z,t)=>.17*cos(12*t+z*.48));
  } else if(hair==='long') {
    garment([[68.97,7.62,3.64,0,5.39],[71.08,9.88,4.59,0,5.83],[79.24,10.03,5.41,0,5.11],[85.46,10.32,6.68,0,4.55],[91.73,8.74,5.67,0,3.6]],96,1,(z,t)=>.3*cos(18*t+.24*z));
    for(const s of [-1,1]) for(let i=0;i<3;i++)oval(s*(8.71+.45*i),-1.42+1.59*i,79.8,1.8,2.13,10.47-i*.4,36,-s*5);
  }
  let body=M.union(solids).asOriginal().simplify(.004);
  if(body.status()!=='NoError'||body.isEmpty())throw Error('Не удалось объединить объёмы модели.');
  const pieces=body.decompose().sort((a,b)=>b.volume()-a.volume());
  if(pieces.length!==1) {
    if(pieces[1].volume()>.08)throw Error('Отделённая деталь модели. Измените параметры.');
    body=pieces[0];
  }
  const mesh=body.getMesh();
  const vertices=mesh.vertProperties,triangles=mesh.triVerts;
  const maxZ=body.boundingBox().max[2];
  return {vertices,triangles,maxZ,volume:body.volume(),tex:photo?field.tex:null,weights:photo?field.weights:null,profile:field.profile};
}

