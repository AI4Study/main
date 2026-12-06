import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';

export function macArtifactName(pkg,arch,extension) {
  const template=pkg.build?.mac?.artifactName||'Yiwen-Shengzhi-${version}-mac-${arch}.${ext}';
  return template.replaceAll('${version}',pkg.version).replaceAll('${arch}',arch).replaceAll('${ext}',extension);
}

// Only callers' verified application bundles enter this transaction; user data is never a target.
export async function replaceBundle({staged,destination,oldApps,trash,verify}) {
  await verify(staged);
  await fs.mkdir(trash,{recursive:true});
  const moved=[];let installed=false;
  try {
    for(const original of [...new Set(oldApps)]){
      const backup=path.join(trash,path.basename(original,'.app')+'-'+Date.now()+'-'+randomUUID().slice(0,6)+'.app');
      await fs.rename(original,backup);moved.push({original,backup});
    }
    await fs.rename(staged,destination);installed=true;
    await verify(destination);
    return moved;
  } catch(error) {
    // Keep the failed new bundle in the staging area while restoring every prior app.
    if(installed)await fs.rename(destination,staged);
    for(const {original,backup} of moved.reverse())await fs.rename(backup,original);
    throw error;
  }
}
