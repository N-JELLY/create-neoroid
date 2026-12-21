'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {dependency}=require('../scripts/vrm.cjs');
const {PNG}=require(dependency('pngjs'));

// Opt in because this uses Chrome, WebGL2 and the optimizer's npm cache.
test('the open mouth stays dark after actual atlas packing and KTX2 compression',
  {skip:process.env.NEOROID_TEST_OPTIMIZER!=='1'},t=>{
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'neoroid-test-'));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    const run=(name,...args)=>execFileSync(process.execPath,
      [path.join(__dirname,'../scripts',name+'.cjs'),...args],{cwd:dir,stdio:'inherit'});
    for(const n of [1,2]){
      const config={parts:{Mouth:'Mouth.'+n},regions:{Mouth:'#bc1843'},
        attachments:[{name:'Pin',triangles:[['#449922',[0,1050,176],[20,1050,176],[0,1070,176]]]}]};
      fs.writeFileSync(path.join(dir,n+'.json'),JSON.stringify(config));
      run('build',n+'.json',n+'.vrm');
      run('check',n+'.vrm',n+'.png','optimizer','512');
      const {width,height,data}=PNG.sync.read(fs.readFileSync(path.join(dir,n+'.png')));
      const size=width/4;
      assert.equal(height,6*size);
      // Centre of the enlarged 'aa' cell in the fifth row.
      for(let x=-3;x<=3;x++){
        const i=4*(4.5*size*width+2.5*size+x);
        const [r,g,b]=data.subarray(i,i+3);
        assert.ok(r>80&&g<80&&b<110,'Lost mouth pigment: '+[r,g,b]);
      }
    }
  });
