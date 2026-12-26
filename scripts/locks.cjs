'use strict';
// Finds the locks of a stock hair part, so that a colour border can run from the whorl down between two of them.
// A straight cut through a lock looks like paint. Hair is dyed lock by lock.
const {faces,inside,nearest,clamp,mix,len,sub}=require('./mesh.cjs');
const axis=-34,middle=950,step=2,half=150,columns=2*half/step+1;
const least=9; // mm, how deep a gap must be to part two locks
const place=i=>i*step-half;

// Which places are covered, looking from the front (side 1) or from the back (side -1).
function silhouette(triangles){
  const ys=triangles.flatMap(t=>t.map(p=>p[1])),low=Math.floor(Math.min(...ys)/step)*step,rows=Math.ceil((Math.max(...ys)-low)/step)+1;
  const full=new Uint8Array(columns*rows);
  for(const t of triangles){
    const xs=t.map(p=>p[0]),y=t.map(p=>p[1]);
    for(let i=Math.max(0,Math.ceil((Math.min(...xs)+half)/step));i<=Math.min(columns-1,(Math.max(...xs)+half)/step);i++)
      for(let j=Math.max(0,Math.ceil((Math.min(...y)-low)/step));j<=(Math.max(...y)-low)/step;j++)
        if(inside(t,place(i)+.013,low+j*step+.017,.01))full[j*columns+i]=1;
  }
  return {low,rows,at:(i,j)=>i>=0&&i<columns&&j>=0&&j<rows&&full[j*columns+i]===1};
}

// Gaps between locks along the lower edge, from the right to the left of the character: place, height and way down.
// tips = the lowest points between the gaps, where a lock ends.
function gaps(mesh,side,tips=false){
  const triangles=faces(mesh).filter(t=>t.reduce((s,p)=>s+p[2]-axis,0)*side>0),{low,rows,at}=silhouette(triangles);
  const edge=Array.from({length:columns},(_,i)=>{for(let j=0;j<rows;j++)if(at(i,j))return j;return null});
  const found=[];
  let top=null,down=Infinity,ready=false;
  const close=()=>{if(top!==null&&ready)found.push(top);top=null;ready=false};
  // A gap is a rise of the edge with a real fall on both sides.
  edge.forEach((h,i)=>{
    if(h===null)return;
    if(top===null){
      if(h-down>=least/step)top={i,j:h,from:down};else down=Math.min(down,h);
    }else if(h>top.j)top={i,j:h,from:top.from};
    else if(top.j-h>=least/step){ready=true;close();down=h}
  });
  const surface=(x,y)=>{const s=nearest(triangles,[x,y,500*side],[0,0,-side]);return s===null?axis+150*side:(500-s)*side};
  if(tips)return [-1,...found.map(g=>g.i),columns].slice(0,-1).map((start,n)=>{
    const end=found[n]?.i??columns,heights=edge.slice(start+1,end).filter(h=>h!==null),j=Math.min(...heights);
    const all=edge.flatMap((h,i)=>i>start&&i<end&&h===j?[i]:[]),x=place(all[all.length>>1]),y=low+j*step;
    return {x,y,z:surface(x,y+5),deep:0,lean:0,way:()=>x};
  }).filter(t=>Number.isFinite(t.y));
  return found.map(({i,j,from})=>{
    const last=edge.findIndex((h,k)=>k>i&&h!==edge[i]),centre=Math.round((i+Math.max(i,last-1))/2);
    let c=centre;
    const path=new Map([[j,place(centre)]]);
    for(let k=j-1;k>=0;k--){
      // Stay in the free room between the two locks, also when they lean.
      if(at(c,k))c=[1,-1,2,-2,3,-3,4,-4,5,-5,6,-6].map(d=>c+d).find(v=>!at(v,k))??c;
      let l=c,r=c;
      while(l>=0&&!at(l,k))l--;
      while(r<columns&&!at(r,k))r++;
      if(!at(c,k)&&l>=0&&r<columns&&r-l<40)c=Math.round((l+r)/2);
      path.set(k,place(c));
    }
    const x=place(centre),y=low+j*step;
    const reach=Math.min(j,9),lean=reach?(path.get(j-reach)-x)/(reach*step):0;
    return {x,y,z:surface(x,y+5),deep:(j-from)*step,lean,way:v=>path.get(clamp(Math.round((v-low)/step),0,j))??x};
  });
}

// The border through one gap: x at a point of the head. It leaves the whorl and bends into the gap.
function seam(gap,side){
  const turn=p=>Math.atan2((p[2]-axis)*side,p[1]-middle),end=turn([gap.x,gap.y,gap.z]);
  const pull=clamp(gap.lean*180*end,gap.x-45,gap.x+45);
  return p=>{
    if(p[1]<=gap.y)return gap.way(p[1]);
    const t=clamp(turn(p)/end);
    return (2*gap.x-pull)*t+(pull-gap.x)*t*t;
  };
}
const front=meshes=>meshes.find(m=>m.name.startsWith('HairFront')),back=meshes=>meshes.find(m=>m.name.startsWith('HairBack'));

// Border between left and right hair. It ends in the gap or at the tip nearest to near = [x in front, x behind].
function parting(meshes,near=[0,0]){
  const [f,b]=[[front(meshes),1,near[0]],[back(meshes),-1,near[1]]].map(([mesh,side,x])=>{
    if(!mesh)return ()=>0;
    const far=g=>Math.abs(g.x-x)+(g.deep?-.4*Math.min(g.deep,40):25); // a clean gap may lie a little farther away than a tip
    return seam([...gaps(mesh,side),...gaps(mesh,side,true)].sort((a,c)=>far(a)-far(c))[0],side);
  });
  return p=>p[2]>=axis?f(p):b(p);
}

// One whole lock from the whorl to its tip, the one that ends nearest to x.
function lock(meshes,x,side){
  const mesh=side>0?front(meshes):back(meshes);
  if(!mesh)return null;
  const list=gaps(mesh,side),right=list.filter(g=>g.x<=x).at(-1),left=list.find(g=>g.x>x);
  const [r,l]=[right,left].map(g=>g&&seam(g,side));
  return p=>Math.min((p[2]-axis)*side,r?p[0]-r(p):Infinity,l?l(p)-p[0]:Infinity);
}

// Border of dyed ends: one point of the upper colour for each lock of the lower edge, the dye climbs up in the gaps.
// Wide locks get more points, about count round the whole head. Returns 0 (point) to 1 (gap) and the number of the point.
const around=p=>Math.atan2(p[0],p[2]-axis)/2/Math.PI; // -.5 to .5, 0 = front
function zigzag(mesh,count){
  const n=240,low=Array(n).fill(null),marks=[];
  for(const t of faces(mesh))for(let k=0;k<3;k++){
    const [a,b]=[t[k],t[(k+1)%3]],parts=Math.ceil(len(sub(a,b))/2)||1;
    for(let i=0;i<=parts;i++){
      const p=mix(a,b,i/parts),bin=Math.min(n-1,Math.floor((around(p)+.5)*n));
      if(low[bin]===null||p[1]<low[bin])low[bin]=p[1];
    }
  }
  const first=low.indexOf(null)+1; // start behind an open place, if there is one
  let way=0,lo,hi,loAt,hiAt;
  const end=()=>{if(way<0)marks.push([loAt,0]);way=0;lo=hi=undefined};
  for(let i=0;i<n;i++){
    const at=(first+i)%n,y=low[at];
    if(y===null){end();continue}
    if(lo===undefined||y<lo){lo=y;loAt=at}
    if(hi===undefined||y>hi){hi=y;hiAt=at}
    if(way>=0&&hi-y>12){if(way>0)marks.push([hiAt,1]);way=-1;lo=y;loAt=at}
    else if(way<=0&&y-lo>12){if(way<0)marks.push([loAt,0]);way=1;hi=y;hiAt=at}
  }
  end();
  if(!marks.length)marks.push([0,1]);
  marks.sort((a,b)=>a[0]-b[0]);
  const steps=[];
  marks.forEach(([at,kind],i)=>{
    const next=marks[(i+1)%marks.length];
    if(marks.length>1&&next[0]===at)return;
    const span=(next[0]-at+n)%n||n,odd=kind===next[1]?0:1;
    const parts=Math.max(2-odd,2*Math.round((span*2*count/n-odd)/2)+odd);
    for(let k=0;k<parts;k++)steps.push([(at+span*k/parts)/n%1,(kind+k)%2]);
  });
  steps.sort((a,b)=>a[0]-b[0]);
  return p=>{
    const a=around(p)+.5,found=steps.findIndex(s=>s[0]>a),i=found<0?steps.length:found;
    const last=steps.at(i-1),next=steps[i%steps.length],span=(next[0]-last[0]+1)%1||1,t=((a-last[0]+1)%1)/span;
    const point=last[1]?i%steps.length:(i-1+steps.length)%steps.length;
    return [last[1]+(next[1]-last[1])*t,point>>1];
  };
}
module.exports={gaps,parting,lock,zigzag};
