'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const {dependency}=require('./vrm.cjs');
const [design,out]=process.argv.slice(2);
const deps=process.env.NEOROID_DEPS || path.join(process.env.LOCALAPPDATA||os.homedir(),'create-neoroid','v1');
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
function run(script,...args){
  execFileSync(process.execPath,[path.join(__dirname,script+'.cjs'),...args],{stdio:'inherit',windowsHide:true});
}
const local=name=>path.join(__dirname,'../assets',name);
if(Object.keys(require('./assets.json')).some(name=>!fs.existsSync(local(name)))){
  execFileSync(process.platform==='win32'?'powershell.exe':'pwsh',
    ['-NoProfile','-NonInteractive','-File',path.join(__dirname,'restore.ps1')],{stdio:'inherit',windowsHide:true});
}
if(!fs.existsSync(local('catalog.png')))run('catalog');
if(design==='--setup')process.exit(0);
if(!design || !out || !/\.vrm$/i.test(out))throw Error('create.cjs design.json output.vrm');
const preview=out.slice(0,-4)+'.png';
if(fs.existsSync(out)||fs.existsSync(preview))throw Error('Choose a new output filename');
run('build',design,out);
run('check',out,preview);
console.log('Preview',preview);
