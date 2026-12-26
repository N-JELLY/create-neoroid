'use strict';
// Colours hair, ears, brows and sleeves by position. The mesh itself is cut along the border, so the line
// stays sharp at any texture size, both sides may differ and the stock shading goes on in the new colour.
const assert=require('node:assert/strict');
const {sub,len,mix,point,faces}=require('./mesh.cjs');
const {measure}=require('./clothes.cjs'),{parting,lock,zigzag}=require('./locks.cjs');
const hair=['HairFront','HairSide','HairBack','HairBase','Ponytail'];
const groups=[...hair,'Ear','EyeBrow','sleeve'],region={EyeBrow:'Eyebrow',sleeve:'Arm1'};
const least=5; // mm, shortest edge that is still divided

// Signed distance in mm, positive where the colour goes.
function distance(shape,axis,skin,meshes,mesh){
  const own={half:['near'],lock:['side'],tips:['depth','count'],cuff:[]},kind=Object.keys(own).find(k=>shape[k]!==undefined);
  if(!kind)return measure(shape,{axis,skin});
  const allowed=['color','on',kind,...own[kind]],value=shape[kind];
  for(const n in shape)assert(allowed.includes(n),`Unknown dye key ${n} for ${kind}`);
  if(kind==='half'){
    assert(['left','right'].includes(value),'dye: half is left or right, as the character sees it');
    // From the whorl into a gap of the bangs and of the back hair, never through a lock.
    const border=parting(meshes,shape.near),side=value==='left'?1:-1;
    return p=>side*(p[0]-border(p));
  }
  if(kind==='lock'){
    assert(Number.isFinite(value)&&['front','back'].includes(shape.side??'front'),'dye: lock is the x of a lock tip, side is front or back');
    return lock(meshes,value,shape.side==='back'?-1:1)||(()=>-1);
  }
  if(kind==='cuff'){
    assert(value.length===2,'cuff is [from, to] in mm from the middle of the body');
    return p=>Math.min(Math.abs(p[0])-value[0],value[1]-Math.abs(p[0]));
  }
  // Points of different length, one above each lock.
  const {depth=70,count=16}=shape,uneven=[1,.7,.9,.6],border=zigzag(mesh,count);
  return p=>{
    const [wave,n]=border(p);
    return value+depth*(.5-uneven[n%4]*(1-wave))-p[1];
  };
}

// Stock ears are drawn in separate pieces: the largest is the outside, the next the inside, the small ones are the fur.
function earPart(mesh,part){
  const up=new Map(),find=k=>{while(up.get(k)!==k)k=up.get(k);return k},count=new Map();
  const key=i=>mesh.uvs[2*i].toFixed(4)+','+mesh.uvs[2*i+1].toFixed(4);
  for(let i=0;i<mesh.indices.length;i+=3){
    const k=mesh.indices.slice(i,i+3).map(key);
    for(const v of k)if(!up.has(v))up.set(v,v);
    up.set(find(k[1]),find(k[0]));up.set(find(k[2]),find(k[0]));
  }
  for(let i=0;i<mesh.indices.length;i+=3){const r=find(key(mesh.indices[i]));count.set(r,(count.get(r)||0)+1)}
  const order=[...count].sort((a,b)=>b[1]-a[1]).map(v=>v[0]);
  return t=>{const n=order.indexOf(find(key(t[0])));return part==='inner'?n===1:n>1};
}

function cut(mesh,wants,d,tone){
  const stride={positions:3,normals:3,uvs:2,joints:4,weights:4},at=i=>point(mesh.positions,i,1000);
  mesh.tones??=Array(mesh.positions.length/3).fill(0);
  const values=mesh.tones.map((_,i)=>d(at(i))),made=new Map();
  const copy=(i,j,t)=>{
    const id=mesh.tones.length;
    for(const k in stride)for(let c=0;c<stride[k];c++){
      const a=mesh[k][stride[k]*i+c],b=mesh[k][stride[k]*j+c];
      mesh[k].push(k==='joints'?a:a+(b-a)*t);
    }
    for(const m of mesh.morphs)for(let c=0;c<3;c++)m.positions.push(m.positions[3*i+c]+(m.positions[3*j+c]-m.positions[3*i+c])*t);
    const n=mesh.normals.slice(3*id,3*id+3),l=len(n)||1;
    n.forEach((v,c)=>{mesh.normals[3*id+c]=v/l});
    mesh.tones.push(mesh.tones[i]);
    return id;
  };
  const between=(i,j,t)=>{
    const key=i<j?i+'|'+j:j+'|'+i;
    if(!made.has(key)){const id=copy(i<j?i:j,i<j?j:i,i<j?t:1-t);values[id]=d(at(id));made.set(key,id)}
    return made.get(key);
  };
  let triangles=Array.from({length:mesh.indices.length/3},(_,i)=>mesh.indices.slice(3*i,3*i+3));
  const rest=triangles.filter(t=>!wants(t));
  triangles=triangles.filter(wants);
  // Finer edges only where the border bends inside an edge. The choice depends on places alone, so neighbours agree.
  for(let round=0;round<7;round++){
    const divide=(i,j)=>{
      const [p,q]=[at(i),at(j)],size=len(sub(p,q));
      if(size<2*least)return false;
      const probe=[.25,.5,.75].map(t=>[t,d(mix(p,q,t))]);
      const reach=Math.min(Math.abs(values[i]),Math.abs(values[j]),...probe.map(v=>Math.abs(v[1])));
      return reach<size*.6&&probe.some(([t,v])=>Math.abs(v-values[i]-(values[j]-values[i])*t)>1.2);
    };
    let changed=false;
    triangles=triangles.flatMap(t=>{
      const m=[0,1,2].map(k=>divide(t[k],t[(k+1)%3])?between(t[k],t[(k+1)%3],.5):null),n=m.filter(v=>v!==null).length;
      if(!n)return [t];
      changed=true;
      if(n===3)return [[t[0],m[0],m[2]],[m[0],t[1],m[1]],[m[2],m[1],t[2]],[m[0],m[1],m[2]]];
      const k=n===1?m.findIndex(v=>v!==null):(m.findIndex(v=>v===null)+1)%3,[a,b,c]=[t[k],t[(k+1)%3],t[(k+2)%3]];
      return n===1?[[a,m[k],c],[m[k],b,c]]:[[m[k],b,m[(k+1)%3]],[a,m[k],m[(k+1)%3]],[a,m[(k+1)%3],c]];
    });
    if(!changed)break;
  }
  made.clear();
  const side=i=>Math.abs(values[i])<.3?0:Math.sign(values[i]),inner=[],outer=[];
  for(const t of triangles){
    const s=t.map(side);
    if(s.every(v=>v>=0)&&s.some(Boolean)){inner.push(t);continue}
    if(s.every(v=>v<=0)){outer.push(t);continue}
    const ring={1:[],[-1]:[]};
    for(let k=0;k<3;k++){
      const [i,j]=[t[k],t[(k+1)%3]],[a,b]=[s[k],s[(k+1)%3]];
      if(a>=0)ring[1].push(i);
      if(a<=0)ring[-1].push(i);
      if(a*b<0){const v=between(i,j,values[i]/(values[i]-values[j]));ring[1].push(v);ring[-1].push(v)}
    }
    for(const [r,list] of [[ring[1],inner],[ring[-1],outer]])for(let k=1;k<r.length-1;k++)list.push([r[0],r[k],r[k+1]]);
  }
  // Coloured triangles get their own corners, because these lie on another copy of the sheet.
  const twin=new Map(),own=i=>{
    if(!twin.has(i)){const id=copy(i,i,0);mesh.tones[id]=tone;twin.set(i,id)}
    return twin.get(i);
  };
  mesh.indices=[...rest,...outer,...inner.map(t=>t.map(own))].flat();
}

// Cuts the meshes and returns the colours, tone 1 first. sleeve tells which triangles of an arm are cloth.
function dye(cfg,meshes,sleeve){
  const sleeves=(cfg.clothes||[]).filter(s=>s.cuff||[].concat(s.on||[]).includes('sleeve')).map(s=>({...s,on:'sleeve'}));
  const shapes=[...cfg.dye||[],...sleeves],colors=[];
  for(const shape of shapes){
    if(shape.ear)assert(['inner','fur'].includes(shape.ear)&&Object.keys(shape).every(k=>['ear','color'].includes(k)),'dye: ear is inner or fur, and needs only a color');
    const on=[].concat(shape.on??(shape.cuff?'sleeve':shape.ear?'Ear':hair));
    assert(on.every(v=>groups.includes(v)),'dye: on takes '+groups.join(', '));
    assert(/^#[a-f0-9]{6}$/i.test(shape.color),'dye: color is #RRGGBB, not '+shape.color);
    colors.push({color:shape.color,regions:on.map(v=>region[v]||v)});
    const named=meshes.map(mesh=>[mesh,on.find(v=>v==='sleeve'?mesh.name.startsWith('Arm'):mesh.name.replace(/\.?\d+(?:\.Sym)?$/,'')===v)]).filter(v=>v[1]);
    const skin=shape.dots?named.flatMap(v=>faces(v[0])):[];
    for(const [mesh,name] of named)if(shape.ear)cut(mesh,earPart(mesh,shape.ear),()=>1,colors.length);
    else cut(mesh,name==='sleeve'?t=>sleeve(mesh,t):()=>true,distance(shape,name==='sleeve'?-8:-34,skin,meshes,mesh),colors.length);
  }
  return colors;
}
module.exports={dye,hair};
