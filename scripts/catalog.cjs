'use strict';
// Orthographic part index, computed locally from the same bind-pose geometry.
const {model}=require('./build.cjs');
const {dependency,save}=require('./vrm.cjs');
const fs=require('node:fs'),path=require('node:path');
const list=model.meshes.filter(m=>!m.name.endsWith('.Sym')&&m.name!=='HairBase').sort((a,b)=>a.name.localeCompare(b.name,'en',{numeric:true}));
const pw=require(dependency('playwright-core'));
(async()=>{
  const executablePath=[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p=>p&&fs.existsSync(p));
  const browser=await pw.chromium.launch({executablePath,headless:true});
  try{
    const page=await browser.newPage();
    const data=await page.evaluate(list=>{
      const cvs=document.createElement('canvas'),ctx=cvs.getContext('2d');
      cvs.width=1440;cvs.height=8*158;
      ctx.fillStyle='#edf1f4';ctx.fillRect(0,0,cvs.width,cvs.height);
      list.forEach(({positions,indices,normals,name},i)=>{
        const x=i%6*240,y=Math.floor(i/6)*158;
        ctx.fillStyle='white';ctx.fillRect(x+2,y+2,236,154);
        ctx.fillStyle='#1b3547';ctx.font='bold 15px sans-serif';ctx.fillText(name,x+10,y+148);
        for(const [side,a] of [name.startsWith('HairBack')?Math.PI:0,1.25].entries()){
          const map=([u,v,w])=>[u*Math.cos(a)-w*Math.sin(a),v,u*Math.sin(a)+w*Math.cos(a)];
          const points=Array.from({length:positions.length/3},(_,j)=>map(positions.slice(3*j,3*j+3)));
          const lo=[0,1].map(k=>Math.min(...points.map(p=>p[k]))),hi=[0,1].map(k=>Math.max(...points.map(p=>p[k])));
          const scale=108/Math.max(hi[0]-lo[0],hi[1]-lo[1]);
          const tris=Array.from({length:indices.length/3},(_,j)=>indices.slice(3*j,3*j+3).map(k=>points[k]));
          const depth=t=>t[0][2]+t[1][2]+t[2][2];
          for(const tri of tris.sort((a,b)=>depth(a)-depth(b))){
            const [p,q,r]=tri,u=q.map((v,k)=>v-p[k]),v=r.map((w,k)=>w-p[k]);
            const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
            const b=Math.abs(n[2]*.55+n[1]*.7-n[0]*.4)/(Math.hypot(...n)||1);
            ctx.fillStyle=ctx.strokeStyle='hsl(207,23%,'+(35+42*b)+'%)';ctx.lineWidth=.6;
            ctx.beginPath();
            for(const [h,w] of tri)ctx.lineTo(x+61+118*side+(h-(lo[0]+hi[0])/2)*scale,y+65-(w-(lo[1]+hi[1])/2)*scale);
            ctx.closePath();ctx.fill();ctx.stroke();
          }
        }
      });
      return cvs.toDataURL().split(',')[1];
    },list);
    save(process.argv[2]||path.join(__dirname,'../assets/catalog.png'),Buffer.from(data,'base64'));
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
