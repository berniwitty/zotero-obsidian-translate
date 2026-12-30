// Zotero Annotation Sync：把 Zotero 里的划线 / 便签自动同步进 Obsidian 论文笔记。
//
// - 通过 Zotero 本地接口只读（Zotero 要开着，并勾选「允许此计算机上的其他应用程序与 Zotero 通讯」）。
// - 每篇有标注的论文对应笔记文件夹里的一篇笔记：按 frontmatter 的 zotero 链接认，改文件名、挪位置都不影响；
//   没有就新建（有模板用模板）。
// - 只改笔记里 zotero-sync:start / zotero-sync:end 之间的部分，其余内容一律不动。
// - 定时检查 Zotero 的数据版本号，没变化就什么都不做。
// - 不需要构建：这个文件就是插件本体。

const { Plugin, PluginSettingTab, Setting, Notice, requestUrl, normalizePath, TFile, loadPdfJs } = require("obsidian");

// 笔记格式改了就加一：插件更新后第一次同步会把所有笔记按新格式重写一遍
const RENDER_VERSION = "3-section-links";

const START = "<!-- zotero-sync:start 这一节由插件根据 Zotero 标注自动生成，标注一变就整体覆盖，不要在这里手改 -->";
const END = "<!-- zotero-sync:end -->";
const HEADING = "## Zotero 标注（自动同步）";

// Zotero 阅读器的 8 个高亮颜色
const ZOTERO_COLORS = {
  "#ffd400": "黄", "#ff6666": "红", "#5fb236": "绿", "#2ea8e5": "蓝",
  "#a28ae5": "紫", "#e56eee": "粉", "#f19837": "橙", "#aaaaaa": "灰",
};

const DEFAULT_SETTINGS = {
  apiBase: "http://localhost:23119/api/users/0",
  notesFolder: "Paper Notes",
  templatePath: "Templates/论文笔记模板.md",
  intervalSec: 30,
  newNoteStatus: "reading",
  zoteroDataDir: "", // 空 = ~/Zotero；用来找 PDF 原文件、算章节名
  // 一行一个：色值 含义。顺序就是笔记里各小节的顺序。没列出的颜色归到「其他颜色」。
  colorLegend: [
    "#ff6666 🔴 最核心观点（比黄色更核心）",
    "#ffd400 🟡 核心论点 / insights",
    "#5fb236 🟢 证据：实验结果、数据、benchmark、rubric",
    "#2ea8e5 🔵 方法、机制、算法",
    "#f19837 🟠 背景知识、领域现状",
    "#a28ae5 🟣 能用到我的研究",
  ].join("\n"),
  // 便签（Zotero 里的「添加笔记」/ 文本框）单独一套含义。行尾可加「=> 文件路径」，
  // 把所有论文里这种颜色的便签汇总到一个文件，每条带勾选框。
  noteLegend: [
    "#ff6666 🔴 核心 insights（读懂后的观点）",
    "#a28ae5 🟣 研究 idea：问题与思考 => Research Questions/研究 idea 便签汇总.md",
    "#ffd400 🟡 待办：稍后核实或动手试 => 待核对.md",
  ].join("\n"),
  // 以下是运行状态，不在设置页显示
  lastVersion: null,
  syncedPapers: [],
  renderedLegend: null,
  lastCount: 0,          // 上次同步时 Zotero 里的标注条数：突然变成 0 条时先停下来
  checkedNoteKeys: [],   // 汇总文件里打过的勾（按标注 key 记）：便签暂时消失也不会丢 // 上次生成笔记时用的颜色含义；和当前不一样就全部重写
};

const STOP_WORDS = new Set(["a", "an", "the", "of", "for", "to", "in", "on", "and", "with", "via",
  "that", "towards", "toward", "is", "are", "by", "from", "at", "as", "its"]);

const FALLBACK_TEMPLATE = `---
title:
authors:
year:
zotero: zotero://select/library/items/
pdf: zotero://open-pdf/library/items/
status: reading
tags: [paper]
---

# {{title}}
`;

// 每行「色值 含义」或「色值 含义 => 汇总文件路径」，返回 [色值, 含义, 汇总文件路径或 null]
function parseLegend(text) {
  const out = [];
  for (const line of (text || "").split("\n")) {
    const m = line.trim().match(/^(#[0-9a-fA-F]{6})\s+(.+?)(?:\s*=>\s*(.+))?$/);
    if (m) out.push([m[1].toLowerCase(), m[2].trim(), m[3] ? m[3].trim() : null]);
  }
  return out;
}

// 便签 = Zotero 阅读器里的「添加笔记」和文本框，内容是自己写的
function isNote(a) {
  return a.annotationType === "note" || a.annotationType === "text";
}

function colorName(a) {
  const c = (a.annotationColor || "").toLowerCase();
  return ZOTERO_COLORS[c] || c;
}

// 标注 key → 所在章节名（同步时由 sectionLabels 填好）；查不到的标注链接名用「第 N 页」
let SECTION_OF = new Map();

function pageLink(a) {
  let page = a.annotationPageLabel || "1";
  try { page = JSON.parse(a.annotationPosition).pageIndex + 1; } catch (e) { /* 用页码标签 */ }
  const link = `zotero://open-pdf/library/items/${a.parentItem}?page=${page}&annotation=${a.key}`;
  return `[${SECTION_OF.get(a.key) || `第 ${a.annotationPageLabel || page} 页`}](${link})`;
}

// ---------- 章节名：标注在论文的哪一章 ----------
// 做法：原版 PDF 的目录（书签）记着每章标题在第几页、多高的位置；标注在哪个标题下面就属于哪章。
// 章名优先用译文 PDF 里同一位置的中文标题，取不到再查下面的常见章名表，再不行用英文原名。
// 第一章之前的内容算「摘要」。原版 PDF 没有目录就退回「第 N 页」。

const SECTION_RULES = [
  [/^abstract$/, "摘要"], [/^introduction/, "引言"], [/^related (works?|literature)/, "相关工作"],
  [/^background/, "背景"], [/^preliminar/, "预备知识"],
  [/^(methods?|methodology|approach|our approach|proposed method)$/, "方法"],
  [/^experiments?$|^experimental (setup|results|evaluation)/, "实验"], [/^results?$/, "结果"],
  [/^evaluations?$/, "评估"], [/^analysis$/, "分析"], [/^discussions?$/, "讨论"],
  [/^conclusions?/, "结论"], [/^limitations?/, "局限性"], [/^(references|bibliography)$/, "参考文献"],
  [/^appendi(x|ces)/, "附录"], [/^acknowledge?ments?$/, "致谢"],
];

// 链接文字里不能有方括号；去掉控制字符和多余空白
function tidy(s) {
  return (s || "").replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim()
    .replace(/\[/g, "(").replace(/\]/g, ")");
}

function englishSectionName(title) {
  const t = tidy(title).replace(/^\d+(\.\d+)*\.?\s+/, "");
  const k = t.toLowerCase().replace(/[^a-z ]/g, "").trim();
  for (const [re, zh] of SECTION_RULES) if (re.test(k)) return zh;
  return t;
}

// 译文里的标题去掉开头的章节号（「3 方法」「A 附录细节」）
function chineseSectionName(text) {
  const t = tidy(text).replace(/^(?:[A-Z]|\d+)(?:\.\d+)*\.?\s+(?=\S)/, "");
  return /[一-鿿]/.test(t) && t.length <= 40 ? t : null;
}

// 原版 PDF 的一级目录：[{title, page(从 0 起), y(PDF 坐标，下边为 0)}]，按阅读顺序排
async function topSections(doc) {
  let items = (await doc.getOutline()) || [];
  // 有的论文目录只有一个根节点（论文标题），章节在它下面
  while (items.length === 1 && items[0].items && items[0].items.length) items = items[0].items;
  const out = [];
  for (const item of items) {
    try {
      let dest = item.dest;
      if (typeof dest === "string") dest = await doc.getDestination(dest);
      if (!Array.isArray(dest) || dest[0] == null) continue;
      const page = typeof dest[0] === "number" ? dest[0] : await doc.getPageIndex(dest[0]);
      const kind = dest[1] && dest[1].name;
      let y = kind === "XYZ" ? dest[3] : kind === "FitH" || kind === "FitBH" ? dest[2] : null;
      if (typeof y !== "number") y = (await doc.getPage(page + 1)).view[3];
      out.push({ title: item.title || "", page, y });
    } catch (e) { /* 这一项解析不了就跳过 */ }
  }
  return out.sort((a, b) => a.page - b.page || b.y - a.y);
}

// 译文 PDF 第 page 页、位置 y 下面紧挨着的那行字（只看 [xMin, xMax) 这一栏）
async function lineBelow(doc, page, y, xMin, xMax) {
  const tc = await (await doc.getPage(page + 1)).getTextContent();
  const hits = tc.items.filter((it) => it.str && it.transform
    && it.transform[4] >= xMin - 1 && it.transform[4] < xMax
    && it.transform[5] <= y + 2 && it.transform[5] >= y - 50);
  if (!hits.length) return "";
  const b0 = Math.max(...hits.map((it) => it.transform[5]));
  return hits.filter((it) => Math.abs(it.transform[5] - b0) <= 2)
    .sort((p, q) => p.transform[4] - q.transform[4]).map((it) => it.str).join("");
}

async function pageBox(doc) {
  const v = (await doc.getPage(1)).view;
  return { pages: doc.numPages, width: v[2] - v[0], height: v[3] - v[1] };
}

// 给一篇论文建章节索引。orig / trans 是已打开的 pdf.js 文档（trans 可为空）
async function buildSectionIndex(orig, trans) {
  const sections = await topSections(orig);
  if (!sections.length) return null;
  const box = await pageBox(orig);
  let tbox = null;
  if (trans) {
    tbox = await pageBox(trans);
    if (tbox.pages !== box.pages) tbox = null; // 交替页等版式对不上，不取中文标题
  }
  for (const s of sections) {
    let zh = null;
    if (tbox) {
      // 左右对照版：译文在右半边；单语版：整页
      const dual = tbox.width > box.width * 1.5;
      const xMin = dual ? box.width : 0, xMax = dual ? tbox.width : tbox.width + 1;
      try { zh = chineseSectionName(await lineBelow(trans, s.page, s.y * tbox.height / box.height, xMin, xMax)); } catch (e) { /* 用英文 */ }
    }
    s.label = zh || englishSectionName(s.title);
  }
  return { sections, box };
}

// 标注（在 annBox 版式的 PDF 上）属于哪一章
function sectionOfAnnotation(index, annBox, position) {
  const pos = typeof position === "string" ? JSON.parse(position) : position;
  if (!pos || typeof pos.pageIndex !== "number" || !pos.rects || !pos.rects.length) return null;
  let page = pos.pageIndex;
  if (annBox.pages === index.box.pages * 2) page = Math.floor(page / 2); // 交替页双语版
  else if (annBox.pages !== index.box.pages) return null;
  const top = pos.rects[0][3] * index.box.height / annBox.height;
  let label = "摘要";
  for (const s of index.sections) {
    if (s.page < page || (s.page === page && s.y >= top - 2)) label = s.label;
    else break;
  }
  return label;
}

// pdf2zh 生成的译文：文件名带 .zh-CN. / dual / mono
function isTranslated(att) {
  // pdf2zh 生成的译文：文件名带 .zh-CN. 或以 .dual.pdf / .mono.pdf 结尾。
  // 不能只按子串找，不然 "Residual"、"Monocular" 这类原版论文会被当成译文。
  const name = `${att.filename || ""} ${att.title || ""}`;
  return /\.zh(-CN)?\.|[._-](dual|mono)(?=\.pdf|\s|$)/i.test(name);
}

function bySortIndex(a, b) {
  return (a.annotationSortIndex || "").localeCompare(b.annotationSortIndex || "");
}

// 按颜色分组：返回 [[含义, 条目, 汇总路径]...]，没列出的颜色放最后一组
function groupByLegend(items, legend, otherLabel) {
  const groups = new Map(legend.map(([c]) => [c, []]));
  const other = [];
  for (const a of items) {
    const c = (a.annotationColor || "").toLowerCase();
    (groups.has(c) ? groups.get(c) : other).push(a);
  }
  return [...legend.map(([c, label, agg]) => [label, groups.get(c), agg]), [otherLabel, other, null]];
}

function oneLine(s) {
  return (s || "").replace(/\s+/g, " ").trim();
}

// 防止原文里的 < 被当成 HTML、$ 被当成公式
function escapeMd(s) {
  return s.replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\$/g, "\\$");
}

// 便签评论是 HTML：<b> 转成加粗，其余标签去掉
function cleanComment(s) {
  // 便签评论是 HTML，但只认 Zotero 编辑器会写出的几种标签：加粗、斜体、上下标、换行、段落。
  // 其余尖括号（比如「p<0.05 且 n>30」）是用户写的文字，原样保留并转义。
  let t = (s || "").replace(/<br\s*\/?>|<\/p>/gi, "\n");
  t = t.replace(/<\/?(b|strong)>/gi, "**").replace(/<\/?(i|em)>/gi, "*");
  t = t.replace(/<\/?(sub|sup)>/gi, "");
  t = t.replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
  return escapeMd(t.replace(/\n{2,}/g, "\n").trim());
}

function header(headers, name) {
  const key = Object.keys(headers || {}).find((k) => k.toLowerCase() === name.toLowerCase());
  return key ? headers[key] : undefined;
}

// 便签：内容就是自己写的评论
function noteLines(a, prefix, showColor) {
  const color = showColor ? `（${colorName(a)}）` : "";
  const body = cleanComment(a.annotationComment || a.annotationText) || "（空便签）";
  return [`- ${prefix}` + body.replace(/\n/g, "\n  ") + `${color} ${pageLink(a)}`];
}

// 划线：原文 + 划线时写的评论
function highlightLines(a, showColor) {
  const color = showColor ? `（${colorName(a)}）` : "";
  const text = a.annotationType === "image" ? "（框选的图 / 表，回 Zotero 查看）"
    : a.annotationType === "ink" ? "（手绘标记，回 Zotero 查看）"
    : escapeMd(oneLine(a.annotationText));
  const comment = cleanComment(a.annotationComment);
  const out = [`- ${text}${color} ${pageLink(a)}`];
  if (comment) out.push("  - 我的批注：" + comment.replace(/\n/g, "\n    "));
  return out;
}

function renderBlock(anns, legend, noteLegend) {
  const sorted = [...anns].sort(bySortIndex);
  const notes = sorted.filter(isNote), marks = sorted.filter((a) => !isNote(a));
  const lines = [HEADING, "", START,
    `> 便签 ${notes.length} 条，划线 ${marks.length} 条。每条末尾是它所在的章节，点一下跳回 Zotero 里的那条标注。`, ""];
  for (const [label, items] of groupByLegend(notes, noteLegend, "其他颜色（没有约定含义）")) {
    if (!items.length) continue;
    lines.push(`### 📝 便签 · ${label}（${items.length}）`, "");
    for (const a of items) lines.push(...noteLines(a, "", !noteLegend.some(([c]) => c === (a.annotationColor || "").toLowerCase())));
    lines.push("");
  }
  for (const [label, items] of groupByLegend(marks, legend, "⚪ 其他颜色（没有约定含义）")) {
    if (!items.length) continue;
    lines.push(`### ${label}（${items.length}）`, "");
    for (const a of items) lines.push(...highlightLines(a, label.startsWith("⚪")));
    lines.push("");
  }
  lines.push(END);
  return lines.join("\n");
}

function emptyBlock() {
  return [HEADING, "", START, "> 暂无标注。", END].join("\n");
}

const AGG_HEADING = "## 自动汇总（来自 Zotero 便签）";
const AGG_START = "<!-- zotero-sync:start 由插件汇总所有论文里这种颜色的便签；可以打勾（同步时会保留），其余手改会被覆盖 -->";

// 汇总文件：按论文分组，每条带勾选框；checked 是之前打过勾的标注 key
function renderAggregate(entries, checked) {
  const total = entries.reduce((n, e) => n + e.items.length, 0);
  const lines = [AGG_HEADING, "", AGG_START,
    total ? `> 共 ${total} 条，来自 ${entries.length} 篇论文。处理完一条就打勾。` : "> 暂无。", ""];
  for (const { name, items } of entries) {
    lines.push(`### [[${name}]]`, "");
    for (const a of items) lines.push(...noteLines(a, checked.has(a.key) ? "[x] " : "[ ] ", false));
    lines.push("");
  }
  lines.push(END);
  return lines.join("\n");
}

const START_RE = /<!-- zotero-sync:start[^>]*-->/g;
const END_RE = /<!-- zotero-sync:end -->/g;

function escRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// 自动同步小节在原文里的范围。开始 / 结束标记各一个、且开头在前才算数。
// 返回 { from, to }、{ none: true }（还没生成过）或 { error }（标记被改坏了：不写这个文件，免得删掉用户写的内容）。
// 标题、开头标记、正文之间允许换行数不同（CRLF、格式化工具都能兼容）。
function blockRange(src, heading) {
  const starts = [...src.matchAll(START_RE)].map((m) => m.index);
  const ends = [...src.matchAll(END_RE)].map((m) => m.index);
  if (!starts.length && !ends.length) return { none: true };
  if (starts.length !== 1 || ends.length !== 1 || ends[0] < starts[0]) return { error: "开始 / 结束标记不成对" };
  const from0 = starts[0], to = ends[0] + "<!-- zotero-sync:end -->".length;
  const m = src.slice(0, from0).match(new RegExp(escRe(heading) + "[ \\t]*(?:\\r?\\n[ \\t]*)+$"));
  return { from: m ? m.index : from0, to };
}

// 只在自动汇总区里找打过的勾，用户自己写在别处的待办不算
function checkedKeys(src) {
  const keys = new Set();
  const r = blockRange(src, AGG_HEADING);
  if (r.none || r.error) return keys;
  for (const m of src.slice(r.from, r.to).matchAll(/^[ \t]*- \[[xX]\] [^\n]*[?&]annotation=([A-Za-z0-9]+)\)[ \t]*$/gm)) keys.add(m[1]);
  return keys;
}

// 返回 { text, changed, error? }
function upsertBlock(src, block, heading = HEADING) {
  const r = blockRange(src, heading);
  if (r.error) return { text: src, changed: false, error: r.error };
  if (r.none) {
    const text = src.replace(/\s*$/, "") + (src.trim() ? "\n\n" : "") + block + "\n";
    return { text, changed: text !== src };
  }
  const text = src.slice(0, r.from) + block + src.slice(r.to);
  return { text, changed: text !== src };
}

function noteName(paper, key) {
  const creators = paper.creators || [];
  const first = creators.find((c) => c.creatorType === "author") || creators[0] || {};
  const last = first.lastName || first.name || "Unknown";
  const year = ((paper.date || "").match(/\d{4}/) || [])[0];
  const title = (paper.title || "Untitled").split(/[:：]/)[0];
  const words = (title.match(/[A-Za-z0-9-]+/g) || []).filter((w) => !STOP_WORDS.has(w.toLowerCase())).slice(0, 3);
  const parts = [last, year, words.join("-") || key].filter(Boolean);
  return parts.join("-").replace(/[\\/:*?"<>|#^[\]]/g, "");
}

// YAML 双引号字符串（和 JSON 兼容）：标题里有 LaTeX 反斜杠、引号、冒号也不会把属性弄坏
function yamlStr(v) {
  return JSON.stringify(v == null ? "" : String(v));
}

function fillTemplate(tpl, paper, paperKey, attKey, status) {
  const authors = (paper.creators || []).map((c) => [c.firstName, c.lastName || c.name].filter(Boolean).join(" ")).join(", ");
  const year = ((paper.date || "").match(/\d{4}/) || [])[0] || "待核实";
  // 替换值一律用函数给，标题里的 $&、$1 之类不会被当成替换符
  const set = (src, key, val) => {
    const re = new RegExp("^" + key + ":.*$", "m");
    return re.test(src) ? src.replace(re, () => `${key}: ${val}`) : src;
  };
  let out = tpl;
  out = set(out, "title", yamlStr(paper.title));
  out = set(out, "authors", yamlStr(authors));
  out = set(out, "year", year);
  out = set(out, "status", status);
  out = set(out, "zotero", `zotero://select/library/items/${paperKey}`);
  out = set(out, "pdf", `zotero://open-pdf/library/items/${attKey}`);
  // 模板里没有 zotero / pdf 这一行就补上，不然下次同步认不出这篇笔记，会再建一篇
  const missing = [["zotero", `zotero://select/library/items/${paperKey}`], ["pdf", `zotero://open-pdf/library/items/${attKey}`]]
    .filter(([k]) => !new RegExp("^" + k + ":", "m").test(tpl));
  if (missing.length) {
    const fm = out.match(/^---\r?\n[\s\S]*?\r?\n---/);
    const lines = missing.map(([k, v]) => `${k}: ${v}`).join("\n");
    if (fm) {
      const at = fm.index + fm[0].lastIndexOf("\n---");
      out = out.slice(0, at) + "\n" + lines + out.slice(at);
    } else {
      out = `---\ntitle: ${yamlStr(paper.title)}\nauthors: ${yamlStr(authors)}\nyear: ${year}\n${lines}\nstatus: ${status}\n---\n\n` + out;
    }
  }
  out = out.replace(/\{\{title\}\}/g, () => paper.title || "");
  return out.replace(/\s*$/, "\n");
}

module.exports = class ZoteroAnnotationSync extends Plugin {
  async onload() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
    this.syncing = false;
    this.attCache = new Map();
    this.addSettingTab(new SettingTab(this.app, this));
    this.addCommand({ id: "sync-now", name: "立即同步 Zotero 标注", callback: () => this.sync({ manual: true }) });
    this.addCommand({ id: "resync-all", name: "全部重写 Zotero 标注（忽略版本号）", callback: () => this.sync({ manual: true, force: true }) });
    this.addRibbonIcon("refresh-cw", "同步 Zotero 标注", () => this.sync({ manual: true }));
    this.app.workspace.onLayoutReady(() => {
      this.sync({});
      this.restartTimer();
    });
  }

  // data.json 被外部改了（比如 Claude 改了颜色含义）：重新读设置，颜色变了就全部重写
  async onExternalSettingsChange() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
    this.restartTimer();
    this.sync({});
  }

  restartTimer() {
    if (this.timer) window.clearInterval(this.timer);
    const sec = Math.max(10, Number(this.settings.intervalSec) || 30);
    this.timer = window.setInterval(() => this.sync({}), sec * 1000);
    this.registerInterval(this.timer);
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }

  async api(path) {
    // 分页取全，返回 [数据, Last-Modified-Version]
    const base = this.settings.apiBase.replace(/\/$/, "");
    let items = [], start = 0, version = null;
    for (;;) {
      const sep = path.includes("?") ? "&" : "?";
      // Zotero 会直接断开带浏览器 User-Agent 的请求（Obsidian 就是），要带这个头声明是本机程序
      const r = await requestUrl({
        url: `${base}${path}${sep}format=json&limit=100&start=${start}`,
        headers: { "Zotero-Allowed-Request": "1" },
        throw: true,
      });
      version = header(r.headers, "Last-Modified-Version") || version;
      const data = r.json;
      if (!Array.isArray(data)) return [data, version];
      items = items.concat(data);
      start += data.length;
      const total = Number(header(r.headers, "Total-Results") || 0);
      if (!data.length || start >= total) return [items, version];
    }
  }

  async findNote(paperKey) {
    const needle = `zotero://select/library/items/${paperKey}`;
    const re = new RegExp("^zotero:[ \\t]*[\"']?" + escRe(needle) + "[\"']?[ \\t]*\\r?$", "m");
    for (const f of this.app.vault.getMarkdownFiles()) {
      const cache = this.app.metadataCache.getFileCache(f);
      const z = cache && cache.frontmatter && cache.frontmatter.zotero;
      if (typeof z === "string" && z.trim() === needle) return f;
      // 属性里明确指向别的论文：不是这篇
      if (typeof z === "string" && z.trim() && z.trim() !== needle) continue;
      // 属性读不到（标题里的 LaTeX 让 YAML 不合法、启动时索引还没建好…）就直接读原文找那一行
      const src = await this.app.vault.cachedRead(f);
      if (re.test(src)) return f;
    }
    return null;
  }

  async ensureFolder(path) {
    if (!path || this.app.vault.getAbstractFileByPath(path)) return;
    await this.app.vault.createFolder(path);
  }

  async createNote(paper, paperKey, attKey) {
    const folder = normalizePath(this.settings.notesFolder || "/");
    await this.ensureFolder(folder === "/" ? "" : folder);
    const tplFile = this.app.vault.getAbstractFileByPath(normalizePath(this.settings.templatePath || ""));
    const tpl = tplFile instanceof TFile ? await this.app.vault.read(tplFile) : FALLBACK_TEMPLATE;
    const name = noteName(paper, paperKey);
    // 重名（同名论文、上次建到一半）就加 key，再不行加序号；绝不往已有文件里写
    const candidates = [`${name}.md`, `${name}-${paperKey}.md`, ...Array.from({ length: 20 }, (_, i) => `${name}-${paperKey}-${i + 2}.md`)];
    const path = normalizePath(`${folder}/${candidates.find((c) => !this.app.vault.getAbstractFileByPath(normalizePath(`${folder}/${c}`)))}`);
    return this.app.vault.create(path, fillTemplate(tpl, paper, paperKey, attKey, this.settings.newNoteStatus));
  }

  async writeBlock(file, block, heading = HEADING) {
    let changed = false, problem = null;
    await this.app.vault.process(file, (src) => {
      const out = upsertBlock(src, typeof block === "function" ? block(src) : block, heading);
      if (out.error) { problem = out.error; return src; }
      changed = out.changed;
      return out.text;
    });
    if (problem) {
      this.problems = (this.problems || 0) + 1;
      this.lastProblem = `${file.path}：${problem}`;
      console.warn(`[zotero-annotation-sync] ${this.lastProblem}。没有改动这个文件，请检查 <!-- zotero-sync:start --> 和 <!-- zotero-sync:end --> 是否各只有一个。`);
    }
    return changed;
  }

  // 把所有论文里某种颜色的便签汇总到一个文件；保留之前打过的勾
  async writeAggregate(path, label, entries) {
    path = normalizePath(path.endsWith(".md") ? path : path + ".md");
    let file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) {
      const dir = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
      await this.ensureFolder(dir);
      file = await this.app.vault.create(path, `# ${label}\n`);
    }
    // 文件里的勾 + 以前记下来的勾（便签暂时不在了，勾也还留着）
    const stored = new Set(this.settings.checkedNoteKeys || []);
    const changed = await this.writeBlock(file, (src) => {
      for (const k of checkedKeys(src)) stored.add(k);
      return renderAggregate(entries, stored);
    }, AGG_HEADING);
    this.settings.checkedNoteKeys = [...stored];
    return changed;
  }

  // 附件在本机的 PDF 路径；不是 PDF 或找不到返回 null
  attachmentPath(att) {
    const path = require("path"), os = require("os"), fs = require("fs");
    if (att.contentType !== "application/pdf") return null;
    let p = null;
    if (att.linkMode === "linked_file" && att.path && path.isAbsolute(att.path)) p = att.path;
    else if (att.filename) p = path.join(this.settings.zoteroDataDir || path.join(os.homedir(), "Zotero"), "storage", att.key, att.filename);
    return p && fs.existsSync(p) ? p : null;
  }

  async openPdf(p) {
    const fs = require("fs");
    if (!this.pdfjs) this.pdfjs = await loadPdfJs();
    return this.pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(p)), isEvalSupported: false }).promise;
  }

  // 返回 Map(标注 key → 章节名)。按论文的 PDF 文件和修改时间缓存，出错的论文就不给章节名
  async sectionLabels(byPaper) {
    const fs = require("fs");
    const out = new Map();
    if (!this.sectionCache) this.sectionCache = new Map();
    for (const [paperKey, anns] of byPaper) {
      try {
        const [children] = await this.api(`/items/${paperKey}/children`);
        const pdfs = children.map((c) => c.data).filter((d) => d.itemType === "attachment")
          .map((d) => ({ d, p: this.attachmentPath(d) })).filter((x) => x.p);
        const orig = pdfs.find((x) => !isTranslated(x.d));
        if (!orig) continue;
        const trans = pdfs.find((x) => isTranslated(x.d) && /mono/i.test(`${x.d.filename} ${x.d.title}`))
          || pdfs.find((x) => isTranslated(x.d));
        const stamp = pdfs.map((x) => `${x.p}:${fs.statSync(x.p).mtimeMs}`).join("|");
        let entry = this.sectionCache.get(paperKey);
        if (!entry || entry.stamp !== stamp) {
          const docs = [];
          try {
            const o = await this.openPdf(orig.p); docs.push(o);
            const t = trans ? await this.openPdf(trans.p) : null; if (t) docs.push(t);
            const index = await buildSectionIndex(o, t);
            // 每个附件的版式（页数、页面大小），用来把标注位置换算到原版
            const boxes = new Map();
            for (const x of pdfs) {
              const doc = x === orig ? o : x === trans ? t : await this.openPdf(x.p);
              if (doc !== o && doc !== t) docs.push(doc);
              boxes.set(x.d.key, await pageBox(doc));
            }
            entry = { stamp, index, boxes };
          } finally {
            for (const d of docs) try { await d.destroy(); } catch (e) { /* 忽略 */ }
          }
          this.sectionCache.set(paperKey, entry);
        }
        if (!entry.index) continue;
        for (const a of anns) {
          const box = entry.boxes.get(a.parentItem);
          if (!box) continue;
          try {
            const label = sectionOfAnnotation(entry.index, box, a.annotationPosition);
            if (label) out.set(a.key, label);
          } catch (e) { /* 这条用页码 */ }
        }
      } catch (e) {
        console.warn("[zotero-annotation-sync] 章节名计算失败，用页码代替", paperKey, e);
      }
    }
    return out;
  }

  async sync({ manual = false, force = false }) {
    if (this.syncing) return;
    this.syncing = true;
    this.problems = 0;
    try {
      let anns, version;
      try {
        [anns, version] = await this.api("/items?itemType=annotation");
      } catch (e) {
        if (manual) new Notice("连不上 Zotero：请打开 Zotero，并在 设置 → 高级 勾选「允许此计算机上的其他应用程序与 Zotero 通讯」。");
        return;
      }
      const legendKey = RENDER_VERSION + "\n" + this.settings.colorLegend + "\n---\n" + this.settings.noteLegend
        + "\n---\n" + (this.settings.zoteroDataDir || "");
      const legendChanged = this.settings.renderedLegend !== legendKey;
      if (!force && !legendChanged && version && version === this.settings.lastVersion) {
        if (manual) new Notice("Zotero 标注没有变化。");
        return;
      }

      // Zotero 偶尔会返回空列表（库还没加载完、换电脑后还没同步下来…）。之前有标注、这次突然 0 条就先不动，
      // 免得把所有笔记的同步小节和打过的勾清空。确认真的删光了可以跑「全部重写」。
      if (!anns.length && (this.settings.lastCount || 0) > 0 && !force) {
        new Notice("Zotero 这次返回 0 条标注，可能有异常，本次没有改动任何笔记。确认标注真的都删掉了，可以运行「全部重写」。");
        return;
      }

      // 标注 → 附件 → 论文（每次重新查，刚补了上级条目的 PDF 才能认到）
      this.attCache = new Map();
      const byPaper = new Map(), attOf = new Map();
      for (const { data: a } of anns) {
        if (!this.attCache.has(a.parentItem)) {
          const [att] = await this.api(`/items/${a.parentItem}`);
          this.attCache.set(a.parentItem, att.data.parentItem || null);
        }
        const paperKey = this.attCache.get(a.parentItem);
        if (!paperKey) continue;
        if (!byPaper.has(paperKey)) byPaper.set(paperKey, []);
        byPaper.get(paperKey).push(a);
        if (!attOf.has(paperKey)) attOf.set(paperKey, a.parentItem);
      }

      SECTION_OF = await this.sectionLabels(byPaper);
      const legend = parseLegend(this.settings.colorLegend);
      const noteLegend = parseLegend(this.settings.noteLegend);
      let created = 0, updated = 0, failed = 0;
      const fileOf = new Map();
      const all = new Set([...byPaper.keys(), ...(this.settings.syncedPapers || [])]);
      for (const paperKey of all) {
        // 一篇出错不影响其他论文
        try {
          let file = await this.findNote(paperKey);
          if (!byPaper.has(paperKey)) {
            if (file && (await this.writeBlock(file, emptyBlock()))) updated++;
            continue;
          }
          if (!file) {
            const [paper] = await this.api(`/items/${paperKey}`);
            file = await this.createNote(paper.data, paperKey, attOf.get(paperKey));
            created++;
          }
          fileOf.set(paperKey, file);
          if (await this.writeBlock(file, renderBlock(byPaper.get(paperKey), legend, noteLegend))) updated++;
        } catch (e) {
          failed++;
          console.error("[zotero-annotation-sync] 这篇同步失败，已跳过", paperKey, e);
        }
      }

      // 便签汇总文件
      for (const [color, label, aggPath] of noteLegend) {
        if (!aggPath) continue;
        const entries = [];
        for (const [paperKey, anns] of byPaper) {
          const items = anns.filter((a) => isNote(a) && (a.annotationColor || "").toLowerCase() === color).sort(bySortIndex);
          if (items.length && fileOf.has(paperKey)) entries.push({ name: fileOf.get(paperKey).basename, items });
        }
        entries.sort((a, b) => a.name.localeCompare(b.name));
        if (await this.writeAggregate(aggPath, label.replace(/^\S+\s+/, ""), entries)) updated++;
      }

      this.settings.lastVersion = version;
      this.settings.renderedLegend = legendKey;
      this.settings.syncedPapers = [...byPaper.keys()];
      this.settings.lastCount = anns.length;
      await this.saveSettings();
      if (this.problems) {
        new Notice(`有 ${this.problems} 篇笔记的同步标记不完整，已跳过没有改动（${this.lastProblem}）。`);
      } else if (manual || created || updated || failed) {
        new Notice(`Zotero 标注已同步：新建 ${created} 篇笔记，更新 ${updated} 篇。` + (failed ? `有 ${failed} 篇失败，详情见开发者工具控制台。` : ""));
      }
    } catch (e) {
      console.error("[zotero-annotation-sync]", e);
      new Notice("Zotero 标注同步出错，详情见开发者工具控制台（macOS 按 Cmd+Option+I，Windows / Linux 按 Ctrl+Shift+I）。");
    } finally {
      this.syncing = false;
    }
  }
};

class SettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const { containerEl } = this;
    const s = this.plugin.settings;
    containerEl.empty();
    // 输入框失焦或按回车时才写进设置并保存：免得改到一半正好碰上定时同步，按没写完的内容去建文件
    const commitOn = (t, key, opts = {}) => {
      const commit = async () => {
        const raw = t.getValue();
        const v = opts.number ? (Number(raw) || opts.number.fallback) : raw.trim();
        if (v === s[key]) return;
        s[key] = v;
        await this.plugin.saveSettings();
        if (opts.after) opts.after();
      };
      t.inputEl.addEventListener("change", commit);
      t.inputEl.addEventListener("blur", commit);
    };
    const text = (key, opts = {}) => (t) => {
      t.setValue(s[key] == null ? "" : String(s[key]));
      if (opts.rows) t.inputEl.rows = opts.rows;
      if (opts.cols) t.inputEl.cols = opts.cols;
      commitOn(t, key, opts);
    };

    new Setting(containerEl).setName("论文笔记文件夹").setDesc("新建的论文笔记放在这里。已有笔记按 frontmatter 里的 zotero 链接识别，放在哪都能找到。")
      .addText(text("notesFolder"));
    new Setting(containerEl).setName("笔记模板").setDesc("新建笔记用的模板路径；找不到就用内置的简单模板。模板里的 title / authors / year / zotero / pdf / status 这几行会自动填；缺少 zotero / pdf 行会自动补上。")
      .addText(text("templatePath"));
    new Setting(containerEl).setName("检查间隔（秒）").setDesc("每隔多久看一次 Zotero 有没有新标注。没有变化时几乎不耗资源。")
      .addText(text("intervalSec", { number: { fallback: 30 }, after: () => this.plugin.restartTimer() }));
    new Setting(containerEl).setName("新笔记的 status").addText(text("newNoteStatus"));
    new Setting(containerEl).setName("颜色含义").setDesc("一行一个：色值 含义，顺序就是笔记里各小节的顺序。Zotero 色值：黄 #ffd400 红 #ff6666 绿 #5fb236 蓝 #2ea8e5 紫 #a28ae5 粉 #e56eee 橙 #f19837 灰 #aaaaaa。改完后已有笔记会自动按新含义重新分组。")
      .addTextArea(text("colorLegend", { rows: 8, cols: 50 }));
    new Setting(containerEl).setName("便签颜色含义").setDesc("便签（Zotero 里的「添加笔记」和文本框）单独一套含义，写法同上。行尾加「=> 文件路径」，会把所有论文里这种颜色的便签汇总到那个文件，每条带勾选框，打的勾同步时会保留。")
      .addTextArea(text("noteLegend", { rows: 5, cols: 50 }));
    new Setting(containerEl).setName("Zotero 本地接口地址").setDesc("一般不用改。")
      .addText(text("apiBase"));
    new Setting(containerEl).setName("Zotero 数据目录").setDesc("用来找 PDF 原文、算标注所在的章节。留空 = 默认的 ~/Zotero。改过或换了电脑后改这里，改完会自动重写已有笔记。")
      .addText(text("zoteroDataDir"));
    new Setting(containerEl).setName("立即全部重写").setDesc("忽略版本号，把所有论文的标注小节重新生成一遍。")
      .addButton((b) => b.setButtonText("全部重写").onClick(() => this.plugin.sync({ manual: true, force: true })));
  }
}

// 给离线测试用
module.exports._internals = { buildSectionIndex, sectionOfAnnotation, pageBox, isTranslated, setSections: (m) => { SECTION_OF = m; }, renderBlock, renderAggregate, checkedKeys, upsertBlock, noteName, fillTemplate, parseLegend, cleanComment, START, END, HEADING };
