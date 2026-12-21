'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {dependency,hash}=require('./vrm.cjs');
const {shade,tile}=require('./shading.cjs');
const {checkAccessories}=require('./geometry.cjs');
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
// Both pinned mouths have the same 29 vertices. Unfold the closed-lip UV
// into a single wide island. Padding alone is lost when an optimizer only
// rasterizes covered triangles. Coordinates are in the original 1024px atlas.
const lipUV=[
  [88,0],[76,-20],[76,0],[44,20],[44,0],[22,0],[22,20],[0,0],[0,20],
  [62,0],[62,-20],[22,-20],[0,-20],[44,-20],[62,20],[76,20],
  [-88,0],[-76,0],[-76,-20],[-44,20],[-22,20],[-22,0],[-44,0],
  [-62,0],[-62,-20],[-22,-20],[-44,-20],[-62,20],[-76,20]
].flatMap(([x,y])=>[(248+x)/1024,1-(688+y)/1024]);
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
  const [r,g,b]=rgb(palette.Mouth);
  if(.2126*r+.7152*g+.0722*b>180)palette.Mouth='#9c3641';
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
  // Read the stock shading before applying custom paint.
  const mouth=Buffer.from(dst.subarray(4*(649*1024+200),4*(649*1024+256)));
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
  // This rectangle is clear of every other stock UV, including alternate parts.
  for(let y=656;y<720;y++)for(let x=144;x<352;x++){
    const src=4*Math.min(55,Math.floor(Math.abs(x+.5-248)*56/88));
    dst.set(mouth.subarray(src,src+4),4*(y*1024+x));
  }
  return atlas;
}
function select(cfg){
  const parts={...defaults,...cfg.parts};
  assert(parts.Face && parts.Mouth && parts.Eye && parts.HairBase);
  assert(parts.Arm && parts.Body,'Keep the stock floating hands and body.');
  const meshes=[];
  for(const [key,name] of Object.entries(parts)){
    assert(Object.hasOwn(defaults,key),'Unknown group '+key);
    if(!name) continue;
    const m=structuredClone(model.meshes.find(m=>m.name===name));
    assert(m && name.replace(/\.?\d+(?:\.Sym)?$/,'')===key,'Invalid part '+key+' = '+name);
    if(key==='Mouth'){
      assert.equal(m.uvs.length,lipUV.length);
      m.uvs=lipUV.slice();
    }
    const t=cfg.transform?.[key];
    if(t){
      const {offset=[0,0,0],scale=[1,1,1]}=t;
      if(key==='Arm'||key==='Body')assert(scale.every(n=>n===1)&&offset.every(n=>n===0),
        'Keep the stock Arm and Body transforms. Choose another stock part or change its colors.');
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
  checkAccessories(meshes,cfg.attachments);
  return meshes;
}
function attach(atlas,meshes,objects){
  if(!objects?.length)return atlas;
  const wide=new PNG({width:2048,height:1024});
  PNG.bitblt(atlas,wide,0,0,1024,1024,0,0);
  for(const m of meshes)m.uvs=m.uvs.map((v,i)=>i%2?v:v/2);
  const palette=new Map(),faces=[];
  const colors=new Set();
  for(const object of objects){
    const {name,bone='head',triangles}=object;
    const joint=model.humanBones[bone];assert(Number.isInteger(joint)&&name&&triangles.length);
    const m={name,positions:[],indices:[],normals:[],joints:[],weights:[],uvs:[],morphs:[],attachment:true};
    const corners=shade(object,rgb);
    for(const [f,[color,a,b,c]] of triangles.entries()){
      colors.add(color.toLowerCase());assert(colors.size<=64,'Too many attachment colors');
      const paints=corners.slice(3*f,3*f+3).map(v=>v.paint);
      const key=paints.flat().join(',');
      if(!palette.has(key))palette.set(key,{id:palette.size,paints});
      faces.push({mesh:m,id:palette.get(key).id});
      [a,b,c].forEach((p,i)=>{
        m.positions.push(...p.map(q=>q/1000));m.normals.push(...corners[3*f+i].normal);
        m.indices.push(m.indices.length);m.weights.push(1,0,0,0);m.joints.push(joint,0,0,0);
      });
    }
    meshes.push(m);
  }
  const columns=palette.size<=64?8:palette.size<=256?16:32;
  assert(palette.size<=columns**2,'Too many gradients. Limit smoothColors to shaded surfaces.');
  const size=1024/columns;
  const origin=id=>[1024+id%columns*size,Math.floor(id/columns)*size];
  for(const {id,paints} of palette.values())tile(wide,...origin(id),size,paints);
  for(const {mesh,id} of faces){
    const [x,y]=origin(id);
    for(const [u,v] of [[.25,.75],[.75,.75],[.5,.25]])
      mesh.uvs.push((x+size*u)/2048,1-(y+size*v)/1024);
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
