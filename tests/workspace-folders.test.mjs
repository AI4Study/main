import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {WorkspaceFolders} from '../src/core/workspace-folders.mjs';
import {FileStore} from '../src/core/files.mjs';
import {MAX_UPLOAD} from '../src/core/file-parser.mjs';
async function fixture(t){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-folder-test-')),data=path.join(root,'data'),source=path.join(root,'电路资料');await fs.mkdir(source);const files=new FileStore(data),folders=new WorkspaceFolders(data,files);
 t.after(async()=>{const runs=[...folders.runs];folders.close();await Promise.allSettled(runs.map(r=>r.done));await fs.rm(root,{recursive:true,force:true});});return {root,data,source,files,folders};
}
test('folder projects persist native connections, browse lazily, import selected snapshots without changing originals',async t=>{
 const {data,source,files,folders}=await fixture(t);await fs.mkdir(path.join(source,'讲义'));await fs.writeFile(path.join(source,'讲义','第一章.md'),'# RC 电路\nτ=RC');await fs.writeFile(path.join(source,'未选.txt'),'UNSELECTED-MARKER');
 const {workspace:w}=await folders.connect('',source);assert.equal(w.title,'电路资料');assert.equal((await folders.list(w.id)).entries[0].name,'讲义');assert.equal((await new WorkspaceFolders(data,files).connection(w.id)).path,await fs.realpath(source));
 const entries=(await folders.list(w.id,'讲义')).entries;assert.equal(entries[0].path,'讲义/第一章.md');const result=await folders.import(w.id,[entries[0].path]);assert.equal(result.results.length,1);assert.ok(!result.results[0].error);await Promise.all([...folders.runs].map(r=>r.done));
 let records=files.list(w.id);assert.equal(records.length,1);assert.equal(records[0].autoSelect,false);assert.equal(records[0].relativePath,'讲义/第一章.md');assert.match(records[0].parsed.units[0].text,/RC/);assert.equal(await fs.readFile(path.join(source,'讲义','第一章.md'),'utf8'),'# RC 电路\nτ=RC');
 const duplicate=await folders.import(w.id,['讲义/第一章.md']);assert.equal(duplicate.results[0].reused,true);assert.equal(files.list(w.id).length,1);
 await fs.writeFile(path.join(source,'讲义','第一章.md'),'修改后的讲义');await folders.import(w.id,['讲义/第一章.md']);await Promise.all([...folders.runs].map(r=>r.done));records=files.list(w.id);assert.equal(records.length,2);assert.ok(records.some(r=>r.parsed.units.some(u=>u.text.includes('τ=RC'))),'old sent snapshots retained');
 await folders.disconnect(w.id);assert.equal((await folders.list(w.id)).folder,null);assert.equal(files.list(w.id).length,2);assert.equal(await fs.readFile(path.join(source,'未选.txt'),'utf8'),'UNSELECTED-MARKER');
});
test('directory browsing excludes hidden files, dependencies and symlinks; traversal cannot import unrelated files',async t=>{
 const {root,source,folders}=await fixture(t);await fs.writeFile(path.join(root,'outside.txt'),'DO-NOT-IMPORT');await fs.writeFile(path.join(source,'.env'),'SECRET');await fs.mkdir(path.join(source,'node_modules'));await fs.writeFile(path.join(source,'program.exe'),'opaque');await fs.writeFile(path.join(source,'plain.txt'),'allowed');
 try{await fs.symlink(root,path.join(source,'external'),'junction');}catch(error){if(process.platform!=='win32'||error.code!=='EPERM')throw error;}
 const {workspace:w}=await folders.connect('',source),list=await folders.list(w.id);assert.ok(!list.entries.some(e=>['.env','node_modules','external'].includes(e.name)));assert.equal(list.entries.find(e=>e.name==='program.exe').supported,false);
 for(const value of ['../outside.txt','/outside.txt','external/outside.txt','.env','node_modules/anything.txt','C:\\outside.txt']){const r=await folders.import(w.id,[value]);assert.ok(r.results[0].error,value);}
 assert.ok((await folders.import(w.id,['program.exe'])).results[0].error);await assert.rejects(folders.import(w.id,Array(51).fill('plain.txt')),/1–50/);
 const large=await fs.open(path.join(source,'large.txt'),'w');await large.truncate(MAX_UPLOAD+1);await large.close();assert.match((await folders.import(w.id,['large.txt'])).results[0].error,/25MB/);
});
test('missing or archived project folders fail clearly and damaged connection metadata is preserved',async t=>{
 const {source,folders}=await fixture(t),{workspace:w}=await folders.connect('',source);folders.workspaces.update(w.id,{archived:true});await assert.rejects(folders.connect(w.id,source),/归档/);await assert.rejects(folders.import(w.id,['a.txt']),/归档/);folders.workspaces.update(w.id,{archived:false});
 await fs.rename(source,source+'-moved');await assert.rejects(folders.list(w.id),/移动|无法访问/);await fs.writeFile(folders.file,'{"schema":9}');await assert.rejects(folders.read(),/无法读取/);assert.match(await fs.readFile(folders.file,'utf8'),/9/);
});
test('concurrent folder connections and imports retain both projects and reuse one unchanged snapshot',async t=>{
 const {root,source,folders,files}=await fixture(t),other=path.join(root,'other');await fs.mkdir(other);await fs.writeFile(path.join(source,'plain.txt'),'unchanged');
 const [a,b]=await Promise.all([folders.connect('',source),folders.connect('',other)]);assert.equal(Object.keys(await folders.read()).length,2);assert.notEqual(a.workspace.id,b.workspace.id);
 const results=await Promise.all([folders.import(a.workspace.id,['plain.txt']),folders.import(a.workspace.id,['plain.txt'])]);assert.equal(files.list(a.workspace.id).length,1);assert.equal(results[1].results[0].reused,true);
});
