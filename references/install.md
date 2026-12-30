# 安装

先问用户两件事：笔记库放在哪个文件夹（可以是现有的 Obsidian 库），要不要整篇翻译、要不要批注网页（`/paper` skill）。

## 1. 准备

- 装好 [Zotero](https://www.zotero.org/download/) 7 或以上 和 [Obsidian](https://obsidian.md/) 1.4 或以上桌面版。装 Claude Code skill 要 Python 3。
- Zotero → 设置 → 高级（Windows / Linux 在「编辑 → 设置」），勾选「允许此计算机上的其他应用程序与 Zotero 通讯」。
- 检查（Zotero 要开着）：

  ```bash
  curl -s -o /dev/null -w '%{http_code}\n' 'http://localhost:23119/api/users/0/items?limit=1'
  ```

  返回 `200` 才继续。`403` 是没勾上面的选项，`000` 是 Zotero 没开。

## 2. 装笔记库和同步插件

在本 skill 目录下运行，先试运行给用户看（它会列出新建的文件夹、要写的文件、哪些已有文件不会覆盖），确认后去掉 `--dry-run`。要批注网页就加 `--paper-skill`。Windows 上 `python3` 没有的话用 `py -3`。

```bash
python3 scripts/install.py --vault <笔记库文件夹> --dry-run --paper-skill
```

然后请用户在 Obsidian 里做一次（Claude 做不了）：

1. 打开这个文件夹作为仓库。
2. 设置 → 第三方插件 → 退出受限模式。
3. 在「已安装插件」里打开 **Zotero Annotation Sync**；没看到就点刷新。

验证：在 Zotero 里打开一篇 PDF 划一条黄线，30 秒左右 `Paper Notes/` 里会出现这篇论文的笔记，里面有「Zotero 标注（自动同步）」一节。

提醒用户：第一次启用会给 Zotero 里**每篇有标注的论文**各建一篇笔记。

## 3. 装整篇翻译（可选）

### macOS

```bash
brew install uv
bash scripts/setup_pdf2zh.sh
```

第一次启动要下载依赖。`curl http://localhost:8890/health` 返回 `"status":"ok"` 就是好了。装好后不要移动这个文件夹。

### Windows / Linux

按[上游说明](https://github.com/guaguastandup/zotero-pdf2zh)安装翻译服务，其余步骤一样。脚本可以重复运行：已装好的部分跳过，启动脚本更新成仓库里的版本。

### Zotero 里的插件

1. 从[上游发布页](https://github.com/guaguastandup/zotero-pdf2zh/releases/latest)下载 `.xpi`，在 Zotero → 工具 → 插件 里从文件安装。插件和翻译服务用同一个版本。
2. 按笔记库里 `新手指南.md` 第三节填翻译服务，填完先保存。
3. 想划词翻译，再装 [Translate for Zotero](https://github.com/windingwind/zotero-pdf-translate)。

### 用 Claude Code 翻译（可选）

翻译服务选 `claudecode`，API URL 填 `claude-translate.sh` 的完整路径，模型填 `sonnet`。它会消耗用户自己的 Claude 用量，先说明。

`patch_claudecode_llm.py` 给 pdf2zh-next 的这个引擎加上批量翻译和术语提取，`start.sh` 每次启动时自动补。它要等翻译环境建好才能打上，所以**第一次翻译完成后重启一次服务**：

```bash
launchctl kickstart -k gui/$(id -u)/com.zotero-pdf2zh.server
```

## 4. 双栏批注网页（可选）

`assets/paper-skill/` 是改自 [Paperwise](https://github.com/sjqsgg/Paperwise)（MIT）的 `/paper` skill，六色高亮和 Zotero 标注颜色一致。安装时加 `--paper-skill`，或者手动把整个 `assets/paper-skill/` 复制成 `~/.claude/skills/paper/`（已有同名文件夹就不覆盖）。不装也能精读，只是没有批注网页。

`/paper` 里 `keywords`、`venues` 是占位值，记得按用户的研究方向改，或者写进笔记库 `CLAUDE.md` 的 `paper_keywords` 等配置里。

## 5. 收尾

请用户填写笔记库里的 `我的研究现状.md`，然后在笔记库文件夹里启动 Claude Code，说「今天读哪篇」。
