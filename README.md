# zotero-obsidian-translate

**中文** | [English](README.en.md)

在 Zotero 里按颜色划线，**一种颜色就是 Obsidian 笔记里的一个章节**：红 = 最核心观点，黄 = 核心论点 / insights，绿 = 证据，蓝 = 方法，橙 = 背景，紫 = 能用到我的研究。插件每 30 秒读一次 Zotero，把划线和便签自动写进对应论文的笔记，按颜色自动排成 `### 🔴 最核心观点（比黄色更核心）`、`### 🟡 核心论点 / insights`……这样的分节；便签另有自己的一套颜色含义（`### 📝 便签 · 🟣 研究 idea：问题与思考`）。每条标注带着它所在的论文章节，点一下跳回 Zotero 里的那条划线。

附带整篇论文中英对照翻译（PDF2zh）的安装，以及一套让 Claude Code（或其他能读 `SKILL.md` 的编程助手）陪你读论文的流程和 skill。

*A Claude Code skill plus an Obsidian plugin: color-coded Zotero highlights sync automatically into per-paper Obsidian notes — each color becomes its own section heading (red = core claim, yellow = thesis, green = evidence, blue = method, orange = background, purple = relevance), and sticky notes get their own color-coded sections. Docs and UI are in Chinese.*

## 效果

1. 在 Zotero 阅读器里按含义用不同颜色划线、写便签：

![Zotero 阅读器里用六种颜色划线（示意图）](docs/preview/zotero-reader.png)

*示意图（按 Zotero 阅读器（Zotero 7 起）的界面绘制，演示数据为虚构）。*

2. 插件自动把标注写进 Obsidian 里这篇论文的笔记，每种颜色各成一个 `###` 小节；黄色便签汇总进右侧的 `待核对.md`：

![Obsidian 笔记：Zotero 划线按颜色分节同步，右侧是便签汇总的待核对文件](docs/preview/obsidian-sync.png)

*示意图（按插件实际输出格式绘制，演示数据为虚构）。*

在 Zotero 里划线、贴便签，默认每 30 秒检查一次，变化会写进这篇论文的笔记：

```markdown
## Zotero 标注（自动同步）

### 📝 便签 · 🟣 研究 idea：问题与思考（1）
- 这个假设在小样本下还成立吗？ [方法](zotero://…)

### 🟡 核心论点 / insights（1）
- We find that … [引言](zotero://…)
  - 我的批注：和上一篇的结论相反

### 🟢 证据：实验结果、数据、benchmark、rubric（1）
- … improves accuracy by … [实验](zotero://…)
```

- 每条末尾是它所在的章节，点一下跳回 Zotero 里那条划线。
- 只重写自动同步那一节，你在笔记其他地方写的内容不动；那一节的开始 / 结束标记被改坏时，插件会跳过这个文件并提示，不会删你的内容。
- 指定颜色的便签可以汇总到一个待办文件，打过的勾会保留。
- 对 Zotero 只读，不改你的文献库。

### 精读时：双栏批注网页（可选）

装了 `/paper` skill 后，在笔记库文件夹里让 Claude Code 精读一篇论文，会在 `Annotated/` 生成这样的双栏批注网页：左边原文按同样的六种颜色高亮，右边是逐段批注。

![双栏批注网页](docs/preview/paper-annotated.png)

*示意图（`assets/paper-skill/references/template.css` 的真实样式，演示数据为虚构）。这是 skill 生成、在浏览器里打开的网页，不是 Zotero 界面。*

## 默认颜色

| 颜色 | 划线 | 便签 |
|---|---|---|
| 🔴 红 | 最核心的观点 | 读懂后的核心 insights |
| 🟡 黄 | 核心论点和 insights | 待办：稍后核实或动手试 |
| 🟢 绿 | 证据：实验结果、数据、benchmark、rubric | |
| 🔵 蓝 | 方法、机制和算法 | |
| 🟠 橙 | 背景知识和领域现状 | |
| 🟣 紫 | 能用到我的研究的内容 | 研究 idea：问题和思考 |

含义都能改，见 [references/colors.md](references/colors.md)。

## 仓库里有什么

| 文件夹 | 内容 |
|---|---|
| `assets/obsidian-plugin/` | Obsidian 插件 Zotero Annotation Sync（`main.js` + `manifest.json`，不用构建） |
| `assets/vault/` | 放进笔记库的文件：`CLAUDE.md`（陪读流程）、笔记模板、`新手指南.md`、`标注颜色速查.md`、`我的研究现状.md` |
| `assets/paper-skill/` | Claude Code 的 `/paper` skill（修改自 [Paperwise](https://github.com/sjqsgg/Paperwise)，MIT）：精读时生成双栏批注网页 |
| `assets/pdf2zh/` | 整篇翻译服务的启动脚本；可选用 Claude Code 当翻译模型 |
| `scripts/` | `install.py`：装笔记库文件和插件；`setup_pdf2zh.sh`：装整篇翻译（仅 macOS） |
| `references/` | 安装、颜色、排查的细节说明（也是 Claude Code skill 的参考文件） |
| `docs/preview/` | README 里的预览示意图（HTML 源文件 + 用无头 Chrome 渲染的 PNG） |

## 安装

需要：

- Zotero 7 或以上（要在 设置 → 高级 里勾选「允许此计算机上的其他应用程序与 Zotero 通讯」；Windows / Linux 在「编辑 → 设置」）
- Obsidian 1.4 或以上（桌面版）
- 只有运行安装脚本时才需要 Python 3（macOS 自带；Windows 从 [python.org](https://www.python.org/downloads/) 或 Microsoft Store 装，下面的 `python3` 换成 `py -3`）

三种方式任选一种。用 AI 编程助手最省事；不想用命令行就看「不用命令行」。

### 用 AI 编程助手安装

把仓库克隆到助手的 skills 目录，然后让它按 `SKILL.md` 安装（会照 [references/install.md](references/install.md) 一步步来）：

| 工具 | 安装 skill | 然后对它说 |
|---|---|---|
| **Claude Code** | `git clone https://github.com/berniwitty/zotero-obsidian-translate.git ~/.claude/skills/zotero-obsidian-translate` | 「帮我装 Zotero 划线同步」 |
| **Codex** | `git clone https://github.com/berniwitty/zotero-obsidian-translate.git ~/.codex/skills/zotero-obsidian-translate` | 「帮我装 Zotero 划线同步」 |
| **Cursor / Windsurf / 其他助手** | `git clone https://github.com/berniwitty/zotero-obsidian-translate.git ~/zotero-obsidian-translate` | 「读 ~/zotero-obsidian-translate/SKILL.md，帮我装 Zotero 划线同步」 |

不克隆、不装 skill 也行：把仓库下载下来，让助手读其中的 `SKILL.md` 和 `references/install.md` 照着做。Windows 把 `~` 换成 `%USERPROFILE%`。

### 不用命令行

1. 在本仓库页面点 **Code → Download ZIP**，解压。
2. 把 `assets/vault/` 里的所有文件和文件夹复制到你的 Obsidian 笔记库（没有就新建一个文件夹；已经有同名文件就跳过，别覆盖）。
3. 在笔记库里建文件夹 `.obsidian/plugins/zotero-annotation-sync/`，把 `assets/obsidian-plugin/` 里的两个文件复制进去。`.obsidian` 是隐藏文件夹：macOS 在访达里按 `Cmd + Shift + .` 显示隐藏文件，Windows 在资源管理器「查看 → 显示 → 隐藏的项目」。
4. 用 Obsidian 打开笔记库 → 设置 → 第三方插件 → 退出受限模式 → 在「已安装插件」里打开 **Zotero Annotation Sync**。
5. 打开 Zotero 划一条线，30 秒左右 `Paper Notes/` 里会出现这篇论文的笔记。第一次启用会给**每篇有标注的论文**各建一篇笔记。

想用 `/paper`（双栏批注网页）：把 `assets/paper-skill/` 整个文件夹复制成 `~/.claude/skills/paper/`（Windows 是 `%USERPROFILE%\.claude\skills\paper`）。

### 命令行安装

```bash
git clone https://github.com/berniwitty/zotero-obsidian-translate.git
cd zotero-obsidian-translate
python3 scripts/install.py --vault ~/Documents/PaperVault   # 换成你的笔记库；加 --dry-run 只看会做什么
```

已有文件不会被覆盖（命令会列出来让你自己合并）；插件的 `main.js` / `manifest.json` 会更新成仓库版本，插件设置 `data.json` 不动。再加 `--paper-skill` 会把 `/paper` skill 装到 `~/.claude/skills/paper/`（已存在就不动）。

装完在 Obsidian → 设置 → 第三方插件 里退出受限模式并打开 **Zotero Annotation Sync**。

### 整篇翻译（可选，macOS）

```bash
brew install uv
bash scripts/setup_pdf2zh.sh
```

脚本从上游下载翻译服务到 `~/zotero-pdf2zh`，放入启动脚本，并设成登录后自动启动；可以重复运行。Zotero 里 PDF2zh 插件的安装和翻译模型设置见 [references/install.md](references/install.md)。Windows、Linux 的翻译服务请按[上游说明](https://github.com/guaguastandup/zotero-pdf2zh)安装，其余步骤一样。

## 陪读流程

填好笔记库里的 `我的研究现状.md`，在笔记库文件夹里启动 Claude Code，可以说：

| 你说 | 它做什么 |
|---|---|
| 今天读哪篇 | 从未读论文里推荐 1～3 篇，说清读哪几节 |
| 精读 <论文> | 结合你的划线写结构化笔记，留几个追问；装了 `/paper` 还会生成双栏批注网页 |
| 考我 <论文> | 一次问一题，你先答，它再评 |
| 周复盘 | 总结这周读了什么、哪些要继续 |

流程写在笔记库的 `CLAUDE.md` 里，可以随意改。详细的入门说明在 `新手指南.md`。

## 改颜色含义

见 [references/colors.md](references/colors.md)。出问题看 [references/troubleshooting.md](references/troubleshooting.md)。

## 限制

- 只同步「我的文库」，不同步群组文库；没有上级条目的单独 PDF 也不同步（在 Zotero 里右键它 →「检索 PDF 的元数据」，再点一次同步）。
- 单向：Zotero → Obsidian。需要双向同步或插入引文，可以看 [ZotFlow](https://github.com/duanxianpi/zotflow)、[Zotero Integration](https://github.com/community-archive/obsidian-zotero-integration)。
- 插件界面和章节名是中文。

## 测试

```bash
node tests/test_plugin.js
python3 tests/test_install.py
```

## 许可证

MIT。例外：`assets/paper-skill/` 改自 Paperwise（MIT，见其 `LICENSE`）；`assets/pdf2zh/patch_claudecode_llm.py` 含 pdf2zh-next 的代码片段，按 AGPL-3.0 发布（全文见 `LICENSES/AGPL-3.0.txt`）。详见 [NOTICE.md](NOTICE.md) 和 [THIRD_PARTY.md](THIRD_PARTY.md)。
