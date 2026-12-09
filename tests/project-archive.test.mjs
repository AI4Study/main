import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { zipFiles } from '../src/engine/zip.mjs';
import { importProjectArchive } from '../src/core/project-archive.mjs';

const topic = slug => Buffer.from(JSON.stringify({ schema: 2, slug, title: '导入测试', order: 'concrete' }));
const qa = Buffer.from(JSON.stringify({ id: 'q1', q: '问', blocks: [{ t: 'text', md: '答' }], sources: [{ scope: 'orig' }] }));

test('project archive import accepts both exported zip layouts and remaps sources', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'yiwen-archive-test-'));
  try {
    const root = path.join(dir, 'learning-data');
    await fs.mkdir(root, { recursive: true });
    // 讨论导出：topic.json 在 zip 根目录
    const flat = path.join(dir, 'flat.zip');
    await fs.writeFile(flat, zipFiles([
      { name: 'topic.json', data: topic('orig') },
      { name: 'index.html', data: Buffer.from('<html>离线阅读页</html>') },
      { name: 'data/qa/q1.json', data: qa },
    ]));
    const a = await importProjectArchive(flat, root);
    assert.equal(a.title, '导入测试');
    const qaA = JSON.parse(await fs.readFile(path.join(root, a.slug, 'data', 'qa', 'q1.json'), 'utf8'));
    assert.equal(qaA.sources[0].scope, a.slug);
    // index.html 不进学习数据
    assert.equal(await fs.stat(path.join(root, a.slug, 'index.html')).then(() => true, () => false), false);
    // 项目导出：外面套一层项目文件夹
    const nested = path.join(dir, 'nested.zip');
    await fs.writeFile(nested, zipFiles([
      { name: 'orig/topic.json', data: topic('orig') },
      { name: 'orig/data/qa/q1.json', data: qa },
      { name: 'orig/迁移说明.txt', data: Buffer.from('说明') },
    ]));
    const b = await importProjectArchive(nested, root);
    assert.notEqual(b.slug, a.slug);
    assert.ok(await fs.stat(path.join(root, b.slug, 'data', 'qa', 'q1.json')));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('project archive import rejects unsafe paths and archives without topic.json', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'yiwen-archive-test-'));
  try {
    const root = path.join(dir, 'learning-data');
    await fs.mkdir(root, { recursive: true });
    const evil = path.join(dir, 'evil.zip');
    await fs.writeFile(evil, zipFiles([
      { name: 'topic.json', data: topic('orig') },
      { name: '../escape.txt', data: Buffer.from('x') },
    ]));
    await assert.rejects(() => importProjectArchive(evil, root), /不安全的路径/);
    assert.equal(await fs.stat(path.join(dir, 'escape.txt')).then(() => true, () => false), false);
    const empty = path.join(dir, 'empty.zip');
    await fs.writeFile(empty, zipFiles([{ name: 'readme.txt', data: Buffer.from('x') }]));
    await assert.rejects(() => importProjectArchive(empty, root), /topic\.json/);
    assert.deepEqual(await fs.readdir(root), []);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
