'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {read,dependency,save,main,credits,hash}=require('./vrm.cjs');
const [input,out,mode]=process.argv.slice(2);
const modes=['ref','head','parts','mouth','hair','body','swing','beside','optimizer','atlas'];
const optimize=mode==='optimizer'||mode==='atlas';
const resolution=Number(process.argv[5]||512);
const ref=!!mode&&!optimize;
const drawings=mode==='beside'?process.argv.slice(5):[];

// Keep the browser-only optimizer dependencies out of ordinary builds.
function optimizerDirectory(){
  const src=path.join(__dirname,'optimizer');
  const id=hash(fs.readFileSync(path.join(src,'package-lock.json'))).slice(0,16);
  const base=process.env.NEOROID_DEPS||path.join(process.env.LOCALAPPDATA||require('node:os').homedir(),'create-neoroid','v1');
  const dir=path.resolve(base,'optimizer-'+id);
  const marker=path.join(dir,'.installed');
  if(!fs.existsSync(marker)||!fs.existsSync(path.join(dir,'node_modules/@webxr-jp/avatar-optimizer/dist/index.js'))){
    fs.mkdirSync(dir,{recursive:true});
    for(const f of ['package.json','package-lock.json'])fs.copyFileSync(path.join(src,f),path.join(dir,f));
    const args=['install','--ignore-scripts','--prefer-offline','--no-audit','--no-fund'];
    const win=process.platform==='win32';
    require('node:child_process').execFileSync(win?'cmd.exe':'npm',win?['/d','/c','npm.cmd',...args]:args,
      {cwd:dir,stdio:'inherit',windowsHide:true});
    fs.writeFileSync(marker,id);
  }
  return dir;
}
main(async()=>{
  assert(input&&out,'check.cjs input.vrm output.png ['+modes.join(' | ')+'] [resolution, or for beside: front.png side.png back.png]');
  assert(!mode||modes.includes(mode),'Unknown view '+mode+'. Choose '+modes.join(', '));
  if(optimize)assert([256,512,1024,2048].includes(resolution),'Choose 256, 512, 1024 or 2048.');
  assert(mode!=='beside'||drawings.length&&drawings.length<4&&drawings.every(f=>fs.existsSync(f)),'beside needs the drawings: front.png side.png back.png');
  assert(!fs.existsSync(out),out+' exists. Choose a new file name');
  const {raw,g,vrm}=read(input);
  assert(![...g.buffers,...(g.images||[])].some(v=>v.uri&&!v.uri.startsWith('data:')),'Embed external files first');
  if(!ref) {
    const {issues}=await require(dependency('gltf-validator')).validateBytes(new Uint8Array(raw));
    console.log('glTF',issues.numErrors,'errors',issues.numWarnings,'warnings',issues.messages.filter(m=>m.severity<=1).slice(0,6));
    assert.equal(issues.numErrors,0);
    assert(credits.every(c=>vrm.meta.references.includes(c)));
    for(const k of ['blink','blinkLeft','blinkRight','happy','aa','ih','ou','ee','oh'])
      assert(vrm.expressions.preset[k]?.morphTargetBinds?.length,'Missing '+k);
  }
  const dir=optimize?optimizerDirectory():path.dirname(dependency('three'));
  const code=require(dependency('esbuild')).buildSync({stdin:{contents:
    (optimize?"import {optimizeModel} from '@webxr-jp/avatar-optimizer';window.optimizeModel=optimizeModel;":"")+
    "import * as T from 'three';import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';"+
    "import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';"+
    "import {VRMLoaderPlugin,VRMUtils} from '@pixiv/three-vrm';window.draw="+draw.toString(),
    resolveDir:dir},bundle:true,write:false,loader:{'.wasm':'dataurl'},
    define:{'import.meta.url':'"https://local.invalid/check.js"'},
    nodePaths:[path.resolve(path.dirname(dependency('three')),'../..')]}).outputFiles[0].text;
  const executablePath=[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p=>p&&fs.existsSync(p));
  const browser=await require(dependency('playwright-core')).chromium.launch({executablePath,headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
  try {
    const page=await browser.newPage();
    page.on('pageerror',e=>console.error(e.message));
    await page.route(/^https?:/,route=>{
      const basis=/^https:\/\/local\.invalid\/(basis_transcoder\.(?:js|wasm))$/.exec(route.request().url());
      if(!basis||!optimize)return route.abort();
      return route.fulfill({path:path.join(dir,'node_modules/three/examples/jsm/libs/basis',basis[1]),
        headers:{'Access-Control-Allow-Origin':'*'}});
    });
    page.on('console',m=>{if(['error','log'].includes(m.type()))console.log(m.text().slice(0,300))});
    await page.addScriptTag({content:code});
    const data=await page.evaluate(args=>window.draw(...args),[raw.toString('base64'),ref,mode,resolution,drawings.map(f=>'data:image/'+(/\.jpe?g$/i.test(f)?'jpeg':/\.webp$/i.test(f)?'webp':'png')+';base64,'+fs.readFileSync(f).toString('base64'))]);
    save(out,Buffer.from(data,'base64'));
  } finally {await browser.close()}
});

async function draw(base64,ref,mode,resolution,drawings){
  const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
  const loader=new GLTFLoader(); loader.register(p=>new VRMLoaderPlugin(p));
  const model=await loader.parseAsync(bytes.buffer,'');
  const v=model.userData.vrm,root=model.scene;
  if(v) {VRMUtils.rotateVRM0(v);v.update(0)}
  if(!ref&&!v)throw Error('VRM could not load');
  const r=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
  if(window.optimizeModel){
    const compression=mode==='optimizer'?{textureCompression:{},ktx2Renderer:r,ktx2TranscoderPath:'https://local.invalid/'}:{};
    const result=await window.optimizeModel(v,{atlas:{defaultResolution:resolution},removeUnusedBlendShapes:true,simplify:{targetRatio:.5},...compression});
    if(result.isErr())throw Error(result.error.message);
    v.update(0);
    const material=(root.getObjectByName('Mouth1')||root.getObjectByName('Mouth2'))?.material;
    const atlasMaterial=Array.isArray(material)?material[0]:material;
    const map=atlasMaterial?.uniforms?.map?.value??atlasMaterial?.map;
    if(map?.image?.width!==resolution||mode==='optimizer'&&!map.isCompressedTexture)
      throw Error('Mouth did not receive the expected optimized texture.');
    console.log('Optimizer OK',resolution,mode==='optimizer'?'KTX2':'atlas');
  }
  const s=new T.Scene(); s.add(root);s.background=new T.Color(0xe4edf4);
  const light=new T.DirectionalLight(0xfff6ea,1.9);light.position.set(1,3,4);
  s.add(light,new T.HemisphereLight(0xffffff,0xffeee8,1.65));s.updateMatrixWorld(true);
  const box=new T.Box3().setFromObject(root,true),size=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3());
  const width=1.09*Math.max(size.x,size.y,size.z);
  if(!Number.isFinite(width)||width<=0)throw Error('Empty model');
  const close=mode==='head'||mode==='parts';
  const keys={HairFront:0x28ae76,HairBase:0x6b4cbb,HairSide:0xf07540,HairBack:0x358ac8,Ear:0xe44c91};
  if(mode==='parts'){
    root.traverse(o=>{
      if(!o.isMesh)return;
      const key=Object.keys(keys).find(k=>o.name.startsWith(k));
      if(key)o.material=new T.MeshBasicMaterial({color:keys[key],side:T.DoubleSide});
    });
  }
  if(!ref&&!window.optimizeModel){
    const list=[];
    root.traverse(o=>{
      if(!o.isMesh)return;
      const geo=o.geometry.clone();geo.morphAttributes={};geo.morphTargetsRelative=false;
      if(!geo.index)throw Error('Missing index');
      list.push(geo);
    });
    const merged=mergeGeometries(list);
    if(!merged || merged.index.count!==list.reduce((n,m)=>n+m.index.count,0)) throw Error('Merge failed');
    console.log('Merge OK',list.length,'primitives',merged.index.count/3,'triangles');
  }
  const n=mode==='beside'?480:360;r.setSize(n,n);
  const rows=window.optimizeModel?6:mode==='swing'?4:['mouth','hair','beside'].includes(mode)?2:ref?1:4;
  const canvas=document.createElement('canvas');canvas.width=n*4;canvas.height=n*rows+(mode==='parts'?42:0);
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#e4edf4';ctx.fillRect(0,0,canvas.width,canvas.height);
  function render(i,angle,w,p,pose={},rise=0,label='') {
    if(pose&&v?.expressionManager){ // null keeps the pose of the moment, swinging hair included
      v.expressionManager.resetValues();
      for(const [k,value] of Object.entries(pose)) v.expressionManager.setValue(k,value);
      v.update(0);
    }
    const c=new T.OrthographicCamera(-w/2,w/2,w/2,-w/2,.001,10*width);
    const flat=3*width*Math.cos(rise);
    c.position.set(p.x+flat*Math.sin(angle),p.y+3*width*Math.sin(rise),p.z+flat*Math.cos(angle));c.lookAt(p);
    r.render(s,c);ctx.drawImage(r.domElement,i%4*n,Math.floor(i/4)*n);
    ctx.fillStyle='#233342';ctx.font='bold 14px sans-serif';
    ctx.fillText(label||Object.entries(pose||{}).map(([k,val])=>k+(val===.5?' 50%':'')).join(' + '),i%4*n+10,Math.floor(i/4)*n+n-12);
  }
  let target=center,span=width;
  if(close){
    const head=v?.humanoid?.getRawBoneNode('head');
    if(!head)throw Error('Head close-up requires a humanoid VRM. Use ref for GLB.');
    target=head.getWorldPosition(new T.Vector3());
    const rise=Math.max(box.max.y-target.y,width*.10);
    const eyes=['leftEye','rightEye'].map(k=>v.humanoid.getRawBoneNode(k)?.getWorldPosition(new T.Vector3()));
    const separation=eyes.every(Boolean)?eyes[0].distanceTo(eyes[1]):0;
    target.y+=.46*rise;
    span=Math.max(1.56*rise,4.25*separation);
  }
  if(mode==='mouth'||window.optimizeModel){
    const mouth=root.getObjectByName('Mouth1')||root.getObjectByName('Mouth2');
    if(!v||!mouth?.isMesh)throw Error('Mouth view requires a generated NeoRoid VRM.');
    const box=new T.Box3().setFromObject(mouth,true),p=box.getCenter(new T.Vector3());
    const w=Math.max(.102,box.getSize(new T.Vector3()).x*1.6);
    [{},{aa:.5},{aa:1},{ih:1},{ou:1},{ee:1},{oh:1},{happy:1,aa:1}]
      .forEach((pose,i)=>render(i+(window.optimizeModel?16:0),0,w,p,pose));
    v.expressionManager.resetValues();
    v.update(0);
  }
  const degree=Math.PI/180;
  if(mode==='hair'){
    // Hold these beside the front, side and back views of the reference.
    const head=v.humanoid.getRawBoneNode('head').getWorldPosition(new T.Vector3()),low=box.min.y+.12*size.y;
    head.y=(box.max.y+low)/2;head.z-=.03;
    const w=1.08*Math.max(.5,box.max.y-low);
    [['front',0,0],['front left',45,0],['left',90,0],['back left',135,0],['back',180,0],['back, above',180,40],['front, above',0,40],['top',0,85]]
      .forEach(([label,a,e],i)=>render(i,a*degree,w,head,{},e*degree,label));
  }
  if(mode==='swing'){
    if(!v.springBoneManager?.joints.size)throw Error('This avatar has nothing that swings.');
    const node=k=>v.humanoid.getNormalizedBoneNode(k),height=node('hips').position.y;
    const moves={'tilt left':()=>({z:-25}),'tilt right':()=>({z:25}),nod:()=>({x:28}),
      walk:t=>({y:9*Math.sin(5.2*t),x:3*Math.sin(10.4*t),h:7*Math.sin(5.2*t+.4),up:.012*Math.abs(Math.sin(5.2*t)),go:1.3*t}),
      run:t=>({y:8*Math.sin(9*t),x:4*Math.sin(18*t),h:8*Math.sin(9*t+.4),up:.03*Math.abs(Math.sin(9*t)),go:4*t}),
      shake:t=>({y:40*Math.sin(9*t)})};
    Object.entries({rest:()=>({}),...moves}).forEach(([label,move],i)=>{
      let far=0;
      const start=root.position.clone(),set=t=>{
        const m=move(t),ease=Math.min(1,t/.35)*degree;
        node('head').rotation.set((m.x||0)*ease,(m.y||0)*ease,(m.z||0)*ease);
        node('hips').rotation.y=(m.h||0)*ease;node('hips').position.y=height+(m.up||0);
        root.position.set(start.x,start.y,start.z+(m.go||0));
      };
      set(0);v.update(0);root.updateMatrixWorld(true);v.springBoneManager.reset();
      for(let k=1;k<=150;k++){
        set(k/60);v.update(1/60);
        for(const j of v.springBoneManager.joints)far=Math.max(far,2*Math.acos(Math.min(1,Math.abs(j.bone.quaternion.w)))/degree);
      }
      root.updateMatrixWorld(true);
      const p=center.clone();p.z+=root.position.z-start.z;
      const side=label==='walk'||label==='run';
      render(i,(side?90:150)*degree,width,p,null,0,label+' '+Math.round(far)+' deg');
      render(i+8,(side?50:0)*degree,width,p,null,0,label+', from the front');
      root.position.copy(start);
    });
  }
  if(mode==='body'){
    // The clothes from close by. The head floats above the picture.
    const w=.39,p=new T.Vector3(0,.625,-.02);
    [['front',0],['front left',45],['left',90],['back',180]].forEach(([label,a],i)=>render(i,a*degree,w,p,{},.12,label));
  }
  if(mode==='beside'){
    // Drawings above, the avatar from the same sides below.
    for(const [i,src] of drawings.entries()){
      const m=new Image();m.src=src;await m.decode();
      const k=Math.min(n/m.width,n/m.height);
      ctx.drawImage(m,i*n+(n-m.width*k)/2,(n-m.height*k)/2,m.width*k,m.height*k);
    }
    [['front',0],['left',90],['back',180],['front left',40]].forEach(([label,a],i)=>render(i+4,a*degree,span,target,{},0,label));
  }
  if(!['mouth','hair','body','beside','swing'].includes(mode))[0,.74,Math.PI/2,Math.PI].forEach((a,i)=>render(i,a,span,target));
  if(mode==='parts'){
    ctx.fillStyle='#172432';ctx.fillRect(0,n,canvas.width,42);
    ctx.font='bold 18px sans-serif';
    Object.entries(keys).forEach(([k,color],i)=>{
      const x=18+i*canvas.width/5;
      ctx.fillStyle='#'+color.toString(16).padStart(6,'0');ctx.fillRect(x,n+10,22,22);
      ctx.fillStyle='white';ctx.fillText(k,x+32,n+28);
    });
  }
  if(!ref){
    const head=v.humanoid.getRawBoneNode('head').getWorldPosition(new T.Vector3());
    head.y+=(box.max.y-head.y)*.43;
    const w=Math.max(.44,(box.max.y-head.y)*2.1);
    [{},{blink:.5},{blink:1},{blinkLeft:1},{blinkRight:1},{happy:1},{aa:1},{ih:1},{ou:1},{ee:1},{oh:1}].forEach((pose,i)=>render(i+4,0,w,head,pose));
    v.humanoid.getNormalizedBoneNode('head').rotation.set(.12,.45,.08);
    render(15,.12,w*1.2,head,{blink:.5});
  }
  r.dispose();return canvas.toDataURL().split(',')[1];
}
