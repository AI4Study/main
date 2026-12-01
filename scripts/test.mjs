import {readdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

// Pass explicit filenames so cmd.exe and POSIX shells run the same tests.
const root=fileURLToPath(new URL('../',import.meta.url));
const files=readdirSync(new URL('../tests/',import.meta.url))
  .filter(name=>name.endsWith('.test.mjs')).sort().map(name=>'tests/'+name);
if(!files.length)throw new Error('No test files found');
const result=spawnSync(process.execPath,['--test',...files],{cwd:root,stdio:'inherit'});
if(result.error)throw result.error;
process.exit(result.status??1);
