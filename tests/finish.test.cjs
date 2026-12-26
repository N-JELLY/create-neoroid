'use strict';
// What every avatar gets without asking for it.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {dependency,read}=require('../scripts/vrm.cjs');
const {model,assemble,select,tint,limit}=require('../scripts/build.cjs');
const bangs=require('../scripts/bangs.cjs'),{skin}=require('../scripts/mouth.cjs'),{hairTone}=require('../scripts/shading.cjs');
const {point}=require('../scripts/mesh.cjs');
const count=meshes=>meshes.reduce((n,m)=>n+m.indices.length/3,0);
const find=(meshes,re)=>meshes.find(m=>re.test(m.name));

// A ball of 2·sides·rings triangles.
function ball(at,r,sides,rings,color='#cc3344'){
  const p=(i,k)=>{
    const a=Math.PI*i/rings,b=2*Math.PI*(k%sides)/sides;
    return [at[0]+r*Math.sin(a)*Math.cos(b),at[1]+r*Math.cos(a),at[2]-r*Math.sin(a)*Math.sin(b)].map(v=>+v.toFixed(3));
  };
  const out=[];
  for(let i=0;i<rings;i++)for(let k=0;k<sides;k++){
    if(i<rings-1)out.push([color,p(i,k),p(i+1,k),p(i+1,k+1)]);
    if(i>0)out.push([color,p(i,k),p(i+1,k+1),p(i,k+1)]);
  }
  return out;
}

test('an avatar has 7500 triangles or fewer and keeps the outline of every part',()=>{
  const attachments=[{name:'Pompom',triangles:ball([0,1220,-30],60,80,60)},{name:'Pin',triangles:ball([170,1050,60],12,8,6)}];
  const {meshes}=assemble({attachments});
  assert(count(meshes)<=limit,count(meshes)+' triangles');
  for(const {name,triangles} of attachments){
    const m=find(meshes,new RegExp('^'+name+'$')),size=list=>[0,1,2].map(k=>Math.max(...list.map(p=>p[k]))-Math.min(...list.map(p=>p[k])));
    const now=size(Array.from({length:m.positions.length/3},(_,i)=>point(m.positions,i,1000)));
    size(triangles.flatMap(t=>t.slice(1))).forEach((v,k)=>assert(Math.abs(v-now[k])<.06*v+.5,name+' '+v+' '+now[k]));
  }
  const small=[{name:'Pin',triangles:ball([170,1050,60],12,8,6)}];
  assert.equal(find(assemble({attachments:small}).meshes,/^Pin$/).indices.length/3,small[0].triangles.length);
});

test('things worn on the torso follow the hips like the stock body',()=>{
  const {meshes}=assemble({attachments:['spine','chest','upperChest','neck','hips'].map((bone,i)=>
    ({name:'Button'+i,bone,triangles:ball([0,600+20*i,95],6,6,4)}))});
  for(const m of meshes.filter(m=>m.name.startsWith('Button')))
    for(let i=0;i<m.joints.length;i+=4)assert.equal(m.joints[i],model.humanBones.hips);
});

test('the mouth lies on every face, closed, smiling and speaking',()=>{
  for(const Face of ['Face.1','Face.2','Face.3','Face.4'])for(const Mouth of ['Mouth.1','Mouth.2']){
    const design={parts:{Face,Mouth},transform:{Mouth:{scale:[1.3,1.5,1],offset:[0,2,0]}},smile:{A:.5}};
    const {meshes}=assemble(design),mouth=find(meshes,/^Mouth/),height=skin(meshes,mouth);
    for(const shape of [null,...mouth.morphs.filter(v=>/^[AIUEO]$/.test(v.name))]){
      const p=mouth.positions.map((v,i)=>v+(shape?.positions[i]||0));
      for(let i=0;i<p.length;i+=3){
        const h=height(p[i],p[i+1],p[i+2]);
        if(h>0)assert(p[i+2]-h>.0002&&p[i+2]-h<.004,`${Face} ${Mouth} ${shape?.name}: ${((p[i+2]-h)*1000).toFixed(2)} mm`);
      }
    }
    // The vowels still end in the stock shapes.
    const stock=find(select(design),/^Mouth/),end=(m,name)=>m.positions.map((v,i)=>v+m.morphs.find(s=>s.name===name).positions[i]);
    for(const name of 'AIUEO'){
      const [a,b]=[end(mouth,name),end(stock,name)];
      a.forEach((v,i)=>i%3<2&&assert(Math.abs(v-b[i])<1e-6,name));
    }
  }
});

test('the compact colour sheet shows every stock triangle in its old colour',()=>{
  const design={colors:{hair:'#aa7755'},parts:{Ear:'Ear.2',Ponytail:'Ponytail'}},{meshes,sheet}=assemble(design),old=tint(design);
  const colour=(img,u,v)=>{
    const [x,y]=[u*img.width,(1-v)*img.height].map((n,i)=>Math.min(i?img.height-1:img.width-1,Math.floor(n))),k=4*(y*img.width+x);
    return [...img.data.subarray(k,k+3)];
  };
  let seen=0,wrong=0;
  const before=select(design);
  for(const m of meshes.filter(m=>!m.attachment)){
    const was=before.find(b=>b.name===m.name);
    for(let i=0;i<was.indices.length;i+=3){
      const middle=(mesh,k)=>[0,1,2].reduce((s,c)=>s+mesh.uvs[2*mesh.indices[i+c]+k],0)/3;
      const [a,b]=[colour(old,middle(was,0),middle(was,1)),colour(sheet,middle(m,0),middle(m,1))];
      seen++;
      if(a.some((v,k)=>Math.abs(v-b[k])>14))wrong++;
    }
  }
  assert(seen>1500&&wrong<.01*seen,wrong+' of '+seen);
  assert(sheet.width*sheet.height<=1024*1024);
});

test('pale hair gets a clean shade instead of grey',()=>{
  for(const color of [[240,236,245],[255,224,170],[200,230,250]]){
    const dark=hairTone(color,.9)(160),range=c=>Math.max(...c)-Math.min(...c);
    assert(Math.min(...dark)>Math.min(...color)-60,dark.join());
    assert(range(dark)>=.7*range(color),dark.join());
  }
  assert.deepEqual(hairTone([90,60,40],.9)(255).map(Math.round),[90,60,40]);
});

test('stock bangs become solid locks, unchanged from the front',()=>{
  for(let n=1;n<=8;n++){
    const meshes=select({parts:{HairFront:'HairFront.'+n}}),front=find(meshes,/^HairFront/),[walls]=bangs(meshes,()=>'#aa7755');
    assert(walls,'no walls for '+n);
    const range=list=>[0,1,2].map(k=>[Math.min(...list.map(p=>p[k])),Math.max(...list.map(p=>p[k]))]);
    const [a,b]=[walls.triangles.flatMap(t=>t.slice(1)),front.positions.flatMap((_,i,l)=>i%3?[]:[l.slice(i,i+3).map(v=>v*1000)])].map(range);
    assert(a[0][0]>=b[0][0]-1&&a[0][1]<=b[0][1]+1&&a[1][0]>=b[1][0]-1&&a[2][1]<=b[2][1]+1,'behind the bangs '+n);
  }
  assert(!find(assemble({bangs:false}).meshes,/^BangWalls$/));
  // Painted locks have painted walls.
  const colors=(paint)=>assemble({parts:{HairFront:'HairFront.6'},paint}).objects.find(o=>o.name==='BangWalls').triangles.map(t=>t[0]);
  assert(colors([{color:'#00ff00',points:[[0,0],[1024,0],[1024,1024],[0,1024]]}]).every(c=>c==='#00ff00'));
  assert(!colors([]).includes('#00ff00'));
});

test('the written file is valid, small and has clean weights',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'neoroid-test-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const design=path.join(dir,'a.json'),out=path.join(dir,'a.vrm');
  fs.writeFileSync(design,JSON.stringify({attachments:[{name:'Pin',triangles:ball([170,1050,60],12,8,6)}]}));
  execFileSync(process.execPath,[path.join(__dirname,'../scripts/build.cjs'),design,out]);
  const {raw,g}=read(out);
  assert(raw.length<260e3,raw.length+' bytes');
  const {issues}=await require(dependency('gltf-validator')).validateBytes(new Uint8Array(raw));
  assert.equal(issues.numErrors,0);
  assert.deepEqual(issues.messages.filter(m=>m.severity<2&&m.code!=='MULTIPLE_EXTENSIONS'),[]);
  const names=g.nodes.filter(n=>n.mesh!==undefined).map(n=>n.name);
  assert(names.some(n=>/^Mouth/.test(n))&&names.includes('Pin'));
});
