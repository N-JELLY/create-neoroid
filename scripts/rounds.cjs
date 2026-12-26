'use strict';
// Round things turned on a lathe: animal ears, buttons, beads, pompoms, hats, scrunchies, short sleeves.
const assert=require('node:assert/strict');
const {add,cross,unit}=require('./mesh.cjs');
const keys='name bone color at axis profile sides oval mirror smoothAngle'.split(' ');

function turn(object){
  for(const k in object)assert(keys.includes(k),'Unknown rounds key '+k);
  const {name,bone='head',color,at,axis=[0,0,1],profile,sides=16,oval=1,smoothAngle=50}=object;
  assert(name&&color&&at?.length===3&&profile?.length>1,'rounds: name, color, at and a profile of two or more points');
  assert(profile.every(p=>p.length===2&&p[0]>=0),'rounds: the profile is a list of [radius, height]');
  assert(sides>=3&&sides<=32,'rounds: sides must be 3..32');
  const n=unit(axis),x=Math.abs(n[1])>.99?[1,0,0]:unit(cross([0,1,0],n)),y=cross(n,x);
  const spot=([r,h],k)=>{
    const a=2*Math.PI*(k%sides)/sides;
    return add(add(add(at,n,h),x,Math.cos(a)*r*oval),y,Math.sin(a)*r).map(v=>+v.toFixed(2)||0);
  };
  // The outside is told by the way the outline runs round its area, closed along the axis.
  const area=profile.reduce((s,[r,h],i)=>{
    const [q,g]=profile[(i+1)%profile.length];
    return s+r*g-q*h;
  },0);
  const colors=[].concat(color),triangles=[];
  for(let i=1;i<profile.length;i++)for(let k=0;k<sides;k++){
    const c=colors[Math.min(i-1,colors.length-1)],low=profile[i-1],high=profile[i];
    const quad=[spot(low,k),spot(low,k+1),spot(high,k+1),spot(high,k)];
    if(area<0)quad.reverse();
    for(const t of [[0,1,2],[0,2,3]]){
      const p=t.map(j=>quad[j]);
      if(new Set(p.map(String)).size===3)triangles.push([c,...p]);
    }
  }
  return {name,bone,smoothAngle,triangles};
}

module.exports=function expand(cfg){
  if(!cfg.rounds?.length)return cfg;
  const flip=([x,y,z])=>[-x||0,y,z],other={leftHand:'rightHand',rightHand:'leftHand'};
  const parts=cfg.rounds.flatMap(object=>{
    const part=turn(object);
    if(!object.mirror)return [part];
    return [{...part,name:part.name+'L'},{...part,name:part.name+'R',bone:other[part.bone]||part.bone,
      triangles:part.triangles.map(([c,p,q,r])=>[c,flip(p),flip(r),flip(q)])}];
  });
  return {...cfg,attachments:[...cfg.attachments||[],...parts]};
};
