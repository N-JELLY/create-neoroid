'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {model,select,tint}=require('../scripts/build.cjs');

test('white paint cannot cross the unfolded mouth UV or its filtering margin',()=>{
  const regions={Mouth:'#bc1843'};
  const clean=tint({regions});
  const painted=tint({regions,paint:[{color:'#ffffff',points:[[130,630],[365,630],[365,730],[130,730]]}]});
  const pixel=(img,x,y)=>img.data.readUInt32BE((1024*y+x)*4);
  assert.equal(pixel(painted,183,652),0xffffffff);
  for(const Mouth of ['Mouth.1','Mouth.2']){
    const mesh=select({parts:{Mouth}}).find(m=>m.name===Mouth);
    for(let i=0;i<mesh.uvs.length;i+=2){
      const x=Math.floor(1024*mesh.uvs[i]),y=Math.floor(1024*(1-mesh.uvs[i+1]));
      for(let u=x-8;u<=x+8;u++)for(let v=y-8;v<=y+8;v++){
        const color=pixel(painted,u,v);
        assert.equal(color,pixel(clean,u,v));
        assert.equal(color&255,255);
        assert.ok((color>>>24)>((color>>>16)&255));
      }
    }
  }
  assert.notEqual(pixel(clean,248,688),pixel(clean,330,688));
  assert.equal(pixel(clean,165,688),pixel(clean,330,688));
  const fallback=tint({regions:{Mouth:'#ffffff'}});
  assert.notEqual(pixel(fallback,248,688),0xffffffff);
  assert.equal(pixel(fallback,248,688),pixel(tint({}),248,688));
});

test('mouth occupies a continuous area at 256px even with the double-width accessory atlas',()=>{
  for(const Mouth of ['Mouth.1','Mouth.2']){
    const m=select({parts:{Mouth}}).find(a=>a.name===Mouth);
    const pixels=new Set();
    for(let i=0;i<m.indices.length;i+=3){
      const p=m.indices.slice(i,i+3).map(k=>[m.uvs[k*2]*128,(1-m.uvs[k*2+1])*128]);
      for(let y=83;y<89;y++)for(let x=20;x<42;x++){
        const edges=p.map(([u,v],j)=>{
          const [a,b]=p[(j+1)%3];
          return (a-u)*(y+.5-v)-(b-v)*(x+.5-u);
        });
        if(edges.every(e=>e>=0)||edges.every(e=>e<=0))pixels.add(x+','+y);
      }
    }
    for(let y=84;y<88;y++)for(let x=22;x<40;x++)assert.ok(pixels.has(x+','+y));
  }
  for(const m of model.meshes.filter(m=>!m.name.startsWith('Mouth.'))){
    for(let i=0;i<m.indices.length;i+=3){
      const ids=m.indices.slice(i,i+3),x=ids.map(k=>1024*m.uvs[2*k]),y=ids.map(k=>1024*(1-m.uvs[2*k+1]));
      assert.ok(Math.max(...x)<144||Math.min(...x)>=352||Math.max(...y)<656||Math.min(...y)>=720,m.name);
    }
  }
});

const accessory=(bone,...points)=>({name:'Detail',bone,triangles:[['#332211',...points]]});
test('stock bodies, floating hands and mouth geometry and morphs are preserved',()=>{
  for(const Arm of ['Arm.1','Arm.2','Arm.3'])for(const Body of ['Body1','Body2','Body3','Body4']){
    for(const Mouth of ['Mouth.1','Mouth.2']){
      const meshes=select({parts:{Arm,Body,Mouth}});
      for(const name of [Arm,Body,Mouth]){
        const stock=model.meshes.find(m=>m.name===name),out=meshes.find(m=>m.name===name);
        assert.deepEqual(out,name===Mouth?{...stock,uvs:out.uvs}:stock);
      }
    }
  }
  for(const key of ['Body','Arm']){
    assert.throws(()=>select({parts:{[key]:''}}),/stock/);
    assert.throws(()=>select({transform:{[key]:{scale:[1.2,1,1]}}}),/stock/);
    assert.throws(()=>select({transform:{[key]:{offset:[0,-100,0]}}}),/stock/);
  }
});
test('limb bones, sleeve bridges and feet are rejected, small ornaments and tails pass',()=>{
  for(const bone of ['leftShoulder','rightUpperArm','leftLowerArm','rightUpperLeg','leftLowerLeg','rightFoot','leftIndexDistal']){
    assert.throws(()=>select({attachments:[accessory(bone,[0,700,0],[4,700,0],[4,706,0])]}),/limbs/);
  }
  for(const s of [-1,1]){
    const bridge=[[s*60,720,0],[s*245,735,0],[s*245,750,0]];
    const hand=s>0?'leftHand':'rightHand';
    for(const bone of ['head','chest','hips',hand])assert.throws(()=>select({attachments:[accessory(bone,...bridge)]}),/gap|floating hand/);
    assert.throws(()=>select({attachments:[accessory('hips',[0,520,0],[30,360,0],[50,360,0])]}),/feet/);
    select({attachments:[accessory(hand,[s*302,740,30],[s*310,740,30],[s*310,760,30]),
      accessory('hips',[0,520,-80],[30,455,-200],[50,455,-200])]});
  }
});
