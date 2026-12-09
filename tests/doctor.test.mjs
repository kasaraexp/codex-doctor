import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  generateFixSsdPlan,
  generateResponsesConfig,
  inspectCodexConfig,
  inspectCodexLogs,
  inspectEnvProxy,
  inspectVsCodeProxy,
  stripJsonc,
} from '../src/doctor.mjs';

test('stripJsonc removes comments and trailing commas cleanly', () => {
  const raw = `{
    // proxy comment
    "http.proxy": "socks5h://127.0.0.1:10808", /* inline */
    "editor.fontSize": 14,
  }`;
  const parsed = JSON.parse(stripJsonc(raw));
  assert.equal(parsed['http.proxy'], 'socks5h://127.0.0.1:10808');
  assert.equal(parsed['editor.fontSize'], 14);
});

test('inspectVsCodeProxy flags socks5h:// undici TLS bug', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codex-doc-'));
  const settings = path.join(dir, 'settings.json');
  fs.writeFileSync(settings, '{"http.proxy": "socks5h://127.0.0.1:10808"}', 'utf8');
  const res = inspectVsCodeProxy(settings);
  assert.equal(res.status, 'WARN_SOCKS5_UNDICI_TLS');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('inspectEnvProxy detects missing localhost NO_PROXY when HTTPS_PROXY is set', () => {
  const warnRes = inspectEnvProxy({ HTTPS_PROXY: 'http://127.0.0.1:8118' });
  assert.equal(warnRes.status, 'WARN_PROXY_ENV');
  assert.ok(warnRes.warnings.some(w => w.includes('1455')));

  const okRes = inspectEnvProxy({ HTTPS_PROXY: 'http://127.0.0.1:8118', NO_PROXY: 'localhost,127.0.0.1' });
  assert.equal(okRes.status, 'OK');
});

test('inspectCodexLogs and inspectCodexConfig inspect local ~/.codex fixtures', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codex-dir-'));
  fs.writeFileSync(path.join(dir, 'logs_2.sqlite'), Buffer.alloc(1024 * 64));
  fs.writeFileSync(path.join(dir, 'config.toml'), generateResponsesConfig({ baseUrl: 'https://api.example.com/v1', model: 'gpt-6.2-sol' }));

  const logs = inspectCodexLogs(dir);
  assert.equal(logs.status, 'INFO_ACTIVE_SQLITE');
  assert.ok(logs.totalBytes >= 65536);

  const cfg = inspectCodexConfig(dir);
  assert.equal(cfg.status, 'OK_CUSTOM_RESPONSES_GATEWAY');
  assert.equal(cfg.wireApi, 'responses');

  const plan = generateFixSsdPlan('linux', dir);
  assert.ok(plan.commands.some(c => c.includes('/dev/shm/codex-logs')));

  fs.rmSync(dir, { recursive: true, force: true });
});
