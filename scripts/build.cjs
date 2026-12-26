'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {dependency,hash,main}=require('./vrm.cjs');
const {shade,tile,hairTone}=require('./shading.cjs');
const {checkAccessories,turnOut}=require('./geometry.cjs');
const {smile,drape,teethPart,bindTeeth}=require('./mouth.cjs');
const layout=require('./sheet.cjs'),{dress}=require('./clothes.cjs'),{dye,hair}=require('./dye.cjs'),strands=require('./strands.cjs');
const rounds=require('./rounds.cjs'),eyes=require('./eyes.cjs'),bangs=require('./bangs.cjs');
const simplify=require('./simplify.cjs'),swing=require('./springs.cjs');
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
const limit=7500; // triangles of a finished avatar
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
function colorsOf(cfg){
  const {skin='#ffe6d5',hair='#525269',iris='#559797',outfit='#5973ad',lower='#363956',ink='#38293a'}=cfg.colors||{};
  const white='#ffffff';
  const palette={Face:skin,Cheek:'#ffb9bd',Eyebrow:hair,Highlight:white,Eye1:iris,Eye3:iris,Eye2:ink,Eye4:ink,
    Eyeline:ink,Eyewhite:white,Mouth:'#9c3641',Arm1:outfit,Arm2:skin,Body1:outfit,Body2:skin,Body3:lower,
    HairFront:hair,HairSide:hair,HairBack:hair,HairBase:hair,Ponytail:hair,Ear:hair,...cfg.regions};
  for(const k in cfg.regions)assert(layers.includes(k),`Unknown region ${k}. Choose ${layers.join(', ')}`);
  const [r,g,b]=rgb(palette.Mouth);
  if(.2126*r+.7152*g+.0722*b>180)palette.Mouth='#9c3641';
  return palette;
}
const pictures=new Map(),picture=name=>{
  if(!pictures.has(name))pictures.set(name,PNG.sync.read(asset(name+'.png')));
  return pictures.get(name);
};
function tint(cfg){
  const palette=colorsOf(cfg),atlas=PNG.sync.read(asset('Base.png'));
  const dst=atlas.data;
  for(const layer of layers){
    const p=picture(layer),c=rgb(palette[layer]);
    assert(p.width===1024&&p.height===1024);
    const d=p.data,tone=/^(Hair|Ponytail|Ear)/.test(layer)&&hairTone(c,layer==='HairBase'?.35:.9);
    for(let i=0;i<d.length;i+=4)if(d[i+3]){
      const a=d[i+3]/255,v=tone?tone(d[i]):c.map((n,j)=>d[i+j]*n/255);
      for(let j=0;j<3;j++) dst[i+j]=Math.round(dst[i+j]*(1-a)+v[j]*a);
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
    assert(Object.hasOwn(defaults,key),`Unknown group ${key}. Choose ${Object.keys(defaults).join(', ')}`);
    if(!name) continue;
    const kind=n=>n.replace(/\.?\d+(?:\.Sym)?$/,''),found=model.meshes.find(m=>m.name===name);
    assert(found && kind(name)===key,`Invalid part ${key} = ${name}. Choose ${model.meshes.map(m=>m.name).filter(n=>kind(n)===key).sort().join(', ')}`);
    const m=structuredClone(found);
    if(key==='Mouth'){
      assert.equal(m.uvs.length,lipUV.length);
      m.uvs=lipUV.slice();
    }
    const t=cfg.transform?.[key];
    if(t){
      const {offset=[0,0,0],scale=[1,1,1],flip=false}=t;
      for(const k in t)assert(['offset','scale','flip'].includes(k),'Unknown transform key '+k);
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
      if(flip){
        assert(/^(HairFront|HairSide|HairBack|Ponytail)$/.test(key),'Only hair can be flipped, not '+key);
        for(const list of [m.positions,m.normals,...m.morphs.map(v=>v.positions)])for(let i=0;i<list.length;i+=3)list[i]=-list[i];
        for(let i=0;i<m.indices.length;i+=3)m.indices.splice(i+1,2,m.indices[i+2],m.indices[i+1]);
      }
    }
    meshes.push(m);
  }
  checkAccessories(meshes,cfg.attachments);
  return meshes;
}
// Everything worn on the torso follows the hips, as the stock body does. On the chest or neck it would slide off when the body bends.
const jointOf=bone=>model.humanBones[['spine','chest','upperChest','neck'].includes(bone)?'hips':bone];

// Adds the attachments as meshes and their colours as tiles at the right of the canvas.
function attach(canvas,meshes,objects){
  if(!objects.length)return;
  const colors=new Set(),parts=objects.map(object=>{
    const {name,bone='head',triangles,detail=false}=object;
    assert(Number.isInteger(jointOf(bone))&&name&&triangles.length);
    for(const [color] of triangles)colors.add(color.toLowerCase());
    assert(colors.size<=64,'Too many attachment colors');
    return {name,bone,detail,triangles,corners:shade(object,rgb)};
  });
  // Many slightly different gradients would leave no room for the face: round them until they fit.
  const rounded=(v,step)=>v.map(n=>Math.min(255,Math.round(n/step)*step));
  const gradients=step=>new Set(parts.flatMap(({corners})=>Array.from({length:corners.length/3},(_,f)=>
    corners.slice(3*f,3*f+3).map(v=>rounded(v.paint,step)).join()))).size;
  let step=1;
  while(gradients(step)>700&&step<64)step*=2;
  const palette=new Map(),columns=gradients(step)<=256?16:32,size=1024/columns,left=canvas.width;
  canvas.grow(left+1024,Math.max(canvas.height,1024));
  for(const {name,bone,detail,triangles,corners} of parts){
    const m={name,positions:[],indices:[],normals:[],joints:[],weights:[],pixels:[],morphs:[],attachment:bone};
    const ids=new Map(),near=[],tiles=[];
    triangles.forEach(([,...points],f)=>{
      const own=corners.slice(3*f,3*f+3),paints=own.map(v=>rounded(v.paint,step)),key=paints.join();
      const flat=paints[0].join()===paints[1].join()&&paints[1].join()===paints[2].join();
      if(!palette.has(key)){
        const id=palette.size,at=[left+id%columns*size,Math.floor(id/columns)*size];
        palette.set(key,at);tile(canvas,...at,size,paints);
      }
      const at=palette.get(key),share=flat&&!detail;
      const corner=points.map((p,i)=>{
        const k=[p,own[i].normal.map(v=>v.toFixed(4)),share?key:f+':'+i].join('|');
        if(!ids.has(k)){
          ids.set(k,ids.size);near.push(new Set());tiles.push(share&&at);
          m.positions.push(...p.map(q=>q/1000));m.normals.push(...own[i].normal);
          m.joints.push(jointOf(bone),0,0,0);m.weights.push(1,0,0,0);
          const [u,v]=[[.25,.75],[.75,.75],[.5,.25]][i];
          m.pixels.push(at[0]+size*u,at[1]+size*v);
        }
        return ids.get(k);
      });
      m.indices.push(...corner);
      if(share)for(const a of corner)for(const b of corner)if(a!==b)near[a].add(b);
    });
    // Corners of one-colour faces are shared. Neighbours get different points on a small circle, so no face loses its UV area.
    const slot=[];
    tiles.forEach((at,i)=>{
      if(!at)return;
      const used=new Set([...near[i]].map(k=>slot[k]));
      let k=i*7%16;
      for(let n=0;used.has(k)&&n<16;n++)k=(k+5)%16;
      slot[i]=k;
      m.pixels[2*i]=at[0]+size*(.5+.15*Math.cos(k*Math.PI/8));
      m.pixels[2*i+1]=at[1]+size*(.5+.15*Math.sin(k*Math.PI/8));
    });
    meshes.push(m);
  }
}
const known={
  design:'name version authors references parts colors regions transform paint attachments strands rounds clothes dye eyes bangs smile teeth springs simplify'.split(' '),
  colors:'skin hair iris outfit lower ink'.split(' '),
  simplify:['keep','weight']
};
function validate(cfg){
  for(const k of Object.keys(cfg))assert(known.design.includes(k),`Unknown key ${k}. Choose ${known.design.join(', ')}`);
  for(const k in cfg.colors)assert(known.colors.includes(k),`Unknown color ${k}. Choose ${known.colors.join(', ')}`);
  for(const {name,triangles} of cfg.attachments||[]){
    assert(name&&triangles?.length,'attachments: each needs a name and triangles');
    triangles.forEach((t,i)=>assert(t.length===4&&t.slice(1).every(p=>p.length===3&&p.every(Number.isFinite)),
      `${name}: triangle ${i+1} is not ["#RRGGBB",[x,y,z],[x,y,z],[x,y,z]]`));
  }
  for(const k in cfg.simplify)assert(known.simplify.includes(k),'Unknown simplify key '+k);
}

// Colour of a hair part at the middle of an edge: the last paint there, or its own colour with the stock shading.
function colorAt(cfg,key,dyes){
  const own=colorsOf(cfg)[key],shading=picture(key).data,crosses=(points,x,y)=>points.reduce((odd,[ax,ay],i)=>{
    const [bx,by]=points[(i+1)%points.length];
    return (ay>y)!==(by>y)&&x<ax+(bx-ax)*(y-ay)/(by-ay)?!odd:odd;
  },false);
  return (mesh,ids)=>{
    const [u,v]=[0,1].map(k=>ids.reduce((s,i)=>s+mesh.uvs[2*i+k],0)/ids.length),[x,y]=[1024*u,1024*(1-v)];
    const paint=(cfg.paint||[]).findLast(p=>crosses(p.points,x,y));
    if(paint)return paint.color;
    const grey=shading[4*(Math.floor(y)*1024+Math.floor(x))]||255,dyed=mesh.tones?.[ids[0]];
    return '#'+hairTone(rgb(dyed?dyes[dyed-1].color:own),.9)(24*Math.round(grey/24)-16).map(n=>Math.round(n).toString(16).padStart(2,'0')).join('');
  };
}

// The finished avatar as meshes, colour sheet and swinging bones. objects = added parts before they were simplified.
function assemble(design){
  validate(design);
  const meshes=select({...design,attachments:undefined}),cfg=eyes(rounds(strands(design,meshes)),meshes);
  const {springs}=cfg,own=(cfg.attachments||[]).map(turnOut),cloth=picture('Arm1');
  checkAccessories(meshes,own);
  const dyes=dye(cfg,meshes,(m,t)=>{
    const [x,y]=[0,1].map(k=>Math.floor(1024*t.reduce((s,i)=>s+(k?1-m.uvs[2*i+1]:m.uvs[2*i]),0)/3));
    return cloth.data[4*(y*1024+x)+3]>99;
  });
  const attachments=cfg.bangs===false?own:[...own,...bangs(meshes,colorAt(cfg,'HairFront',dyes))];
  const mouth=meshes.find(m=>m.name.startsWith('Mouth')),teeth=cfg.teeth&&teethPart(mouth,cfg.teeth);
  const stock=meshes.reduce((n,m)=>n+m.indices.length/3,0)+(teeth?teeth.object.triangles.length:0);
  const lean=simplify(attachments,meshes,limit-stock,cfg.simplify);
  if(cfg.smile)smile(mouth,cfg.smile);
  const canvas=layout.Canvas.from(tint(cfg));
  // One more copy of the sheet for each dye, in the new colour.
  const tops=[0,...dyes.map(({color,regions})=>{
    const copy=tint({...cfg,regions:{...cfg.regions,...Object.fromEntries(regions.map(r=>[r,color]))}}),top=canvas.grow(canvas.width,canvas.height+1024);
    copy.data.copy(canvas.data,4*top*canvas.width);
    return top;
  })];
  for(const m of meshes)m.pixels=m.uvs.map((v,i)=>i%2?1024*(1-v)+tops[m.tones?.[i>>1]||0]:1024*v);
  attach(canvas,meshes,teeth?[...lean,teeth.object]:lean);
  drape(meshes,mouth);
  if(teeth)bindTeeth(meshes.at(-1),mouth,teeth);
  const colors=colorsOf(cfg),body=['Body1','Body2','Body3'];
  dress(canvas,meshes.find(m=>m.name.startsWith('Body')),cfg.clothes,
    body.map(picture),body.map(n=>rgb(colors[n])),rgb);
  const sheet=layout(meshes,canvas);
  return {meshes,sheet,swing:swing(model,meshes,springs),objects:attachments};
}
function readDesign(file){
  try {return JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''))}
  catch(e){throw Error(file+': '+e.message)}
}
module.exports={model,defaults,limit,tint,select,assemble,readDesign};
if(require.main===module)main(()=>{
  const [design,out]=process.argv.slice(2),cfg=readDesign(design),avatar=assemble(cfg);
  const png=PNG.sync.write(avatar.sheet,{deflateLevel:9,colorType:2});
  console.log(JSON.stringify(require('./pack.cjs')(model,avatar.meshes,png,cfg,out,avatar.swing),null,2));
});
