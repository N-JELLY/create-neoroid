'use strict';
// The keys of a design file that describe shapes and colours in a few words.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {model,assemble,select,readDesign,limit}=require('../scripts/build.cjs');
const {faces,farthest,point,sub,cross,dot,inside}=require('../scripts/mesh.cjs');
const faults=require('../scripts/faults.cjs'),{gaps,parting,zigzag}=require('../scripts/locks.cjs');
const find=(meshes,name)=>meshes.find(m=>m.name===name);
const spots=m=>Array.from({length:m.positions.length/3},(_,i)=>point(m.positions,i,1000));
const volume=t=>t.reduce((s,[,a,b,c])=>s+dot(a,cross(b,c)),0)/6;
const hex=c=>'#'+c.map(v=>v.toString(16).padStart(2,'0')).join('');

// Colour of the finished sheet where a ray from the front (or the back) meets a mesh.
function seen({meshes,sheet},re,x,y,side=1){
  let best=null;
  for(const m of meshes.filter(m=>re.test(m.name)))for(let i=0;i<m.indices.length;i+=3){
    const ids=m.indices.slice(i,i+3),t=ids.map(k=>point(m.positions,k,1000)),w=inside(t,x,y);
    if(!w)continue;
    const z=side*(w[0]*t[0][2]+w[1]*t[1][2]+w[2]*t[2][2]);
    if(!best||z>best.z)best={z,uv:[0,1].map(k=>w.reduce((s,v,c)=>s+v*m.uvs[2*ids[c]+k],0))};
  }
  if(!best)return [255,255,255];
  const [px,py]=[Math.floor(best.uv[0]*sheet.width),Math.floor((1-best.uv[1])*sheet.height)],k=4*(py*sheet.width+px);
  return [...sheet.data.subarray(k,k+3)];
}
const near=(a,b,by=10)=>assert(a.every((v,i)=>Math.abs(v-parseInt(b.slice(1+2*i,3+2*i),16))<=by),hex(a)+' is not '+b);

test('strands end in a point and tails grow from the middle of the back',()=>{
  const tail={name:'Tail',bone:'hips',root:'back',color:['#885522','#ffffff'],width:[30,40,30,10],
    path:[[90,620,0],[0,600,-150],[60,540,-220],[140,560,-240]]};
  const lock={name:'Lock',color:'#885522',mirror:true,path:[[150,1100,40],[180,1000,60],[170,900,70]]};
  const {objects,meshes}=assemble({strands:[tail,lock]}),part=n=>objects.find(o=>o.name===n);
  const points=part('Tail').triangles.flatMap(t=>t.slice(1)),end=points.filter(p=>Math.hypot(...sub(p,[140,560,-240]))<.1);
  assert(end.length>=3,'the tip is one point');
  const body=faces(meshes.find(m=>m.name.startsWith('Body'))),back=-8-farthest(body,[0,620,-8],[0,0,-1]);
  const root=points.filter(p=>Math.abs(p[1]-620)<18&&Math.abs(p[2]-back)<18);
  assert(root.length&&Math.abs(root.reduce((s,p)=>s+p[0],0)/root.length)<4,'the root is at x 0');
  assert.deepEqual([...new Set(part('Tail').triangles.map(t=>t[0]))].sort(),['#885522','#ffffff']);
  const [l,r]=['LockL','LockR'].map(n=>part(n).triangles);
  assert(volume(part('Tail').triangles)>0&&volume(l)>0&&Math.abs(volume(l)-volume(r))<1,'closed and outside out');
  assert.deepEqual(faults({},{meshes,objects}).filter(f=>f.topic==='tail'),[]);
  assert.throws(()=>assemble({strands:[{...tail,wide:3}]}),/Unknown strand key/);
  assert.throws(()=>assemble({strands:[{...tail,path:[[0,1200,0],[0,1300,0]]}]}),/height of the body/);
});

test('rounds are turned outside out, mirrored and may be rings',()=>{
  const {objects}=assemble({rounds:[
    {name:'Ear',at:[170,1150,-30],axis:[0,0,1],profile:[[0,-15],[80,-10],[90,5],[70,8],[0,-4]],color:['#111111','#222222','#333333'],mirror:true},
    {name:'Ring',at:[0,1200,-60],axis:[0,1,0],profile:[[24,-12],[44,-12],[52,0],[44,12],[24,12],[24,-12]],color:'#ffcc00',sides:12},
    {name:'Cuff',bone:'leftHand',at:[300,751,-8],axis:[1,0,0],profile:[[30,0],[44,0],[44,20],[30,20],[30,0]],color:'#ffffff',mirror:true,sides:10}]});
  const part=n=>objects.find(o=>o.name===n);
  for(const n of ['EarL','EarR','Ring','CuffL','CuffR'])assert(volume(part(n).triangles)>0,n);
  assert.equal(part('CuffR').bone,'rightHand');
  assert(part('EarR').triangles.every(t=>t.slice(1).every(p=>p[0]<0)));
  assert.deepEqual([...new Set(part('EarL').triangles.map(t=>t[0]))],['#111111','#222222','#333333']);
  assert.throws(()=>assemble({rounds:[{name:'A',at:[0,0,0],color:'#ffffff',profile:[[0,0],[3,1]],size:2}]}),/Unknown rounds key/);
});

test('springs move the tip, leave the root and follow the head or the hips',()=>{
  const strand=(n,x)=>({name:'Tail'+n,color:'#885522',width:20,swing:true,path:[[x,1100,-190],[x,1000,-230],[x,850,-240],[x,700,-250]]});
  const {meshes,swing}=assemble({strands:[strand('A',-40),strand('B',40)]}),m=find(meshes,'TailA'),first=model.bones.length;
  assert.equal(swing.chains.length,2);
  const share=i=>[0,1,2,3].reduce((s,k)=>s+(m.joints[4*i+k]>=first?m.weights[4*i+k]:0),0);
  spots(m).forEach((p,i)=>{
    if(p[1]<760)assert(share(i)>.98,'tip '+share(i));
    if(p[1]>1095)assert(share(i)<.2,'root '+share(i));
    assert(Math.abs([0,1,2,3].reduce((s,k)=>s+m.weights[4*i+k],0)-1)<1e-9);
  });
  assert.equal(swing.bones[0].parent,model.humanBones.head);
  assert.deepEqual(swing.groups.map(g=>g.name).sort(),['body','hands','head']);
  const stock=assemble({springs:[{parts:['HairBack'],path:[[0,1000,-190],[0,850,-200]]}]});
  assert(stock.meshes.find(n=>n.name.startsWith('HairBack')).joints.some(j=>j>=first));
  const many=Array.from({length:5},(_,i)=>strand('N'+i,i*20-40));
  assert.throws(()=>assemble({strands:many}),/12 or fewer/);
  assert.throws(()=>assemble({springs:[{parts:['Nothing'],path:[[0,0,0],[0,1,0]]}]}),/no part named/);
});

test('clothes are colour on the untouched stock body',()=>{
  const avatar=assemble({parts:{Body:'Body4'},colors:{outfit:'#ffffff',skin:'#ffddcc',lower:'#333333'},clothes:[
    {color:'#2244cc',band:[640,690]},{color:'#cc2222',front:[[-12,560],[12,560],[12,630],[-12,630]]},
    {color:'#22aa44',dots:[[40,610]],size:16,side:'back'}]});
  near(seen(avatar,/^Body/,0,665),'#2244cc');near(seen(avatar,/^Body/,0,665,-1),'#2244cc');
  near(seen(avatar,/^Body/,0,600),'#cc2222');near(seen(avatar,/^Body/,0,600,-1),'#ffffff');
  near(seen(avatar,/^Body/,40,610,-1),'#22aa44');near(seen(avatar,/^Body/,30,610),'#ffffff');
  const body=avatar.meshes.filter(m=>m.name.startsWith('Body')),stock=select({parts:{Body:'Body4'}}).find(m=>m.name==='Body4');
  assert.deepEqual(spots(body[0]).map(String).sort().filter((v,i,a)=>v!==a[i-1]),spots(stock).map(String).sort().filter((v,i,a)=>v!==a[i-1]));
  assert.throws(()=>assemble({clothes:[{color:'#ffffff',band:[0,1],width:3}]}),/Unknown clothes key/);
  assert.throws(()=>assemble({clothes:[{color:'#ffffff',band:[0,1],hem:[0,1]}]}),/use one of/);
});

test('painted eyes stay on the stock eye and may differ in colour',()=>{
  const plain=assemble({colors:{iris:'#3366cc'}}),avatar=assemble({eyes:{color:'#3366cc',right:{color:'#cc8822'}}});
  const triangles=a=>find(a.meshes,'Eye').indices.length;
  assert(triangles(avatar)<triangles(plain),'the stock glint is replaced');
  assert.deepEqual(find(avatar.meshes,'Eye').morphs.map(v=>v.name),find(plain.meshes,'Eye').morphs.map(v=>v.name));
  const eye=spots(find(avatar.meshes,'Eye')).filter(p=>p[0]>0),x=(Math.min(...eye.map(p=>p[0]))+Math.max(...eye.map(p=>p[0])))/2;
  const y=Math.min(...eye.map(p=>p[1]))*.72+Math.max(...eye.map(p=>p[1]))*.28;
  const [l,r]=[x,-x].map(v=>seen(avatar,/^Eye$/,v,y));
  assert(l[2]>l[0],'left is blue '+l);assert(r[0]>r[2],'right is amber '+r);
  assert.throws(()=>assemble({eyes:{iris:'#ffffff'}}),/Unknown eye tone/);
});

test('teeth hide behind closed lips and show in the open mouth',()=>{
  const sheet=(m,shape)=>{
    const move=shape&&m.morphs.find(v=>v.name===shape).positions,p=m.positions.map((v,i)=>v+(move?.[i]||0));
    return Array.from({length:m.indices.length/3},(_,i)=>[0,1,2].map(k=>point(p,m.indices[3*i+k],1000)));
  };
  for(const teeth of [{},{fang:'left'},{fang:'both'},{grin:true},{front:2}]){
    const {meshes}=assemble({teeth}),mouth=meshes.find(m=>m.name.startsWith('Mouth')),tooth=find(meshes,'Teeth');
    for(const [shape,side] of [[null,-1],['A',1]]){
      const lips=sheet(mouth,shape);
      for(const t of sheet(tooth,shape)){
        const c=[0,1,2].map(k=>(t[0][k]+t[1][k]+t[2][k])/3);
        for(const l of lips){
          const w=inside(l,c[0],c[1]);
          if(w)assert(side*(c[2]-w[0]*l[0][2]-w[1]*l[1][2]-w[2]*l[2][2])>.05,JSON.stringify(teeth)+' '+shape);
        }
      }
    }
  }
  assert.throws(()=>assemble({teeth:{fangs:'left'}}),/Unknown teeth option/);
  assert.throws(()=>assemble({smile:{Z:1}}),/smile/);
});

test('hair can be flipped, everything else keeps its side',()=>{
  const plain=select({parts:{HairFront:'HairFront.5'}}),flipped=select({parts:{HairFront:'HairFront.5'},transform:{HairFront:{flip:true}}});
  const [a,b]=[plain,flipped].map(l=>l.find(m=>m.name==='HairFront.5'));
  spots(a).forEach((p,i)=>point(b.positions,i,1000).forEach((v,k)=>assert(Math.abs(v-(k?p[k]:-p[k]))<1e-6)));
  const facing=m=>faces(m).reduce((s,t)=>s+cross(sub(t[1],t[0]),sub(t[2],t[0]))[2],0);
  assert(facing(a)*facing(b)>0,'still outside out');
  assert.throws(()=>select({transform:{Eye:{flip:true}}}),/Only hair/);
  assert.throws(()=>select({transform:{HairFront:{mirror:true}}}),/Unknown transform key/);
});

test('the snippets of the design reference work',()=>{
  const text=fs.readFileSync(path.join(__dirname,'../references/design.md'),'utf8').replace(/\r/g,'');
  const blocks=[...text.matchAll(/```json\n([\s\S]*?)```/g)].map(m=>JSON.parse(m[1].trim().startsWith('{')?m[1]:'{'+m[1]+'}'));
  assert(blocks.length>=5);
  const tails=readDesign(path.join(__dirname,'../examples/natsume/design.json')).strands;
  for(const b of blocks)assemble(b.springs?{...b,strands:tails,parts:{HairBack:'HairBack.5'}}:b);
  // Every key of the reference is a key of the builder.
  for(const k of 'parts transform colors regions paint eyes clothes smile teeth strands rounds attachments springs simplify bangs'.split(' '))assert(text.includes('`'+k)||text.includes('"'+k+'"'),k);
});

const examples=path.join(__dirname,'../examples');
for(const name of fs.readdirSync(examples).filter(n=>fs.existsSync(path.join(examples,n,'design.json'))))test('sample '+name+' is free of faults',()=>{
  const design=readDesign(path.join(examples,name,'design.json')),avatar=assemble(design);
  assert.deepEqual(faults(design,avatar),[]);
  assert(avatar.meshes.reduce((n,m)=>n+m.indices.length/3,0)<=limit);
  assert(!design.authors,'whoever copies a sample signs it');
});

test('dye colours one side, tips, streaks and cuffs with a sharp border',()=>{
  const parts={HairFront:'HairFront.2',HairSide:'HairSide.4',HairBack:'HairBack.5',Ear:'Ear.1'},plain=assemble({parts});
  const area=(ms,re)=>ms.filter(m=>re.test(m.name)&&!m.attachment).flatMap(faces).reduce((s,[a,b,c])=>s+Math.hypot(...cross(sub(b,a),sub(c,a)))/2,0);
  const half=assemble({parts,colors:{hair:'#e8a0c8'},dye:[{half:'left',color:'#3a78c8',on:['HairFront','HairSide','HairBack','Ear','EyeBrow']}]});
  const cool=c=>c[2]-c[0],left=seen(half,/^(HairFront|HairBack)/,45,1120),right=seen(half,/^(HairFront|HairBack)/,-45,1120);
  assert(cool(left)>50&&cool(right)<0,'own left is blue, right is pink: '+left+' '+right);
  assert(cool(seen(half,/^Ear/,120,1200))>50&&cool(seen(half,/^Ear/,-120,1200))<0,'ears share their picture, but not the colour');
  assert(Math.abs(area(half.meshes,/^Hair/)-area(plain.meshes,/^Hair/))<1,'cutting keeps the shape');
  const tips=assemble({parts,colors:{hair:'#f3e6c8'},dye:[{tips:760,depth:80,count:14,color:'#e2577a'}]});
  const warm=c=>c[0]-c[1];
  assert(warm(seen(tips,/^HairBack/,40,600,-1))>80&&warm(seen(tips,/^HairBack/,40,900,-1))<40,'only the lower part is dyed');
  const edge=Array.from({length:60},(_,i)=>[720,740,760,780].map(y=>warm(seen(tips,/^HairBack/,-59+2*i,y,-1))>80?1:0).join('')).filter((v,i,a)=>v!==a[i-1]);
  assert(edge.length>4,'the border runs up and down');
  for(let i=1;i<=12;i++)for(const m of select({parts:{HairBack:'HairBack.'+i,HairSide:'HairSide.'+(1+i%6)}}).filter(m=>/^Hair(Back|Side)/.test(m.name))){
    const border=zigzag(m,16),waves=Array.from({length:720},(_,k)=>border([Math.sin(k*Math.PI/360),0,Math.cos(k*Math.PI/360)-34])[0]);
    assert(Math.min(...waves)>-1e-9&&Math.max(...waves)<1+1e-9&&waves.some(v=>v<.2)&&waves.some(v=>v>.8),m.name);
    assert(waves.every((v,k)=>Math.abs(v-waves.at(k-1))<.5),m.name+' has no jump');
  }
  const cuff=assemble({colors:{outfit:'#f0f0f4'},clothes:[{cuff:[340,392],color:'#c03030',on:'sleeve'}]});
  assert(warm(seen(cuff,/^Arm/,360,752))>80&&warm(seen(cuff,/^Arm/,310,752))<20);
  assert(assemble({parts,dye:[{line:[[60,1150],[80,900]],width:26,color:'#f0c040',on:['HairFront']}]}).meshes.reduce((n,m)=>n+m.indices.length/3,0)<=limit);
  assert.throws(()=>assemble({dye:[{half:'top',color:'#ffffff'}]}),/left or right/);
  assert.throws(()=>assemble({dye:[{half:'left',color:'#ffffff',on:['Face']}]}),/on takes/);
  assert.throws(()=>assemble({dye:[{hem:[0,9],color:'#ffffff'}]}),/body only/);
});

test('left and right hair part between the locks',()=>{
  const wrong=[],hair=['HairFront','HairSide','HairBack','HairBase'];
  for(let i=1;i<=8;i++){
    const parts={HairFront:'HairFront.'+i,HairBack:'HairBack.'+i},meshes=select({parts}),border=parting(meshes);
    const front=find(meshes,'HairFront.'+i),gap=gaps(front,1).find(g=>Math.abs(border([0,g.y-6,120])-g.way(g.y-6))<.01);
    // Below its gap the border runs through free air: no lock of the bangs has two colours.
    if(gap){
      const list=faces(front).filter(t=>t.every(p=>p[2]>0));
      for(let y=gap.y-4;y>gap.y-Math.min(gap.deep,60);y-=4)if(list.some(t=>inside(t,border([0,y,120]),y,0)))wrong.push(i+' at '+y);
    }
    assert(Math.abs(border([0,1177,-34]))<1,'it starts at the whorl');
    assert(Math.abs(border([0,900,120]))<70);
  }
  assert(wrong.length<=2,wrong.join(', '));
  const one=assemble({colors:{hair:'#222233'},dye:[{lock:25,color:'#f0c040'}]}),gold=one.meshes.filter(m=>/^HairFront/.test(m.name));
  assert(gold.length===1&&one.meshes.reduce((n,m)=>n+m.indices.length/3,0)<=limit);
  assert(assemble({dye:[{half:'right',near:[30,0],color:'#f0c040',on:hair}]}));
  assert.throws(()=>assemble({dye:[{lock:'left',color:'#f0c040'}]}),/x of a lock tip/);
});

test('blunt bands, slit pupils and dots that stay round',()=>{
  const band=(more)=>assemble({strands:[{name:'Band',color:'#222222',width:14,path:[[-150,1100,-30],[0,1200,-30],[150,1100,-30]],...more}]}).objects.find(o=>o.name==='Band').triangles;
  const wide=t=>{const p=t.flatMap(v=>v.slice(1)).filter(v=>v[0]>140);return Math.max(...p.map(v=>v[2]))-Math.min(...p.map(v=>v[2]))};
  assert(wide(band({blunt:true}))>12&&volume(band({blunt:true}))>0);
  assert(assemble({eyes:{color:'#f0c020',slit:true}}));
  const {meshes,sheet}=assemble({clothes:[{color:'#ff0000',dots:[[62,650]],size:16}]}),body=find(meshes,'Body1'),red=[];
  for(let y=630;y<=670;y+=2)for(let x=40;x<=84;x+=2)if(seen({meshes:[body],sheet},/^Body/,x,y)[1]<90)red.push([x,y]);
  const span=k=>Math.max(...red.map(p=>p[k]))-Math.min(...red.map(p=>p[k]));
  assert(span(0)<span(1),'narrower from the front where the body turns away: '+span(0)+' '+span(1));
});

test('closed parts are turned outside out',()=>{
  const corner=[[0,0,0],[20,0,0],[0,20,0],[0,0,20]].map(p=>[p[0],p[1]+1210,p[2]]);
  const triangles=[[0,1,2],[0,2,3],[0,3,1],[1,3,2]].map(t=>['#ff0000',...t.map(i=>corner[i])]);
  assert(volume(triangles)<0);
  assert(volume(assemble({bangs:false,attachments:[{name:'Gem',triangles}]}).objects[0].triangles)>0);
});

test('mistakes are told with place and limits',()=>{
  const at=(bone,...p)=>({attachments:[{name:'Box',bone,triangles:[['#ffffff',...p]]}]});
  assert.throws(()=>assemble(at('chest',[60,700,0],[200,700,0],[200,706,0])),/Box: .*near x \d+, y 70\d, z 0, keep clear x 125\.\.170, y 660\.\.790/);
  assert.throws(()=>assemble(at('rightHand',[-400,600,0],[-404,600,0],[-404,606,0])),/inside x -\d+\.\.-\d+, y \d+\.\.\d+/);
  assert.throws(()=>assemble(at('hips',[0,520,0],[30,360,0],[50,360,0])),/near x .* allowed is y 4\d\d and up/);
  assert.throws(()=>assemble({parts:{HairFront:'HairFront.9'}}),/Choose HairFront\.1, .*HairFront\.8/);
  assert.throws(()=>assemble({hair:'#ffffff'}),/Unknown key hair\. Choose name/);
  assert.throws(()=>assemble({attachments:[{name:'Bad',triangles:[['#ffffff',[0,0,0],[1,0]]]}]}),/Bad: triangle 1/);
});
