import {existsSync,readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import os from 'node:os';

const require=createRequire(import.meta.url);
const pkg=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'));
const [major,minor]=process.versions.node.split('.').map(Number);
let failed=false;
function report(ok,label,detail){
  console.log(`${ok?'OK':'FAIL'} ${label}: ${detail}`);
  if(!ok)failed=true;
}
console.log(`一问生枝 ${pkg.version} - environment check`);
console.log(`OS: ${process.platform} ${os.release()} / ${process.arch}`);
report(major>22||(major===22&&minor>=13),'Node.js',process.versions.node+' (requires >=22.13; team uses 24)');
for(const name of ['electron','@xmldom/xmldom','pdfjs-dist','@napi-rs/canvas','fflate','cfb','word-extractor']){
  try{
    const info=require(name+'/package.json');
    report(true,name,info.version);
    if(name==='electron')report(existsSync(require('electron')),'Electron runtime','binary installed');
  }catch{
    report(false,name,'not ready; run npm ci (Windows: npm.cmd ci)');
  }
}
for(const file of ['assets/icon.png','assets/icon.ico','assets/icon.icns'])
  report(existsSync(new URL('../'+file,import.meta.url)),file,'required app icon');
console.log('This check does not read API keys or learning records, or test model connectivity.');
process.exitCode=failed?1:0;
