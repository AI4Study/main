// 导入应用导出的学习项目 ZIP：解压到临时目录后走文件夹导入的同一条路。
// 两种导出布局都认：讨论导出的 topic.json 在根目录；项目导出外面套一层项目文件夹。
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { unzipSync } from 'fflate';
import { importProject } from './project-import.mjs';

const MAX_TOTAL = 200e6, MAX_ENTRIES = 5000;
const exists = p => fs.stat(p).then(() => true, () => false);

export async function importProjectArchive(zipFile, root) {
  const stat = await fs.stat(zipFile);
  if (stat.size > MAX_TOTAL) throw new Error('ZIP 超过200MB，请先移除大型材料或视频');
  const buf = await fs.readFile(zipFile);
  let total = 0, count = 0;
  // 解压前先按目录里登记的原始大小卡总量，防超大压缩包；路径不安全的条目直接拒绝。
  const files = unzipSync(new Uint8Array(buf), { filter: file => {
    if (file.name.endsWith('/')) return false;
    if (file.name.includes('\\') || file.name.startsWith('/') || /^[A-Za-z]:/.test(file.name) || file.name.split('/').some(part => part === '..' || part === '.' || part === '')) throw new Error('ZIP 里有不安全的路径，已拒绝导入');
    if (++count > MAX_ENTRIES) throw new Error('ZIP 内文件过多，已拒绝导入');
    total += file.originalSize;
    if (total > MAX_TOTAL) throw new Error('解压后超过200MB，请先移除大型材料或视频');
    return true;
  } });
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'yiwen-import-'));
  try {
    for (const [name, data] of Object.entries(files)) {
      const target = path.join(temp, name);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, data);
    }
    let source = temp;
    if (!(await exists(path.join(source, 'topic.json')))) {
      const found = [];
      for (const entry of await fs.readdir(temp, { withFileTypes: true })) {
        if (entry.isDirectory() && await exists(path.join(temp, entry.name, 'topic.json'))) found.push(entry.name);
      }
      if (found.length !== 1) throw new Error('ZIP 里找不到 topic.json，请选择一问生枝导出的学习项目 ZIP');
      source = path.join(temp, found[0]);
    }
    return await importProject(source, root);
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
}
