#!/bin/bash
# 启动 Zotero PDF2zh 本地翻译服务（默认端口 8890，仅本机可访问）
export PATH="$HOME/.local/bin:$HOME/.cargo/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
BASE="$(cd "$(dirname "$0")" && pwd)"
cd "$BASE/server" || exit 1
# 每次启动前补一次 ClaudeCode 补丁：已打过就跳过，pdf2zh_next 升级覆盖后自动补回。
# 第一次启动时翻译环境还没建好，跳过；打不上也不影响用其他翻译服务。
VENV_PY="$BASE/server/zotero-pdf2zh-next-venv/bin/python"
[ -x "$VENV_PY" ] && "$VENV_PY" -I "$BASE/patch_claudecode_llm.py"
exec uv run --no-project --python 3.12 --with-requirements requirements.txt \
  server.py --env_tool=uv --check_update=False "$@"
