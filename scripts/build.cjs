'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {dependency,hash}=require('./vrm.cjs');
const {PNG}=require(dependency('pngjs'));
const files=require('./assets.json');
function asset(name){
  const data=fs.readFileSync(path.join(__dirname,'../assets',name));
  assert.equal(hash(data),files[name],'Asset checksum mismatch '+name);
  return data;
}
const model=JSON.parse(asset('model.json'));
const defaults={Face:'Face.1',HairFront:'HairFront.1',HairSide:'HairSide.1',HairBack:'HairBack.8',
  HairBase:'HairBase.001',EyeBrow:'EyeBrow1',Mouth:'Mouth.1',Arm:'Arm.1',Body:'Body1',Ear:'',Ponytail:'',Eye:'Eye',Cheek:'Cheek'};
const layers='Eye2 Eye4 Eyeline HairSide Ponytail Cheek Ear HairFront Face HairBase Eyebrow Eyewhite Mouth HairBack Arm1 Arm2 Body1 Body2 Body3 Eye1 Eye3 Highlight'.split(' ');
function rgb(s){
  assert(/^#[a-f0-9]{6}$/i.test(s),'Expected #RRGGBB, got '+s);
  return [1,3,5].map(i=>parseInt(s.slice(i,i+2),16));
}
function tint(cfg){
  const {skin='#ffe6d5',hair='#525269',iris='#559797',outfit='#5973ad',lower='#363956',ink='#38293a'}=cfg.colors||{};
  const white='#ffffff';
  const palette={Face:skin,Cheek:'#ffb9bd',Eyebrow:hair,Highlight:white,Eye1:iris,Eye3:iris,Eye2:ink,Eye4:ink,
    Eyeline:ink,Eyewhite:white,Mouth:'#9c3641',Arm1:outfit,Arm2:skin,Body1:outfit,Body2:skin,Body3:lower,
    HairFront:hair,HairSide:hair,HairBack:hair,HairBase:hair,Ponytail:hair,Ear:hair,...cfg.regions};
  for(const k in cfg.regions)assert(layers.includes(k),'Unknown region '+k);
  const atlas=PNG.sync.read(asset('Base.png'));
  const dst=atlas.data;
  for(const layer of layers){
    const p=PNG.sync.read(asset(layer+'.png')),c=rgb(palette[layer]);
    assert(p.width===1024&&p.height===1024);
    const d=p.data;
    for(let i=0;i<d.length;i+=4)if(d[i+3]){
      const a=d[i+3]/255;
      for(let j=0;j<3;j++) dst[i+j]=Math.round(dst[i+j]*(1-a)+d[i+j]*c[j]/255*a);
      dst[i+3]=255;
    }
  }
  // Broad paint on the original UV canvas. Opaque polygons are expressed in pixels.
  for(const {color,points} of cfg.paint||[]){
    const c=rgb(color);assert(points.length>=3);
    for(let y=0;y<1024;y++){
      const hits=[];
      points.forEach(([x0,y0],i)=>{
        const [x1,y1]=points[(i+1)%points.length];
        if((y0>y)!==(y1>y))hits.push(x0+(x1-x0)*(y-y0)/(y1-y0));
      });
      hits.sort((a,b)=>a-b);
      for(let i=0;i<hits.length;i+=2)for(let x=Math.max(0,Math.ceil(hits[i]));x<Math.min(1024,hits[i+1]);x++)dst.set([...c,255],4*(y*1024+x));
    }
  }
  return atlas;
}
function select(cfg){
  const parts={...defaults,...cfg.parts};
  assert(parts.Face && parts.Mouth && parts.Eye && parts.HairBase);
  const meshes=[];
  for(const [key,name] of Object.entries(parts)){
    assert(Object.hasOwn(defaults,key),'Unknown group '+key);
    if(!name) continue;
    const m=structuredClone(model.meshes.find(m=>m.name===name));
    assert(m && name.replace(/\.?\d+(?:\.Sym)?$/,'')===key,'Invalid part '+key+' = '+name);
    const t=cfg.transform?.[key];
    if(t){
      const {offset=[0,0,0],scale=[1,1,1]}=t;
      assert(scale.length===3&&scale.every(n=>Number.isFinite(n)&&n>0)&&offset.length===3);
      const center=[0,1,2].map(k=>{
        const a=m.positions.filter((_,i)=>i%3===k); return (Math.min(...a)+Math.max(...a))/2;
      });
      m.positions=m.positions.map((v,i)=>center[i%3]+(v-center[i%3])*scale[i%3]+offset[i%3]/1000);
      for(const morph of m.morphs)morph.positions=morph.positions.map((v,i)=>v*scale[i%3]);
      for(let i=0;i<m.normals.length;i+=3){
        const n=m.normals.slice(i,i+3).map((v,j)=>v/scale[j]),l=Math.hypot(...n);
        n.forEach((v,j)=>m.normals[i+j]=v/l);
      }
    }
    meshes.push(m);
  }
  return meshes;
}
function attach(atlas,meshes,objects){
  if(!objects?.length)return atlas;
  const wide=new PNG({width:2048,height:1024});
  PNG.bitblt(atlas,wide,0,0,1024,1024,0,0);
  for(const m of meshes)m.uvs=m.uvs.map((v,i)=>i%2?v:v/2);
  const palette=new Map();
  for(const {name,bone='head',triangles} of objects){
    const joint=model.humanBones[bone];assert(Number.isInteger(joint)&&name&&triangles.length);
    const m={name,positions:[],indices:[],normals:[],joints:[],weights:[],uvs:[],morphs:[],attachment:true};
    for(const [color,a,b,c] of triangles){
      if(!palette.has(color)){
        const id=palette.size;assert(id<64);const x=1024+id%8*128,y=Math.floor(id/8)*128;
        const rgba=[...rgb(color),255];
        for(let j=y;j<y+128;j++)for(let i=x;i<x+128;i++)wide.data.set(rgba,4*(j*2048+i));
        palette.set(color,[x,y]);
      }
      const [x,y]=palette.get(color);
      const u=b.map((q,k)=>q-a[k]),v=c.map((q,k)=>q-a[k]);
      const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
      const len=Math.hypot(...n);assert(len>1e-6);
      [a,b,c].forEach((p,i)=>{
        m.positions.push(...p.map(q=>q/1000));m.normals.push(...n.map(q=>q/len));
        m.indices.push(m.indices.length);m.weights.push(1,0,0,0);m.joints.push(joint,0,0,0);
        m.uvs.push((x+[32,96,64][i])/2048,1-(y+[96,96,32][i])/1024);
      });
    }
    meshes.push(m);
  }
  return wide;
}
module.exports={model,defaults,tint,select};
if(require.main===module){
  const [design,out]=process.argv.slice(2);
  const cfg=JSON.parse(fs.readFileSync(design,'utf8').replace(/^\uFEFF/,''));
  for(const k of Object.keys(cfg))assert('name version authors references parts colors regions transform paint attachments'.split(' ').includes(k),'Unknown key '+k);
  for(const k in cfg.colors)assert('skin hair iris outfit lower ink'.split(' ').includes(k),'Unknown color '+k);
  const meshes=select(cfg),atlas=attach(tint(cfg),meshes,cfg.attachments);
  require('./pack.cjs')(model,meshes,PNG.sync.write(atlas),cfg,out);
}
