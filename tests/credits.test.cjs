'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {stamp}=require('../scripts/vrm.cjs');

test('Export keeps three reference credits separate from avatar authorship',()=>{
  const meta={name:'Test',authors:['Sample Creator']};
  const g={extensions:{VRMC_vrm:{meta}}};
  const expected=[
    'NeoRoid Creator 2 Original System : Aetoriz, orange, rhenium, tuttu',
    'Model : amayadori, mohu_yan',
    'Skill Development : N-JELLY'
  ];
  stamp(g,{});
  assert.deepEqual(meta.references,expected);
  stamp(g,{references:['Artwork by Sample Artist',expected[2]]});
  stamp(g,{});
  assert.deepEqual(meta.references,[...expected,'Artwork by Sample Artist']);
  assert.deepEqual(meta.authors,['Sample Creator']);
});
