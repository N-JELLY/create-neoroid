'use strict';
// Clothes painted on the stock body: lapels, buttons, belts and hems without a shell that makes it look fat.
const assert=require('node:assert/strict');
const {lerp,clamp,inside,point,nearest,len,sub}=require('./mesh.cjs');
const area={x:8,y:606,width:340,height:410},scale=2; // place of the body on the stock sheet, drawn in twice the detail
const layers=['upper','neck','lower'],degrees=180/Math.PI;
const kinds='front back line dots band hem stripes'.split(' ');
const extra={line:['width','side'],dots:['size','side'],stripes:['width','between']};

function polygonDistance(points,x,y){
  let near=Infinity,odd=false;
  points.forEach(([ax,ay],i)=>{
    const [bx,by]=points[(i+1)%points.length],ex=bx-ax,ey=by-ay;
    if((ay>y)!==(by>y)&&x<ax+ex*(y-ay)/ey)odd=!odd;
    const t=clamp(((x-ax)*ex+(y-ay)*ey)/(ex*ex+ey*ey||1));
    near=Math.min(near,Math.hypot(x-ax-t*ex,y-ay-t*ey));
  });
  return odd?near:-near;
}
function lineDistance(points,x,y){
  let near=Infinity;
  for(let i=1;i<points.length;i++){
    const [ax,ay]=points[i-1],ex=points[i][0]-ax,ey=points[i][1]-ay;
    const t=clamp(((x-ax)*ex+(y-ay)*ey)/(ex*ex+ey*ey||1));
    near=Math.min(near,Math.hypot(x-ax-t*ex,y-ay-t*ey));
  }
  return near;
}

// Height of the lower edge of a garment by angle round the body.
function hemOf(triangles){
  const edges=new Map(),key=p=>p.map(v=>v.toFixed(1)).join();
  for(const t of triangles)for(let i=0;i<3;i++){
    const pair=[t[i],t[(i+1)%3]],k=pair.map(key).sort().join('|');
    edges.set(k,edges.has(k)?null:pair);
  }
  const axis=-8,rim=[...edges.values()].filter(Boolean).flat().filter(p=>p[1]<640)
    .map(p=>[Math.atan2(p[0],p[2]-axis)*degrees,p[1]]).sort((a,b)=>a[0]-b[0]);
  return p=>{
    const angle=Math.atan2(p[0],p[2]-axis)*degrees,i=rim.findIndex(e=>e[0]>=angle);
    const next=rim[i<0?0:i],last=rim[i<=0?rim.length-1:i-1];
    const span=(next[0]-last[0]+360)%360;
    return span<1e-6?next[1]:lerp(last[1],next[1],((angle-last[0]+360)%360)/span);
  };
}

// Signed distance in mm from the edge of a shape, positive inside.
// skin = triangles, so that dots stay round where the surface turns away.
function measure(shape,{hems,skin=[],axis=-8}){
  const kind=kinds.filter(k=>shape[k]!==undefined);
  assert(kind.length===1,'clothes: use one of '+kinds.join(' '));
  const [k]=kind,value=shape[k],allowed=['color','on',k,...extra[k]||[]];
  for(const n in shape)assert(allowed.includes(n),`Unknown clothes key ${n} for ${k}`);
  assert(['front','back'].includes(shape.side??'front'),'clothes: side is front or back');
  assert(Array.isArray(value)||k==='stripes','clothes: '+k+' needs a list');
  const facing=(k==='back'?'back':shape.side)==='back'?-1:1,seen=(p,d)=>Math.min(d,(p[2]-axis)*facing);
  if(k==='front'||k==='back')return p=>seen(p,polygonDistance(value,p[0],p[1]));
  if(k==='line')return p=>seen(p,(shape.width??3)/2-lineDistance(value,p[0],p[1]));
  if(k==='dots'){
    const spots=value.map(([x,y])=>{
      const s=nearest(skin,[x,y,500*facing],[0,0,-facing]);
      return s===null?p=>Math.hypot(p[0]-x,p[1]-y):p=>len(sub(p,[x,y,(500-s)*facing]));
    });
    return p=>seen(p,(shape.size??9)/2-Math.min(...spots.map(f=>f(p))));
  }
  if(k==='band')return p=>Math.min(p[1]-value[0],value[1]-p[1]);
  assert(k!=='hem'||hems,'hem is for the body only');
  if(k==='hem')return (p,layer)=>{
    const h=p[1]-hems[layer](p);
    return Math.min(h-value[0],value[1]-h)-(value[0]<=0&&h<0?h:0);
  };
  assert(Number.isInteger(value)&&value>1,'clothes: stripes is a number');
  const [low,high]=shape.between||[0,2000];
  return p=>{
    const turn=Math.atan2(p[0],p[2]-axis)*value/2/Math.PI,off=Math.abs(turn-Math.round(turn))*2*Math.PI/value;
    return Math.min((shape.width??4)/2-off*Math.hypot(p[0],p[2]-axis),p[1]-low,high-p[1]);
  };
}

// Draws the garments of the body into its own part of the canvas and moves the UVs there.
function dress(canvas,mesh,clothes,masks,colors,rgb){
  // Sleeves are coloured by dye.cjs.
  const shapes=(clothes||[]).filter(s=>!s.cuff).map(s=>({...s,on:[].concat(s.on??(s.hem?['upper']:['upper','lower'])).filter(v=>v!=='sleeve')})).filter(s=>s.on.length);
  if(!shapes.length)return;
  const triangles=[],byLayer=[[],[],[]];
  for(let i=0;i<mesh.indices.length;i+=3){
    const ids=mesh.indices.slice(i,i+3),uv=ids.map(k=>[mesh.pixels[2*k],mesh.pixels[2*k+1]]);
    const [x,y]=[0,1].map(k=>Math.floor((uv[0][k]+uv[1][k]+uv[2][k])/3));
    const layer=masks.findIndex(m=>m.data[4*(y*m.width+x)+3]>99),corners=ids.map(k=>point(mesh.positions,k,1000));
    assert(layer>=0,'Body without a garment area');
    byLayer[layer].push(corners);
    triangles.push({uv:uv.map(p=>[(p[0]-area.x)*scale,(p[1]-area.y)*scale]),corners,layer});
  }
  const hems=byLayer.map(hemOf);
  const list=shapes.map(shape=>{
    assert(shape.on.every(v=>layers.includes(v)),'clothes: on takes '+layers.join(', ')+', sleeve');
    const on=shape.on.map(v=>layers.indexOf(v));
    return {color:rgb(shape.color),on,distance:measure(shape,{hems,skin:on.flatMap(i=>byLayer[i])})};
  });
  const width=area.width*scale,height=area.height*scale,top=canvas.grow(Math.max(canvas.width,width),canvas.height+height);
  const old=(x,y)=>canvas.get(Math.floor(area.x+x/scale),Math.floor(area.y+y/scale));
  for(const {uv,corners,layer} of triangles){
    const xs=uv.map(p=>p[0]),ys=uv.map(p=>p[1]),plain=colors[layer];
    for(let y=Math.max(0,Math.floor(Math.min(...ys))-1);y<=Math.min(height-1,Math.max(...ys)+1);y++){
      for(let x=Math.max(0,Math.floor(Math.min(...xs))-1);x<=Math.min(width-1,Math.max(...xs)+1);x++){
        const w=inside(uv,x+.5,y+.5,.02);
        if(!w)continue;
        const p=[0,1,2].map(k=>w[0]*corners[0][k]+w[1]*corners[1][k]+w[2]*corners[2][k]);
        const under=old(x,y),painted=colors.every(c=>c.some((v,k)=>Math.abs(v-under[k])>3));
        let color=painted?under:plain;
        for(const s of list){
          if(!s.on.includes(layer))continue;
          const cover=clamp(.5+s.distance(p,layer)*scale);
          if(cover>0)color=color.map((v,k)=>lerp(v,s.color[k],cover));
        }
        canvas.set(x,top+y,color);
      }
    }
  }
  for(let i=0;i<mesh.pixels.length;i+=2){
    mesh.pixels[i]=(mesh.pixels[i]-area.x)*scale;
    mesh.pixels[i+1]=top+(mesh.pixels[i+1]-area.y)*scale;
  }
}
module.exports={dress,measure};
