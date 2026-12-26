'use strict';
// The fault check names what is wrong, and stays quiet about what is right.
const test=require('node:test');
const assert=require('node:assert/strict');
const {assemble}=require('../scripts/build.cjs'),faults=require('../scripts/faults.cjs');
const found=design=>faults(design,assemble(design));
const round=(name,bone,at,axis,profile,more={})=>({name,bone,at,axis,profile,color:'#884433',sides:16,...more});
const topics=(design,level='FAULT')=>[...new Set(found(design).filter(f=>f.level===level).map(f=>f.topic))];

test('a plain avatar and small ornaments pass',()=>{
  assert.deepEqual(found({}),[]);
  assert.deepEqual(found({rounds:[
    round('Button','chest',[0,660,60],[0,0,1],[[0,-4],[8,-4],[8,2],[0,4]]),
    round('Pin','head',[150,1100,60],[.6,.4,.6],[[0,-8],[16,-8],[16,4],[0,8]]),
    round('Bracelet','rightHand',[-380,752,-8],[1,0,0],[[40,-6],[50,-6],[50,6],[40,6],[40,-6]])]}),[]);
});
test('a neck between head and body',()=>{
  assert(topics({rounds:[round('Throat','head',[0,770,-20],[0,1,0],[[0,0],[34,0],[34,90],[0,90]])]}).includes('neck'));
});
test('a finger beside the hand',()=>{
  const finger={name:'Thumb',bone:'leftHand',color:'#ffe6d5',width:[14,14,10],thick:1,path:[[380,752,10],[392,780,14],[404,806,16]]};
  assert(topics({strands:[finger]}).includes('fingers'));
  const two=[0,1].map(i=>({...finger,name:'Tip'+i,path:finger.path.map(([x,y,z])=>[x+36,752+(i?1:-1)*(y-746)*.6,z])}));
  assert(topics({strands:two}).includes('fingers'));
});
test('a garment round the whole torso',()=>{
  const coat=round('Coat','hips',[0,540,-8],[0,1,0],[[128,0],[118,60],[100,130],[84,190]],{sides:24});
  assert(topics({rounds:[coat]}).includes('shell'));
});
test('a tail at one hip',()=>{
  const path=[[0,610,-110],[0,600,-170],[0,560,-230],[0,600,-280]],tail=x=>({name:'Tail',bone:'hips',color:'#885522',width:26,path:path.map(p=>[p[0]+x,p[1],p[2]])});
  assert(topics({strands:[tail(55)]}).includes('tail'));
  assert(!topics({strands:[{...tail(0),root:'back'}]}).includes('tail'));
});
test('a lock in front of an eye and a plate on the mouth',()=>{
  const lock={name:'Lock',color:'#525269',width:[60,70,70,40],path:[[86,1110,150],[86,1020,165],[86,920,170],[86,850,165]]};
  assert(found({strands:[lock]}).some(f=>f.topic==='eyes'));
  const plate=round('Plate','head',[0,846,150],[0,0,1],[[0,0],[40,0],[40,6],[0,6]]);
  assert(found({rounds:[plate]}).some(f=>f.topic==='mouth'));
});
test('a crown that lets you look into the head',()=>{
  const up={parts:{HairFront:'HairFront.5',HairSide:'',HairBack:'HairBack.8'},transform:{HairBack:{scale:[.735,.8,.78],offset:[0,-23,3]}}};
  assert(topics(up).includes('head'));
  assert.deepEqual(topics({...up,parts:{...up.parts,HairBase:'HairBase'},transform:{...up.transform,HairBase:{scale:[1.03,1,1.07],offset:[0,0,8]}}}),[]);
});
test('hair as wide as a helmet is pointed out',()=>{
  assert(topics({transform:{HairBack:{scale:[1.45,1,1]}}},'LOOK').includes('hair'));
});
test('something held in the hand is pointed out',()=>{
  const ball=name=>round(name,'rightHand',[-400,778,-8],[0,1,0],[[0,-34],[24,-24],[34,0],[24,24],[0,34]]);
  assert.deepEqual(topics({rounds:[ball('PropApple')]},'LOOK'),['hands']);
  assert.deepEqual(topics({rounds:[ball('PropApple')]}),[]);
});
