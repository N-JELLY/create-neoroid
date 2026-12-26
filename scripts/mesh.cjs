'use strict';
// Small vector and mesh helpers. Meshes keep positions in metres, designs use millimetres.
const add=(a,b,k=1)=>a.map((v,i)=>v+b[i]*k);
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=([x,y,z],[u,v,w])=>[y*w-z*v,z*u-x*w,x*v-y*u];
const len=a=>Math.hypot(...a);
const unit=a=>{const l=len(a);return l>1e-12?a.map(v=>v/l):[0,0,0]};
const lerp=(a,b,t)=>a+(b-a)*t;
const mix=(a,b,t)=>a.map((v,i)=>lerp(v,b[i],t));
const clamp=(x,lo=0,hi=1)=>Math.min(hi,Math.max(lo,x));
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)};
const point=(list,i,scale=1)=>[list[3*i]*scale,list[3*i+1]*scale,list[3*i+2]*scale];

// Three corners in millimetres for every triangle of a mesh.
function faces({positions,indices}){
  return Array.from({length:indices.length/3},(_,i)=>[0,1,2].map(k=>point(positions,indices[3*i+k],1000)));
}

// Barycentric position of (x,y) in a triangle seen along z, null outside.
function inside([a,b,c],x,y,slack=1e-4){
  const d=(b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]);
  if(Math.abs(d)<1e-12)return null;
  const u=((x-a[0])*(c[1]-a[1])-(c[0]-a[0])*(y-a[1]))/d;
  const v=((b[0]-a[0])*(y-a[1])-(x-a[0])*(b[1]-a[1]))/d;
  return u<-slack||v<-slack||u+v>1+slack?null:[1-u-v,u,v];
}

// Distance along a ray to a triangle, null when it misses.
function hit([a,b,c],origin,direction){
  const e=sub(b,a),f=sub(c,a),p=cross(direction,f),d=dot(e,p);
  if(Math.abs(d)<1e-9)return null;
  const s=sub(origin,a),u=dot(s,p)/d;
  if(u<0||u>1)return null;
  const q=cross(s,e),v=dot(direction,q)/d;
  return v<0||u+v>1?null:dot(f,q)/d;
}
const nearest=(list,o,d,from=.3)=>list.reduce((best,t)=>{
  const s=hit(t,o,d);
  return s!==null&&s>from&&(best===null||s<best)?s:best;
},null);
const farthest=(list,o,d)=>list.reduce((best,t)=>Math.max(best,hit(t,o,d)??0),0);

module.exports={add,sub,dot,cross,len,unit,lerp,mix,clamp,smooth,point,faces,inside,hit,nearest,farthest};
