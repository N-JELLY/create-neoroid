'use strict';
const assert=require('node:assert/strict');
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=([x,y,z],[u,v,w])=>[y*w-z*v,z*u-x*w,x*v-y*u];

// Light and shade of the stock hair run from its colour to a clean darker tone of it.
// Multiplying the grey picture with the colour would turn pale hair muddy at the tips.
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t),deepest=8; // steps of L* between hair and shade
function lightness(color){
  const [r,g,b]=color.map(v=>v/255).map(v=>v>.04045?((v+.055)/1.055)**2.4:v/12.92),y=.2126*r+.7152*g+.0722*b;
  return y>.008856?116*Math.cbrt(y)-16:903.3*y;
}
function darker(color){
  const c=color.map(v=>v/255),hi=Math.max(...c),lo=Math.min(...c),light=(hi+lo)/2,range=hi-lo;
  const tone=light>.6?light-.12:light*.76;
  if(!range)return c.map(()=>255*tone);
  const rich=(1-Math.abs(2*tone-1))/(1-Math.abs(2*light-1))*(light>.75?.68:1);
  return c.map(v=>255*(tone+(v-light)*rich));
}
function hairTone(color,strongest){
  const dark=darker(color),drop=t=>lightness(color)-lightness(mix(color,dark,.9*t));
  let most=1;
  if(drop(1)>deepest){
    let low=0;
    for(let i=0;i<12;i++){const t=(low+most)/2;if(drop(t)>deepest)most=t;else low=t}
    most=low;
  }
  return grey=>mix(color,dark,most*Math.min(strongest,.9*Math.min(1,(255-grey)/95)));
}

// Atlas UVs split every triangle. Link corners through shared edges in bind space
// without welding the exported vertices, touching skin weights or joining islands.
function shade({triangles,smoothAngle=60,smoothColors=false},rgb){
  assert(Number.isFinite(smoothAngle)&&smoothAngle>=0&&smoothAngle<=180,'smoothAngle must be 0..180 degrees');
  assert.equal(typeof smoothColors,'boolean','smoothColors must be boolean');
  const threshold=Math.cos(smoothAngle*Math.PI/180);
  const edges=new Map(),ids=new Map(),corners=[];
  const parent=Array.from({length:triangles.length*3},(_,i)=>i);
  function find(i){
    while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i]}
    return i;
  }
  const join=(i,j)=>{parent[find(i)]=find(j)};
  for(const [color,...ps] of triangles){
    assert(ps.length===3&&ps.every(p=>p.length===3&&p.every(Number.isFinite)),'Expected three 3D positions');
    const keys=ps.map(p=>{
      const key=p.join(',');
      if(!ids.has(key))ids.set(key,ids.size);
      return ids.get(key);
    });
    const n=cross(sub(ps[1],ps[0]),sub(ps[2],ps[0])),len=Math.hypot(...n);
    assert(len>1e-6,'Degenerate attachment triangle');
    const normal=n.map(x=>x/len),base=corners.length,paint=rgb(color);
    for(let i=0;i<3;i++){
      const j=(i+1)%3,k=(i+2)%3;
      // Corner angles keep a triangulated quad's diagonal from biasing the mean.
      const weight=Math.atan2(len,dot(sub(ps[j],ps[i]),sub(ps[k],ps[i])));
      corners.push({normal,weight,paint});
      if(smoothAngle===0)continue;
      const a=keys[i],b=keys[j],key=a<b?a+':'+b:b+':'+a;
      if(!edges.has(key))edges.set(key,[]);
      edges.get(key).push({start:base+i,end:base+j,forward:a<b,normal});
    }
  }
  for(const edge of edges.values()){
    if(edge.length!==2)continue;
    const [a,b]=edge,cos=dot(a.normal,b.normal);
    if(a.forward===b.forward||cos<=-1+1e-9||cos<threshold-1e-9)continue;
    join(a.start,b.end);join(a.end,b.start);
  }
  const sums=new Map();
  corners.forEach(({normal,weight,paint},i)=>{
    const key=find(i);
    if(!sums.has(key))sums.set(key,{n:[0,0,0],c:[0,0,0],w:0});
    const s=sums.get(key);
    for(let j=0;j<3;j++){
      s.n[j]+=normal[j]*weight;
      if(smoothColors)s.c[j]+=paint[j]*weight;
    }
    s.w+=weight;
  });
  return corners.map(({normal,paint},i)=>{
    const {n,c,w}=sums.get(find(i)),len=Math.hypot(...n);
    return {
      normal:len>1e-9?n.map(x=>x/len):normal,
      paint:smoothColors?c.map(x=>Math.round(x/w)):paint
    };
  });
}

// Store an optional three-corner gradient in the existing atlas. Extend the
// edge colors through the padding so lower mip levels do not mix adjacent tiles.
function tile(atlas,x,y,size,colors){
  const [a,b,c]=colors;
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const u=(i+.5)/size,v=(j+.5)/size;
    const r=Math.max(0,1.5-2*v),q=Math.max(0,2*u-.5-r/2),p=Math.max(0,1-r-q);
    const offset=4*((y+j)*atlas.width+x+i);
    for(let k=0;k<3;k++)atlas.data[offset+k]=Math.round((a[k]*p+b[k]*q+c[k]*r)/(p+q+r));
    atlas.data[offset+3]=255;
  }
}
module.exports={shade,tile,hairTone};
