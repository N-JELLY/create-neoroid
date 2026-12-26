'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const {dependency,main}=require('./vrm.cjs');
const [design,out]=process.argv.slice(2);
const deps=process.env.NEOROID_DEPS || path.join(process.env.LOCALAPPDATA||os.homedir(),'create-neoroid','v1');
function run(script,...args){
  execFileSync(process.execPath,[path.join(__dirname,script+'.cjs'),...args],{stdio:'inherit',windowsHide:true});
}
main(()=>{
  try {
    for(const key of Object.keys(require('./package.json').dependencies)) dependency(key);
  } catch {
    fs.mkdirSync(deps,{recursive:true});
    fs.copyFileSync(path.join(__dirname,'package.json'),path.join(deps,'package.json'));
    fs.copyFileSync(path.join(__dirname,'package-lock.json'),path.join(deps,'package-lock.json'));
    const args=['install','--prefer-offline','--no-audit','--no-fund'];
    const win=process.platform==='win32';
    execFileSync(win?'cmd.exe':'npm',win?['/d','/c','npm.cmd',...args]:args,{cwd:deps,stdio:'inherit',windowsHide:true});
  }
  const local=name=>path.join(__dirname,'../assets',name);
  if(Object.keys(require('./assets.json')).some(name=>!fs.existsSync(local(name)))){
    execFileSync(process.platform==='win32'?'powershell.exe':'pwsh',
      ['-NoProfile','-NonInteractive','-File',path.join(__dirname,'restore.ps1')],{stdio:'inherit',windowsHide:true});
  }
  if(!fs.existsSync(local('catalog.png')))run('catalog');
  if(design==='--setup')return console.log('Ready');
  if(!design || !out || !/\.vrm$/i.test(out))throw Error('create.cjs design.json output.vrm');
  const preview=out.slice(0,-4)+'.png';
  for(const file of [out,preview])if(fs.existsSync(file))throw Error(file+' exists. Choose a new file name');
  run('build',design,out);
  run('check',out,preview);
  console.log('Preview',preview);
  // The file is there either way. The lines below say what still looks wrong in it.
  try {run('faults',design)}
  catch {console.log('Correct the FAULT lines in the design and build again under a new name.')}
});
