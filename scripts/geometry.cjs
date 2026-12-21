'use strict';
const assert=require('node:assert/strict');

// Keep the portion of a convex polygon on the positive side of a plane.
function clip(points,side){
  const out=[];
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length],u=side(a),v=side(b);
    if(u>=0)out.push(a);
    if((u<0)!==(v<0))out.push(a.map((x,k)=>x+(b[k]-x)*u/(u-v)));
  }
  return out;
}

function checkAccessories(meshes,objects=[]){
  const body=meshes.find(m=>/^Body\d/.test(m.name));
  const arm=meshes.find(m=>m.name.startsWith('Arm.'));
  const hem=1000*Math.min(...body.positions.filter((_,i)=>i%3===1));
  const coords=k=>arm.positions.filter((_,i)=>i%3===k).map(n=>1000*n);
  const x=coords(0).map(Math.abs),y=coords(1),z=coords(2);
  const bounds=[x,y,z].map(a=>[Math.min(...a)-25,Math.max(...a)+25]);
  for(const {name,bone='head',triangles} of objects){
    const hand=bone==='leftHand'||bone==='rightHand';
    assert(hand||['head','neck','hips','spine','chest','upperChest'].includes(bone),
      name+': use head, torso or floating hand bones only. Do not add limbs.');
    for(const [,a,b,c] of triangles){
      const tri=[a,b,c];
      if(hand){
        const sign=bone==='leftHand'?1:-1;
        assert(tri.every(p=>p.every((n,i)=>{
          const v=i===0?n*sign:n;
          return v>=bounds[i][0]&&v<=bounds[i][1];
        })),name+': keep the accessory on the selected floating hand.');
        continue;
      }
      // Bind space, mm. Keep the front of the hem clear, allowing a tail behind it.
      assert(!clip(clip(tri,p=>hem-1-p[1]),p=>p[2]+100).length,
        name+': no legs or feet below the body. Keep tails behind the hem.');
      // Inspect faces as well as vertices so a single long triangle cannot
      // bridge the empty space between the torso and the floating sleeves.
      const top=bone==='head'?770:790;
      if(tri.every(p=>p[1]>top)||tri.every(p=>p[1]<660))continue;
      let band=clip(clip(tri,p=>p[1]-660),p=>top-p[1]);
      band=clip(clip(band,p=>p[2]+75),p=>75-p[2]);
      for(const sign of [-1,1]){
        assert(!clip(clip(band,p=>sign*p[0]-125),p=>170-sign*p[0]).length,
          name+': leave the gap between torso and floating hands open.');
      }
    }
  }
}

module.exports={checkAccessories};
