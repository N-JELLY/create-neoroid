'use strict';
// Finishing of the stock mouth: a resting smile, contact with the face, teeth and tongue.
// The mouth stays the stock mesh with its own shapes, so speech and expressions keep working.
const assert=require('node:assert/strict');
const {add,sub,cross,inside,point,clamp}=require('./mesh.cjs');
const talking=/^(A|I|U|E|O|VRC_v_(?!sil).+)$/;
const moves=/^([AIUEO]|MouthSmile)$/;
const plus=(a,b,k=1)=>a.map((v,i)=>v+b[i]*k);
const morph=(m,name)=>{
  const found=m.morphs.find(v=>v.name===name);
  assert(found,name+' is not a shape of '+m.name+'. It has '+m.morphs.map(v=>v.name).filter(n=>moves.test(n)).join(' '));
  return found;
};

// Rest in a mix of the stock shapes. Every talking shape still ends where it did.
function smile(mouth,shares){
  let rest=mouth.positions.map(()=>0);
  for(const [name,share] of Object.entries(shares)){
    assert(moves.test(name)&&share>=0&&share<=1,'smile: use A I U E O or MouthSmile with 0..1');
    rest=plus(rest,morph(mouth,name).positions,share);
  }
  mouth.positions=plus(mouth.positions,rest);
  for(const v of mouth.morphs){
    if(talking.test(v.name))v.positions=plus(v.positions,rest,-1);
    if(v.name==='MouthSmile')v.positions=v.positions.map(()=>0);
  }
}

// The stock mouth is a flat sheet, the face curves away from it. Set each point just in
// front of the skin in the rest shape and in every shape it can take. x and y stay.
const gap=.0009,least=.0004,steps=6;
const samples=[];
for(let a=0;a<=steps;a++)for(let b=0;b<=steps-a;b++)samples.push([a/steps,b/steps,(steps-a-b)/steps]);

function skin(meshes,mouth){
  const lo=[Infinity,Infinity,Infinity],hi=lo.map(v=>-v);
  for(const shape of [null,...mouth.morphs])for(let i=0;i<mouth.positions.length;i++){
    const v=mouth.positions[i]+(shape?.positions[i]||0);
    lo[i%3]=Math.min(lo[i%3],v);hi[i%3]=Math.max(hi[i%3],v);
  }
  const near=[];
  for(const m of meshes){
    if(/^(Mouth|Teeth|Eye|HairBase|Body|Arm)/.test(m.name))continue;
    for(let i=0;i<m.indices.length;i+=3){
      const t=[0,1,2].map(k=>point(m.positions,m.indices[i+k])),range=k=>t.map(p=>p[k]);
      if([0,1].every(k=>Math.max(...range(k))>=lo[k]&&Math.min(...range(k))<=hi[k])&&
        Math.max(...range(2))>Math.min(.05,lo[2]-.12))near.push({t,face:m.name.startsWith('Face')});
    }
  }
  // Anything but the face counts only when it lies behind the mouth: a muzzle does, a moustache does not.
  return (x,y,z)=>{
    let best=-1;
    for(const {t,face} of near){
      const w=inside(t,x,y);
      if(!w)continue;
      const h=w[0]*t[0][2]+w[1]*t[1][2]+w[2]*t[2][2];
      if(h>best&&(face||h<z+.0022))best=h;
    }
    return best;
  };
}

function lay(height,indices,wanted){
  const out=wanted.slice();
  for(let i=0;i<out.length;i+=3){
    const h=height(out[i],out[i+1],wanted[i+2]);
    if(h>0)out[i+2]=h+gap;
  }
  // A face of the mouth may still cut the skin between its corners.
  for(let round=0;round<40;round++){
    const up=new Float64Array(out.length/3);
    for(let i=0;i<indices.length;i+=3)for(const s of samples){
      const at=(list,k)=>s.reduce((sum,w,c)=>sum+w*list[3*indices[i+c]+k],0);
      const h=height(at(out,0),at(out,1),at(wanted,2)),lack=h+least-at(out,2);
      if(h<=0||lack<=1e-6)continue;
      const share=s[0]**2+s[1]**2+s[2]**2;
      s.forEach((w,c)=>{const v=indices[i+c];up[v]=Math.max(up[v],lack*w/share)});
    }
    if(!up.some(v=>v>0))break;
    up.forEach((v,i)=>{out[3*i+2]+=.45*v});
  }
  return out;
}

function drape(meshes,mouth){
  const height=skin(meshes,mouth),old=mouth.positions,rest=lay(height,mouth.indices,old);
  for(const v of mouth.morphs){
    const move=v.positions;
    if(!move.some(d=>d)){v.positions=move.slice();continue}
    const end=plus(lay(height,mouth.indices,plus(old,move)),rest,-1);
    // Points travel on straight lines while the face bulges: lift the end if a half-open mouth would sink in.
    for(const t of [.5,.25,.75]){
      const need=lay(height,mouth.indices,plus(old,move,t));
      for(let i=2;i<end.length;i+=3){
        const lack=need[i]-(gap-least)-rest[i]-end[i]*t;
        if(lack>0&&Math.hypot(move[i-2],move[i-1])>1e-4)end[i]+=Math.min(.004,lack/t);
      }
    }
    v.positions=end;
  }
  mouth.positions=rest;
}

// Teeth and tongue. Every corner is a fixed mix of points of the stock mouth, so it keeps
// its place in each vowel and slips behind closed lips. Rows run from the right of the character.
const upper=[24,26,25,12,11,13,10],middle=[23,22,21,7,5,4,9],lower=[27,19,20,8,6,3,14];
function blend(...list){
  const out={};
  for(const [from,share] of list)for(const [i,w] of Object.entries(typeof from==='number'?{[from]:1}:from))
    out[i]=(out[i]||0)+w*share;
  return out;
}
const between=(a,b,t)=>i=>blend([a[i],1-t],[b[i],t]);

function teeth(options){
  const {fang='',grin=false,front=0,tongue=true,size=front?.5:.72,white='#fffaf4',pink='#ee8d8c',...rest}=options;
  assert(!Object.keys(rest).length,'Unknown teeth option '+Object.keys(rest)[0]);
  assert(['','left','right','both'].includes(fang),'fang must be left, right or both');
  assert(Number.isInteger(front)&&front>=0&&front<=4&&!(front&&(fang||grin)),'front must be 1..4, without fang and grin');
  assert(size>0&&size<=1,'teeth size must be 0..1');
  const out=[],quad=(c,p,q,r,s)=>out.push([c,p,q,r],[c,p,r,s]);
  const band=(hi,lo,from,to,c)=>{for(let i=from;i<to;i++)quad(c,hi(i),lo(i),lo(i+1),hi(i+1))};
  const sides=[/right|both/.test(fang)&&[2,1],/left|both/.test(fang)&&[4,5]].filter(Boolean);
  if(front){
    // k runs along the mouth in columns 0..6, s from the upper to the lower lip.
    const place=(k,s)=>{
      const i=clamp(Math.floor(k),0,5),t=k-i;
      return blend([upper[i],(1-t)*(1-s)],[upper[i+1],t*(1-s)],[lower[i],(1-t)*s],[lower[i+1],t*s]);
    };
    for(let i=0;i<front;i++){
      const left=3+(i-front/2)*1.08+.042,right=left+1,p=(u,s)=>place(left+(right-left)*u,s);
      const top=[left,...[1,2,3,4,5].filter(k=>k>left+.05&&k<right-.05),right].map(k=>place(k,.05));
      const rim=[...top,p(1,size*.76),p(.93,size*.92),p(.78,size),p(.22,size),p(.07,size*.92),p(0,size*.76)];
      rim.forEach((a,k)=>out.push([white,p(.5,size*.5),a,rim[(k+1)%rim.length]]));
    }
  }else if(grin){
    band(between(upper,middle,.12),between(upper,middle,.93),0,6,white);
    // The lower row gives way round a fang, so the dark of the mouth draws its outline.
    const hi=between(middle,lower,.02),lo=between(middle,lower,.84),edge=between(upper,middle,.93);
    for(let i=0;i<6;i++)if(!sides.some(s=>Math.min(...s)===i))band(hi,lo,i,i+1,white);
    for(const [a,b] of sides){
      const p=(u,v)=>blend([hi(a),(1-u)*(1-v)],[hi(b),u*(1-v)],[lo(a),(1-u)*v],[lo(b),u*v]);
      const e=u=>blend([edge(a),1-u],[edge(b),u]);
      quad(white,p(0,.12),p(0,1),p(.46,1),p(.46,.86));
      out.push([white,p(.46,.86),p(.46,1),p(1,1)],[white,p(.46,.86),p(1,1),p(1,0)],[white,e(.12),p(.46,.62),e(.84)]);
    }
  }else{
    const hi=between(upper,middle,.1),lo=between(upper,middle,size),end=i=>blend([upper[i],.6],[middle[i],.4]);
    band(hi,lo,1,5,white);
    out.push([white,end(0),lo(1),hi(1)],[white,end(6),hi(5),lo(5)]);
    for(const [a,b] of sides){
      const r=t=>blend([lo(a),1-t],[lo(b),t]);
      out.push([white,r(.1),blend([middle[a],.45],[middle[b],.27],[lower[a],.18],[lower[b],.1]),r(.75)]);
    }
  }
  if(tongue&&!grin){
    const lo=between(middle,lower,.9),share=[0,.86,.52,.42,.52,.86],hi=i=>blend([middle[i],1-share[i]],[lower[i],share[i]]);
    band(hi,lo,1,5,pink);
  }
  return out;
}
const place=(w,list)=>Object.entries(w).reduce((p,[i,share])=>add(p,point(list,i),share),[0,0,0]);

// Triangles in the wide-open mouth, front side out. attach() gives them colours, bindTeeth() their final place.
function teethPart(mouth,options){
  const open=plus(mouth.positions,morph(mouth,'A').positions);
  const triangles=teeth(options).map(([color,...corners])=>{
    const [p,q,r]=corners.map(w=>place(w,open));
    return cross(sub(q,p),sub(r,p))[2]<0?[color,corners[0],corners[2],corners[1]]:[color,...corners];
  });
  return {corners:triangles.flatMap(t=>t.slice(1)),grin:!!options.grin,
    object:{name:'Teeth',smoothAngle:180,detail:true,
      triangles:triangles.map(([color,...c])=>[color,...c.map(w=>place(w,open).map((v,i)=>v*1000+(i===2?1.2:0)))])}};
}

function bindTeeth(mesh,mouth,{corners,grin}){
  const opening=list=>Math.max(0,list[3*12+1]-list[3*8+1]);
  const full=opening(plus(mouth.positions,morph(mouth,'A').positions));
  // The lower row of a closed grin folds up in the small round mouths, or it would be a white ball.
  const folded=corners.map(w=>blend(...Object.entries(w).map(([i,s])=>[lower.includes(+i)?middle[lower.indexOf(+i)]:+i,s])));
  const pose=(list,round)=>{
    // Behind closed lips, in front of the open mouth. Then clear the curved mouth between the corners too.
    const lift=.001*(-.8+2*Math.min(1,opening(list)/full*2.2)),side=lift>0?1:-1;
    const out=(round&&grin?folded:corners).flatMap(w=>add(place(w,list),[0,0,lift]));
    const sheet=[];
    for(let i=0;i<mouth.indices.length;i+=3)sheet.push([0,1,2].map(k=>point(list,mouth.indices[i+k])));
    const ids=new Map(),id=corners.map((_,i)=>{
      const k=[0,1].map(c=>Math.round(out[3*i+c]*1e6)).join();
      if(!ids.has(k))ids.set(k,ids.size);
      return ids.get(k);
    });
    for(let round=0;round<30;round++){
      const move=new Float64Array(ids.size);
      for(let i=0;i<id.length;i+=3)for(const s of samples){
        const [x,y,z]=[0,1,2].map(c=>s.reduce((sum,w,e)=>sum+w*out[3*(i+e)+c],0));
        let h=-1;
        for(const t of sheet){const w=inside(t,x,y);if(w)h=Math.max(h,w[0]*t[0][2]+w[1]*t[1][2]+w[2]*t[2][2])}
        const lack=side>0?h+Math.min(.0006,lift)-z:z-h+.0004;
        if(h<=0||lack<=1e-6)continue;
        const share=s[0]**2+s[1]**2+s[2]**2;
        s.forEach((w,e)=>{move[id[i+e]]=Math.max(move[id[i+e]],lack*w/share)});
      }
      if(!move.some(v=>v>0))break;
      id.forEach((v,i)=>{out[3*i+2]+=side*.5*move[v]});
    }
    return out;
  };
  mesh.positions=pose(mouth.positions,false);
  mesh.morphs=mouth.morphs.filter(v=>moves.test(v.name)).map(v=>({name:v.name,
    positions:plus(pose(plus(mouth.positions,v.positions),v.name==='U'||v.name==='O'),mesh.positions,-1)}));
}

module.exports={smile,drape,teethPart,bindTeeth,skin};
