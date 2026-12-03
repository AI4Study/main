import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';

const retryable = new Set(['EPERM','EBUSY','EACCES']);
const waitCell = new Int32Array(new SharedArrayBuffer(4));

export function writeJsonAtomic(file,value,{compact=false}={}) {
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const temporary = file+'.'+randomUUID()+'.tmp';
  fs.writeFileSync(temporary,JSON.stringify(value,null,compact?0:2)+'\n',{mode:0o600});
  try {
    for (let attempt=0;;attempt++) {
      try { fs.renameSync(temporary,file);return; }
      catch(error) {
        if (process.platform!=='win32' || !retryable.has(error.code) || attempt>=4) throw error;
        Atomics.wait(waitCell,0,0,5 * 2 ** attempt);
      }
    }
  } finally {
    if (fs.existsSync(temporary)) {
      try {fs.unlinkSync(temporary);} catch { /* Preserve the original write error. */ }
    }
  }
}
