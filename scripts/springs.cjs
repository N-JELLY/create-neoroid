'use strict';
// Swinging hair, tails, ears and scarf ends (VRMC_springBone). Everything else stays rigid.
const assert=require('node:assert/strict');
const {sub,dot,len,clamp,smooth,point}=require('./mesh.cjs');
const keys='parts path mirror stiff gravity drag hit avoid soft reach'.split(' ');
const limit=12;

// Colliders in mm: balls, or capsules with "to". The body ones follow each stock body.
const ball=(bone,y,z,r,w=0)=>({bone,at:[-w,y,z],to:[w,y,z],r});
const colliders={
  head:()=>[ball('head',985,-34,172),ball('head',905,20,112)],
  hands:()=>['leftHand','rightHand'].map((bone,i)=>({bone,at:[(1-2*i)*262,752,-8],to:[(1-2*i)*430,752,-8],r:44})),
  body:name=>({
    Body1:[ball('hips',725,-5,48),ball('hips',687,-4,57),ball('hips',642,-4,69),ball('hips',578,-11,81,23),ball('hips',515,-33,100,28)],
    Body2:[ball('hips',725,-5,48),ball('hips',688,-5,57),ball('hips',645,-4,69),ball('hips',583,-10,83,17),ball('hips',520,-31,99,28)],
    Body3:[ball('hips',730,-6,45),ball('hips',695,-5,56),ball('hips',646,-5,66),ball('hips',587,-14,72,24),ball('hips',572,0,58,14)],
    Body4:[ball('hips',749,-6,45),ball('hips',705,-6,61),ball('hips',644,-8,71),ball('hips',590,-15,74,20),ball('hips',572,0,60,14)]
  })[name.replace('.Sym','')]
};
const distance=({at,to,r},p)=>{
  const e=sub(to,at),t=clamp(dot(sub(p,at),e)/(dot(e,e)||1));
  return len(sub(p,at.map((v,k)=>v+e[k]*t)))-r;
};
const pick=(value,normal,t)=>{
  const v=value??normal;
  return Array.isArray(v)?v[0]+(v[1]-v[0])*t:v;
};

function chainsOf(springs,meshes){
  const chains=[],byMesh=new Map();
  for(const s of springs){
    for(const k in s)assert(keys.includes(k),'Unknown spring key '+k);
    assert(s.parts?.length&&s.path?.length>1,'A spring needs parts and a path of two or more points');
    const found=s.parts.flatMap(name=>{
      const list=meshes.filter(m=>m.name===name||m.name.replace(/\.?\d+(?:\.Sym)?$/,'')===name);
      assert(list.length,'springs: no part named '+name);
      return list;
    });
    for(const side of s.mirror?[1,-1]:[1]){
      const path=s.path.map(([x,y,z])=>[x*side,y,z]),at=[0];
      for(let i=1;i<path.length;i++)at.push(at[i-1]+len(sub(path[i],path[i-1])));
      const base=s.parts[0].replace(/\W/g,'')+(s.mirror?side>0?'L':'R':'');
      const same=chains.filter(c=>c.base===base).length;
      const chain={s,path,at,base,name:base+(same?same+1:''),count:path.length-1};
      chains.push(chain);
      for(const m of found)byMesh.set(m,[...byMesh.get(m)||[],chain]);
    }
  }
  const total=chains.reduce((n,c)=>n+c.count,0);
  assert(total<=limit,`springs: ${total} bones, use ${limit} or fewer`);
  return {chains,byMesh};
}

// Share of each bone of a chain at a point: along the path from bone to bone, rigid before its start.
function shares(chain,p){
  const {path,at,count,s}=chain;
  let best=null;
  for(let k=0;k<count;k++){
    const e=sub(path[k+1],path[k]),t=dot(sub(p,path[k]),e)/dot(e,e),u=clamp(t);
    const d=len(sub(p,path[k].map((v,i)=>v+e[i]*u)));
    if(!best||d<best.d-1e-9)best={d,along:at[k]+(k===0&&t<0?t:u)*(at[k+1]-at[k])};
  }
  const rise=Array.from({length:count},(_,k)=>{
    const h=k?.42*Math.min(at[k+1]-at[k],at[k]-at[k-1]):0;
    return k?smooth(at[k]-h,at[k]+h,best.along):smooth(0,(s.soft??.55)*at[1],best.along);
  });
  const near=s.reach?1-smooth(s.reach,1.5*s.reach,best.d):1;
  return {chain,d:best.d,weights:rise.map((v,k)=>near*(v-(rise[k+1]??0)))};
}

module.exports=function swing(model,meshes,springs){
  if(!springs?.length)return null;
  const world=[];
  for(const [i,{position,parent}] of model.bones.entries())world[i]=position.map((v,k)=>v+(world[parent]?.[k]||0));
  const {chains,byMesh}=chainsOf(springs,meshes);
  const sets={},groups=[],list=[];
  const group=name=>{
    assert(colliders[name],'springs: avoid takes head, body and hands');
    if(!sets[name]){
      sets[name]=colliders[name](meshes.find(m=>/^Body/.test(m.name)).name);
      groups.push(name);
    }
    return groups.indexOf(name);
  };
  for(const c of chains)c.avoid=c.s.avoid||['head','body','hands'];
  for(const c of chains)c.groups=c.avoid.map(group);
  // Where the modelled shape already touches a body ball, the ball gives way and the rest pose stays.
  for(const c of chains)if(c.avoid.includes('body'))for(const p of c.path.slice(1))for(const o of sets.body){
    const free=distance(o,p);
    if(free<3)o.r=Math.max(12,o.r-3+free);
  }

  const homes=new Map();
  for(const [m,own] of byMesh){
    const joints=new Set(m.joints.filter((_,i)=>m.weights[i]>.5));
    assert(joints.size===1,'springs: '+m.name+' must hang on one bone');
    const [home]=joints;
    homes.set(m,home);
    for(const c of own){
      assert(c.home===undefined||c.home===home,'springs: parts of one path hang on different bones');
      c.home=home;
    }
  }
  const bones=[],chainsOut=[];
  for(const c of chains){
    let parent=c.home;
    c.joints=[];
    const nodes=c.path.map((p,i)=>{
      const at=p.map(v=>v/1000),id=model.bones.length+bones.length;
      bones.push({name:`spring_${c.name}_${i}`,parent,position:at.map((v,k)=>v-world[parent][k])});
      world[id]=at;parent=id;
      if(i<c.count)c.joints.push(id);
      return id;
    });
    chainsOut.push({name:c.name,groups:c.groups,joints:nodes.map((node,i)=>{
      const t=c.count>1?Math.min(1,i/(c.count-1)):1;
      const free=i<c.count?Math.min(99,...c.avoid.flatMap(n=>sets[n].map(o=>distance(o,c.path[i+1])))):99;
      return {node,hitRadius:clamp(Math.min(pick(c.s.hit,[22,16],t),free-1),0,99)/1000,
        stiffness:pick(c.s.stiff,[.8,.5],t),gravityPower:pick(c.s.gravity,[.08,.14],t),
        gravityDir:[0,-1,0],dragForce:pick(c.s.drag,.4,t)};
    })});
  }
  for(const [m,own] of byMesh)for(let i=0;i<m.positions.length/3;i++){
    const p=point(m.positions,i,1000);
    // The two nearest paths share a point, fading smoothly where a third one takes over.
    let near=own.map(c=>shares(c,p)).map(v=>({...v,q:1/(v.d+8)**3})).sort((a,b)=>b.q-a.q);
    const third=near[2]?.q||0,top=near[0].q-third+1e-12;
    near=near.slice(0,2).map(v=>({...v,q:Math.max(0,(v.q-third+1e-12)/top-.04)}));
    const sum=near.reduce((n,v)=>n+v.q,0),weights=new Map();
    let moving=0;
    for(const {chain,weights:w,q} of near)w.forEach((v,k)=>{
      const share=v*q/sum;
      if(share<=1e-4)return;
      weights.set(chain.joints[k],(weights.get(chain.joints[k])||0)+share);moving+=share;
    });
    weights.set(homes.get(m),1-moving);
    const best=[...weights].filter(v=>v[1]>0).sort((a,b)=>b[1]-a[1]).slice(0,4);
    const total=best.reduce((n,v)=>n+v[1],0);
    for(let k=0;k<4;k++){m.joints[4*i+k]=best[k]?.[0]??0;m.weights[4*i+k]=(best[k]?.[1]??0)/total}
  }
  const shapes=groups.map(name=>({name,colliders:sets[name].map(({bone,at,to,r})=>{
    const node=model.humanBones[bone],local=p=>p.map((v,k)=>v/1000-world[node][k]);
    return {node,radius:r/1000,offset:local(at),tail:local(to)};
  })}));
  return {bones,chains:chainsOut,groups:shapes,center:model.bones[model.humanBones.hips].parent};
};
