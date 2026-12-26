'use strict';
// The stock bangs are a thin sheet that stands off the forehead. Side walls make a solid lock of each
// strip, so it is no paper edge from the side. The depth follows the width of the lock: its tip stays thin.
const {sub,cross,len,inside,point}=require('./mesh.cjs');
const wide=.5,deepest=34;

module.exports=function bangs(meshes,colorAt){
  const front=meshes.find(m=>m.name.startsWith('HairFront'));
  if(!front)return [];
  const at=i=>point(front.positions,i,1000),key=p=>p.map(v=>v.toFixed(2)).join(),edges=new Map(),sheet=[];
  for(let i=0;i<front.indices.length;i+=3){
    const ids=front.indices.slice(i,i+3),t=ids.map(at);
    if(len(cross(sub(t[1],t[0]),sub(t[2],t[0])))<1e-6)continue;
    sheet.push(t);
    for(let k=0;k<3;k++){
      const a=ids[k],b=ids[(k+1)%3],id=[key(at(a)),key(at(b))].sort().join('|');
      edges.set(id,edges.has(id)?null:[a,b]);
    }
  }
  const head=meshes.filter(m=>/^(Face|Hair(Base|Side|Back))/.test(m.name)).flatMap(m=>
    Array.from({length:m.indices.length/3},(_,i)=>[0,1,2].map(k=>point(m.positions,m.indices[3*i+k],1000))));
  // Room between a point of the bangs and what lies behind it.
  const behind=p=>{
    let best=-Infinity;
    for(const t of head){
      const w=inside(t,p[0],p[1]);
      if(!w)continue;
      const z=w[0]*t[0][2]+w[1]*t[1][2]+w[2]*t[2][2];
      if(z<p[2]+1&&z>best)best=z;
    }
    return p[2]-best;
  };
  // Width of the lock at this point, seen from the front.
  const width=p=>{
    const spans=[];
    for(const t of sheet){
      const xs=[];
      for(let k=0;k<3;k++){
        const [a,b]=[t[k],t[(k+1)%3]];
        if((a[1]>p[1])!==(b[1]>p[1]))xs.push(a[0]+(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1]));
      }
      if(xs.length===2)spans.push(xs.sort((a,b)=>a-b));
    }
    let [lo,hi]=[p[0],p[0]];
    for(let grown=true;grown;){
      grown=false;
      for(const [a,b] of spans)if(a<=hi+.5&&b>=lo-.5&&(a<lo||b>hi)){lo=Math.min(lo,a);hi=Math.max(hi,b);grown=true}
    }
    return hi-lo;
  };
  const depths=new Map(),depth=p=>{
    const k=key(p);
    if(!depths.has(k)){
      const room=behind(p);
      depths.set(k,room<4||room>80?0:Math.min(room-2,deepest,wide*width(p)));
    }
    return depths.get(k);
  };
  const out=[];
  for(const pair of edges.values()){
    if(!pair)continue;
    const [a,b]=pair.map(at),[da,db]=[depth(a),depth(b)];
    if(da+db<4||Math.max(a[1],b[1])>1150)continue;
    const back=(p,d)=>[p[0],p[1],p[2]-d],color=colorAt(front,pair);
    // Seen from both sides: the outer face a hair's breadth apart from the inner one.
    const n=cross(sub(b,a),[0,0,-1]),l=len(n)||1,off=s=>p=>p.map((v,k)=>+(v+n[k]/l*s).toFixed(2));
    const quad=[a,b,back(b,db),back(a,da)];
    for(const [s,order] of [[.4,[[0,2,1],[0,3,2]]],[-.4,[[0,1,2],[0,2,3]]]])for(const t of order){
      const p=t.map(k=>off(s)(quad[k]));
      if(len(cross(sub(p[1],p[0]),sub(p[2],p[0])))>.5)out.push([color,...p]);
    }
  }
  return out.length?[{name:'BangWalls',bone:'head',smoothAngle:30,triangles:out}]:[];
};
