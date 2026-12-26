'use strict';
// Anime eyes painted on the stock iris: rim, dark top, bright bottom, pupil and two glints.
// They stay on the stock eye, so blinking and gaze keep working.
const assert=require('node:assert/strict');
const {point}=require('./mesh.cjs');
const tones='color rim top mid low glow pupil'.split(' ');
const parse=s=>{
  assert(/^#[a-f0-9]{6}$/i.test(s),'eyes: expected #RRGGBB, got '+s);
  return [1,3,5].map(i=>parseInt(s.slice(i,i+2),16));
};
const hex=c=>'#'+c.map(v=>Math.round(Math.max(0,Math.min(255,v))).toString(16).padStart(2,'0')).join('');
const mix=(a,b,t)=>hex(parse(a).map((v,i)=>v+(parse(b)[i]-v)*t));

// All tones from one colour. Single ones may be given instead.
function ramp(options){
  for(const k in options)assert([...tones,'slit'].includes(k),`Unknown eye tone ${k}. Choose ${tones.join(', ')} or slit`);
  const {color='#559797',slit=false,...own}=options,c=parse(color).map(v=>v/255);
  const hi=Math.max(...c),lo=Math.min(...c),light=(hi+lo)/2;
  const at=(l,rich=1)=>{
    // Same hue at another lightness, by hand so that greys stay grey.
    const s=hi===lo?0:Math.min(1,(hi-lo)/(1-Math.abs(2*light-1))*rich),span=(1-Math.abs(2*l-1))*s;
    return hex(c.map(v=>255*(l+(hi===lo?0:(v-light)/(hi-lo)*span))));
  };
  const l=Math.max(.3,Math.min(.62,light));
  return {rim:at(l*.46),top:at(l*.74),mid:at(l),low:at(l+(1-l)*.42),glow:at(l+(1-l)*.76),pupil:at(l*.27),...own,slit};
}

// Painted polygons for one eye, in pixels of the stock sheet. The left iris is mirrored there.
function iris(c,side){
  const x0=side>0?113:42.5,flip=side>0?-1:1,out=[];
  const disc=(x,y,a,b,color,n=28)=>out.push({color,points:Array.from({length:n},(_,i)=>{
    const t=i/n*2*Math.PI;
    return [x0+flip*(x+a*Math.cos(t))*32.5,565+(y+b*Math.sin(t))*33];
  })});
  disc(0,0,1.06,1.06,c.rim);
  disc(0,.03,.87,.9,c.top);disc(0,.2,.85,.74,mix(c.top,c.mid,.5));disc(0,.3,.82,.64,c.mid);
  disc(0,.44,.7,.48,mix(c.mid,c.low,.6));disc(0,.54,.6,.36,c.low);disc(0,.68,.42,.19,c.glow);
  const [thin,tall]=c.slit?[.45,1.5]:[1,1]; // cat eyes
  disc(0,0,.37*thin,.46*tall,mix(c.pupil,c.mid,.35));disc(0,-.02,.29*thin,.38*tall,c.pupil);
  disc(.47,-.3,.3,.3,'#ffffff');disc(-.45,.42,.13,.12,'#ffffff');
  return out;
}

// The stock glint is a disc in front of the iris. The painted one takes its place.
function dropGlint(mesh){
  const key=i=>point(mesh.positions,i).map(v=>Math.round(v*1e5)).join(),up=new Map();
  const root=k=>{while(up.get(k)!==k)k=up.get(k);return k};
  const keys=mesh.indices.map(key);
  keys.forEach(k=>up.set(k,k));
  for(let i=0;i<keys.length;i+=3)for(const j of [1,2])up.set(root(keys[i]),root(keys[i+j]));
  const width=new Map();
  mesh.indices.forEach((v,i)=>{
    const r=root(keys[i]),x=mesh.positions[3*v],b=width.get(r)||[x,x];
    width.set(r,[Math.min(b[0],x),Math.max(b[1],x)]);
  });
  const keep=[1,-1].map(s=>[...width].filter(([,b])=>(b[0]+b[1])*s>0).sort((a,b)=>b[1][1]-b[1][0]-a[1][1]+a[1][0])[0][0]);
  mesh.indices=mesh.indices.filter((_,i)=>keep.includes(root(keys[i-i%3])));
}

module.exports=function eyes(cfg,meshes){
  if(!cfg.eyes)return cfg;
  const base={color:cfg.colors?.iris},{right,...left}=cfg.eyes===true?{}:cfg.eyes;
  const tone=o=>ramp(Object.fromEntries(Object.entries({...base,...o}).filter(([,v])=>v!==undefined)));
  dropGlint(meshes.find(m=>m.name==='Eye'));
  return {...cfg,paint:[...iris(tone(left),1),...iris(tone(right||left),-1),...cfg.paint||[]]};
};
