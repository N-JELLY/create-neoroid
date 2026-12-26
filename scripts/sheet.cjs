'use strict';
// Lays the colour sheet out again. An optimizer squeezes the whole sheet into 512px or less, where an iris
// would be 20px wide while plain skin fills the rest. Here every used piece gets room by what is drawn on it:
// one colour = one small cell, an iris or a pattern = up to twice its old size.
const assert=require('node:assert/strict');
const {PNG}=require(require('./vrm.cjs').dependency('pngjs'));
const {inside,cross,sub,len,point,clamp}=require('./mesh.cjs');
const size=1024,unit=8,grid=size/unit; // cells of 8px keep whole 4px compression blocks at half size
const rim=4,wideRim=8;                 // repeated edge colour keeps neighbours out of small mip levels
const block=4;                         // the sheet may shrink to 256px: one-colour cells must still cover a pixel there

class Canvas {
  constructor(width,height){Object.assign(this,{width,height,data:Buffer.alloc(width*height*4,255)})}
  static from({width,height,data}){const c=new Canvas(width,height);data.copy(c.data);return c}
  get(x,y){const i=4*(clamp(y,0,this.height-1)*this.width+clamp(x,0,this.width-1));return [this.data[i],this.data[i+1],this.data[i+2]]}
  set(x,y,color){const i=4*(y*this.width+x);for(let k=0;k<3;k++)this.data[i+k]=Math.round(color[k])}
  // Adds room at the right and below, returns the old height.
  grow(width,height){
    const old=new Canvas(this.width,this.height),top=this.height;
    this.data.copy(old.data);
    Object.assign(this,{width,height,data:Buffer.alloc(width*height*4,255)});
    for(let y=0;y<old.height;y++)old.data.copy(this.data,4*y*width,4*y*old.width,4*(y+1)*old.width);
    return top;
  }
}

// Pieces of the sheet: triangles that touch there. weight = visible area, more for eyes and clothes.
function pieces(meshes){
  const parent=[],corners=new Map(),list=[];
  const find=i=>{while(parent[i]!==i)i=parent[i]=parent[parent[i]];return i};
  for(const m of meshes){
    const base=parent.length,p=m.pixels,body=m.name.startsWith('Body');
    for(let i=0;i<p.length;i+=2){
      const key=Math.round(p[i]*64)+','+Math.round(p[i+1]*64),id=parent.length;
      parent.push(id);
      if(corners.has(key))parent[id]=find(corners.get(key));else corners.set(key,id);
    }
    const care=/^(Eye(?!Brow)|Iris|Pupil|Lash|Lid)/i.test(m.name)?8:body?6:1;
    for(let i=0;i<m.indices.length;i+=3){
      const t=m.indices.slice(i,i+3),[a,b,c]=t.map(k=>point(m.positions,k));
      parent[find(base+t[1])]=find(base+t[0]);parent[find(base+t[2])]=find(base+t[0]);
      list.push({id:base+t[0],uv:t.map(k=>[p[2*k],p[2*k+1]]),wide:body||m.name.startsWith('Mouth'),weight:care*len(cross(sub(b,a),sub(c,a)))/2});
    }
  }
  const all=new Map();
  for(const t of list){
    const id=find(t.id);
    if(!all.has(id))all.set(id,{ids:[id],box:[Infinity,Infinity,-Infinity,-Infinity],triangles:[],weight:0,rim});
    const o=all.get(id);
    for(const [x,y] of t.uv)o.box=[Math.min(o.box[0],x),Math.min(o.box[1],y),Math.max(o.box[2],x),Math.max(o.box[3],y)];
    o.triangles.push(t);o.weight+=t.weight;
    if(t.wide)o.rim=wideRim;
  }
  // Pieces on (nearly) the same place share one picture.
  const area=o=>(o.box[2]-o.box[0])*(o.box[3]-o.box[1]),out=[];
  for(const o of [...all.values()].sort((a,b)=>area(b)-area(a))){
    const host=out.find(b=>o.box[0]>=b.box[0]-.3&&o.box[1]>=b.box[1]-.3&&o.box[2]<=b.box[2]+.3&&o.box[3]<=b.box[3]+.3&&area(o)>=.25*area(b));
    if(!host){out.push(o);continue}
    host.ids.push(...o.ids);host.triangles.push(...o.triangles);host.weight+=o.weight;host.rim=Math.max(host.rim,o.rim);
  }
  return {list:out,find};
}

// Copies the pixels a piece really uses. Everything around them takes the colour of the nearest one.
function crop(o,canvas){
  const [x0,y0,x1,y1]=o.box,left=Math.max(0,Math.floor(x0)-3),top=Math.max(0,Math.floor(y0)-3);
  const w=Math.min(canvas.width,Math.ceil(x1)+3)-left,h=Math.min(canvas.height,Math.ceil(y1)+3)-top;
  const from=new Int32Array(w*h).fill(-1),queue=[];
  const use=(x,y)=>{const k=y*w+x;if(from[k]<0){from[k]=k;queue.push(k)}};
  for(const {uv} of o.triangles){
    const xs=uv.map(p=>p[0]),ys=uv.map(p=>p[1]);
    let any=false;
    for(let y=Math.max(top,Math.floor(Math.min(...ys)));y<=Math.min(top+h-1,Math.max(...ys));y++)
      for(let x=Math.max(left,Math.floor(Math.min(...xs)));x<=Math.min(left+w-1,Math.max(...xs));x++)
        if(inside(uv,x+.5,y+.5,1e-6)){use(x-left,y-top);any=true}
    if(!any)use(clamp(Math.floor((xs[0]+xs[1]+xs[2])/3)-left,0,w-1),clamp(Math.floor((ys[0]+ys[1]+ys[2])/3)-top,0,h-1));
  }
  const lo=[255,255,255],hi=[0,0,0],sum=[0,0,0];
  for(const k of queue)canvas.get(left+k%w,top+Math.floor(k/w)).forEach((v,c)=>{
    lo[c]=Math.min(lo[c],v);hi[c]=Math.max(hi[c],v);sum[c]+=v;
  });
  if(hi.every((v,c)=>v-lo[c]<=2)){o.flat=sum.map(v=>Math.round(v/queue.length));return}
  const own=Uint8Array.from(from,v=>v>=0?1:0);
  o.even=[k=>k%w,k=>Math.floor(k/w)].map(line=>{
    const first=new Map();
    return queue.every(k=>{
      const c=canvas.get(left+k%w,top+Math.floor(k/w)),n=line(k);
      if(!first.has(n))first.set(n,c);
      return first.get(n).every((v,i)=>Math.abs(v-c[i])<=5);
    });
  });
  for(let n=0;n<queue.length;n++){
    const k=queue[n],x=k%w,y=(k-x)/w;
    for(const [u,v] of [[x+1,y],[x-1,y],[x,y+1],[x,y-1]]){
      if(u<0||v<0||u>=w||v>=h||from[v*w+u]>=0)continue;
      from[v*w+u]=from[k];queue.push(v*w+u);
    }
  }
  const data=new Float32Array(3*w*h);
  for(let k=0;k<w*h;k++)data.set(canvas.get(left+from[k]%w,top+Math.floor(from[k]/w)),3*k);
  Object.assign(o,{data,own,w,h,left,top});
}

// Weights of the source pixels for each target pixel: average when smaller, soft cubic when larger.
function axis(count,edge,start,length,limit){
  const step=length/count,out=[];
  const cubic=t=>t<1?1.5*t*t*t-2.5*t*t+1:t<2?-.5*t*t*t+2.5*t*t-4*t+2:0;
  for(let i=-edge;i<count+edge;i++){
    const c=start+(i+.5)*step,row=[];
    if(step>1)for(let x=Math.floor(c-step/2);x<c+step/2;x++){
      const w=Math.min(x+1,c+step/2)-Math.max(x,c-step/2);
      if(w>1e-6)row.push([x,w]);
    }else for(let x=Math.floor(c-.5)-1;x<=Math.floor(c-.5)+2;x++)row.push([x,cubic(Math.abs(c-.5-x))]);
    const sum=row.reduce((s,q)=>s+q[1],0);
    out.push(row.map(([x,w])=>[clamp(x,0,limit-1),w/sum]));
  }
  return out;
}
function resize(o,width,height,edge){
  const [x0,y0,x1,y1]=o.box;
  const across=axis(width,edge,x0-o.left,Math.max(1,x1-x0),o.w),down=axis(height,edge,y0-o.top,Math.max(1,y1-y0),o.h);
  const n=across.length,out=new Float32Array(3*n*down.length),rows=new Map();
  const row=y=>{
    if(!rows.has(y)){
      const r=new Float32Array(3*n);
      across.forEach((q,i)=>{for(const [x,w] of q)for(let c=0;c<3;c++)r[3*i+c]+=w*o.data[3*(y*o.w+x)+c]});
      rows.set(y,r);
    }
    return rows.get(y);
  };
  down.forEach((q,i)=>{for(const [y,w] of q){const r=row(y);for(let c=0;c<3*n;c++)out[3*i*n+c]+=w*r[c]}});
  return out;
}

// Blur of a piece at this size after the sheet was halved again. The worst of 16x16 parts counts too,
// or a faint blush on a big plain cheek would be lost.
function blur(o,width,height){
  const a=Math.max(1,Math.round(width/2)),b=Math.max(1,Math.round(height/2)),small=resize(o,a,b,1);
  const w=Math.max(1,Math.round(o.box[2]-o.box[0])),h=Math.max(1,Math.round(o.box[3]-o.box[1]));
  const step=Math.max(1,Math.floor(Math.max(w,h)/160)),error=new Float64Array(256),count=new Float64Array(256);
  for(let y=0;y<h;y+=step)for(let x=0;x<w;x+=step){
    const k=Math.min(o.h-1,Math.floor(o.box[1]-o.top+y+.5))*o.w+Math.min(o.w-1,Math.floor(o.box[0]-o.left+x+.5));
    if(!o.own[k])continue;
    const u=(x+.5)/w*a+.5,v=(y+.5)/h*b+.5,i=Math.floor(u),j=Math.floor(v),fu=u-i,fv=v-j;
    const part=Math.floor(y*16/h)*16+Math.floor(x*16/w);
    count[part]+=3;
    for(let c=0;c<3;c++){
      const at=(X,Y)=>small[3*(Math.min(b+1,Y)*(a+2)+Math.min(a+1,X))+c];
      const z=(at(i,j)*(1-fu)+at(i+1,j)*fu)*(1-fv)+(at(i,j+1)*(1-fu)+at(i+1,j+1)*fu)*fv-o.data[3*k+c];
      error[part]+=z*z;
    }
  }
  const least=.75*w*h/(256*step*step),all=error.reduce((s,v)=>s+v,0)/(count.reduce((s,v)=>s+v,0)||1);
  return Math.max(all,.6*error.reduce((m,v,i)=>Math.max(m,v/Math.max(1,count[i],least)),0));
}

// Hard edges make the blur jump from size to size, so neighbours are averaged along 1/size.
function smoothBlur({o,steps}){
  const side=i=>Math.sqrt(steps[i].gw*steps[i].gh),raw=[],out=[];
  const one=i=>raw[i]??=blur(o,steps[i].gw*unit-2*o.rim,steps[i].gh*unit-2*o.rim)+1e-9;
  return i=>out[i]??=(()=>{
    let sum=0,n=0;
    for(let k=Math.max(0,i-2);k<=Math.min(steps.length-1,i+2);k++,n++)sum+=one(k)*side(k);
    return sum/n/side(i);
  })();
}

const scales=[.03,.06,.09,.125,.18,.25,.35,.42,.5,.6,.7,.83,1,1.1,1.2,1.3,1.4,1.5,1.6,1.7,2];
function cellsFor(list){
  const cells=[],plain=new Map(),close=(a,b,k)=>Math.abs(a-b)<=k*Math.max(a,b);
  const width=o=>o.box[2]-o.box[0],height=o=>o.box[3]-o.box[1];
  for(const o of list){
    if(o.flat){
      const key=o.flat.join();
      if(!plain.has(key)){plain.set(key,{gw:4,gh:4,flat:o.flat,list:[]});cells.push(plain.get(key))}
      plain.get(key).list.push(o);continue;
    }
    const twin=cells.find(c=>c.o&&c.o.rim===o.rim&&c.o.data.length===o.data.length&&Math.abs(width(c.o)-width(o))<.6&&
      Math.abs(height(c.o)-height(o))<.6&&c.o.data.reduce((s,v,i)=>s+(v-o.data[i])**2,0)/o.data.length<6);
    if(twin){twin.list.push(o);twin.o.weight+=o.weight;continue}
    // A thin piece needs 5 cells: pixels no triangle reaches are filled from the nearest painted one.
    const least=width(o)*height(o)>600?5:3,steps=[];
    for(const s of scales){
      const [gw,gh]=[width(o),height(o)].map(v=>clamp(Math.ceil((v*s+2*o.rim)/unit),least,grid-2));
      if(!steps.length||steps.at(-1).gw!==gw||steps.at(-1).gh!==gh)steps.push({gw,gh});
    }
    cells.push({o,steps,list:[o]});
  }
  // Left and right half of a body, two sleeves, two eyes always get the same size.
  for(const c of cells)if(c.steps&&!c.leader){
    c.pair=cells.find(d=>d!==c&&d.steps&&d.o.rim===c.o.rim&&!d.leader&&!d.pair&&close(width(d.o),width(c.o),.03)&&
      close(height(d.o),height(c.o),.03)&&close(d.o.weight,c.o.weight,.2));
    if(c.pair)Object.assign(c.pair,{leader:c,steps:c.steps.map(({gw,gh})=>({gw,gh}))});
  }
  for(const c of cells)if(c.steps)c.blur=smoothBlur(c);
  return cells;
}

function pack(cells){
  const sky=Array(grid).fill(0),order=[...cells].sort((a,b)=>b.gh-a.gh||b.gw-a.gw);
  for(const c of order){
    let best=null;
    for(let x=0;x+c.gw<=grid;x++){
      const y=Math.max(...sky.slice(x,x+c.gw));
      if(y+c.gh<=grid&&(!best||y<best.y))best={x,y};
    }
    if(!best)return false;
    Object.assign(c,best);
    sky.fill(best.y+c.gh,best.x,best.x+c.gw);
  }
  return true;
}

// Start small, then keep giving room to the piece that gains most. The filling with the least blur wins.
function arrange(cells){
  const pictures=cells.filter(c=>c.steps),leaders=pictures.filter(c=>!c.leader),total=grid*grid;
  const use=(c,i)=>{for(const d of [c,c.pair])if(d){d.step=i;d.gw=d.steps[i].gw;d.gh=d.steps[i].gh}};
  const next=(c,left,cap)=>{
    const count=c.pair?2:1,loss=i=>c.blur(i)+(c.pair?c.pair.blur(i):0),now=loss(c.step);
    if(now<.6*count)return null;
    let best=null;
    for(let i=c.step+1;i<c.steps.length;i++){
      const area=c.steps[i].gw*c.steps[i].gh,more=count*(area-c.gw*c.gh);
      if(more>left||area>cap*total)break;
      const gain=(now-loss(i))*Math.sqrt(c.o.weight)/more;
      if(gain>0&&(!best||gain>best.gain))best={gain,i,more};
    }
    return best;
  };
  let winner=null;
  for(const cap of [1,.3,.22,.18,.14,.1])for(let room=.98,fits=0;room>.4&&fits<3;room-=.02){
    for(const c of leaders)use(c,0);
    let left=room*total-cells.reduce((s,c)=>s+c.gw*c.gh,0);
    const plan=new Map(leaders.map(c=>[c,next(c,Infinity,cap)]));
    for(;;){
      let best=null;
      for(const [c,p] of plan)if(p&&(!best||p.gain>plan.get(best).gain))best=c;
      if(!best)break;
      const p=plan.get(best);
      if(p.more>left){plan.set(best,next(best,left,cap));if(plan.get(best)?.more>left)plan.set(best,null);continue}
      left-=p.more;use(best,p.i);plan.set(best,next(best,Infinity,cap));
    }
    if(!pack(cells))continue;
    fits++;
    const cost=pictures.reduce((s,c)=>s+c.blur(c.step)*Math.sqrt(c.o.weight),0);
    if(!winner||cost<winner.cost)winner={cost,cells:cells.map(({gw,gh,x,y})=>({gw,gh,x,y}))};
  }
  assert(winner,'The colour sheet is full. Use fewer colours, and smoothColors only where it is needed.');
  winner.cells.forEach((v,i)=>Object.assign(cells[i],v));
}

// Where the picture is even, points sit close together. Points far apart on small faces would make the graphics
// card read a tiny mip level with the neighbours mixed in: specks on hair, a pale line instead of a closed mouth.
// The faces must still cover the middle of the pixels that are left when the sheet is squeezed to 256px.
const spreads=[3,3.5,4,4.5,5,5.5,6,7,9,12,16,22];
function covered(triangles,move){
  const out=new Set();
  for(const t of triangles){
    const uv=t.uv.map(move),xs=uv.map(p=>p[0]/block),ys=uv.map(p=>p[1]/block);
    for(let y=Math.floor(Math.min(...ys));y<=Math.max(...ys);y++)for(let x=Math.floor(Math.min(...xs));x<=Math.max(...xs);x++){
      const w=inside(uv,(x+.5)*block,(y+.5)*block,0);
      if(w&&Math.min(...w)>.02)out.add(x+','+y);
    }
  }
  return out;
}
function gather(c,o,plain){
  const {box:[x0,y0,x1,y1],triangles}=o,middle=v=>(Math.floor(v/block)+.5)*block;
  const cx=middle(c.x*unit+c.gw*unit/2-1),cy=middle(c.y*unit+c.gh*unit/2-1),[across,down]=c.flat?[true,true]:[o.even[1],o.even[0]];
  if(!across&&!down)return plain;
  const lines=set=>new Set([...set].map(k=>k.split(',')[down?0:1])).size,before=covered(triangles,plain);
  for(const s of spreads){
    const move=p=>{
      const [x,y]=plain(p);
      return [across?cx+((p[0]-x0)/(x1-x0||1)-.5)*s:x,down?cy+((p[1]-y0)/(y1-y0||1)-.5)*s:y];
    };
    const now=covered(triangles,move);
    if(c.flat?now.size:now.size&&lines(now)>=.9*lines(before))return move;
  }
  return plain;
}

module.exports=function layout(meshes,canvas){
  const {list,find}=pieces(meshes);
  for(const o of list)crop(o,canvas);
  const cells=cellsFor(list);
  arrange(cells);
  const png=new PNG({width:size,height:size}),to=new Map();
  png.data.fill(255);
  for(const c of cells){
    const w=c.gw*unit,h=c.gh*unit,left=c.x*unit,top=c.y*unit,edge=c.o?.rim;
    const picture=c.o&&resize(c.o,w-2*edge,h-2*edge,edge);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)for(let k=0;k<3;k++)
      png.data[4*((top+y)*size+left+x)+k]=picture?clamp(Math.round(picture[3*(y*w+x)+k]),0,255):c.flat[k];
    for(const o of c.list){
      const [x0,y0,x1,y1]=o.box;
      const inset=edge??w/2-4,move=gather(c,o,([x,y])=>
        [left+inset+(x-x0)*(w-2*inset)/Math.max(1,x1-x0),top+inset+(y-y0)*(h-2*inset)/Math.max(1,y1-y0)]);
      for(const id of o.ids)to.set(id,move);
    }
  }
  let base=0;
  for(const m of meshes){
    const p=m.pixels;
    m.uvs=[];
    for(let i=0;i<p.length;i+=2){
      const [x,y]=(to.get(find(base+i/2))||(q=>q))([p[i],p[i+1]]);
      m.uvs.push(x/size,1-y/size);
    }
    base+=p.length/2;
  }
  return png;
};
module.exports.Canvas=Canvas;
