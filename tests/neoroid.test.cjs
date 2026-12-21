'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {model,select,tint}=require('../scripts/build.cjs');

test('white paint cannot cross the mirrored mouth UV or its filtering margin',()=>{
  const regions={Mouth:'#bc1843'};
  const clean=tint({regions});
  const painted=tint({regions,paint:[{color:'#ffffff',points:[[180,630],[210,630],[210,672],[180,672]]}]});
  const pixel=(img,x,y)=>img.data.readUInt32BE((1024*y+x)*4);
  assert.equal(pixel(painted,183,652),0xffffffff);
  for(const mesh of model.meshes.filter(m=>m.name.startsWith('Mouth.'))){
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
  assert.notEqual(pixel(clean,200,652),pixel(clean,250,649));
  const fallback=tint({regions:{Mouth:'#ffffff'}});
  assert.notEqual(pixel(fallback,250,649),0xffffffff);
  assert.equal(pixel(fallback,250,649),pixel(tint({}),250,649));
});

const accessory=(bone,...points)=>({name:'Detail',bone,triangles:[['#332211',...points]]});
test('stock bodies, floating hands and unmodified mouths are preserved',()=>{
  for(const Arm of ['Arm.1','Arm.2','Arm.3'])for(const Body of ['Body1','Body2','Body3','Body4']){
    for(const Mouth of ['Mouth.1','Mouth.2']){
      const meshes=select({parts:{Arm,Body,Mouth}});
      for(const name of [Arm,Body,Mouth])assert.deepEqual(meshes.find(m=>m.name===name),model.meshes.find(m=>m.name===name));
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
