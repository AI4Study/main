import {readdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

// Pass explicit filenames so cmd.exe and POSIX shells run the same tests.
const root=fileURLToPath(new URL('../',import.meta.url));
const files=readdirSync(new URL('../tests/',import.meta.url))
  .filter(name=>name.endsWith('.test.mjs')).sort().map(name=>'tests/'+name);
if(!files.length)throw new Error('No test files found');
// The Windows Node 24 child-process reporter can lose test events during parallel file runs.
const isolation=process.platform==='win32'?['--experimental-test-isolation=none']:[];
const result=spawnSync(process.execPath,['--test',...isolation,...files],{cwd:root,stdio:'inherit'});
if(result.error)throw result.error;
process.exit(result.status??1);
