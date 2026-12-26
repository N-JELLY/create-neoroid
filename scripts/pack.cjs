'use strict';
const assert=require('node:assert/strict');
const {save,serialize,stamp}=require('./vrm.cjs');
const widths={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16};
const arrays={5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array};

module.exports=function pack(model,meshes,png,cfg,out,swing){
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
  const raw=(data,componentType,target)=>view(Buffer.from(arrays[componentType].from(data).buffer),target);
  function acc(data,type,{componentType=5126,target=34962,bounds=false,normalized}={}){
    const a=arrays[componentType].from(data),width=widths[type];
    assert(a.every(Number.isFinite)&&a.length%width===0);
    return g.accessors.push({bufferView:raw(data,componentType,target||undefined),componentType,normalized,
      count:a.length/width,type,...(bounds?limits(a):{})})-1;
  }
  function limits(a){
    const min=[Infinity,Infinity,Infinity],max=min.map(v=>-v);
    a.forEach((v,i)=>{min[i%3]=Math.min(min[i%3],v);max[i%3]=Math.max(max[i%3],v)});
    return {min,max};
  }
  // A shape moves few points of a mesh: store only those when that is smaller.
  function shape(data){
    const a=Float32Array.from(data),count=a.length/3,moved=[];
    for(let i=0;i<count;i++)if(a[3*i]||a[3*i+1]||a[3*i+2])moved.push(i);
    if(!moved.length||moved.length*16>=count*12)return acc(a,'VEC3',{bounds:true});
    const componentType=count<65536?5123:5125;
    return g.accessors.push({componentType:5126,count,type:'VEC3',...limits(a),sparse:{count:moved.length,
      indices:{bufferView:raw(moved,componentType),componentType},
      values:{bufferView:raw(moved.flatMap(i=>[a[3*i],a[3*i+1],a[3*i+2]]),5126)}}})-1;
  }
  // Whole bytes that add up to 255 for every point.
  function bytes(weights){
    const out=weights.map(w=>Math.round(w*255));
    for(let i=0;i<out.length;i+=4){
      const four=out.slice(i,i+4),top=four.indexOf(Math.max(...four));
      out[i+top]+=255-four.reduce((s,v)=>s+v,0);
    }
    return out;
  }
  const bones=[...model.bones,...swing?.bones||[]],inverse=[],world=[],roots=g.scenes[0].nodes;
  for(const [i,{name,position,parent}] of bones.entries()){
    g.nodes.push({name,translation:position});
    if(parent<0)roots.push(i);else (g.nodes[parent].children??=[]).push(i);
    const p=position.map((v,k)=>v+(world[parent]?.[k]||0));world.push(p);
    inverse.push(1,0,0,0,0,1,0,0,0,0,1,0,...p.map(v=>-v),1);
  }
  for(const [key,node] of Object.entries(model.humanBones)){
    const k=key.replace(/ThumbProximal$/,'ThumbMetacarpal').replace(/ThumbIntermediate$/,'ThumbProximal');
    humanBones[k]={node};
  }
  g.skins=[{joints:bones.map((_,i)=>i),skeleton:0,inverseBindMatrices:acc(inverse,'MAT4',{target:0})}];
  g.images=[{mimeType:'image/png',bufferView:view(png)}];
  const expressions={'EyeClose.L':['blink','blinkLeft'],'EyeClose.R':['blink','blinkRight'],
    'EyeSmile.L':['happy'],'EyeSmile.R':['happy'],MouthSmile:['happy'],A:['aa'],I:['ih'],U:['ou'],E:['ee'],O:['oh']};
  for(const m of meshes){
    const weights=bytes(m.weights),joints=m.joints.map((v,i)=>weights[i]?v:0);
    // Joints stay shorts: some tools that merge meshes refuse byte joints.
    const attributes={POSITION:acc(m.positions,'VEC3',{bounds:true}),NORMAL:acc(m.normals,'VEC3'),
      TEXCOORD_0:acc(m.uvs.map((v,i)=>i%2?1-v:v),'VEC2'),JOINTS_0:acc(joints,'VEC4',{componentType:5123}),
      WEIGHTS_0:acc(weights,'VEC4',{componentType:5121,normalized:true})};
    const primitive={attributes,material:0,indices:acc(m.indices,'SCALAR',
      {componentType:m.positions.length/3<65536?5123:5125,target:34963})};
    const mesh=g.meshes.push({name:m.name,primitives:[primitive]})-1;
    const node=g.nodes.push({name:m.name,mesh,skin:0})-1;roots.push(node);
    meshAnnotations.push({node,type:m.attachment==='head'?'thirdPersonOnly':'auto'});
    if(m.morphs.length){
      g.meshes[mesh].extras={targetNames:m.morphs.map(v=>v.name)};
      g.meshes[mesh].weights=m.morphs.map(()=>0);
      primitive.targets=m.morphs.map(({name,positions},index)=>{
        for(const key of expressions[name]||[]){
          (preset[key]??={morphTargetBinds:[]}).morphTargetBinds.push({node,index,weight:1});
        }
        return {POSITION:shape(positions)};
      });
    }
  }
  if(swing){
    const colliders=[],colliderGroups=swing.groups.map(({name,colliders:list})=>({name,colliders:list.map(({node,radius,offset,tail})=>
      colliders.push({node,shape:offset.every((v,i)=>v===tail[i])?{sphere:{offset,radius}}:{capsule:{offset,radius,tail}}})-1)}));
    g.extensionsUsed.push('VRMC_springBone');
    // Measured from the root, so turns and steps swing the hair but being carried through a world does not.
    g.extensions.VRMC_springBone={specVersion:'1.0',colliders,colliderGroups,springs:swing.chains.map(({name,groups,joints})=>
      ({name,joints,colliderGroups:groups.length?groups:undefined,center:swing.center>=0?swing.center:undefined}))};
  }
  g.buffers=[{byteLength:size}];
  const header=Buffer.alloc(8);header.writeUInt32LE(size);header.write('BIN',4);
  save(out,serialize(g,Buffer.concat([header,...pieces])));
  return {out,parts:meshes.map(m=>m.name),triangles:meshes.reduce((n,m)=>n+m.indices.length/3,0),meta};
};
