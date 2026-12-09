# codex-doctor

Диагностическая CLI-утилита без внешних зависимостей для **OpenAI Codex CLI** и расширения **ChatGPT / Codex в VS Code**. В одну команду проверяет и помогает исправить 4 самые частые инженерные проблемы 2026 года:

1. **Износ SSD базой `~/.codex/logs_2.sqlite` (до 37 ТБ за 21 день / 640 ТБ в год)** — проверяет размер и статус симлинка, выдаёт команды переноса на RAMDisk / `tmpfs` (см. [openai/codex#29432](https://github.com/openai/codex/pull/29432)).
2. **28 000+ ошибок `malformed HTTP "\x16\x03\x01"` в `xray-error.log`** — сканирует `settings.json` VS Code и ловит `http.proxy: socks5h://`, из-за которого `undici` шлёт TLS ClientHello прямо в SOCKS-порт (см. [axisrow/srouter#459](https://github.com/axisrow/srouter/issues/459) и [PR #460](https://github.com/axisrow/srouter/pull/460)).
3. **Ошибка OAuth `localhost:1455` → `403 Forbidden`** — проверяет `HTTP_PROXY`, `HTTPS_PROXY` и отсутствие `localhost,127.0.0.1` в `NO_PROXY`.
4. **Конфиг `~/.codex/config.toml` (`wire_api = "responses"`) и список доменов Windows ChatGPT Desktop** (включая `codex-cloud-environments.chatgpt.com` из [ai-sni-proxy#9](https://github.com/SteepMans/ai-sni-proxy/discussions/9)).

> Полный разбор всех багов, реальные комментарии и ссылки на GitHub PR: **[RULLM.ORG/qa/codex-cli-vscode-1455-socks5h-37tb-ssd/](https://rullm.org/qa/codex-cli-vscode-1455-socks5h-37tb-ssd/)**

---

## Быстрый старт (Node.js 18+, 0 зависимостей)

```bash
git clone https://github.com/kasaraexp/codex-doctor.git
cd codex-doctor

# Полная локальная диагностика
node ./bin/cli.mjs check

# Команды переноса logs_2.sqlite в RAMDisk / tmpfs под вашу ОС
node ./bin/cli.mjs fix-ssd

# Генерация чистого ~/.codex/config.toml под любой шлюз с /v1/responses
node ./bin/cli.mjs gen-config \
  --base-url https://YOUR_GATEWAY/v1 \
  --model gpt-6.2-sol
```

## Полезные ссылки и сравнение шлюзов с нативным `/v1/responses`

- [База Q&A по Codex CLI и VS Code (1455, socks5h, 37 ТБ SSD, IP 403)](https://rullm.org/qa/codex-cli-vscode-1455-socks5h-37tb-ssd/)
- [Аудит 18 AI API-шлюзов: поддержка нативного `/v1/responses` и Prompt Caching](https://rullm.org/audit/)
- [Сравнение тарифов GPT-6.2 Sol и GPT-6.2 Astra по 18 провайдерам](https://rullm.org/prices/)

---

## English Summary

`codex-doctor` inspects your local Codex CLI & VS Code environment with zero external dependencies:
- Detects `~/.codex/logs_2.sqlite` disk bloat and prints safe RAMDisk / `tmpfs` mitigation commands (OpenAI PR #29432).
- Detects `socks5h://` inside VS Code `settings.json` that triggers `undici` TLS handshake spam on SOCKS ports (`srouter#459`).
- Checks `NO_PROXY` for `localhost:1455` OAuth callbacks and validates `~/.codex/config.toml` (`wire_api = "responses"`).

```bash
npm test
```

## License

MIT
