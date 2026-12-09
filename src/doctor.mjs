import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function defaultCodexDir(home = os.homedir()) {
  return path.join(home, '.codex');
}

export function defaultVsCodeSettingsPath(platform = process.platform, home = os.homedir(), env = process.env) {
  if (platform === 'win32') {
    const appData = env.APPDATA || path.join(home, 'AppData', 'Roaming');
    return path.join(appData, 'Code', 'User', 'settings.json');
  }
  if (platform === 'darwin') {
    return path.join(home, 'Library', 'Application Support', 'Code', 'User', 'settings.json');
  }
  return path.join(home, '.config', 'Code', 'User', 'settings.json');
}

export function stripJsonc(raw) {
  let out = '';
  let inStr = false;
  let esc = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    const next = raw[i + 1];
    if (inStr) {
      out += ch;
      if (esc) { esc = false; }
      else if (ch === '\\') { esc = true; }
      else if (ch === '"') { inStr = false; }
      continue;
    }
    if (ch === '"') {
      inStr = true;
      out += ch;
      continue;
    }
    if (ch === '/' && next === '/') {
      while (i < raw.length && raw[i] !== '\n') i++;
      out += '\n';
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < raw.length && !(raw[i] === '*' && raw[i + 1] === '/')) i++;
      i++;
      continue;
    }
    out += ch;
  }
  return out.replace(/,\s*([}\]])/g, '$1');
}

export function inspectCodexLogs(codexDir = defaultCodexDir()) {
  const candidates = ['logs_2.sqlite', 'logs_2.sqlite-wal', 'logs_2.sqlite-shm', 'logs_1.sqlite'];
  const files = [];
  let totalBytes = 0;
  let mainSymlink = false;

  for (const name of candidates) {
    const p = path.join(codexDir, name);
    try {
      const lst = fs.lstatSync(p);
      const isSym = lst.isSymbolicLink();
      if (name === 'logs_2.sqlite' && isSym) mainSymlink = true;
      const st = fs.statSync(p);
      files.push({ name, bytes: st.size, isSymlink: isSym, target: isSym ? fs.readlinkSync(p) : null });
      totalBytes += st.size;
    } catch {}
  }

  const totalMb = Number((totalBytes / (1024 * 1024)).toFixed(2));
  let status = 'OK';
  let recommendation = 'No oversized logs_2.sqlite found.';

  if (mainSymlink) {
    status = 'MITIGATED_SYMLINK';
    recommendation = 'logs_2.sqlite is symlinked (RAMDisk/tmpfs protection active).';
  } else if (totalMb >= 100) {
    status = 'WARN_HIGH_SSD_WRITE';
    recommendation =
      'logs_2.sqlite exceeds 100 MB (known TRACE WebSocket write-amplification bug, OpenAI PR #29432). Upgrade Codex CLI or move logs_2.sqlite to RAMDisk/tmpfs via `codex-doctor fix-ssd`.';
  } else if (files.some(f => f.name === 'logs_2.sqlite')) {
    status = 'INFO_ACTIVE_SQLITE';
    recommendation =
      'logs_2.sqlite is on local disk. Monitor TBW wear or run `codex-doctor fix-ssd` until PR #29432 lands in your build.';
  }

  return { codexDir, files, totalBytes, totalMb, mainSymlink, status, recommendation };
}

export function inspectVsCodeProxy(settingsPath = defaultVsCodeSettingsPath()) {
  if (!fs.existsSync(settingsPath)) {
    return { settingsPath, exists: false, status: 'SKIP_NOT_FOUND', httpProxy: null, recommendation: 'VS Code settings.json not found.' };
  }
  try {
    const raw = fs.readFileSync(settingsPath, 'utf8');
    const parsed = JSON.parse(stripJsonc(raw));
    const httpProxy = typeof parsed['http.proxy'] === 'string' ? parsed['http.proxy'].trim() : '';
    const isSocks = /^socks5h?:\/\//i.test(httpProxy);
    if (isSocks) {
      return {
        settingsPath,
        exists: true,
        status: 'WARN_SOCKS5_UNDICI_TLS',
        httpProxy,
        recommendation:
          'VS Code Extension Host uses undici Socks5ProxyAgent which can send raw TLS ClientHello to SOCKS ports (axisrow/srouter #459 / PR #460). Switch `http.proxy` to a local HTTP inbound (e.g. http://127.0.0.1:8118).',
      };
    }
    return {
      settingsPath,
      exists: true,
      status: 'OK',
      httpProxy: httpProxy || null,
      recommendation: httpProxy ? 'VS Code http.proxy uses HTTP/HTTPS scheme (safe from socks5h/undici TLS bug).' : 'No socks5h proxy configured.',
    };
  } catch (err) {
    return {
      settingsPath,
      exists: true,
      status: 'WARN_PARSE_ERROR',
      httpProxy: null,
      recommendation: `Could not parse settings.json: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export function inspectEnvProxy(env = process.env) {
  const httpProxy = env.HTTP_PROXY || env.http_proxy || '';
  const httpsProxy = env.HTTPS_PROXY || env.https_proxy || '';
  const allProxy = env.ALL_PROXY || env.all_proxy || '';
  const noProxy = env.NO_PROXY || env.no_proxy || '';
  const hasProxy = Boolean(httpProxy || httpsProxy || allProxy);
  const bypassesLocalhost = /(^|,)\s*(localhost|127\.0\.0\.1)(\s*,|$)/i.test(noProxy);
  const usesSocksAll = /^socks5h?:\/\//i.test(httpProxy + ' ' + httpsProxy);

  const warnings = [];
  if (hasProxy && !bypassesLocalhost) {
    warnings.push(
      'NO_PROXY does not include localhost,127.0.0.1 — OAuth callback on http://localhost:1455/auth may fail with 403/connection error.',
    );
  }
  if (usesSocksAll) {
    warnings.push('HTTP_PROXY/HTTPS_PROXY points to socks5/socks5h — Node/undici clients work more reliably with an HTTP proxy inbound.');
  }

  return {
    httpProxy: httpProxy || null,
    httpsProxy: httpsProxy || null,
    allProxy: allProxy || null,
    noProxy: noProxy || null,
    status: warnings.length ? 'WARN_PROXY_ENV' : 'OK',
    warnings,
  };
}

export function inspectCodexConfig(codexDir = defaultCodexDir()) {
  const configPath = path.join(codexDir, 'config.toml');
  if (!fs.existsSync(configPath)) {
    return { configPath, exists: false, wireApi: null, baseUrl: null, status: 'INFO_DEFAULT_OAUTH' };
  }
  const text = fs.readFileSync(configPath, 'utf8');
  const wireApi = text.match(/wire_api\s*=\s*"([^"]+)"/)?.[1] || null;
  const baseUrl = text.match(/base_url\s*=\s*"([^"]+)"/)?.[1] || null;
  const status =
    baseUrl && wireApi !== 'responses'
      ? 'WARN_WIRE_API_NOT_RESPONSES'
      : baseUrl
        ? 'OK_CUSTOM_RESPONSES_GATEWAY'
        : 'INFO_DEFAULT_OAUTH';
  return {
    configPath,
    exists: true,
    wireApi,
    baseUrl,
    status,
    recommendation:
      status === 'WARN_WIRE_API_NOT_RESPONSES'
        ? 'Custom base_url is configured without wire_api = "responses". Modern Codex CLI requires OpenAI Responses API.'
        : 'Codex config looks valid.',
  };
}

export function generateResponsesConfig({
  baseUrl = 'https://YOUR_GATEWAY/v1',
  model = 'gpt-6.2-sol',
  providerName = 'custom_gateway',
  envKey = 'OPENAI_API_KEY',
} = {}) {
  const cleanUrl = baseUrl.replace(/\/+$/, '');
  return `# ~/.codex/config.toml — Direct OpenAI Responses API (/v1/responses) without OAuth localhost:1455
model_provider = "${providerName}"
model = "${model}"

[model_providers.${providerName}]
name = "${providerName}"
base_url = "${cleanUrl}"
wire_api = "responses"
env_key = "${envKey}"
`;
}

export function generateFixSsdPlan(platform = process.platform, codexDir = defaultCodexDir()) {
  if (platform === 'linux') {
    return {
      platform,
      summary: 'Move ~/.codex/logs_2.sqlite to /dev/shm (RAM tmpfs) to eliminate SSD write amplification until OpenAI PR #29432 is released.',
      commands: [
        'mkdir -p /dev/shm/codex-logs',
        `rm -f "${path.join(codexDir, 'logs_2.sqlite')}" "${path.join(codexDir, 'logs_2.sqlite-wal')}" "${path.join(codexDir, 'logs_2.sqlite-shm')}"`,
        `ln -s /dev/shm/codex-logs/logs_2.sqlite "${path.join(codexDir, 'logs_2.sqlite')}"`,
      ],
    };
  }
  if (platform === 'darwin') {
    return {
      platform,
      summary: 'Create a 512 MB macOS RAMDisk and symlink ~/.codex/logs_2.sqlite onto it.',
      commands: [
        'DISK=$(hdiutil attach -nomount ram://1048576) && diskutil erasevolume HFS+ CodexLogs $DISK',
        `rm -f "${path.join(codexDir, 'logs_2.sqlite')}" "${path.join(codexDir, 'logs_2.sqlite-wal')}" "${path.join(codexDir, 'logs_2.sqlite-shm')}"`,
        `ln -s /Volumes/CodexLogs/logs_2.sqlite "${path.join(codexDir, 'logs_2.sqlite')}"`,
      ],
    };
  }
  return {
    platform,
    summary: 'On Windows, create a small RAMDisk (e.g. R:\\CodexLogs via ImDisk / Arsenal Image Mounter) and symlink logs_2.sqlite.',
    commands: [
      'mkdir R:\\CodexLogs',
      `del /f /q "${path.join(codexDir, 'logs_2.sqlite')}*"`,
      `mklink "${path.join(codexDir, 'logs_2.sqlite')}" "R:\\CodexLogs\\logs_2.sqlite"`,
    ],
  };
}
