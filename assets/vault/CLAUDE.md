# 论文阅读闭环：Zotero + Claude Code + Obsidian

这个文件夹是 Obsidian 笔记库，也是读论文时启动 Claude Code 的地方。全部回复用中文，用大白话。

paper_output_dir: Annotated
paper_annotation_lang: zh

## 分工

| 工具 | 负责 |
|---|---|
| Zotero | 存 PDF、管阅读状态（标签）、边读边翻译、在 PDF 上划线 |
| Claude Code | 挑今天读哪篇、精读生成批注网页、写结构化笔记、读完追问、周复盘 |
| Obsidian（本文件夹） | 长期沉淀：论文笔记 + 跨论文的机制 / 方法 / 参数 / 矛盾 / 研究空白 |

## Zotero 怎么读

- PDF 默认在 `~/Zotero/storage/<8位key>/xxx.pdf`（用户改过 Zotero 数据目录的话以设置为准）。
- 读条目和标签，优先用 Zotero 本地接口（Zotero 7 及以上）：`curl -s 'http://localhost:23119/api/users/0/items?tag=research-unread&format=json'`（需要 Zotero 设置 → 高级 → 勾选「允许此计算机上的其他应用程序与 Zotero 通讯」）。
- 接口没开时，只读方式查数据库：`sqlite3 -readonly "file:$HOME/Zotero/zotero.sqlite?immutable=1" "..."`。**绝不写 zotero.sqlite**。
- 这套流程对 Zotero **只读**：新版 Zotero 的本地接口虽然支持写，这里也不用。改标签由用户在 Zotero 里手动改。需要改状态时，明确告诉用户「把这篇的标签改成 research-xxx」。
- 笔记里放回链：条目 `zotero://select/library/items/<itemKey>`，PDF `zotero://open-pdf/library/items/<附件key>`，在 Obsidian 里点一下就跳回 Zotero。

## 阅读状态（Zotero 标签）

| 标签 | 含义 | 什么时候改 |
|---|---|---|
| `research-unread` | 新收进来，还没读 | 放进 Zotero 时 |
| `research-reading` | 正在读 | 开始精读时 |
| `research-deepread` | 精读完、笔记已写 | 「精读」流程结束时 |
| `research-verified` | 追问全部答对，真正讲得清 | 「考我」全部 Strong 时 |
| `research-reread` | 追问没答明白，要重读 | 「考我」有 Important gap 时 |

## 标注颜色约定（用户在 Zotero 里划线时用）

| 颜色 | Zotero 色值 | 含义 | 进笔记的哪一节 |
|---|---|---|---|
| 红 | `#ff6666` | 最核心的观点（比黄色更核心） | 「一句话」；Claim–Evidence 的 Claim 列放最前面，标 ★ |
| 黄 | `#ffd400` | 核心论点 / insights | Claim–Evidence 的 Claim 列；insight 也写进「一句话」和 Research opportunities |
| 绿 | `#5fb236` | 证据：实验结果、数据、benchmark、rubric | Claim–Evidence 的 Evidence 列；benchmark / rubric 同时记进 Key parameters |
| 蓝 | `#2ea8e5` | 方法、机制、算法 | Mechanism；方法步骤、算法记进 `Methods/` 概念页 |
| 橙 | `#f19837` | 背景知识、领域现状 | 背景与领域现状 |
| 紫 | `#a28ae5` | 能用到我的研究 | 和我的研究有什么关系、Research opportunities |

其他颜色（粉、灰）没有约定含义：遇到时按内容自己判断归到哪一节。

**便签**（Zotero 阅读器里的「添加笔记」/ 文本框，内容是用户自己写的）有单独一套颜色含义，优先级高于划线：

| 颜色 | Zotero 色值 | 用户写的是 | 进笔记的哪一节 |
|---|---|---|---|
| 红 | `#ff6666` | 读懂后的核心 insights、观点 | 「一句话」和 Claim–Evidence 的 Claim 列，标「我的 insight」 |
| 紫 | `#a28ae5` | 研究 idea：问题和思考 | Research opportunities；值得单独展开的问题在 `Research Questions/` 建页 |
| 黄 | `#ffd400` | 待办：稍后核实或动手试 | 「待办核对结果」，见流程六 |

便签的其他颜色没有约定含义，按内容判断。Limitations / Contradictions 由 Claude 读全文时自己总结，不依赖颜色。

读标注：`curl -s 'http://localhost:23119/api/users/0/items/<PDF附件key>/children?format=json'`，每条有 `annotationType`（highlight / underline / note / image）、`annotationColor`、`annotationText`（划的原文）、`annotationComment`（用户写的评论）、`annotationPageLabel`（页码）。用户的评论优先级高于 Claude 自己的总结。标注可能在原版 PDF，也可能在双语版（`*-dual`），两个附件都要查。

**自动同步**：紫色便签另外汇总到 `Research Questions/研究 idea 便签汇总.md`，黄色便签汇总到 `待核对.md`，每条带勾选框，用户打的勾同步时保留。Obsidian 插件 Zotero Annotation Sync（`.obsidian/plugins/zotero-annotation-sync/`）每 30 秒检查一次 Zotero。标注一变，就把原文、页码、评论按颜色写进对应论文笔记的「## Zotero 标注（自动同步）」小节；还没有笔记的论文会按模板新建。这一节夹在 `<!-- zotero-sync:start ... -->` 和 `<!-- zotero-sync:end -->` 之间，**由插件整体覆盖，Claude 和用户都不要在里面写东西**。整理标注时把这一节当原始材料：提炼进 Claim–Evidence、Mechanism 等小节，写在标记外面。插件设置里的「颜色含义」「便签颜色含义」要和上面两张表保持一致（设置存在插件文件夹的 `data.json`，可以直接改，插件会重新读取并按新含义重写笔记）。改颜色时三处一起改：插件设置、本文件、`标注颜色速查.md`。

## 我的研究现状

挑论文、写「相关性」「能否迁移」时，以 `我的研究现状.md` 为准。用户没更新它时，提醒一句。

## 流程一：「今天读哪篇」

1. 读 `我的研究现状.md`。
2. 列出 Zotero 里 `research-unread` 和 `research-reread` 的论文（标题、年份、摘要）。
3. 推荐 1～3 篇，每篇说清：能回答我现在的哪个问题、建议精读全文还是只看某几节（具体到节名）。

## 流程二：「精读 <论文名 / PDF 路径>」

1. 在 Zotero 里找到这篇和它的 PDF。提醒用户把标签改成 `research-reading`。
2. 如果装了 `/paper` skill（安装时附带，见安装说明）：调 `/paper read <PDF路径>`，生成双栏批注网页到 `Annotated/`（左边英文原文 + 高亮，右边中文批注），高亮颜色用上面「标注颜色约定」那六种。没装就跳过这一步，直接读 PDF 写笔记。
3. 读用户的标注：先看笔记里自动同步的「Zotero 标注」小节，没有这一节就用本地接口读（见「标注颜色约定」）。按颜色归到对应小节，标注页码；用户写的评论原样保留并标「我的批注」。没有标注就跳过这一步。
4. 按 `Templates/论文笔记模板.md` 写 `Paper Notes/<一作姓-年份-关键词>.md`，七项都要填：Research question / Claim–Evidence / Key parameters / Mechanism / Limitations / Contradictions / Research opportunities。每条结论标页码或章节。
5. 跨论文沉淀：论文里重要的机制、方法、参数、矛盾，分别在 `Mechanisms/` `Methods/` `Parameters/` `Contradictions/` 下建或更新一页（一个概念一页），用 `[[论文笔记名]]` 互相链接。已有的页面只追加，不覆盖。
6. 研究空白规则：论文**自己声称**的研究空白，只记成 candidate gap，写进 `Research Gaps/`，状态标 `candidate`，并写明来自哪篇。至少两篇独立论文都支持时，才改成 `confirmed`。
7. 在笔记末尾留 1～3 个追问，例如：作者说的机制有直接证据吗？有没有别的解释？这个方法为什么能 / 不能用到我的研究上？
8. 结束时告诉用户：网页路径（有的话）、笔记路径、把标签改成 `research-deepread`。

只想整理标注、不要完整精读时，用户会说「整理 <论文> 的标注」：只做第 3 步，追加到已有笔记（没有就按模板新建），不跑 `/paper read`。

## 流程三：「考我 <论文名>」

1. 取出这篇笔记末尾的追问，一次问一个，**先让用户自己答**，不要先给答案。
2. 每题评一个等级并简短说理由：`Strong understanding` / `Partially correct` / `Important gap`。
3. 把问题、用户的回答、等级和补充讲解记进笔记的「追问记录」一节。
4. 全部 Strong → 让用户把标签改成 `research-verified`；有 Important gap → 改成 `research-reread`，并说清下次重读看哪几节。

## 流程四：「翻译 <论文> <章节>」

Zotero 里已经能划词翻译、整篇双语对照（见 `新手指南.md` 第三节）。这里只做重点章节的**逐段对照翻译**：一段英文原文、紧跟一段中文，术语第一次出现时括号保留英文。写进该论文笔记的「重点段落对照」一节，不另建文件。

## 流程五：「周复盘」

1. 找出本周新建或改动过的论文笔记和概念页。
2. 按 `Templates/周复盘模板.md` 写 `Weekly Reviews/<YYYY>-W<周数>.md`：
   - STOP：哪些不用继续看
   - CONTINUE：哪些方向继续读
   - VERIFY：哪些结论还要验证
   - TRANSFER：哪些方法能用到我的研究
   - CREATE：出现了什么新问题（新问题同时写进 `Research Questions/`）
3. 附带跨论文观察：哪些 mechanism 反复出现、哪些参数常出现、哪些论文结果互相冲突、哪些 candidate gap 可以升级成 confirmed。
4. 最后一句话总结：我到底理解了什么、哪些还没搞懂、下一步准备做什么。

## 流程六：「核对待办」

1. 读 `待核对.md` 里没打勾的条目（黄色便签），每条都带论文和位置。
2. 逐条核实：查论文原文、查资料；和用户自己的代码有关时，先问代码在哪个文件夹，**只读代码，不改、不提交**。
3. 结论写进对应论文笔记的「待办核对结果」一节，每条写：便签原话、查了什么（代码写到 `文件:行号`）、结论（成立 / 部分成立 / 不成立 / 还不能确定）、下一步建议。
4. 告诉用户哪几条核对完了，让用户在 `待核对.md` 里打勾。

## 规则

- 笔记文件名：`一作姓-年份-关键词`，例如 `Yao-2023-ReAct`。
- 笔记顶部用 YAML 属性（见模板），方便 Obsidian 按状态、年份筛选。
- 不确定的内容写「待核实」，不要编页码和数字。
