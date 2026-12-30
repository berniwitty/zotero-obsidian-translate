# 排查

## 划线没进 Obsidian

按顺序查：

1. Zotero 和 Obsidian 都开着吗？Obsidian 关着时不同步，下次打开会补齐。
2. 接口通吗？`curl -s -o /dev/null -w '%{http_code}\n' 'http://localhost:23119/api/users/0/items?limit=1'`：`403` 是没勾「允许此计算机上的其他应用程序与 Zotero 通讯」，`000` 是 Zotero 没开。
3. 插件开了吗？Obsidian → 设置 → 第三方插件。
4. 点左边栏的刷新图标手动同步，看弹出的提示。
5. PDF 是单独的文件、没挂在论文条目下面吗？这种不会同步，在 Zotero 里右键 PDF →「检索 PDF 的元数据」，让它有上级条目。
6. 还不行：打开开发者工具控制台（macOS `Cmd+Option+I`，其他系统 `Ctrl+Shift+I`），看 `[zotero-annotation-sync]` 开头的报错。

## 同一篇论文出现两篇笔记

插件靠笔记开头的 `zotero: zotero://select/library/items/<key>` 认论文。这一行被改掉或删掉，就会另建一篇。把正确的那行补回去，再删掉多余的笔记。

## 位置显示「第 N 页」而不是章节名

章节名来自原版 PDF 的目录，PDF 没有目录就只能显示页码。改过 Zotero 数据目录的话，在插件设置里把「Zotero 数据目录」设成那个目录，改完会自动重写已有笔记。

## 提示「同步标记不完整」

笔记里 `<!-- zotero-sync:start … -->` 和 `<!-- zotero-sync:end -->` 被改坏或删掉了一个。插件不会动这个文件（免得删掉你在后面写的内容）。把两个标记补齐、各只留一个，下次同步就恢复。

## 翻译失败

| 现象 | 原因 | 处理 |
|---|---|---|
| 右键翻译没反应 | 服务没运行 | `curl http://localhost:8890/health`，不通就看日志、重启服务 |
| `too many CID paragraphs` | 第一次用，字体等资源还没下载完 | 再翻一次 |
| `API key is required` | 那条配置的 API Key 空着 | 填上，保存后重翻 |
| 用的不是选的模型 | 设置没保存 | 保存后重翻 |
| 日志里有 429 | 请求太快 | 调低 QPS |
| `Claude Code CLI not found` | 路径填错，或者 `claude` 不在常见位置 | API URL 填 `claude-translate.sh` 的完整路径，不能用 `~`；`claude` 装在别处时在 `claude-translate.sh` 的 PATH 里加上那个目录 |
| 日志里有 `anchor not found` | pdf2zh-next 更新后代码变了，补丁打不上 | 不影响其他翻译服务；`claudecode` 仍能用，只是没有批量翻译 |

macOS 上用 `setup_pdf2zh.sh` 装的（脚本可以重复运行：已装好的部分跳过，启动脚本更新成仓库里的版本）：

```bash
tail -f ~/zotero-pdf2zh/server.log                                   # 看日志
launchctl kickstart -k gui/$(id -u)/com.zotero-pdf2zh.server          # 重启，会中断正在翻的任务
```

## 卸载翻译服务（macOS）

```bash
launchctl bootout gui/$(id -u)/com.zotero-pdf2zh.server
rm ~/Library/LaunchAgents/com.zotero-pdf2zh.server.plist
```

译文在 `~/zotero-pdf2zh/server/translated/`，确认不需要后再删整个文件夹。
