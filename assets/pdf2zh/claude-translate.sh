#!/bin/bash
# 让 PDF2zh 的 claudecode 翻译服务调用这个脚本，而不是直接调 claude。
# - --safe-mode 等：不加载 CLAUDE.md / 记忆 / 插件 / 钩子 / MCP，译文不受个人规则干扰
# - --tools "" 加精简的 --system-prompt：不带工具定义和默认系统提示，每次调用省掉大量 token
# 登录沿用 Claude Code 自己的配置，本脚本不接触任何密钥。
# 登录启动环境里 PATH 很短：补上常见位置（含 nvm 装的 node / claude）
for d in "$HOME"/.nvm/versions/node/*/bin; do [ -d "$d" ] && PATH="$d:$PATH"; done
export PATH="$PATH:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin"
exec claude \
  --safe-mode --strict-mcp-config --no-session-persistence --disable-slash-commands \
  --tools="" \
  --system-prompt "You are a professional translator of academic papers. Follow the user's instructions exactly, including the required output format (plain text or JSON). Keep technical terms accurate; keep every placeholder, tag, formula, variable, citation marker and special token exactly as it appears. Never add explanations or commentary." \
  "$@"
