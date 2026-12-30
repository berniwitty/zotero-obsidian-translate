#!/bin/bash
# 安装 PDF2zh 本地翻译服务，并设成登录后自动启动（macOS）。
# 会做的事：从上游 GitHub 下载 server.zip 到 ~/zotero-pdf2zh；放入启动脚本；
#           写 ~/Library/LaunchAgents/com.zotero-pdf2zh.server.plist 并启动。
# 可以重复运行：已经装好的部分会跳过，启动脚本会更新成仓库里的版本。
# 用法：bash scripts/setup_pdf2zh.sh [--no-autostart]
# 装在别处：PDF2ZH_HOME=/path bash scripts/setup_pdf2zh.sh（装好后不要移动）
set -euo pipefail
export PATH="$HOME/.local/bin:$HOME/.cargo/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
ASSETS="$(cd "$(dirname "$0")/../assets/pdf2zh" && pwd)"
DEST="${PDF2ZH_HOME:-$HOME/zotero-pdf2zh}"
LABEL=com.zotero-pdf2zh.server
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
URL=https://github.com/guaguastandup/zotero-pdf2zh/releases/latest/download/server.zip
AUTOSTART=1
case "${1:-}" in
  "") ;;
  --no-autostart) AUTOSTART=0 ;;
  *) echo "不认识的参数：$1" >&2; exit 2 ;;
esac

[ "$(uname)" = Darwin ] || { echo "这个脚本只支持 macOS。其他系统按上游说明安装：https://github.com/guaguastandup/zotero-pdf2zh" >&2; exit 1; }
command -v uv >/dev/null || { echo "缺少 uv，先运行：brew install uv" >&2; exit 1; }

if [ -e "$DEST/server" ]; then
  [ -f "$DEST/server/server.py" ] || { echo "$DEST/server 已存在但里面没有 server.py，请先把它移走再运行。" >&2; exit 1; }
  echo "翻译服务本体已存在，跳过下载：$DEST/server"
else
  TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
  echo "下载翻译服务……"
  curl -fL --retry 3 -o "$TMP/server.zip" "$URL"
  unzip -q "$TMP/server.zip" -d "$TMP/x"
  [ -f "$TMP/x/server/server.py" ] || { echo "server.zip 的结构变了，找不到 server/server.py，请按上游说明安装。" >&2; exit 1; }
  mkdir -p "$DEST"
  mv "$TMP/x/server" "$DEST/server"
fi
cp "$ASSETS/start.sh" "$ASSETS/claude-translate.sh" "$ASSETS/patch_claudecode_llm.py" "$DEST/"
chmod +x "$DEST/start.sh" "$DEST/claude-translate.sh"

if [ $AUTOSTART = 0 ]; then
  echo "装好了。手动启动：\"$DEST/start.sh\""
  exit 0
fi
if [ -e "$PLIST" ]; then
  echo "启动项已存在，保留：$PLIST"
else
  mkdir -p "$(dirname "$PLIST")"
  python3 - "$PLIST" "$LABEL" "$DEST" <<'PY'
import plistlib, sys
path, label, dest = sys.argv[1:]
with open(path, "wb") as f:
    plistlib.dump({
        "Label": label,
        "ProgramArguments": ["/bin/bash", f"{dest}/start.sh"],
        "RunAtLoad": True,
        "KeepAlive": {"SuccessfulExit": False},
        "ThrottleInterval": 30,
        "StandardInPath": "/dev/null",
        "StandardOutPath": f"{dest}/server.log",
        "StandardErrorPath": f"{dest}/server.log",
    }, f)
PY
fi
if launchctl print "gui/$(id -u)/$LABEL" >/dev/null 2>&1; then
  echo "服务已在运行，重启以用上最新的启动脚本……"
  launchctl kickstart -k "gui/$(id -u)/$LABEL"
else
  launchctl bootstrap "gui/$(id -u)" "$PLIST"
fi
echo "装好了，服务正在启动（第一次要下载依赖，可能要几分钟）。检查：curl http://localhost:8890/health"
echo "如果没通，看日志：$DEST/server.log"
