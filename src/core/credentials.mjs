import fs from 'node:fs';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
// v0.2.8 had no way to distinguish its 180s default from an explicit value.
// Migrate that legacy value once; subsequent explicit 180s choices are retained.
const timeoutFor = s => !s.timeoutPolicy && (!s.timeoutSeconds || s.timeoutSeconds === 180) ? 600 : s.timeoutSeconds || 600;
export class ProviderVault {
  constructor(root, vault) {
    this.root = root; this.vault = vault; this.file = path.join(root, 'provider.json');
    fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  }
  raw() {
    try { return JSON.parse(fs.readFileSync(this.file, 'utf8')); }
    catch (e) {
      if (e.code === 'ENOENT') return { baseUrl: 'https://api.openai.com/v1', model: '', protocol: 'chat' };
      throw new Error('模型设置无法读取，请检查本机数据目录');
    }
  }
  write(s) {
    const temp = this.file + '.' + randomUUID() + '.tmp';
    fs.writeFileSync(temp, JSON.stringify(s, null, 2), { mode: 0o600 });
    fs.renameSync(temp, this.file);
  }
  revision(s = this.raw()) {
    return createHash('sha256').update(JSON.stringify([s.baseUrl,s.model,s.protocol || 'chat',s.reasoningEffort || '',timeoutFor(s),s.encryptedKey || ''])).digest('hex');
  }
  config() {
    const s = this.raw();
    return { baseUrl:s.baseUrl, model:s.model, protocol:s.protocol || 'chat', reasoningEffort:s.reasoningEffort || '', timeoutSeconds:timeoutFor(s), apiKey:s.encryptedKey ? this.vault.decrypt(s.encryptedKey) : '' };
  }
  public() {
    const s = this.raw();
    return { baseUrl:s.baseUrl, model:s.model, protocol:s.protocol || 'chat', reasoningEffort:s.reasoningEffort || '', timeoutSeconds:timeoutFor(s), keySet:!!s.encryptedKey, keyStorage:this.vault.description, connection:s.connection || { status:'untested' } };
  }
  save(input) {
    const s = this.raw(), previous = this.revision(s);
    let u;
    try { u = new URL(input.baseUrl === undefined ? s.baseUrl : String(input.baseUrl).trim()); }
    catch { throw new Error('请输入有效的 API URL'); }
    if (!['http:','https:'].includes(u.protocol) || u.username || u.password || u.search || u.hash) throw new Error('接口地址格式无效');
    if (u.protocol === 'http:' && !['localhost','127.0.0.1','[::1]'].includes(u.hostname)) throw new Error('远程接口需要 HTTPS');
    s.baseUrl = u.href.replace(/\/$/,'');
    s.model = String(input.model ?? s.model).trim().slice(0,200);
    s.protocol = input.protocol ?? s.protocol ?? 'chat';
    if (!['chat','responses'].includes(s.protocol)) throw new Error('不支持的协议');
    s.reasoningEffort = input.reasoningEffort ?? s.reasoningEffort ?? '';
    if (!['','low','medium','high','max'].includes(s.reasoningEffort)) throw new Error('不支持的推理档位');
    s.timeoutSeconds = Number(input.timeoutSeconds ?? timeoutFor(s));
    if (!Number.isInteger(s.timeoutSeconds) || s.timeoutSeconds < 30 || s.timeoutSeconds > 900) throw new Error('超时时间需为30到900秒的整数');
    s.timeoutPolicy = 2;
    if (input.clearKey) delete s.encryptedKey;
    if (input.apiKey !== undefined && typeof input.apiKey !== 'string') throw new Error('API Key 格式无效');
    if (input.apiKey?.trim()) s.encryptedKey = this.vault.encrypt(input.apiKey.trim());
    if (!input.clearKey && (!s.model || !s.encryptedKey)) throw new Error('需要模型名与 API Key');
    if (this.revision(s) !== previous) delete s.connection;
    this.write(s); return this.public();
  }
  recordConnection(result, revision) {
    const s = this.raw();
    if (revision !== this.revision(s)) return false;
    s.connection = { status:result.ok ? 'connected' : 'failed', checkedAt:new Date().toISOString(), message:result.message };
    this.write(s); return true;
  }
}
