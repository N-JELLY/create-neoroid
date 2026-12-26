'use strict';
// Looks for faults that are easy to miss in the preview. FAULT = fix it, LOOK = compare with the reference and decide.
const {add,sub,dot,cross,len,lerp,faces,inside,nearest,farthest}=require('./mesh.cjs');
const rad=Math.PI/180;

// Outermost distance from the body axis in 24 directions at one height.
function outline(triangles,y){
  const out=Array(24).fill(0);
  for(const t of triangles){
    const cut=[];
    for(let i=0;i<3;i++){
      const a=t[i],b=t[(i+1)%3];
      if((a[1]<y)!==(b[1]<y))cut.push([0,2].map(k=>lerp(a[k],b[k],(y-a[1])/(b[1]-a[1]))));
    }
    if(cut.length===2)for(let i=0;i<=8;i++){
      const [x,z]=[0,1].map(k=>lerp(cut[0][k],cut[1][k],i/8)),k=Math.floor((Math.atan2(x,z+8)/2/Math.PI+1)*24)%24;
      out[k]=Math.max(out[k],Math.hypot(x,z+8));
    }
  }
  return out;
}
const median=list=>{const s=list.filter(Boolean).sort((a,b)=>a-b);return s[s.length>>1]||0};
const onHead=part=>part.bone==='head',onHand=part=>/Hand$/.test(part.bone);

// The head floats. Anything narrow in the gap between body and chin reads as a neck.
function neck({parts,body},report){
  const worn=[...parts.filter(p=>!onHead(p)&&!onHand(p)),{name:'body',triangles:body}];
  for(const [y,limit] of [[780,50],[785,57]]){
    const cuts=worn.map(p=>[p.name,outline(p.triangles,y).map(v=>v<100?v:0)]),all=cuts[0][1].map((_,k)=>Math.max(...cuts.map(c=>c[1][k])));
    const tube=(list,least)=>{const r=median(list);return list.filter(Boolean).length>=least&&r<limit?r:0},width=tube(all,14);
    const names=width?cuts.filter(c=>c[1].some(Boolean)).map(c=>c[0]):cuts.filter(c=>tube(c[1],16)).map(c=>c[0]);
    if(names.length)return report('FAULT','neck',`${names.join(', ')} fills the gap under the chin. End it below y 778 and make it lower and wider`);
  }
  for(const p of parts.filter(onHead)){
    const low=outline(p.triangles,774),high=outline(p.triangles,790),tube=(l,r)=>l.filter(Boolean).length>=16&&median(l)<r;
    if(tube(low,57)&&tube(high,65))report('FAULT','neck',p.name+' hangs from the head like a throat');
  }
}

// Thick separate shapes at the end of a hand are fingers. Spots, sleeves and things that reach past the hand pass.
const glove=/sleeve|cuff|mitt|glove|paw|finger|thumb/i;
const thing=/^(prop|tool)|ball|brush|broom|fan|lantern|mic|pen|racket|rod|spoon|stick|sword|umbrella|wand/i;
const held=p=>thing.test(p.name)||!glove.test(p.name)&&p.triangles.some(t=>t.some(([x,y,z])=>Math.abs(x)>370&&(Math.abs(y-752)>85||Math.abs(z+8)>85||Math.abs(x)>520)));
function islands(triangles){
  const parent=new Map(),key=p=>p.map(v=>v.toFixed(1)).join();
  const find=k=>{while(parent.get(k)!==k)k=parent.get(k);return k};
  for(const t of triangles){
    const k=t.map(key);
    for(const v of k)if(!parent.has(v))parent.set(v,v);
    parent.set(find(k[1]),find(k[0]));parent.set(find(k[2]),find(k[0]));
  }
  const out=new Map();
  for(const t of triangles)for(const p of t){
    const k=find(key(p)),b=out.get(k)||{lo:[Infinity,Infinity,Infinity],hi:[-Infinity,-Infinity,-Infinity]};
    p.forEach((v,i)=>{b.lo[i]=Math.min(b.lo[i],v);b.hi[i]=Math.max(b.hi[i],v)});
    out.set(k,b);
  }
  return [...out.values()].map(b=>({...b,size:sub(b.hi,b.lo),middle:b.lo.map((v,i)=>(v+b.hi[i])/2)}));
}
function fingers({parts},report){
  const named=parts.filter(p=>onHand(p)&&/finger(?!less)|thumb/i.test(p.name)&&!/ring/i.test(p.name));
  if(named.length)return report('FAULT','fingers',named.map(p=>p.name).join(', ')+': keep the plain stock hand, without fingers or thumb');
  for(const side of [1,-1]){
    const found=[];
    for(const p of parts.filter(p=>onHand(p)&&!held(p))){
      const near=p.triangles.map(t=>t.map(([x,y,z])=>[x*side,y,z])).filter(t=>t.every(([x,y,z])=>x>398&&y>690&&y<810&&Math.abs(z+8)<70));
      for(const b of islands(near)){
        const [thin,middle]=[...b.size].sort((a,c)=>a-c);
        if(b.hi[0]<=424||thin<=6||middle<=12.5||Math.hypot(b.middle[1]-745,b.middle[2]+8)>=55)continue;
        const wide=v=>Math.max(v.size[1],v.size[2]);
        if(!found.some(f=>Math.hypot(f.middle[1]-b.middle[1],f.middle[2]-b.middle[2])<.45*Math.min(wide(f),wide(b))))found.push({...b,name:p.name});
      }
    }
    if(found.length>1)return report('FAULT','fingers',[...new Set(found.map(f=>f.name))].join(', ')+': keep the plain stock hand, without fingers. Call things it holds Prop…');
  }
}

// Empty hands read best on a NeoRoid. Whatever is worn on the arm may stay.
const worn=/band|brace|bangle|(?<!st|sp)ring[LR\d]*$|watch|wrist|frill|lace|ribbon|bow|trim|seam|stitch|wing|feather|fur|claw|nail|mark|button|stripe/i;
function hands({parts},report){
  const names=parts.filter(p=>onHand(p)&&held(p)&&(/^(prop|tool)/i.test(p.name)||!worn.test(p.name))).map(p=>p.name);
  if(names.length)report('LOOK','hands',names.join(', ')+' is held in the hand. Leave the hands empty unless the character is not itself without it');
}

const footwear=/^(rain)?(boot|shoe|foot|feet|sock|slipper|sandal|toe|geta|leg|heel|loafer|sneaker)s?([LR12]|sole|trim|tip)*$/i;
function clothes({parts,body},report){
  const worn=parts.filter(p=>!onHead(p)&&!onHand(p)),all=worn.flatMap(p=>p.triangles);
  let share=0,extra=0;
  for(let y=500;y<=740;y+=20){
    const own=outline(body,y);
    outline(all,y).forEach((v,k)=>{if(v>own[k]+5){share++;extra+=v-own[k]}});
  }
  if(share>.5*24*13)report('FAULT','shell',`added parts wrap ${Math.round(share/3.12)}% of the torso, ${Math.round(extra/share)} mm thick. Paint them on the body with "clothes"`);
  const feet=worn.filter(p=>footwear.test(p.name));
  if(feet.length)report('FAULT','feet',feet.map(p=>p.name).join(', ')+': a NeoRoid floats and has no legs or feet');
  for(const p of worn){
    if(p.triangles.some(t=>t.some(q=>q[1]<690)))continue;
    const ratio=Math.max(...[725,735,745,755].map(y=>{
      const c=outline(p.triangles,y);
      return c.filter(Boolean).length<12?0:median(c)/(median(outline(body,y))||Infinity);
    }));
    if(ratio>1.75)report('LOOK','collar',`${p.name} is ${ratio.toFixed(1)} times as wide as the body`);
  }
}

// Middle of the place where a tail goes through the skin of the body.
const notTail=/pony|pig|twin|side|braid|coat|bow|sash|ribbon|scarf|apron|knot|tie|band|tails$/i;
function tail({parts,body},report){
  const part=parts.find(p=>/tail|fluke/i.test(p.name)&&!notTail.test(p.name)&&!onHead(p)&&!onHand(p));
  if(!part)return;
  const memo=new Map(),height=p=>{
    const y=Math.round(p[1]/4)*4,a=Math.round(Math.atan2(p[0],p[2]+6)/rad/4)*4,k=y+','+a;
    if(!memo.has(k))memo.set(k,farthest(body,[0,y,-6],[Math.sin(a*rad),0,Math.cos(a*rad)]));
    return Math.hypot(p[0],p[2]+6)-memo.get(k);
  };
  const crossing=[],outside=[];
  let gap=Infinity,close=null;
  for(const t of part.triangles)for(let i=0;i<3;i++){
    const a=t[i],b=t[(i+1)%3],n=Math.max(2,Math.ceil(len(sub(a,b))/6));
    let last=height(a);
    if(last<gap){gap=last;close=a}
    for(let k=1;k<=n;k++){
      const p=a.map((v,j)=>lerp(v,b[j],k/n)),h=height(p);
      if(h*last<0&&p[1]>470)crossing.push(p);
      if(h>4)outside.push(p);
      last=h;
    }
  }
  if(!crossing.length&&gap>8)return report('FAULT','tail',`${part.name} does not touch the body (${Math.round(gap)} mm away)`);
  const points=crossing.length?crossing:[close],range=(list,k)=>{const v=list.map(p=>p[k]);return [Math.min(...v),Math.max(...v)]};
  const middle=list=>[0,1,2].map(k=>range(list,k).reduce((a,b)=>a+b)/2),centre=middle(points),near=outside.filter(p=>len(sub(p,centre))<220);
  let root=centre[0];
  if(near.length){
    // A tail that lies along the back leaves a long loop: its root is the end away from the tail, half a thickness in.
    const mean=[0,1].map(k=>near.reduce((n,p)=>n+p[k],0)/near.length-centre[k]),l=Math.hypot(...mean)||1,[gx,gy]=mean.map(v=>v/l);
    const turned=points.map(p=>[(p[0]-centre[0])*gx+(p[1]-centre[1])*gy,(p[1]-centre[1])*gx-(p[0]-centre[0])*gy,p]);
    const along=range(turned,0),across=range(turned,1),wide=across[1]-across[0];
    if(l>=15&&along[1]-along[0]>1.15*wide)root=middle(turned.filter(q=>q[0]<=along[0]+wide).map(q=>q[2]))[0];
  }
  if(Math.abs(root)>15)report('FAULT','tail',`${part.name} grows ${Math.round(root)} mm beside the middle of the back`);
}

function mouth({parts,meshes},report){
  const own=parts.filter(p=>onHead(p)&&/^(mouth|grin|smile|laugh|teeth|tooth|fang|tongue)(?!.*line)/i.test(p.name)&&
    p.triangles.filter(t=>{const [x,y,z]=[0,1,2].map(k=>(t[0][k]+t[1][k]+t[2][k])/3);return Math.abs(x)<45&&y>815&&y<870&&z>100}).length>.3*p.triangles.length);
  if(own.length)report('FAULT','mouth',own.map(p=>p.name).join(', ')+' would not move while speaking. Use "smile" and "teeth"');
  const m=meshes.find(v=>v.name.startsWith('Mouth')),open=m.morphs.find(v=>v.name==='A').positions;
  const others=parts.filter(p=>onHead(p)&&!own.includes(p)).map(p=>[p.name,p.triangles.filter(t=>t.some(q=>q[2]>90&&Math.abs(q[0])<60&&q[1]>790&&q[1]<890))]);
  for(const shape of [m.positions,m.positions.map((v,i)=>v+open[i])]){
    let all=0,hidden=0;
    const names=new Set();
    for(const [a,b,c] of faces({positions:shape,indices:m.indices})){
      const area=Math.abs(cross(sub(b,a),sub(c,a))[2]),p=[0,1,2].map(k=>(a[k]+b[k]+c[k])/3);
      all+=area;
      const over=others.find(([,list])=>list.some(t=>{const w=inside(t,p[0],p[1]);return w&&w[0]*t[0][2]+w[1]*t[1][2]+w[2]*t[2][2]>p[2]+.2}));
      if(over){hidden+=area;names.add(over[0])}
    }
    if(hidden>.25*all)return report('LOOK','mouth',`${[...names].join(', ')} covers ${Math.round(100*hidden/all)}% of the mouth`);
  }
}

// Rays from the eye white: a part that hangs into the hollow socket makes the eye look cut or small.
const socket=[[40,122],[78,111],[97,103],[115,92],[127,83]];
function eyes({parts,stock},report){
  const depth=x=>{const i=socket.findIndex(p=>x<=p[0]);return i<1?socket.at(i<0?-1:0)[1]:lerp(socket[i-1][1],socket[i][1],(x-socket[i-1][0])/(socket[i][0]-socket[i-1][0]))};
  const near=list=>list.filter(t=>t.some(p=>Math.abs(p[0])>20&&Math.abs(p[0])<150)&&t.some(p=>p[1]>870)&&t.some(p=>p[1]<985)&&t.some(p=>p[2]>25));
  const face=near(stock(/^Face/)),iris=near(stock(/^Eye($|\.)/));
  const white=face.filter(t=>t.some(p=>Math.abs(Math.abs(p[0])-77.4)<2&&Math.abs(p[1]-921)<5&&p[2]<60));
  const covers=[...parts.filter(onHead),{name:'HairBase',triangles:stock(/^HairBase/)}].map(p=>[p.name,near(p.triangles)]).filter(p=>p[1].length);
  const inSocket=covers.filter(([name])=>!/^(eye)?lids?$/i.test(name)); // lids are meant to lie there
  let seen=0,hidden=0;
  const names=new Set();
  for(const [a,e] of [[0,0],[30,0],[-30,0],[45,0],[-45,0],[0,-20]]){
    const d=[Math.sin(a*rad)*Math.cos(e*rad),Math.sin(e*rad),Math.cos(a*rad)*Math.cos(e*rad)];
    for(const t of white)for(let i=1;i<8;i++)for(let j=1;j<8-i;j++){
      if(dot(cross(sub(t[1],t[0]),sub(t[2],t[0])),d)<=0)continue;
      const o=[0,1,2].map(k=>(t[0][k]*i+t[1][k]*j+t[2][k]*(8-i-j))/8);
      if(nearest(face,o,d)!==null||nearest(iris,o,d)!==null)continue;
      seen++;
      for(const [name,list] of inSocket){
        const s=nearest(list,o,d);
        if(s===null)continue;
        const p=add(o,d,s);
        if(p[2]<depth(Math.abs(p[0]))-3){hidden++;names.add(name);break}
      }
    }
  }
  if(hidden>.05*seen)report('FAULT','eyes',`${[...names].join(', ')} hides ${Math.round(100*hidden/seen)}% of the eye white inside the socket`);
  // Straight from the front, whatever lies in front of the iris. Bangs over one eye may be meant.
  let all=0,shut=0;
  const over=new Set();
  for(const t of iris){
    if(cross(sub(t[1],t[0]),sub(t[2],t[0]))[2]<=0)continue;
    const o=[0,1,2].map(k=>(t[0][k]+t[1][k]+t[2][k])/3);
    if(nearest(face,o,[0,0,1])!==null)continue;
    all++;
    const cover=[...covers,...['HairFront','HairSide'].map(n=>[n,near(stock(new RegExp('^'+n)))])].find(c=>nearest(c[1],o,[0,0,1])!==null);
    if(cover){shut++;over.add(cover[0])}
  }
  if(shut>.35*all)report('LOOK','eyes',`${[...over].join(', ')} covers ${Math.round(100*shut/all)}% of the irises from the front. Eyes should stay large`);
}

// The back of a stock face met first from outside = one looks into the hollow head.
function holes({parts,stock,cfg},report){
  const step=4,left=-170,nx=86,bottom=800,ny=100,head=[0,900,-30];
  const all=[[true,stock(/^Face/)],[false,stock(/^Hair|^Ear/)],[false,stock(/^(Body|Arm)/)],...parts.map(p=>[false,p.triangles])];
  let worst=0,place='',slit=0;
  for(const [az,el] of [[90,0],[-90,0],[135,0],[-135,0],[180,0],[135,-20],[-135,-20],[180,-20],[0,35],[0,65],[40,45],[-40,45]]){
    const above=el>30,a=az*rad,e=el*rad,right=[Math.cos(a),0,-Math.sin(a)],d=[Math.sin(a)*Math.cos(e),Math.sin(e),Math.cos(a)*Math.cos(e)],up=cross(d,right);
    const depth=new Float64Array(nx*ny).fill(-Infinity),back=new Uint8Array(nx*ny);
    for(const [face,list] of all)for(const t of list){
      const q=t.map(p=>{const s=sub(p,head);return [dot(s,right),dot(s,up)+900,dot(s,d)]}),flip=cross(sub(q[1],q[0]),sub(q[2],q[0]))[2]<0;
      const cell=(k,start,fn,round)=>round((fn(q[0][k],q[1][k],q[2][k])-start)/step);
      for(let i=Math.max(0,cell(0,left,Math.min,Math.ceil));i<=Math.min(nx-1,cell(0,left,Math.max,Math.floor));i++)
        for(let j=Math.max(0,cell(1,bottom,Math.min,Math.ceil));j<=Math.min(ny-1,cell(1,bottom,Math.max,Math.floor));j++){
          const w=inside(q,left+i*step+.013,bottom+j*step+.017,0);
          if(!w)continue;
          const z=w[0]*q[0][2]+w[1]*q[1][2]+w[2]*q[2][2],k=i*ny+j;
          if(z>depth[k]){depth[k]=z;back[k]=face&&flip?1:0}
        }
    }
    let area=0;
    back.forEach((v,k)=>{if(v&&(above||k%ny<58))area+=step*step});
    if(area>worst){worst=area;place=`${az} degrees round, ${el} up`}
    if(Math.abs(az)===90&&cfg.parts?.HairFront!=='')for(let i=0;i<nx;i++)for(let j=50;j<=91;j++){
      const front=(left+i*step)*Math.sign(az);
      if(front>-80&&front<30&&depth[i*ny+j]<20)slit+=step*step;
    }
  }
  if(worst>300)report('FAULT','head',`${worst} mm2 of the inside of the head show from ${place}. Put hair or a closed part behind it`);
  if(slit>90)report('FAULT','head',`${slit} mm2 between bangs and back hair are open when seen from the side`);
}

const hair=/hair|lock|bang|fringe|strand|curl|wave|tuft|spike|bob|mane/i,notHair=/ear|bun|tail|braid|pony|twin|ahoge|hat|cap|hood|bow|ribbon|pin|band|flower|brow|lash/i;
function volume({parts,stock},report){
  const list=[['stock hair',stock(/^Hair/)],...parts.filter(p=>onHead(p)&&hair.test(p.name)&&!notHair.test(p.name)).map(p=>[p.name,p.triangles])];
  for(const [y,limit] of [[1100,190],[960,250]]){
    const wide=[0,0],who=['',''];
    for(const [name,triangles] of list)for(const t of triangles)for(let i=0;i<3;i++){
      const a=t[i],b=t[(i+1)%3];
      if((a[1]<y)===(b[1]<y))continue;
      const x=lerp(a[0],b[0],(y-a[1])/(b[1]-a[1])),side=x>0?0:1;
      if(Math.abs(x)>wide[side]){wide[side]=Math.abs(x);who[side]=name}
    }
    const half=(wide[0]+wide[1])/2;
    if(half>limit){
      report('LOOK','hair',`${[...new Set(who)].join(', ')} is ${Math.round(half)} mm wide to each side at y ${y}. More than ${limit} easily looks like a helmet`);
      break;
    }
  }
}

function faults(cfg,{meshes,objects}){
  const found=[],stock=re=>meshes.filter(m=>!m.attachment&&re.test(m.name)).flatMap(faces);
  const parts=objects.map(({name,bone='head',triangles})=>({name,bone,triangles:triangles.map(t=>t.slice(1))}));
  const avatar={cfg,meshes,parts,stock,body:stock(/^Body/)};
  const report=(level,topic,text)=>{found.push({level,topic,text})};
  for(const check of [neck,fingers,hands,clothes,tail,mouth,eyes,holes,volume])check(avatar,report);
  return found.sort((a,b)=>a.level.localeCompare(b.level));
}
module.exports=faults;
if(require.main===module)require('./vrm.cjs').main(()=>{
  const {assemble,readDesign}=require('./build.cjs'),cfg=readDesign(process.argv[2]),avatar=assemble(cfg),found=faults(cfg,avatar);
  for(const f of found)console.log(f.level,f.topic+':',f.text);
  const triangles=avatar.meshes.reduce((n,m)=>n+m.indices.length/3,0);
  console.log(`${triangles} triangles,`,found.length?`${found.filter(f=>f.level==='FAULT').length} faults, ${found.filter(f=>f.level==='LOOK').length} to look at`:'no faults found');
  process.exitCode=found.some(f=>f.level==='FAULT')?1:0;
});
