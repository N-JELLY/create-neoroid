'use strict';
const assert=require('node:assert/strict');
const {save,serialize,stamp}=require('./vrm.cjs');
module.exports=function pack(model,meshes,png,cfg,out){
  const meta={version:'1.0',authors:['Anonymous'],licenseUrl:'https://vrm.dev/licenses/1.0/',
    avatarPermission:'onlyAuthor',commercialUsage:'personalNonProfit',creditNotation:'required',
    allowRedistribution:false,modification:'prohibited'};
  const humanBones={},meshAnnotations=[],preset={neutral:{}};
  const vrm={specVersion:'1.0',meta,humanoid:{humanBones},expressions:{preset},firstPerson:{meshAnnotations}};
  const g={asset:{version:'2.0',generator:'create-neoroid'},scene:0,scenes:[{nodes:[]}],nodes:[],
    extensionsUsed:['VRMC_vrm','KHR_materials_unlit','VRMC_materials_mtoon'],extensions:{VRMC_vrm:vrm},
    meshes:[],accessors:[],bufferViews:[],textures:[{source:0}],
    materials:[{name:'NeoRoidAtlasMaterial',doubleSided:true,pbrMetallicRoughness:{baseColorTexture:{index:0},metallicFactor:0,roughnessFactor:1},
      extensions:{KHR_materials_unlit:{},VRMC_materials_mtoon:{specVersion:'1.0',shadeColorFactor:[.86,.84,.84],shadeMultiplyTexture:{index:0},shadingToonyFactor:.9,outlineWidthMode:'none'}}}]};
  stamp(g,{...cfg,name:cfg.name||'NeoRoid'});
  const pieces=[];
  let size=0;
  function view(bytes,target){
    const id=g.bufferViews.push({buffer:0,byteOffset:size,byteLength:bytes.length,target})-1;
    const pad=Buffer.alloc((4-bytes.length%4)%4);
    pieces.push(bytes,pad); size+=bytes.length+pad.length;return id;
  }
  function acc(data,width,type=5126,target=34962,bounds=false){
    const C={5126:Float32Array,5123:Uint16Array,5125:Uint32Array}[type],a=C.from(data);
    assert(a.every(Number.isFinite)&&a.length%width===0);
    const v={bufferView:view(Buffer.from(a.buffer),target||undefined),componentType:type,count:a.length/width,
      type:({1:'SCALAR',16:'MAT4'})[width]||'VEC'+width};
    if(bounds){
      v.min=Array(width).fill(Infinity);v.max=Array(width).fill(-Infinity);
      a.forEach((q,i)=>{const k=i%width;v.min[k]=Math.min(v.min[k],q);v.max[k]=Math.max(v.max[k],q)});
    }
    return g.accessors.push(v)-1;
  }
  const inverse=[],world=[],roots=g.scenes[0].nodes;
  for(const [i,{name,position,parent}] of model.bones.entries()){
    g.nodes.push({name,translation:position});
    if(parent<0)roots.push(i);else (g.nodes[parent].children??=[]).push(i);
    const p=position.map((v,k)=>v+(world[parent]?.[k]||0));world.push(p);
    inverse.push(1,0,0,0,0,1,0,0,0,0,1,0,...p.map(v=>-v),1);
  }
  for(const [key,node] of Object.entries(model.humanBones)){
    const k=key.replace(/ThumbProximal$/,'ThumbMetacarpal').replace(/ThumbIntermediate$/,'ThumbProximal');
    humanBones[k]={node};
  }
  g.skins=[{joints:model.bones.map((_,i)=>i),skeleton:0,inverseBindMatrices:acc(inverse,16,5126,0)}];
  g.images=[{mimeType:'image/png',bufferView:view(png)}];
  const expressions={'EyeClose.L':['blink','blinkLeft'],'EyeClose.R':['blink','blinkRight'],
    'EyeSmile.L':['happy'],'EyeSmile.R':['happy'],MouthSmile:['happy'],A:['aa'],I:['ih'],U:['ou'],E:['ee'],O:['oh']};
  for(const m of meshes){
    const attributes={POSITION:acc(m.positions,3,5126,34962,true),NORMAL:acc(m.normals,3),
      TEXCOORD_0:acc(m.uvs.map((v,i)=>i%2?1-v:v),2),JOINTS_0:acc(m.joints,4,5123),WEIGHTS_0:acc(m.weights,4)};
    const primitive={attributes,indices:acc(m.indices,1,5125,34963),material:0};
    const mesh=g.meshes.push({name:m.name,primitives:[primitive]})-1;
    const node=g.nodes.push({name:m.name,mesh,skin:0})-1;roots.push(node);
    meshAnnotations.push({node,type:m.attachment&&m.joints[0]===model.humanBones.head?'thirdPersonOnly':'auto'});
    if(m.morphs.length){
      g.meshes[mesh].extras={targetNames:m.morphs.map(v=>v.name)};
      g.meshes[mesh].weights=m.morphs.map(()=>0);
      primitive.targets=m.morphs.map(({name,positions},index)=>{
        for(const key of expressions[name]||[]){
          (preset[key]??={morphTargetBinds:[]}).morphTargetBinds.push({node,index,weight:1});
        }
        return {POSITION:acc(positions,3,5126,34962,true)};
      });
    }
  }
  g.buffers=[{byteLength:size}];
  const header=Buffer.alloc(8);header.writeUInt32LE(size);header.write('BIN',4);
  save(out,serialize(g,Buffer.concat([header,...pieces])));
  console.log(JSON.stringify({out,parts:meshes.map(m=>m.name),meta},null,2));
}
