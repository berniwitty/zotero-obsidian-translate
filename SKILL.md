---
name: zotero-obsidian-translate
description: 搭建和使用「Zotero 划线 → Obsidian 笔记」的读论文流程：安装 Obsidian 插件，把 Zotero 里按颜色划的线和便签自动同步进每篇论文的笔记并按颜色含义分组；安装 PDF2zh 本地翻译服务，整篇翻译成中英对照 PDF；修改颜色含义；排查不同步、翻译失败。用户说「装 Zotero 同步」「Zotero 划线同步到 Obsidian」「配置 pdf2zh」「改标注颜色含义」「划线没同步过来」「搭一个读论文的笔记库」时使用。
---

# Zotero 划线 → Obsidian 笔记

先看用户要哪一件，只做那一件：

| 用户要 | 做什么 |
|---|---|
| 第一次安装 | 按 [references/install.md](references/install.md) 一步步来 |
| 改颜色含义 | 按 [references/colors.md](references/colors.md)，三个地方一起改 |
| 不同步、翻译失败 | 按 [references/troubleshooting.md](references/troubleshooting.md) 逐项查 |
| 读论文（今天读哪篇 / 精读 / 考我 / 周复盘） | 按笔记库根目录 `CLAUDE.md` 里的流程做；没有这个文件说明还没安装 |

## 组成

| 部分 | 位置 | 作用 |
|---|---|---|
| Obsidian 插件 | `assets/obsidian-plugin/` | 每 30 秒读一次 Zotero 本地接口，标注有变化就更新对应笔记 |
| 笔记库文件 | `assets/vault/` | `CLAUDE.md`（读论文流程）、笔记模板、颜色速查、新手指南 |
| 翻译服务脚本 | `assets/pdf2zh/` | 启动 PDF2zh 本地服务；可选用 Claude Code 当翻译模型 |
| `/paper` skill | `assets/paper-skill/` | 改自 Paperwise（MIT）：精读时生成双栏批注网页；可选，`install.py --paper-skill` 安装 |
| 安装脚本 | `scripts/install.py`、`scripts/setup_pdf2zh.sh` | 前者装笔记库、插件和 `/paper` skill，后者装翻译服务（仅 macOS） |

三部分互相独立，用户可以只装同步，不装翻译。

## 必须遵守

- 对 Zotero 只读：绝不写 `zotero.sqlite`，也不通过本地接口改条目。
- 不覆盖笔记库里已有的文件。`install.py` 会列出没覆盖的文件，和用户商量后再合并。
- 笔记里 `<!-- zotero-sync:start -->` 和 `<!-- zotero-sync:end -->` 之间由插件整体重写，不要在里面写东西。
- API Key 让用户自己填进 Zotero 的 PDF2zh 设置，不要在对话里索要，也不要写进任何文件。
- `setup_pdf2zh.sh` 会下载第三方程序并加一个登录启动项，运行前先告诉用户。
