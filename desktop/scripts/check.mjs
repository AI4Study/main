import {readdir} from 'node:fs/promises';import {spawnSync} from 'node:child_process';
async function walk(dir){for(const f of await readdir(dir,{withFileTypes:true})){const p=dir+'/'+f.name;if(f.isDirectory()){if(f.name!=='vendor')await walk(p);}else if(/\.(mjs|cjs|js)$/.test(p)){const r=spawnSync(process.execPath,['--check',p],{stdio:'inherit'});if(r.status)process.exit(r.status);}}}
for(const dir of ['src','electron','scripts','tests'])await walk(dir);process.stdout.write('Syntax checks passed\n');
