'use strict';
const assert=require('node:assert/strict');
const {dot,cross}=require('./mesh.cjs');

// Keep the portion of a convex polygon on the positive side of a plane.
function clip(points,side){
  const out=[];
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length],u=side(a),v=side(b);
    if(u>=0)out.push(a);
    if((u<0)!==(v<0))out.push(a.map((x,k)=>x+(b[k]-x)*u/(u-v)));
  }
  return out;
}

const near=p=>'near '+p.map((v,i)=>'xyz'[i]+' '+Math.round(v)).join(', ');
function checkAccessories(meshes,objects=[]){
  const body=meshes.find(m=>/^Body\d/.test(m.name));
  const arm=meshes.find(m=>m.name.startsWith('Arm.'));
  const hem=1000*Math.min(...body.positions.filter((_,i)=>i%3===1));
  const coords=k=>arm.positions.filter((_,i)=>i%3===k).map(n=>1000*n);
  const x=coords(0).map(Math.abs),y=coords(1),z=coords(2);
  const bounds=[x,y,z].map(a=>[Math.min(...a)-25,Math.max(...a)+25]);
  for(const {name,bone='head',triangles} of objects){
    const hand=bone==='leftHand'||bone==='rightHand';
    assert(hand||['head','neck','hips','spine','chest','upperChest'].includes(bone),
      name+': use head, torso or floating hand bones only. Do not add limbs.');
    for(const [,a,b,c] of triangles){
      const tri=[a,b,c];
      if(hand){
        const sign=bone==='leftHand'?1:-1;
        assert(tri.every(p=>p.every((n,i)=>{
          const v=i===0?n*sign:n;
          return v>=bounds[i][0]&&v<=bounds[i][1];
        })),name+': keep the accessory on the selected floating hand, inside '+bounds.map((b,i)=>'xyz'[i]+' '+b.map(v=>Math.round(i?v:v*sign)).join('..')).join(', '));
        continue;
      }
      // Bind space, mm. Keep the front of the hem clear, allowing a tail behind it.
      const [low]=clip(clip(tri,p=>hem-1-p[1]),p=>p[2]+100);
      assert(!low,low&&`${name}: no legs or feet below the body. Keep tails behind the hem. ${near(low)}, allowed is y ${Math.ceil(hem)} and up, or z below -100.`);
      // Inspect faces as well as vertices so a single long triangle cannot
      // bridge the empty space between the torso and the floating sleeves.
      const top=bone==='head'?770:790;
      if(tri.every(p=>p[1]>top)||tri.every(p=>p[1]<660))continue;
      let band=clip(clip(tri,p=>p[1]-660),p=>top-p[1]);
      band=clip(clip(band,p=>p[2]+75),p=>75-p[2]);
      for(const sign of [-1,1]){
        const [there]=clip(clip(band,p=>sign*p[0]-125),p=>170-sign*p[0]);
        assert(!there,there&&`${name}: leave the gap between torso and floating hands open. ${near(there)}, keep clear x ${sign<0?'-170..-125':'125..170'}, y 660..${top}, z -75..75.`);
      }
    }
  }
}

// Closed pieces whose triangles run the wrong way round would show their inside. Turn them.
function turnOut(object){
  const parent=new Map(),find=k=>{while(parent.get(k)!==k)k=parent.get(k);return k},edges=new Set(),pieces=new Map();
  const keys=object.triangles.map(t=>t.slice(1).map(p=>p.map(v=>Math.round(v*10)).join()));
  for(const k of keys){
    for(const v of k)if(!parent.has(v))parent.set(v,v);
    parent.set(find(k[1]),find(k[0]));parent.set(find(k[2]),find(k[0]));
    k.forEach((v,i)=>edges.add(v+'|'+k[(i+1)%3]));
  }
  const piece=keys.map((k,i)=>{
    const id=find(k[0]),[,a,b,c]=object.triangles[i];
    if(!pieces.has(id))pieces.set(id,{volume:0,closed:true});
    const p=pieces.get(id);
    p.volume+=dot(a,cross(b,c))/6;
    if(k.some((v,j)=>!edges.has(k[(j+1)%3]+'|'+v)))p.closed=false;
    return p;
  });
  if(![...pieces.values()].some(p=>p.closed&&p.volume<-1))return object;
  return {...object,triangles:object.triangles.map((t,i)=>piece[i].closed&&piece[i].volume<-1?[t[0],t[1],t[3],t[2]]:t)};
}

module.exports={checkAccessories,turnOut};
