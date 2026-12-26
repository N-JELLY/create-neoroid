'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const hash = data => require('node:crypto').createHash('sha256').update(data).digest('hex');
const credits = [
  'NeoRoid Creator 2 Original System : Aetoriz, orange, rhenium, tuttu',
  'Model : amayadori, mohu_yan',
  'Skill Development : N-JELLY'
];

function dependency(name) {
  const cache = process.env.NEOROID_DEPS || path.join(process.env.LOCALAPPDATA || require('os').homedir(), 'create-neoroid', 'v1');
  return require.resolve(name, {paths: [__dirname, cache]});
}

function read(file) {
  const raw = fs.readFileSync(file);
  assert.equal(raw.toString('ascii',0,4),'glTF');
  assert.equal(raw.readUInt32LE(4),2);
  assert.equal(raw.readUInt32LE(8),raw.length);
  const end = 20 + raw.readUInt32LE(12);
  assert.equal(raw.toString('ascii',16,20),'JSON');
  const g = JSON.parse(raw.subarray(20,end));
  return {raw,g,tail:raw.subarray(end),vrm:g.extensions?.VRMC_vrm};
}

function serialize(g,tail) {
  const json = Buffer.from(JSON.stringify(g));
  const padding = Buffer.alloc((4-json.length%4)%4,32);
  const header = Buffer.alloc(20);
  header.write('glTF'); header.writeUInt32LE(2,4);
  header.writeUInt32LE(20+json.length+padding.length+tail.length,8);
  header.writeUInt32LE(json.length+padding.length,12); header.write('JSON',16);
  return Buffer.concat([header,json,padding,tail]);
}

function save(file,data) {
  assert(!fs.existsSync(file),file+' exists. Choose a new file name');
  fs.writeFileSync(file,data,{flag:'wx'});
}

// Command line scripts: a mistake in the input is one readable line. NEOROID_DEBUG=1 adds the place in the code.
async function main(work) {
  try {await work()}
  catch(e) {
    if(e.status===undefined)console.error('ERROR '+(process.env.NEOROID_DEBUG ? e.stack : e.message)); // else the script it called has told it
    process.exitCode=1;
  }
}

function stamp(g,config) {
  const meta = g.extensions?.VRMC_vrm?.meta;
  assert(meta,'VRM 1.0 required for export');
  const refs = [...(meta.references || []),...(config.references || [])];
  assert(refs.every(v=>typeof v==='string'));
  const extra = refs.map(s=>s.trim()).filter(s=>s && !/^web\s+version\s+convert\s*:/i.test(s));
  meta.references = [...new Set([...credits,...extra])];
  for(const k of ['name','version']) if(config[k]!==undefined) {
    assert(typeof config[k]==='string' && config[k].trim());
    meta[k]=config[k].trim();
  }
  if(config.authors!==undefined) {
    assert(Array.isArray(config.authors) && config.authors.length && config.authors.every(a=>typeof a==='string' && a.trim()));
    meta.authors = [...new Set(config.authors.map(a=>a.trim()))];
  }
  assert(meta.authors?.length && meta.name);
}

function inspect(file) {
  const {g,raw,vrm} = read(file);
  const old = g.extensions?.VRM;
  const m = vrm?.meta || old?.meta || {};
  return {sha256:hash(raw),spec:vrm?.specVersion || old?.specVersion || 'glTF',
    name:m.name || m.title, version:m.version, authors:m.authors || m.author,
    references:m.references || m.reference, creditNotation:m.creditNotation,
    modification:m.modification, redistribution:m.allowRedistribution, license:m.otherLicenseUrl || m.licenseUrl || m.licenseName,
    materials:g.materials?.map(o=>o.name), meshes:g.meshes?.map(o=>o.name),
    expressions:vrm ? Object.keys({...vrm.expressions?.preset,...vrm.expressions?.custom}) : old?.blendShapeMaster?.blendShapeGroups?.map(o=>o.name),
    recipe:!!g.extras?.neoRoidRecipe};
}
module.exports={dependency,read,serialize,save,main,stamp,hash,inspect,credits};
if(require.main===module)main(()=>{
  const [cmd,input,out,options] = process.argv.slice(2);
  if(cmd==='inspect') console.log(JSON.stringify(inspect(input),null,2));
  else if(cmd==='finish') {
    const {g,tail}=read(input);
    const config=options ? JSON.parse(fs.readFileSync(options,'utf8').replace(/^\uFEFF/,'')) : {};
    stamp(g,config);
    save(out,serialize(g,tail));
    console.log(JSON.stringify(inspect(out),null,2));
  } else throw Error('inspect input.vrm | finish input.vrm output.vrm [metadata.json]');
});
