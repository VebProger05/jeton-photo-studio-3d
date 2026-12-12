import {finishes,isFace,texture} from './figure-files.mjs';
import {clamp} from './portrait.mjs';

// Indexed mesh rasterizer for phones and machines without hardware WebGL.
// Store shared, weighted normals, but keep the crisp edges on the plinth.
export function prepare(mesh) {
  const {vertices:v,triangles:t}=mesh;
  const norm=new Float32Array(v.length),flat=new Float32Array(t.length),face=new Uint8Array(t.length/3);
  for(let i=0;i<t.length;i+=3){
    const a=3*t[i],b=3*t[i+1],c=3*t[i+2];
    const x=v[b]-v[a],y=v[b+1]-v[a+1],z=v[b+2]-v[a+2];
    const X=v[c]-v[a],Y=v[c+1]-v[a+1],Z=v[c+2]-v[a+2];
    let A=y*Z-z*Y,B=z*X-x*Z,C=x*Y-y*X,len=Math.sqrt(A*A+B*B+C*C)||1;
    flat[i]=A/len;flat[i+1]=B/len;flat[i+2]=C/len;
    const d=Math.sqrt(len);
    for(const j of [a,b,c]){norm[j]+=A/d;norm[j+1]+=B/d;norm[j+2]+=C/d;}
    face[i/3]=Number(isFace(v,a,b,c));
  }
  for(let j=0;j<v.length;j+=3){
    const l=Math.hypot(norm[j],norm[j+1],norm[j+2])||1;
    norm[j]/=l;norm[j+1]/=l;norm[j+2]/=l;
  }
  return {...mesh,norm,flat,face};
}
export function render(mesh,w,h,view) {
  const {vertices:v,triangles:t,norm,flat,face}=mesh;
  const {yaw,pitch,zoom,focus,material,pixels,fast}=view;
  const co=Math.cos(yaw),si=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
  const mid=focus?85.7:mesh.maxZ*.5,scale=focus?Math.min(h/43,w/35):Math.min(h/(mesh.maxZ+14),w/64)*zoom;
  const base=finishes[material],br=base[0],bg=base[1],bb=base[2];
  const screen=new Float32Array(v.length),light=new Float32Array(v.length/3);
  const out=new Uint8ClampedArray(w*h*4),zbuf=new Float32Array(w*h).fill(-1000);
  const shine=(a,b,c)=>{
    const x=a*co+b*si,f=a*si-b*co,y=c*cp-f*sp,z=f*cp+c*sp;
    const k=clamp(-x*.53+y*.69+z*.51);
    return .57+.12*y+k*.58+.25*clamp(x*.75+y*.45-z*.43)+.13*Math.pow(clamp(-x*.27+y*.36+z*.89),16);
  };
  for(let i=0;i<v.length;i+=3){
    const x=v[i]*co+v[i+1]*si,d=v[i]*si-v[i+1]*co,z=v[i+2]-mid;
    screen[i]=w*.5+x*scale;screen[i+1]=h*.49-(z*cp-d*sp)*scale;screen[i+2]=d*cp+z*sp;
    light[i/3]=shine(norm[i],norm[i+1],norm[i+2]);
  }
  for(let i=0;i<t.length;i+=3){
    const a=t[i]*3,b=t[i+1]*3,c=t[i+2]*3;
    const x=screen[a],y=screen[a+1],X=screen[b],Y=screen[b+1],U=screen[c],V=screen[c+1];
    const det=(X-x)*(V-y)-(U-x)*(Y-y);
    if(det>=-.00001)continue;
    const l=Math.max(0,Math.ceil(Math.min(x,X,U))),r=Math.min(w-1,Math.floor(Math.max(x,X,U)));
    const lo=Math.max(0,Math.ceil(Math.min(y,Y,V))),hi=Math.min(h-1,Math.floor(Math.max(y,Y,V)));
    if(l>r||lo>hi)continue;
    const triLight=shine(flat[i],flat[i+1],flat[i+2]);
    const blend=j=>(v[j+2]<10.6||norm[j]*flat[i]+norm[j+1]*flat[i+1]+norm[j+2]*flat[i+2]<.72)?triLight:light[j/3];
    const s0=blend(a),s1=blend(b)-s0,s2=blend(c)-s0;
    const z=screen[a+2],z1=screen[b+2]-z,z2=screen[c+2]-z;
    const ux=(V-y)/det,uy=(x-U)/det,vx=(y-Y)/det,vy=(X-x)/det;
    const painted=pixels&&face[i/3];
    for(let j=lo;j<=hi;j++){
      let m=(l-x)*ux+(j-y)*uy,n=(l-x)*vx+(j-y)*vy;
      for(let k=l;k<=r;k++,m+=ux,n+=vx){
        if(m<-.00001||n<-.00001||m+n>1.00001)continue;
        const id=j*w+k,d=z+z1*m+z2*n;
        if(d<=zbuf[id])continue;
        zbuf[id]=d;
        let s=s0+s1*m+s2*n;
        let R=br,G=bg,B=bb;
        if(painted){
          const u=v[a]+m*(v[b]-v[a])+n*(v[c]-v[a]);
          const p=v[a+2]+m*(v[b+2]-v[a+2])+n*(v[c+2]-v[a+2]);
          const index=(clamp(Math.round(128+u*256/22),0,255)+clamp(Math.round(128-(p-84)*256/22),0,255)*256)*4;
          R=pixels[index];G=pixels[index+1];B=pixels[index+2];
          s+=(.996-s)*.57*mesh.weights[index/4];
        }
        const offset=id*4,hl=Math.max(0,s-.93)*43;
        out[offset]=R*s+hl;out[offset+1]=G*s+hl;out[offset+2]=B*s+hl;out[offset+3]=255;
      }
    }
  }
  if(!fast){
    // Screen-space contact shading with two sample radii.
    const steps=[.53,1.58].flatMap(radius=>{
      const s=Math.max(1,Math.round(scale*radius)),k=Math.max(1,Math.round(s*.7));
      return [s,-s,s*w,-s*w,k*(w+1),-k*(w+1),k*(w-1),-k*(w-1)];
    });
    for(let i=0;i<w*h;i++){
      const depth=zbuf[i];if(depth===-1000)continue;
      let ao=0;
      for(let j=0;j<steps.length;j++){
        const d=zbuf[i+steps[j]]-depth;
        if(d>.14&&d<14)ao+=Math.min(.043,(d-.14)*(j<8?.064:.028))*(1-d/17);
      }
      const k=4*i,g=1-ao;
      out[k]*=g;out[k+1]*=g;out[k+2]*=g;
    }
  }
  return {out,scale,shadowY:h*.49+mid*scale*cp};
}
export function makeViewer(canvas) {
  const state={yaw:.22,pitch:.115,zoom:1,focus:false,material:'clay',colored:true};
  let mesh,pointer,frame,finish,changed=()=>{};
  const ctx=canvas.getContext('2d',{alpha:true}),buffer=document.createElement('canvas'),layer=buffer.getContext('2d');
  function paint(fast=false){
    if(!mesh||!canvas.clientWidth||!canvas.clientHeight)return;
    const width=canvas.clientWidth,height=canvas.clientHeight;
    const ratio=Math.min(fast?.74:Math.max(1.35,window.devicePixelRatio||1),Math.sqrt((fast?245000:1250000)/(width*height)),2);
    const w=Math.round(width*ratio),h=Math.round(height*ratio);
    if(canvas.width!==w||canvas.height!==h){canvas.width=buffer.width=w;canvas.height=buffer.height=h}
    const {out,scale,shadowY}=render(mesh,w,h,{...state,fast});
    layer.putImageData(new ImageData(out,w,h),0,0);
    const bg=ctx.createLinearGradient(0,0,0,h);
    bg.addColorStop(0,'#e1dbd4');bg.addColorStop(.83,'#f3ede6');bg.addColorStop(1,'#e9dfd4');
    ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);
    if(!state.focus){
      ctx.save();ctx.translate(w*.5+scale*1.7,shadowY);ctx.scale(scale,scale*(.155+Math.abs(Math.sin(state.pitch))*.35));
      const g=ctx.createRadialGradient(0,0,3,0,0,36);g.addColorStop(0,'#46271670');g.addColorStop(.63,'#5b39252c');g.addColorStop(1,'#71422400');ctx.fillStyle=g;ctx.fillRect(-37,-37,74,74);ctx.restore();
    }
    ctx.drawImage(buffer,0,0);
  }
  function draw(fast=false) {
    cancelAnimationFrame(frame);clearTimeout(finish);
    frame=requestAnimationFrame(()=>paint(fast));
    if(fast)finish=setTimeout(()=>draw(),145);
  }
  function sync(){
    if(mesh)state.pixels=state.colored?texture(mesh,state.material):null;
    draw();changed(state);
  }
  function preset(val) {
    state.focus=val==='face';state.zoom=1;
    state.yaw=({front:0,back:Math.PI,side:Math.PI*.5,face:0,home:.22})[val]||0;
    state.pitch=val==='home'?.115:0;
    sync();
  }
  canvas.onpointerdown=e=>{
    if(!mesh||e.button!==0)return;
    canvas.setPointerCapture(e.pointerId);pointer={id:e.pointerId,x:e.clientX,y:e.clientY};
  };
  canvas.onpointermove=e=>{
    if(e.pointerId!==pointer?.id)return;
    state.yaw+=(e.clientX-pointer.x)*.012;state.pitch=clamp(state.pitch+(e.clientY-pointer.y)*.009,-1.47,1.47);
    pointer.x=e.clientX;pointer.y=e.clientY;draw(true);
  };
  canvas.onlostpointercapture=canvas.onpointerup=canvas.onpointercancel=e=>{if(pointer?.id===e.pointerId){pointer=null;draw()}};
  canvas.onkeydown=e=>{
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home'].includes(e.key))return;
    e.preventDefault();if(e.key==='Home')return preset('home');
    state.yaw+=(e.key==='ArrowRight')*.15-(e.key==='ArrowLeft')*.15;
    state.pitch=clamp(state.pitch+(e.key==='ArrowUp')*.11-(e.key==='ArrowDown')*.11,-1.47,1.47);draw();
  };
  function zoom(k){state.focus=false;state.zoom=clamp(state.zoom*k,.64,2);draw();changed(state)}
  canvas.addEventListener('wheel',e=>{if(state.focus)return;e.preventDefault();zoom(Math.exp(-clamp(e.deltaY,-150,150)*.0015));},{passive:false});
  new ResizeObserver(()=>draw()).observe(canvas);
  return {draw,paint,preset,zoom,onChange(fn){changed=fn},set(m){mesh=prepare(m);sync()},color(yes){state.colored=yes;sync()},material(v){state.material=v;sync()}};
}
