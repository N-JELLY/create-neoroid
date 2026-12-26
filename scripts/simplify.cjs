'use strict';
// Keeps an avatar within its triangle limit. Faces nobody can see go first, then short edges
// where the shape changes least. Colour borders, hard edges and open rims stay in place.
const assert=require('node:assert/strict');
const {sub,dot,cross,len,unit,mix,faces,clamp}=require('./mesh.cjs');

// ---------- Which faces can be seen from outside?
function shadowTest(triangles){
  const ids=triangles.map((_,i)=>i),centre=triangles.map(t=>[0,1,2].map(k=>(t[0][k]+t[1][k]+t[2][k])/3));
  const corner=triangles.map(([a,b,c])=>[a,sub(b,a),sub(c,a)]);
  function build(start,end){
    const lo=[Infinity,Infinity,Infinity],hi=lo.map(v=>-v);
    for(let i=start;i<end;i++)for(const p of triangles[ids[i]])for(let k=0;k<3;k++){
      lo[k]=Math.min(lo[k],p[k]-.01);hi[k]=Math.max(hi[k],p[k]+.01);
    }
    const node={lo,hi,start,end};
    if(end-start>4){
      const size=sub(hi,lo),k=size.indexOf(Math.max(...size)),sorted=ids.slice(start,end).sort((a,b)=>centre[a][k]-centre[b][k]);
      sorted.forEach((v,i)=>{ids[start+i]=v});
      const half=(start+end)>>1;
      node.left=build(start,half);node.right=build(half,end);
    }
    return node;
  }
  const root=triangles.length?build(0,triangles.length):null;
  function blocks(i,o,d){
    const [a,e,f]=corner[i];
    const px=d[1]*f[2]-d[2]*f[1],py=d[2]*f[0]-d[0]*f[2],pz=d[0]*f[1]-d[1]*f[0],det=e[0]*px+e[1]*py+e[2]*pz;
    if(Math.abs(det)<1e-9)return false;
    const x=o[0]-a[0],y=o[1]-a[1],z=o[2]-a[2],u=(x*px+y*py+z*pz)/det;
    if(u<0||u>1)return false;
    const qx=y*e[2]-z*e[1],qy=z*e[0]-x*e[2],qz=x*e[1]-y*e[0],v=(d[0]*qx+d[1]*qy+d[2]*qz)/det;
    return v>=0&&u+v<=1&&(f[0]*qx+f[1]*qy+f[2]*qz)/det>.02;
  }
  const last=new Map(),stack=[];
  // What stopped the previous ray in a direction usually stops the next one too.
  return (o,d,self,direction)=>{
    if(!root)return false;
    const guess=last.get(direction);
    if(guess!==undefined&&guess!==self&&blocks(guess,o,d))return true;
    stack.length=0;stack.push(root);
    while(stack.length){
      const n=stack.pop();
      let near=0,far=Infinity;
      for(let k=0;k<3;k++){
        const a=(n.lo[k]-o[k])/d[k],b=(n.hi[k]-o[k])/d[k];
        near=Math.max(near,Math.min(a,b));far=Math.min(far,Math.max(a,b));
      }
      if(near>far)continue;
      if(n.left){stack.push(n.left,n.right);continue}
      for(let i=n.start;i<n.end;i++)if(ids[i]!==self&&blocks(ids[i],o,d)){last.set(direction,ids[i]);return true}
    }
    return false;
  };
}
const directions=Array.from({length:64},(_,i)=>{
  const y=1-2*(i+.5)/64,r=Math.sqrt(1-y*y),a=i*2.399963;
  return [r*Math.cos(a)+1e-7,y,r*Math.sin(a)+1e-7];
});
// Points about 6mm apart and always near the corners: a big face may show through a small gap only.
const spread=Array.from({length:9},(_,i)=>{
  const n=Math.max(2,i+1),out=[[1/3,1/3,1/3]];
  for(let a=0;a<n;a++)for(let b=0;b<n-a;b++)out.push([a,b,n-1-a-b].map(v=>.05+.85*v/(n-1)));
  return out;
});
// A layer under the hair is hidden only while the hair keeps its full shape, so it always stays.
const under=/^(Under(Top|Hair|cut)?|Hair(Under|Cap)|Scalp(Side)?|Skull)\d*$/;

function visibility(objects,stock,keep){
  const seen=new Map(),head=stock.filter(m=>/^(Face|HairBase)/.test(m.name)).flatMap(faces);
  // Only parts on the same bone count as cover, so moving a joint never opens a hole.
  for(const bone of new Set(objects.map(o=>o.bone||'head'))){
    const list=objects.filter(o=>(o.bone||'head')===bone),all=list.flatMap(o=>o.triangles.map(t=>t.slice(1)));
    const blocked=shadowTest(bone==='head'?[...all,...head]:all);
    let i=0,good=0;
    for(const o of list){
      const flags=o.triangles.map(()=>keep(o));
      seen.set(o,flags);
      for(let f=0;f<flags.length;f++,i++){
        if(flags[f])continue;
        const [a,b,c]=all[i],n=unit(cross(sub(b,a),sub(c,a))),size=Math.max(len(sub(b,a)),len(sub(c,a)),len(sub(c,b)));
        search:for(const w of spread[Math.min(8,Math.ceil(size/6))]){
          const p=[0,1,2].map(k=>a[k]*w[0]+b[k]*w[1]+c[k]*w[2]);
          for(let g=-1;g<directions.length;g++){
            const id=g<0?good:g,d=directions[id],s=dot(n,d);
            if(Math.abs(s)<.06)continue;
            const lift=s>0?.03:-.03;
            if(blocked([p[0]+n[0]*lift,p[1]+n[1]*lift,p[2]+n[2]*lift],d,i,id))continue;
            flags[f]=true;good=id;break search;
          }
        }
      }
    }
  }
  return seen;
}

// ---------- Merge edges by their quadric error.
class Heap {
  constructor(){this.list=[]}
  push(v){
    const h=this.list;h.push(v);
    let i=h.length-1;
    while(i){const j=(i-1)>>1;if(h[j].cost<=v.cost)break;h[i]=h[j];i=j}
    h[i]=v;
  }
  pop(){
    const h=this.list,top=h[0],v=h.pop();
    if(h.length){
      let i=0;
      for(;;){
        let j=2*i+1;
        if(j>=h.length)break;
        if(j+1<h.length&&h[j+1].cost<h[j].cost)j++;
        if(h[j].cost>=v.cost)break;
        h[i]=h[j];i=j;
      }
      h[i]=v;
    }
    return top;
  }
}
// The space between torso and floating hands stays empty: |x| 125-170, z +-75, y 660 up to the chin.
function cut(points,side){
  return points.flatMap((p,i)=>{
    const q=points[(i+1)%points.length],a=side(p),b=side(q),out=a>=0?[p]:[];
    if(a>=0!==b>=0)out.push(mix(p,q,a/(a-b)));
    return out;
  });
}
function bridges(points,top){
  if(points.every(p=>Math.abs(p[0])<124)||points.every(p=>p[1]>top)||points.every(p=>p[1]<660))return false;
  const band=[p=>p[1]-659,p=>top+1-p[1],p=>p[2]+76,p=>76-p[2]].reduce(cut,points);
  return [-1,1].some(s=>[p=>s*p[0]-124,p=>171-s*p[0]].reduce(cut,band).length>0);
}
const error=(q,[x,y,z])=>q[0]*x*x+2*q[1]*x*y+2*q[2]*x*z+2*q[3]*x+q[4]*y*y+2*q[5]*y*z+2*q[6]*y+q[7]*z*z+2*q[8]*z+q[9];
function addPlane(v,[a,b,c],p,weight){
  const d=-(a*p[0]+b*p[1]+c*p[2]);
  [a*a,a*b,a*c,a*d,b*b,b*c,b*d,c*c,c*d,d*d].forEach((x,i)=>{v.q[i]+=weight*x});
}
// Best place for the merged corner: the minimum of the error, or one of the ends or their middle.
function bestPoint(q,a,b){
  const middle=mix(a,b,.5),list=[middle,a,b],[A,B,C,D,E,F,G,H,I]=q;
  const det=A*(E*H-F*F)-B*(B*H-F*C)+C*(B*F-E*C),trace=A+E+H;
  if(det>1e-4*trace**3){
    const [x,y,z]=[-D,-G,-I],p=[(x*(E*H-F*F)-B*(y*H-F*z)+C*(y*F-E*z))/det,
      (A*(y*H-z*F)-x*(B*H-F*C)+C*(B*z-y*C))/det,(A*(E*z-F*y)-B*(B*z-y*C)+x*(B*F-E*C))/det];
    if(len(sub(p,middle))<len(sub(a,b)))list.unshift(p);
  }
  return list.reduce((best,p)=>error(q,p)<error(q,best)-1e-9?p:best);
}

// rough: a second pass that may also give up corners, creases and thin strips, dearest last.
function merge(objects,seen,{target,largest,fixed,weight,rough}){
  const vertices=[],polygons=[],firm=new Set(),free=o=>fixed(o)||o.smoothColors;
  const normalOf=([,a,b,c])=>unit(cross(sub(b,a),sub(c,a)));
  const edge=(u,v)=>u<v?u+':'+v:v+':'+u;
  objects.forEach((o,part)=>{
    if(free(o))return;
    const flags=seen.get(o),corners=o.triangles.flatMap(t=>t.slice(1)),ids=new Map(),hidden=new Set(),gone=new Map();
    const box=[0,1,2].map(k=>corners.reduce(([a,b],p)=>[Math.min(a,p[k]),Math.max(b,p[k])],[Infinity,-Infinity]));
    const crease=Math.cos((o.smoothAngle??60)*Math.PI/180),rimKey=(a,b)=>[a,b].sort().join('|');
    const bone=o.bone||'head',top=/Hand$/.test(bone)?0:bone==='head'?770:790;
    o.triangles.forEach((t,i)=>{
      if(flags[i])return;
      const k=t.slice(1).map(p=>p.join());
      k.forEach((v,j)=>{hidden.add(v);gone.set(rimKey(v,k[(j+1)%3]),[t[0],normalOf(t)])});
    });
    o.triangles.forEach((t,i)=>{
      if(!flags[i])return;
      const k=t.slice(1).map(p=>p.join()),v=t.slice(1).map((p,j)=>{
        if(!ids.has(k[j])){
          ids.set(k[j],vertices.length);
          vertices.push({p:[...p],q:Array(10).fill(0),w:0,faces:new Set(),kind:0,cut:hidden.has(k[j]),crease,care:weight(o),box,top,version:0,live:true});
        }
        return ids.get(k[j]);
      });
      if(new Set(v).size<3)return;
      const n=normalOf(t),f={v,color:t[0],part,n,first:n,live:true};
      polygons.push(f);
      // The dropped neighbour met this face at a hard edge or colour border: this rim shows and must not slide.
      k.forEach((key,j)=>{
        const g=gone.get(rimKey(key,k[(j+1)%3]));
        if(g&&(g[0]!==t[0]||dot(g[1],n)<crease))firm.add(edge(v[j],v[(j+1)%3]));
      });
      for(const x of v)vertices[x].faces.add(f);
    });
  });
  let count=polygons.length;
  const goal=target-objects.reduce((s,o)=>s+(free(o)?o.triangles.length:0),0);
  for(const f of polygons){
    const [a,b,c]=f.v.map(i=>vertices[i].p),area=len(cross(sub(b,a),sub(c,a)))/2;
    for(const i of f.v){addPlane(vertices[i],f.n,a,area);vertices[i].w+=area}
  }
  const shared=(u,v)=>[...vertices[u].faces].filter(f=>f.v.includes(v));
  const around=u=>{const s=new Set();for(const f of vertices[u].faces)for(const x of f.v)if(x!==u)s.add(x);return s};
  // A feature is an open rim, a colour border or a hard edge. kind: 0 surface, 2 on a line, other = corner, 9 = odd.
  const feature=(list,crease)=>list.length!==2||list[0].color!==list[1].color||dot(list[0].n,list[1].n)<crease;
  const classify=u=>{
    let n=0,odd=false;
    for(const v of around(u)){
      const list=shared(u,v);
      if(list.length>2)odd=true;
      if(feature(list,vertices[u].crease))n++;
    }
    vertices[u].kind=odd?9:n;
  };
  // A small motif shows a small error sooner than a big surface does.
  const done=new Set();
  vertices.forEach((_,u)=>{
    if(done.has(u))return;
    const list=[u],lo=[...vertices[u].p],hi=[...vertices[u].p];
    done.add(u);
    for(let i=0;i<list.length;i++){
      vertices[list[i]].p.forEach((v,k)=>{lo[k]=Math.min(lo[k],v);hi[k]=Math.max(hi[k],v)});
      for(const x of around(list[i]))if(!done.has(x)){done.add(x);list.push(x)}
    }
    const care=clamp(Math.sqrt(45/len(sub(hi,lo))),1,2.2);
    for(const x of list)vertices[x].care*=care;
  });
  vertices.forEach((_,u)=>classify(u));
  vertices.forEach((a,u)=>{
    const ends=[];
    for(const v of around(u)){
      const list=shared(u,v),b=vertices[v],line=sub(b.p,a.p),loose=list.length===1&&a.cut&&b.cut&&!firm.has(edge(u,v));
      if(list.length===1?!loose:list[0].color!==list[1].color)ends.push(line);
      if(v<u||list.length===2&&list[0].color===list[1].color)continue;
      for(const f of list){
        const n=unit(cross(line,f.n)),w=dot(line,line)*(loose?.02:.6);
        addPlane(a,n,a.p,w);addPlane(b,n,a.p,w);
      }
    }
    // The end of a narrow strip has almost no area: hold it by its place, or the strip gets shorter for free.
    if(ends.length===2&&dot(unit(ends[0]),unit(ends[1]))>=-.55){
      const w=.5*Math.max(len(ends[0]),len(ends[1]))**2;
      for(const e of [[1,0,0],[0,1,0],[0,0,1]])addPlane(a,e,a.p,w);
    }
  });
  function plan(u,v){
    const a=vertices[u],b=vertices[v],list=shared(u,v);
    if(!list.length||list.length>2||a.kind===9||b.kind===9)return null;
    const line=feature(list,a.crease),corner=x=>x.kind!==0&&x.kind!==2,q=a.q.map((x,i)=>x+b.q[i]),w=a.w+b.w;
    const stiff=corner(a)&&corner(b)||a.kind&&b.kind&&!line;
    if(stiff&&!rough)return null;
    let p;
    if(stiff)p=error(q,a.p)<error(q,b.p)?a.p:b.p;
    else if(corner(a)||a.kind===2&&!b.kind)p=a.p;
    else if(corner(b)||b.kind===2&&!a.kind)p=b.p;
    else p=bestPoint(q,a.p,b.p).map((x,k)=>clamp(x,...a.box[k]));
    const near=around(v);
    if([...around(u)].filter(x=>near.has(x)).length!==list.length)return null;
    const ring=new Map();
    let turn=0;
    for(const x of [u,v])for(const f of vertices[x].faces){
      if(list.includes(f))continue;
      const t=f.v.map(i=>i===u||i===v?p:vertices[i].p),e=[sub(t[1],t[0]),sub(t[2],t[0]),sub(t[2],t[1])];
      const n=cross(e[0],e[1]),area=len(n);
      if(area<.05||area<.035*Math.max(...e.map(s=>dot(s,s))))return null;
      const m=n.map(s=>s/area),same=dot(m,f.n);
      if(same<(rough?.25:.55)||dot(m,f.first)<(rough?.15:.5)||a.top&&bridges(t,a.top))return null;
      turn=Math.max(turn,1-same);ring.set(f,m);
    }
    if(!ring.size)return null;
    // A smooth surface never gets a new hard edge, a hard edge never becomes smooth.
    if(!rough)for(const [f,n] of ring)for(let i=0;i<3;i++){
      const x=f.v[i],y=f.v[(i+1)%3],moved=[x,y].filter(k=>k===u||k===v).length>0;
      const other=moved?[u,v].flatMap(r=>[...vertices[r].faces].filter(g=>!list.includes(g)&&g.v.includes(x===u||x===v?y:x))):[...vertices[x].faces].filter(g=>g.v.includes(y));
      const match=other.filter(g=>g!==f);
      if(match.length!==1||match[0].color!==f.color)continue;
      const g=match[0],now=dot(n,ring.get(g)||g.n),was=dot(f.n,g.n),hard=was<a.crease;
      if(now<a.crease+.03&&(moved?!(line&&hard):!hard))return null;
      if(!moved&&hard&&now>a.crease)return null;
    }
    const far=sub(a.p,b.p),off=Math.max(0,error(q,p))/w,care=a.care*a.care;
    if(off>largest*largest/care)return null;
    return {u,v,p,q,w,list,cost:(off+dot(far,far)*((rough?.06:.03)*turn+2e-4))*care*(stiff?2.5:1),versions:[a.version,b.version]};
  }
  const heap=new Heap(),offer=(u,v)=>{const x=plan(u,v);if(x)heap.push(x)};
  vertices.forEach((_,u)=>{for(const v of around(u))if(v>u)offer(u,v)});
  while(count>goal&&heap.list.length){
    const old=heap.pop(),a=vertices[old.u],b=vertices[old.v];
    if(!a.live||!b.live||a.version!==old.versions[0]||b.version!==old.versions[1])continue;
    const x=plan(old.u,old.v);
    if(!x)continue;
    if(x.cost>old.cost*1.0001+1e-9){heap.push(x);continue}
    for(const f of x.list){f.live=false;for(const i of f.v)vertices[i].faces.delete(f);count--}
    for(const f of b.faces){f.v=f.v.map(i=>i===x.v?x.u:i);a.faces.add(f)}
    b.faces.clear();b.live=false;
    Object.assign(a,{p:x.p.map(v=>Math.round(v*100)/100),q:x.q,w:x.w,version:a.version+1,cut:a.cut&&b.cut});
    for(const f of a.faces)f.n=normalOf([0,...f.v.map(i=>vertices[i].p)]);
    const ring=around(x.u),pairs=new Set();
    for(const r of [x.u,...ring])classify(r);
    for(const r of ring)vertices[r].version++;
    for(const r of [x.u,...ring])for(const s of around(r))pairs.add(edge(r,s));
    for(const pair of pairs)offer(...pair.split(':').map(Number));
  }
  const left=objects.map(()=>[]);
  for(const f of polygons)if(f.live){
    const t=f.v.map(i=>vertices[i].p);
    if(len(cross(sub(t[1],t[0]),sub(t[2],t[0])))>.02)left[f.part].push([f.color,...t]);
  }
  return objects.map((o,i)=>free(o)?o:{...o,triangles:left[i]}).filter(o=>o.triangles.length);
}

const count=objects=>objects.reduce((n,o)=>n+o.triangles.length,0);
// Parts whose shape is worth more than their size.
const careful=[[/ahoge|curl/i,2.2],[/brow|lash|lid|nose|wrinkle|mole|scar|freckle|mark|glasses|ear/i,1.8]];

module.exports=function simplify(objects,stock,room,{keep=[],weight={}}={}){
  for(const n of [...keep,...Object.keys(weight)])assert(objects.some(o=>o.name===n),`simplify: no part named ${n}. There are ${objects.map(o=>o.name).join(', ')}`);
  if(count(objects)<=room)return objects;
  const fixed=o=>keep.includes(o.name),care=o=>weight[o.name]??careful.find(([r])=>r.test(o.name))?.[1]??1;
  const seen=visibility(objects,stock,o=>fixed(o)||!!o.smoothColors||under.test(o.name));
  let out=merge(objects,seen,{target:room,largest:3,fixed,weight:care});
  if(count(out)>room){
    const all=new Map(out.map(o=>[o,o.triangles.map(()=>true)]));
    out=merge(out,all,{target:room,largest:16,fixed,weight:care,rough:true});
  }
  assert(count(out)<=room,`${count(out)} triangles in added parts, room for ${room}. Use fewer or simpler parts.`);
  return out;
};
