#!/usr/bin/env node
import {
  defaultCodexDir,
  defaultVsCodeSettingsPath,
  generateFixSsdPlan,
  generateResponsesConfig,
  inspectCodexConfig,
  inspectCodexLogs,
  inspectEnvProxy,
  inspectVsCodeProxy,
} from '../src/doctor.mjs';

function printHelp() {
  console.log(`codex-doctor v1.0.0 — Diagnose & fix common Codex CLI / VS Code issues

Usage:
  codex-doctor check [--json]
  codex-doctor fix-ssd
  codex-doctor gen-config --base-url <url> [--model gpt-6.2-sol] [--env-key OPENAI_API_KEY]

Commands:
  check       Run all local diagnostics (logs_2.sqlite SSD wear, VS Code socks5h bug, NO_PROXY/1455, config.toml)
  fix-ssd     Print OS-specific RAMDisk / tmpfs commands to stop logs_2.sqlite SSD write amplification (PR #29432)
  gen-config  Generate a clean ~/.codex/config.toml using OpenAI /v1/responses without OAuth localhost:1455

Community Q&A & verified GitHub PR index:
  https://rullm.org/qa/codex-cli-vscode-1455-socks5h-37tb-ssd/`);
}

const args = process.argv.slice(2);
const cmd = args[0] || 'check';

if (cmd === '--help' || cmd === '-h') {
  printHelp();
  process.exit(0);
}

if (cmd === 'fix-ssd') {
  const plan = generateFixSsdPlan();
  console.log(`\n[codex-doctor fix-ssd] (${plan.platform})\n${plan.summary}\n`);
  for (const line of plan.commands) console.log('  ' + line);
  console.log('\nReference: https://github.com/openai/codex/pull/29432');
  console.log('Full Q&A:  https://rullm.org/qa/codex-cli-vscode-1455-socks5h-37tb-ssd/\n');
  process.exit(0);
}

if (cmd === 'gen-config') {
  let baseUrl = 'https://YOUR_GATEWAY/v1';
  let model = 'gpt-6.2-sol';
  let envKey = 'OPENAI_API_KEY';
  for (let i = 1; i < args.length; i++) {
    if (args[i] === '--base-url') baseUrl = args[++i] || baseUrl;
    else if (args[i] === '--model') model = args[++i] || model;
    else if (args[i] === '--env-key') envKey = args[++i] || envKey;
  }
  console.log(generateResponsesConfig({ baseUrl, model, envKey }));
  process.exit(0);
}

const asJson = args.includes('--json');
const report = {
  platform: process.platform,
  codexLogs: inspectCodexLogs(defaultCodexDir()),
  vsCodeProxy: inspectVsCodeProxy(defaultVsCodeSettingsPath()),
  envProxy: inspectEnvProxy(process.env),
  codexConfig: inspectCodexConfig(defaultCodexDir()),
  requiredDesktopDomains: [
    'chatgpt.com',
    'auth.openai.com',
    'codex-cloud-backend.chatgpt.com',
    'codex-cloud-environments.chatgpt.com',
  ],
};

if (asJson) {
  console.log(JSON.stringify(report, null, 2));
  process.exit(0);
}

console.log('\n=== codex-doctor diagnostic report ===\n');
console.log(`1. SSD Log Check (${report.codexLogs.codexDir})`);
console.log(`   Status: ${report.codexLogs.status} | Total size: ${report.codexLogs.totalMb} MB`);
console.log(`   Note:   ${report.codexLogs.recommendation}`);

console.log(`\n2. VS Code Proxy Check (${report.vsCodeProxy.settingsPath})`);
console.log(`   Status: ${report.vsCodeProxy.status}${report.vsCodeProxy.httpProxy ? ` (${report.vsCodeProxy.httpProxy})` : ''}`);
console.log(`   Note:   ${report.vsCodeProxy.recommendation}`);

console.log('\n3. Shell Proxy & OAuth localhost:1455 Check');
console.log(`   Status: ${report.envProxy.status}`);
if (report.envProxy.warnings.length) {
  for (const w of report.envProxy.warnings) console.log(`   Warn:   ${w}`);
} else {
  console.log('   Note:   Proxy env variables look clean.');
}

console.log(`\n4. Codex Config Check (${report.codexConfig.configPath})`);
console.log(`   Status: ${report.codexConfig.status} | wire_api=${report.codexConfig.wireApi || 'default'} | base_url=${report.codexConfig.baseUrl || 'official'}`);
if (report.codexConfig.recommendation) console.log(`   Note:   ${report.codexConfig.recommendation}`);

console.log('\n5. ChatGPT Desktop Windows Work Executor Domains');
console.log(`   Ensure your route covers: ${report.requiredDesktopDomains.join(', ')}`);

console.log('\nCommunity Q&A & verified PR links: https://rullm.org/qa/codex-cli-vscode-1455-socks5h-37tb-ssd/');
console.log('Gateways supporting /v1/responses: https://rullm.org/audit/\n');
