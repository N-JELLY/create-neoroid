'use strict';
// Tapered locks, curls and tails from a path. The end is a point, only bands and wires end blunt.
const assert=require('node:assert/strict');
const {add,sub,dot,cross,len,unit,mix,clamp,faces,farthest}=require('./mesh.cjs');
const keys='name bone color path width thick sides root mirror swing blunt smoothAngle'.split(' ');
const rad=Math.PI/180;

// Catmull-Rom curve through all points, resampled at equal distances.
function curve(points,count){
  const dense=[],n=points.length-1;
  for(let i=0;i<n;i++){
    const [p,q,r,s]=[-1,0,1,2].map(k=>points[clamp(i+k,0,n)]);
    for(let k=0;k<24;k++){
      const t=k/24;
      dense.push(q.map((v,j)=>.5*(2*v+(r[j]-p[j])*t+(2*p[j]-5*v+4*r[j]-s[j])*t*t+(3*v-p[j]-3*r[j]+s[j])*t*t*t)));
    }
  }
  dense.push(points[n]);
  const at=[0];
  for(let i=1;i<dense.length;i++)at.push(at[i-1]+len(sub(dense[i],dense[i-1])));
  return Array.from({length:count+1},(_,i)=>{
    const s=at.at(-1)*i/count,k=clamp(at.findIndex(v=>v>=s),1,dense.length-1);
    return mix(dense[k-1],dense[k],(s-at[k-1])/(at[k]-at[k-1]||1));
  });
}

// One number is a lock: fuller in its upper half, then narrowing to the tip. A list is read from root to end.
function width(value,t,blunt){
  if(typeof value==='number')return blunt?value:value*(t<.35?.6+.4*Math.sin(t/.35*Math.PI/2):1-Math.pow((t-.35)/.65,1.6));
  const x=t*(value.length-1),i=Math.min(value.length-2,Math.floor(x));
  return value[i]+(value[i+1]-value[i])*(x-i);
}

// The root of a tail sits on the middle line of the back, a little inside the body.
function onBack(point,body){
  const y=point[1],r=farthest(body,[0,y,-8],[0,0,-1]);
  assert(r>0,'root "back": the first point must be at the height of the body');
  return [0,y,-8-r+7];
}

function strand(object,body){
  for(const k in object)assert(keys.includes(k),'Unknown strand key '+k);
  const {name,bone='head',color,width:w=30,thick=.55,sides=6,root,blunt=false,smoothAngle=80}=object;
  assert(name&&color&&object.path?.length>1,'A strand needs name, color and a path of two or more points');
  assert(sides>=3&&sides<=12,'sides must be 3..12');
  assert(root===undefined||root==='back','root must be "back"');
  const path=object.path.map(p=>[...p]);
  if(root==='back')path[0]=onBack(path[0],body);
  const size=path.slice(1).reduce((s,p,i)=>s+len(sub(p,path[i])),0);
  const bend=path.length>2?path.slice(1,-1).reduce((s,p,i)=>
    s+Math.acos(clamp(dot(unit(sub(p,path[i])),unit(sub(path[i+2],p))),-1,1)),0):0;
  const count=clamp(Math.round(size/45+bend/(28*rad)),3,14),line=curve(path,count);
  const colors=[].concat(color),axis=bone==='head'?[0,0,-34]:[0,0,-8];
  let out=unit([line[0][0]-axis[0],0,line[0][2]-axis[2]]);
  if(!len(out))out=[0,0,1];
  const rings=line.slice(0,blunt?undefined:-1).map((p,i)=>{
    const t=unit(sub(line[Math.min(count,i+1)],line[Math.max(0,i-1)]));
    let o=sub(out,t.map(v=>v*dot(out,t)));
    if(len(o)<.05)o=cross(t,Math.abs(t[0])<.9?[1,0,0]:[0,1,0]);
    out=unit(o);
    const side=cross(out,t),r=Math.max(1,width(w,i/count,blunt))/2;
    return Array.from({length:sides},(_,k)=>{
      const a=2*Math.PI*(k+.5*(i%2))/sides;
      return add(add(p,side,Math.cos(a)*r),out,Math.sin(a)*r*thick).map(v=>+v.toFixed(2));
    });
  });
  const tip=line[count].map(v=>+v.toFixed(2)),triangles=[];
  const paint=i=>colors[Math.min(colors.length-1,Math.floor(i/count*colors.length))];
  // Two triangles of a strip take the colours above and below it: a colour border ends in points.
  for(let i=0;i<count;i++)for(let k=0;k<sides;k++){
    const a=rings[i][k],b=rings[i][(k+1)%sides];
    if(!blunt&&i===count-1){triangles.push([paint(i),a,b,tip]);continue}
    const next=rings[i+1],c=next[(k+i%2)%sides],d=next[(k+1+i%2)%sides];
    triangles.push([paint(i),a,b,c],[paint(i+1),b,d,c]);
  }
  for(let k=1;k<sides-1;k++)triangles.push([paint(0),rings[0][0],rings[0][k+1],rings[0][k]]);
  if(blunt)for(let k=1;k<sides-1;k++)triangles.push([paint(count),rings[count][0],rings[count][k],rings[count][k+1]]);
  return {part:{name,bone,smoothAngle,triangles},path:curve(path,size>160?3:2)};
}

// Adds the strands of a design to its attachments and springs.
module.exports=function expand(cfg,meshes){
  if(!cfg.strands?.length)return cfg;
  const body=faces(meshes.find(m=>/^Body/.test(m.name)));
  const attachments=[...cfg.attachments||[]],springs=[...cfg.springs||[]];
  for(const object of cfg.strands)for(const side of object.mirror?[1,-1]:[1]){
    const {part,path}=strand(object,body);
    let line=path;
    if(side<0){
      const flip=([x,y,z])=>[-x||0,y,z];
      part.triangles=part.triangles.map(([c,p,q,r])=>[c,flip(p),flip(r),flip(q)]);
      line=path.map(flip);
    }
    if(object.mirror)part.name+=side>0?'L':'R';
    if(side<0)part.bone={leftHand:'rightHand',rightHand:'leftHand'}[part.bone]||part.bone;
    attachments.push(part);
    if(object.swing)springs.push({parts:[part.name],path:line.map(p=>p.map(v=>+v.toFixed(1))),
      ...(object.swing===true?{}:object.swing)});
  }
  return {...cfg,attachments,springs};
};
