// 不需要 Obsidian 和 Zotero：用假的接口和内存笔记库跑一遍同步。运行：node tests/test_plugin.js
const assert = require("assert"), Module = require("module"), path = require("path");

const ann = (key, type, color, text, comment, sort, parent = "ATT00001") => ({ key, data: {
  key, itemType: "annotation", parentItem: parent, annotationType: type, annotationColor: color,
  annotationText: text, annotationComment: comment, annotationPageLabel: "3", annotationSortIndex: sort,
  annotationPosition: JSON.stringify({ pageIndex: 2, rects: [[0, 0, 10, 10]] }) } });
const zotero = { version: "1", anns: [
  ann("ANNGREEN", "highlight", "#5fb236", "accuracy < 90% costs $5", "", "2"),
  ann("ANNYELLO", "highlight", "#ffd400", "main claim", "my comment", "1"),
  ann("ANNPINK1", "highlight", "#e56eee", "pink text", "", "3"),
  ann("NOTEPURP", "note", "#a28ae5", "", "idea one", "4"),
] };
const papers = {
  PAPER001: { key: "PAPER001", title: "Learning to Read: A Study", date: "2025-03",
    creators: [{ creatorType: "author", firstName: "Ada", lastName: "Li" }] },
  // 标题里的 LaTeX 会把 YAML 弄坏（反斜杠没转义）
  PAPER002: { key: "PAPER002", title: "$\\mathcal{O}(n)$ Attention for $a<b$", date: "2024-01",
    creators: [{ creatorType: "author", firstName: "Bo", lastName: "Wu" }] },
};
let requests = 0;
async function requestUrl({ url }) {
  requests++;
  const p = new URL(url).pathname.replace("/api/users/0", "");
  const res = (json, total) => ({ json, headers: { "last-modified-version": zotero.version, "total-results": String(total) } });
  if (p === "/items") return res(zotero.anns, zotero.anns.length);
  let m = p.match(/^\/items\/(ATT\d+)$/);
  if (m) return res({ data: { key: m[1], parentItem: m[1] === "ATT00002" ? "PAPER002" : "PAPER001" } }, 1);
  m = p.match(/^\/items\/(PAPER\d+)$/);
  if (m) return res({ data: papers[m[1]] }, 1);
  if (/^\/items\/PAPER\d+\/children$/.test(p)) return res([], 0);
  throw new Error("unexpected " + p);
}
class TFile { constructor(p, s) { this.path = p; this.src = s; this.basename = path.basename(p, ".md"); } }
const notices = [];
class Notice { constructor(msg) { notices.push(msg); } }
class Plugin { constructor(app) { this.app = app; } async loadData() { return null; } async saveData(d) { this.saved = JSON.parse(JSON.stringify(d)); } }
const obsidian = { Plugin, PluginSettingTab: class {}, Setting: class {}, Notice, requestUrl, TFile,
  normalizePath: (p) => p.replace(/^\/+|\/+$/g, "") || "/", loadPdfJs: async () => { throw new Error("no pdf in test"); } };
const load = Module._load;
Module._load = (name, ...rest) => (name === "obsidian" ? obsidian : load(name, ...rest));

const files = new Map(), folders = new Set();
let frontmatter = {}; // 测试 5 用：模拟 Obsidian 读不到 frontmatter
const app = { metadataCache: { getFileCache: (f) => frontmatter[f.path] }, vault: {
  getMarkdownFiles: () => [...files.values()], cachedRead: async (f) => f.src, read: async (f) => f.src,
  getAbstractFileByPath: (p) => files.get(p) || (folders.has(p) ? { path: p } : null),
  createFolder: async (p) => { folders.add(p); },
  create: async (p, s) => { if (files.has(p)) throw new Error("already exists " + p); const f = new TFile(p, s); files.set(p, f); return f; },
  process: async (f, fn) => { f.src = fn(f.src); } } };

(async () => {
  const M = require("../assets/obsidian-plugin/main.js");
  const I = M._internals;
  for (const name of ["buildSectionIndex", "sectionOfAnnotation", "pageBox", "isTranslated", "setSections", "renderBlock", "renderAggregate", "checkedKeys", "upsertBlock", "noteName", "fillTemplate", "parseLegend", "cleanComment", "START", "END", "HEADING"]) {
    assert(name in I, "导出的测试接口缺 " + name);
  }

  // ---- 纯函数 ----
  assert.strictEqual(I.cleanComment("p<0.05 且 n>30 才成立"), "p&lt;0.05 且 n&gt;30 才成立");
  assert.strictEqual(I.cleanComment("<b>重点</b> and <i>it</i>"), "**重点** and *it*");
  assert.strictEqual(I.cleanComment("x<sup>2</sup><br>next"), "x2\nnext");
  assert.strictEqual(I.cleanComment("a &amp; b"), "a & b");
  for (const [name, yes] of [["Deep Residual Learning.pdf", false], ["Monocular Depth.pdf", false], ["Individual Tasks.pdf", false],
    ["paper.dual.pdf", true], ["paper.mono.pdf", true], ["paper.zh-CN.dual.pdf", true], ["paper.DUAL.pdf", true]])
    assert.strictEqual(I.isTranslated({ filename: name }), yes, name);
  assert.strictEqual(I.isTranslated({ filename: "x.pdf", title: "Paper (Dual)" }), false);

  const tpl = "---\ntitle:\nauthors:\nyear:\nzotero: zotero://select/library/items/\npdf: zotero://open-pdf/library/items/\nstatus:\n---\n\n# {{title}}\n";
  const filled = I.fillTemplate(tpl, papers.PAPER002, "PAPER002", "ATT00002", "reading");
  const titleLine = filled.split("\n").find((l) => l.startsWith("title:"));
  assert.strictEqual(JSON.parse(titleLine.slice(7)), papers.PAPER002.title, "标题要写成合法的 YAML 双引号字符串");
  assert(filled.includes("zotero: zotero://select/library/items/PAPER002"));
  assert(filled.includes("$\\mathcal{O}(n)$ Attention for $a<b$"), "正文标题里的 $ 原样保留");
  const noFmKey = I.fillTemplate("---\ntitle:\n---\n\n# {{title}}\n", papers.PAPER001, "PAPER001", "ATT00001", "reading");
  assert(noFmKey.includes("zotero: zotero://select/library/items/PAPER001"), "模板缺 zotero 行要补上");
  assert(noFmKey.includes("pdf: zotero://open-pdf/library/items/ATT00001"));
  assert(noFmKey.indexOf("---", 3) > noFmKey.indexOf("zotero:"), "补的 zotero 行要在 frontmatter 里");
  const dollar = I.fillTemplate("---\ntitle: $&\n---\n", { title: "$& $1 $$" }, "K", "A", "reading");
  assert(dollar.includes('title: "$& $1 $$"'), "标题里的 $& 不能被当成替换符");

  // 标记不成对：不动文件
  const broken = "x\n\n" + I.HEADING + "\n\n" + I.START + "\n- old\n\n## 我的想法\n别动我\n";
  assert(I.upsertBlock(broken, "NEW").error);
  // CRLF 和单换行也能找到旧小节
  const crlf = "# hi\r\n\r\n" + I.HEADING + "\r\n" + I.START + "\r\n- old\r\n" + I.END + "\r\n\r\n## 我的想法\r\n别动\r\n";
  const u = I.upsertBlock(crlf, "NEW");
  assert(!u.error && u.changed && u.text.startsWith("# hi\r\n") && u.text.endsWith("## 我的想法\r\n别动\r\n") && u.text.split("NEW").length === 2);
  // 用户自己的待办不算打勾；跨行不算
  const aggSrc = "# t\n\n- [x] 我自己的待办\n\n## 自动汇总（来自 Zotero 便签）\n\n" + "<!--- -->" +
    "<!-- zotero-sync:start 说明 -->\n### [[a]]\n\n- [ ] x" + " [方法](zotero://open-pdf/library/items/ATT?page=1&annotation=AAA111)\n- [x] y [方法](zotero://open-pdf/library/items/ATT?page=1&annotation=BBB222)\n" + I.END + "\n";
  assert.deepStrictEqual([...I.checkedKeys(aggSrc)], ["BBB222"]);

  // ---- 完整同步 ----
  const plugin = new M(app);
  plugin.addSettingTab = plugin.addCommand = plugin.addRibbonIcon = () => {};
  app.workspace = { onLayoutReady: () => {} }; // 不启动定时器，下面手动同步
  await plugin.onload();

  // 1. 新论文自动建笔记，按颜色顺序分组
  await plugin.sync({});
  const note = files.get("Paper Notes/Li-2025-Learning-Read.md");
  assert(note, "应该新建笔记，实际有：" + [...files.keys()]);
  assert(note.src.includes("zotero: zotero://select/library/items/PAPER001"));
  const at = (s, f = note) => { const i = f.src.indexOf(s); assert(i >= 0, "缺少：" + s); return i; };
  assert(at("🟣 研究 idea") < at("🟡 核心论点") && at("🟡 核心论点") < at("🟢 证据") && at("🟢 证据") < at("⚪ 其他颜色"));
  at("我的批注：my comment"); at("accuracy &lt; 90% costs \\$5"); at("[第 3 页](zotero://open-pdf/library/items/ATT00001?page=3&annotation=ANNYELLO)");
  const agg = files.get("Research Questions/研究 idea 便签汇总.md");
  assert(agg.src.includes("- [ ] idea one"));
  assert(files.has("待核对.md"));

  // 2. Zotero 没变化时只查一次接口，什么都不写
  const before = note.src; requests = 0;
  await plugin.sync({});
  assert.strictEqual(requests, 1); assert.strictEqual(note.src, before);

  // 3. 自己写的内容和打过的勾，在下一次同步后都还在；改了路径也认得出
  note.src = note.src.replace("# Learning", "我写的开头\n\n# Learning") + "\n## 我的想法\n别动我\n";
  agg.src = agg.src.replace("- [ ] idea one", "- [x] idea one");
  files.delete(note.path); note.path = "别处/改名了.md"; note.basename = "改名了"; files.set(note.path, note);
  zotero.version = "2"; zotero.anns.push(ann("ANNBLUE1", "highlight", "#2ea8e5", "the method", "", "5"));
  await plugin.sync({});
  at("我写的开头"); at("别动我"); at("the method");
  assert(agg.src.includes("- [x] idea one") && agg.src.includes("[[改名了]]"));
  assert.strictEqual([...files.keys()].filter((p) => p.startsWith("Paper Notes/")).length, 0, "不该重复建笔记");
  assert.strictEqual(note.src.split("## Zotero 标注（自动同步）").length, 2, "同步小节只能有一份");

  // 4. 同步小节被用户改坏（少了结束标记）：这个文件不动，不删除后面的手写内容
  const saved = note.src;
  note.src = saved.replace(I.END + "\n", "") + "\n## 再写一段\n也别动\n";
  zotero.version = "3"; zotero.anns.push(ann("ANNBLUE2", "highlight", "#2ea8e5", "second method", "", "6"));
  const brokenText = note.src;
  notices.length = 0;
  await plugin.sync({});
  assert.strictEqual(note.src, brokenText, "标记不完整时不能改文件");
  assert(notices.some((n) => n.includes("标记不完整")), "要提示用户：" + notices.join(" | "));
  note.src = saved; // 用户修回来

  // 5. 标题含 LaTeX 的论文：读不到 frontmatter 时也要靠原文认出已有笔记，不重复建
  zotero.version = "4"; zotero.anns.push(ann("ANNBLUE3", "highlight", "#2ea8e5", "latex paper", "", "7", "ATT00002"));
  await plugin.sync({});
  const n2 = files.get("Paper Notes/Wu-2024-mathcal-O-n.md");
  assert(n2, "第二篇要建笔记：" + [...files.keys()]);
  zotero.version = "5"; zotero.anns.push(ann("ANNBLUE4", "highlight", "#2ea8e5", "more", "", "8", "ATT00002"));
  frontmatter[n2.path] = { frontmatter: {} }; // 模拟 Obsidian 读不出它的 YAML
  const keysBefore = [...files.keys()];
  await plugin.sync({});
  assert.deepStrictEqual([...files.keys()], keysBefore, "不能重复建笔记");
  at("more", n2);

  // 6. 标注突然全部消失：不自动清空，提示；强制重写才清空。打过的勾之后再同步还认得
  zotero.version = "6"; zotero.anns = [];
  const keep = note.src; notices.length = 0;
  await plugin.sync({});
  assert.strictEqual(note.src, keep, "0 条标注时不能清空笔记");
  assert(notices.some((n) => n.includes("0 条标注")));
  await plugin.sync({ manual: true, force: true });
  at("暂无标注");
  zotero.version = "7"; zotero.anns = [ann("NOTEPURP", "note", "#a28ae5", "", "idea one", "4")];
  await plugin.sync({});
  assert(agg.src.includes("- [x] idea one"), "便签消失再回来，之前打的勾要还在");
  at("我写的开头");

  console.log("插件测试通过");
})().catch((e) => { console.error(e); process.exit(1); });
