'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {shade,tile}=require('../scripts/shading.cjs');

const a=[0,0,0],b=[1,0,0],c=[0,1,0];
const rgb=s=>s==='red'?[255,0,0]:[0,0,255];
const first=['red',a,b,c];
const pair=[first,['blue',b,a,[0,-1,1]]];
const normal=[0,0,1];

test('UV splits and different colors still share a smooth edge',()=>{
  const v=shade({triangles:pair},rgb);
  assert.deepEqual(v[0].normal,v[4].normal);
  assert.deepEqual(v[1].normal,v[3].normal);
  assert.deepEqual(v[2].normal,normal);
  assert.deepEqual(v[0].paint,rgb('red'));
  assert.deepEqual(v[4].paint,rgb('blue'));
  assert(Math.abs(v[0].normal[1]-Math.sin(Math.PI/8))<1e-8);
  for(const {normal:n} of v)assert(Math.abs(Math.hypot(...n)-1)<1e-8);
});
test('threshold, flat mode and hard edges',()=>{
  for(const smoothAngle of [0,40])assert.deepEqual(shade({triangles:pair,smoothAngle},rgb)[0].normal,normal);
  const rightAngle=[first,['blue',b,a,[0,0,1]]];
  assert.deepEqual(shade({triangles:rightAngle},rgb)[0].normal,normal);
  assert.throws(()=>shade({triangles:pair,smoothAngle:-1},rgb));
  assert.throws(()=>shade({triangles:[['red',a,b,b]]},rgb));
});
test('point contact, same winding, and non-manifold edges stay separate',()=>{
  for(const triangles of [
    [first,['blue',a,[-1,0,0],[0,-1,1]]],
    [first,['blue',a,b,[0,1,1]]],
    [...pair,['blue',b,a,[0,-1,0]]]
  ])assert.deepEqual(shade({triangles},rgb)[0].normal,normal);
});
test('opt-in color gradients respect creases and atlas corners',()=>{
  const v=shade({triangles:pair,smoothColors:true},rgb);
  assert.deepEqual(v[0].paint,v[4].paint);
  assert(v[0].paint.every((n,i)=>i===1?n===0:n>120&&n<135));
  assert.deepEqual(shade({triangles:pair,smoothColors:true,smoothAngle:20},rgb)[0].paint,rgb('red'));
  const size=32,atlas={data:Buffer.alloc(4*size*size),width:size};
  tile(atlas,0,0,size,[[255,0,0],[0,255,0],[0,0,255]]);
  for(const [x,y,i] of [[8,24,0],[24,24,1],[16,8,2]]){
    const offset=4*(size*y+x);
    assert(atlas.data[offset+i]>230);
    assert.equal(atlas.data[offset+3],255);
  }
});
