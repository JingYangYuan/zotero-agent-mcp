# Changelog

## 0.99.1 — 2026-12-25

**Zotero 11 多窗口伴读修复、全库脚注/引用/排版深度修复与设置页译文一键修复**

- **Zotero 11 多窗口与分类切换修复**：
  - 分类页打开伴读后点击其余分类自动切换上下文；支持 Zotero 11 多个独立窗口各自打开伴读且互不干扰。
- **MinerU 清洗与全库脚注识别修复（`R014`–`R021`）**：
  - 解决按页重启圈码脚注（如 `①②③`）误判为 `reference`、跨页 `byGlobal` 串配、`quote` 脚注与 `Notes`/`Endnotes` 尾注误分类、`Bibliography` 副标题中断与裸 URL 拆断等问题。
  - 新增 `R017`–`R021` 规则（清理脏 `<sub>` 切分、非数学 `\*` 转义、PUA 字符、中文开引号多余空格、`$i \ t$` 与正文末尾粘连 CNKI 水印），扩展多出版商水印过滤与俄文 `Список источников` 识别；`contentListToBlocks` 补齐 `table_footnote`/`image_footnote`/`chart` 保留。
  - 新增 `applyCleanOps` 护栏（无参考文献标题时禁止将圈码脚注标为 `reference`、`fix_text` 改标题同步 `section`）、`reconcileMissingMarkdownChunks` 防垃圾回填/防乱序、`reconcileMissingReferences` 锚点页码重算与 `cleanStats.normalizedText` 独立统计。
- **全库引用识别与链接精度大幅提升**：
  - 修复连字符姓氏/机构缩写（`Ben-Ner`、`Peticca-Harris`、`EU-OSHA` 等）、特殊拉丁字符与撇号归一化、中点/域名/无空格机构名匹配。
  - 支持括号内 `YEAR (and|or|&|和|与|及|或|、|亦见) Author` 多引拆分（如 `4F7HX9WP` 英文与译文双链）、中文定位语与尾随说明剥离、括号上限放宽至 `520` 字符、`[2002]`/`1944/2001`/`2016a,b`/`et. al`、`extractNarrativeAuthor` 逗号防吞并与第一作者精确顺序加权。
  - 改进 `buildReferenceMap` 年份提取（保留 `<https://...>` URL、排除年代/区间/`No. 12077`/期刊期号/访问日期、支持全角标点与 `年`/`《「『【`/`载` 边界、ISO 日期、双年份、`forthcoming`/`in press`/`n.d.`、`ditto` 扩展与 `U.S.`/`D. S. Evans`/西里尔文作者），排除 `N. D.` 误判 `n.d.`。
  - 支持同 `<sup>` 内连续多方括号及混合页码（`[1][2]12[3]`），屏蔽数学闭区间 `$[0,1]$` 误链。
- **设置页译文健康度提示与「一键修复」**：
  - 打开设置页后台只读扫描全部已缓存译文并简洁提示损坏篇数；提供单个「一键修复」按钮（先扫描再按类型安全修复：移除中文错译缓存、重译严重错位/孤儿堆积篇目、局部损坏仅重译损坏块，支持中途停止并自动复扫）。

## 0.99.0 — 2026-12-24

**统一整合为单 XPI（`Zotero-Agent-Zotero`），版本号对齐 `0.99.0`，深度打通 `Zotero-Agent` 与 `Agent-Zotero`**

- **单 XPI 合一与仓库整合**：
  - 仓库迁至 `JingYangYuan/zotero-agent-zotero`（本地归档路径 `/Volumes/AI/_归档/zotero-agent-zotero`），npm 包名继续保持 `zotero-agent-mcp` 不变（`npx zotero-agent-mcp` 零中断）。
  - 单一 `.xpi`（`build/zotero-agent-zotero.xpi`，插件 ID 保留 `zotero-agent-mcp@yjy.dev` 以无缝继承已有偏好设置）同时运行 `Zotero.AgentMCP` 与 `Zotero.AgentZotero`，并按固定顺序注册两个独立设置面板（`Zotero-Agent` → `Agent-Zotero`）。
  - `bootstrap.js` 合并两套 Zotero 7–11 沙箱兼容逻辑（`loadSubScriptWithOptions`、`AbortController` 兜底、安全的 `Components`/`Cu` 访问与 `chrome://` 注册）。
- **设置页风格、顺序与命名对齐**：
  - `Zotero-Agent` 第二区块标题统一为「全文解析」，新增 MinerU「测试」按钮、`MinerU 模型`（VLM/Pipeline）、`文档语言`、`强制 OCR`（默认开 防 CNKI 字体层缺字）与校验提示行；连接测试失败时补充 `<pre>` 详情区；`input` 实时保存 Token。
  - 两边置顶 11 个客户端统一使用简洁显示名（`Antigravity` / `Codex` / `Gemini`）。
  - `clients.json` 为 `antigravity` 补齐 `skillDir`（`~/.gemini/config/skills/zotero-agent`）。
- **P0 — MinerU 双向同步与全文缓存复用（消除重复计费）**：
  - `Zotero-Agent` 与 `Agent-Zotero` 双向同步 MinerU Token 及解析参数（`model_version`、`language`、`is_ocr`、`mineruApiUrl`）。
  - `Zotero-Agent` 调用 MinerU 时不再硬编码参数，补传 `is_ocr`（默认 `true`），并提供 `testMineruToken()`。
  - `zotero_get_fulltext` 新增 `source` 参数（`auto` | `agent-zotero` | `bilingual` | `translation` | `zotero` | `mineru`）：`auto` 优先复用 `Agent-Zotero` 精校 `doc.json` 与 MinerU 缓存（保留 `[bXXXX]` 锚点）；`bilingual`/`translation` 直接读取双语对照或纯中文译文（缓存优先，回退条目下的双语附件/笔记）。
  - `Agent-Zotero` 在云端提交前也会反向复用 `Zotero-Agent` 的 MinerU Markdown 缓存。
- **P1 — 结构化伴读资产透传（零新增工具数）**：
  - `childrenJSON` 为子附件与子笔记补齐 `tags`、`title` 与 `role`（`agent-zotero-fulltext` / `agent-zotero-bilingual` / `agent-zotero-note`）。
  - 新增 `GET /zotero-agent-mcp/item/:key/companion`，并在 `zotero_get_item` 的 `include` 中新增 `"companion"`，一次返回解析引擎、块数、译文进度、章节 `toc`、核心术语表 `glossary` 与伴读会话摘要。
  - `/ping` 新增 `companion: { installed, enabled, version }` 与 `mineruConfigured`。
- **文档与测试**：
  - 统一 `tools/build.sh`（打包 5 份内嵌源码并校验 Python/双 XHTML/全部 JS）与 `tools/install.sh`（安装统一 XPI 并清理旧独立 `agent-zotero@yjy.dev.xpi`）。
  - 更新 `tools/test_mcp_pagination.mjs` 与 `tools/test_agent_zotero.mjs`，同步 `plugin/skill/SKILL.md` 与 `README.md`。

## 0.9.0 — 2026-12-23

**Zotero 11 适配与 MCP 工具精简重构（34 → 11）**

- **Zotero 11（Firefox 153 ESR）兼容适配**：
  - `manifest.json` 的 `strict_max_version` 升级为 `11.*`。
  - `bootstrap.js` 改用 `Services.scriptloader.loadSubScriptWithOptions(..., { target, allowUnsafeURL: true })`（保留旧版回退），适配 Firefox 153 对 `jar:` / `file:` 子脚本的安全策略（Bug 1974213），并在 `shutdown()` 完整卸载全部内嵌脚本模块。
  - `prefs.js` 将 XUL `hidden` / `disabled` 切换统一改为 `toggleAttribute(...)` 布尔存在性操作，适配 Firefox 153 XUL 布尔属性变更。
- **MCP 工具逻辑重构（34 → 11 工具，零功能缩水，不保留旧名别名）**：
  - **只读（6）**：`zotero_info`（聚合 ping / libraries / schema / versions / tags / searches）、`zotero_collections`（树与按名检索合一）、`zotero_search`（聚合条件检索 / 最近修改 / 集合与根库未分类遍历 / 回收站 / 执行保存检索）、`zotero_get_item`（支持 `include: ["children","annotations","path"]` 并发聚合返回）、`zotero_get_fulltext`、`zotero_cite`。
  - **非破坏性写入（4）**：`zotero_add_item`（支持附带 `note` 建初始子笔记）、`zotero_update_item`（统一改元数据/作者/类型/回收站恢复、全量或增量标签、集合归属、笔记、挂载附件、写全文索引）、`zotero_manage_collection`（创建/更新/恢复集合）、`zotero_saved_search`（创建/更新保存检索）。
  - **破坏性删除（1）**：`zotero_delete`（统一 `item` / `collection` / `tags` / `saved_search` 删除入口，条目与集合默认进回收站）。
  - `--tools` 档位更新：`full`（11 工具）/ `core`（7 工具）/ 新增 `readonly`（6 只读工具）；HTTP 层 34 个 `/zotero-agent-mcp/*` 路由保持不变。
- **移除本地访问令牌**：去掉 Zotero-Agent 本地 Bearer 令牌生成、存储、401 校验与客户端令牌比对，直接依赖 Zotero `127.0.0.1` 本地回环与 Host 防护，保留各功能作用域开关、库白名单与外部 MinerU OCR API Token。
- **向后兼容加固与 OCR 修复**：恢复 MinerU 临时目录所需的 `randomString` 辅助函数；为 `bootstrap.js` 的 `loadSubScriptWithOptions`、`Subprocess.jsm` 及 `attachmentHash`/`attachmentMD5` 添加 Zotero 7–11 兜底；桥接器静默透传可选 `--token`/`ZOTERO_AGENT_TOKEN` 以便兼容旧 `v0.8.x` 插件；调用已移除旧工具名时返回对应的 `v0.9.0` 迁移提示（不影响 `tools/list` 体积）。
- **脚本修正与测试同步**：`tools/install.sh` 支持等待 Zotero 完全退出并清除 `prefs.js` 中的构建缓存键以触发 Zotero 10/11 重扫；`tools/test_api.sh` 调整保存检索测试顺序使其独立运行即可 88/88 通过；彻底重写 `plugin/skill/SKILL.md` 为 11 工具路由指南。

## 0.8.1 — 2026-12-06

**DeepSeek Harness 安装说明、行高统一、已连接优先排序**

- DeepSeek Harness 行新增「说明」按钮：弹窗说明 dsh 通过 `@deepseek-ai/dsh-mcp-client` 插件接入 MCP，并给出复制 YAML、追加到 `~/.dsh/config.yaml`、重启、`/mcp` 验证的完整步骤。
- 所有客户端行统一 `min-height: 28px`，未安装/手动配置行不再比已接入行矮，列表节奏一致。
- 客户端动态排序：已接入的永远排在未连接之前；置顶的 11 个客户端在各自组内保持原有顺序，状态变化后自动重排。

## 0.8.0 — 2026-12-06

**显示名改为 Zotero-Agent、四语言界面、客户端分层收纳**

- 插件显示名、设置面板标题与 skill 中的界面名改为 **Zotero-Agent**（插件 ID `zotero-agent-mcp@yjy.dev` 与 npm 包名不变，升级不换身份）。
- 高级展开区新增界面语言：简体中文 / 繁體中文 / English / 日本語；存 `uiLang` 偏好，首次使用跟随 Zotero locale。所有面板文案与动态状态均已覆盖。
- 接入列表分为两层：第一层固定为 Claude、Antigravity、Codex、Gemini、WorkBuddy、Pi、DeepSeek Harness、ZCode、MiniMax Code、Kimi Code、OMP；其余 11 个收进「更多客户端」折叠行。
- 新增 MiniMax Code：写入 `~/.minimax/mcp.json` 的 `mcpServers`（自动合并）。
- 新增 DeepSeek Harness：其 MCP 配置为 `~/.dsh/config.yaml`（YAML），无法安全自动合并，行内提供「复制配置」按钮，复制可直接追加的 YAML 片段。
- `clients.json` 扩到 22 个客户端；测试对 manual 客户端跳过配置路径断言。

## 0.7.12 — 2026-12-06

**修复父集合级联恢复首次调用失效、delete_tags 事务错误**

- `Zotero.Collection` 的 `deleted` getter 在赋值后、保存前仍返回旧值（10.0 的实现里 `_getLatestField` 的结果被丢弃）。此前 `restoring = !col.deleted` 在首次恢复时得到 `false`，整段级联清理被跳过；改为按请求的布尔值判断。
- `Zotero.Tags.purge()` 内部调用 `Zotero.DB.requireTransaction()`，0.7.10 直接调用会抛 `Not in transaction`；现在用 `Zotero.DB.executeTransaction` 包裹。

## 0.7.11 — 2026-12-06

**集合级联恢复后刷新对象缓存**

- 直接 SQL 清除 `deletedCollections` 不会通知 Zotero 的对象缓存，恢复的子集合在内存中仍带 `deleted:true`，后续 `findCollection` 会误报 404。级联恢复后对涉及的集合执行 `reload(["primaryData"])`。

## 0.7.10 — 2026-12-06

**收尾三项：父集合级联恢复、delete_tags 空关联 500、versions 分页确认**

- `zotero_update_collection {deleted:false}` 恢复父集合时，用 SQL 遍历整棵集合树并清除所有后代的 `deletedCollections` 记录；`getDescendents()` 会跳过回收站子集合，不能作为恢复依据。
- `zotero_delete_tags` 先区分有无关联条目的标签：有条目的走 `removeFromLibrary`，无条目的用 `Tags.purge()` 直接清理，避开 Zotero 在空 `itemIDs` 上 `UPDATE ... IN ()` 的 500（此前属于“标签已删但报错”的部分成功）。
- `zotero_versions` 的 `limit`/`offset` 在 0.7.9 的工具 schema 中已存在（全新桥进程验证通过）；若客户端仍看不到，重启 MCP 客户端或改用本地 node 桥 / `npx -y zotero-agent-mcp@0.7.10`，旧进程不会热更新 tools/list。

## 0.7.9 — 2026-12-06

**补全全文检索 + 集合筛选**

- 同时传 `q`（`mode=everything`）与 `collection` 时，先按父条目判断集合归属；此前附件级全文命中没有集合归属，会被集合过滤器丢弃。

## 0.7.8 — 2026-12-06

**修复全文检索只返回元数据命中**

- `zotero_search(mode=everything)` 此前把 `Zotero.Search` 返回的附件级全文命中用 `isRegularItem()` 全部丢弃，导致只命中全文（含中文 CJK 2-gram）的条目搜不到。现在先把附件/笔记命中映射回父条目，再去重、过滤、分页。
- 文档修正：`ocr:"force"` 返回 `pending`，之后 `auto` 读取通常为 `fulltext-cache`；`mineru-cache` 仅在 Zotero 索引写回失败时出现，`sourceType:"mineru"` 不可达。
- 测试补充：全文探针写入后用 `mode=everything` 断言能返回父条目。

## 0.7.7 — 2026-12-06

**按 34 工具全量测试报告修复集合、缓存、附件与分页问题**

### 集合回收站
- `zotero_update_collection {deleted:false}` 现在可以恢复已删集合：查找集合时包含回收站（`deletedCollections`），不再误报 404。
- `zotero_delete_collection` 默认仍是进回收站（非永久），`permanent:true` 才 `eraseTx()`；对已在回收站的集合也能永久删除。
- 布尔参数严格解析：`permanent:"false"` / `deleted:"false"` 不再被真值强转成 `true`（此前字符串 `"false"` 会误触发永久删除）。
- 恢复父集合时一并恢复其回收站中的子集合，与 Zotero 界面的恢复行为一致。
- `zotero_get_trash` 新增 `collections` 与 `collectionTotal`，回收站里的集合可见。

### MinerU 缓存与 OCR
- 修复缓存键：Zotero 10 的 `attachmentMD5` 是异步 getter，之前被字符串化成 `[object Promise]`，导致替换 PDF 后仍命中旧缓存。改用文件 `size + mtime` 指纹，替换文件即失效。
- `ocr:"force"` 现在真正重跑：同时忽略 Zotero 原文缓存与已有 MinerU 缓存，重新提交解析；运行中的任务不会重复提交。
- 解压 MinerU 结果 zip 中的图片到 `<数据目录>/zotero-agent-mcp/mineru/<key>-<fp>/images/`，并把 Markdown 里的 `images/xxx` 改写成本地 `file://` 路径，不再悬空。
- 文档口径修正：后台完成后再次读取通常返回 `sourceType:"fulltext-cache"`（已写回索引）；`ocr:"force"` 会真正重跑并返回 `pending`，之后 `auto` 读取通常仍是 `fulltext-cache`，`mineru-cache` 仅在索引写回失败时出现，`mineru` 不可达。

### 附件入库保护
- `zotero_attach_file` / `zotero_add_item(path)` 入库前校验：超过 500MB 拒绝（413 `file_too_large`）；PDF 检查 `%PDF-` 头与 `%%EOF` 尾，损坏或不完整的 PDF 直接拒绝（415 `invalid_pdf`），避免 Zotero 全文索引在坏文件上失控。

### 分页
- `zotero_versions` 新增 `limit`（默认 500，最大 5000）与 `offset`，返回 `total` / `hasMore` / `nextOffset`；`type=fulltext` 不再一次倒出近 2000 条。
- 中文全文检索：Zotero 的 CJK 2-gram 索引本身正常，但插件把附件级命中过滤掉了；修复见 0.7.8。

## 0.7.6 — 2026-12-06

**设置页最终精简**

- MinerU 链接改为点击事件直接调用 `Zotero.launchURL`，不依赖 `text-link` 元素，Zotero 7/10 均可点击。
- 移除「附件不在本机时自动下载」与「OCR 结果写回索引」两个勾选项；两项行为固定开启，不再读取偏好开关。

## 0.7.5 — 2026-12-06

**修复设置页链接不可点击**

- 0.7.4 使用的 `class="text-link"` 在 Zotero 10 下只是普通文本；改用 Zotero 自带的 `zotero-text-link` 元素（`<label is="zotero-text-link" href=...>`），点击后由系统浏览器打开 <https://mineru.net/apiManage>。

## 0.7.4 — 2026-12-06

**设置页精简**

- 「全文与附件」区块的长说明文字改为 MinerU API 管理页链接：<https://mineru.net/apiManage>。

## 0.7.3 — 2026-12-06

**修复 `ocr:"force"` 无法重新提交失败任务**

- 失败的任务记录会保留用于报错，但此前 `ocr:"force"` 仍命中该记录，继续返回 `ocr_timeout` / `ocr_failed`。
- 现在 `ocr:"force"` 会清除失败记录并提交新的 MinerU batch；正在运行的任务不会被重复提交。

## 0.7.2 — 2026-12-06

**MinerU OCR 改为后台任务（600 秒上限）**

- `zotero_get_fulltext` 提交 OCR 后立即返回 `{status:"pending", jobId, mineruState, deadlineMs}`，不再要求调用方等待或按 20–30 秒轮询。
- 插件在 Zotero 进程内每 10 秒轮询 MinerU；解析完成后自动下载结果 zip、写 Markdown 缓存并写回 Zotero 全文索引，期间 agent 可以继续其他工作。
- 超过 600 秒未完成则标记失败，调用方收到 `502 ocr_timeout`；传 `ocr:"force"` 可重新提交。轮询连续失败 6 次（约 1 分钟）也会失败并记录原因。
- 任务状态持久化在 `<数据目录>/zotero-agent-mcp/mineru-jobs.json`，Zotero 重启后下一次调用会续跑同一个 `batch_id`。

## 0.7.1 — 2026-12-06

**修复 MinerU 上传 403（SignatureDoesNotMatch）**

- MinerU 返回的 OSS 预签名上传 URL 把空 `Content-Type` 纳入签名；0.7.0 上传时显式带了 `application/pdf`，签名不匹配，PUT 返回 403，表现为 `502 ocr_network: Uploading the PDF to MinerU failed (HTTP 403)`。
- 上传改为不发送 `Content-Type`（利用 `Zotero.HTTP` 对 `multipart/form-data` 头部的删除分支），与 MinerU 官方 Python 示例的 `requests.put(file_url, data=f)` 行为一致。
- 上传失败信息现在带 OSS 错误码（如 `SignatureDoesNotMatch`），便于定位。

## 0.7.0 — 2026-12-06

**扫描件自动 OCR（MinerU）与附件按需下载**

### 扫描件 OCR
- `zotero_get_fulltext` 新增 `ocr` 参数（`auto` / `force` / `never`，默认 `auto`）：PDF 没有文字层时自动调用 [MinerU 精准解析 API v4](https://mineru.net/apiManage/docs) 识别，返回 `sourceType: "mineru"`。
- MinerU 是异步任务：首次调用上传 PDF 并返回 `status: "pending"`，之后用同一 `key` 再次调用会轮询同一个 `batch_id`，不会重复提交或重复计费；识别结果缓存到 `<数据目录>/zotero-agent-mcp/mineru/`。
- 识别文本按设置写回 Zotero 全文索引（`ocrWriteIndex`，默认开），Zotero 界面内也能搜到；群组只读库自动跳过，返回 `indexed: false`。
- 修复 `getFulltext` 补索引后未重新读取 `.zotero-ft-cache`、导致首次索引成功的附件仍报 `415 extraction_unavailable` 的缺陷。
- 新增错误码：`502 ocr_auth_failed` / `502 ocr_failed` / `502 ocr_network` / `413 ocr_too_large` / `504 download_timeout`。

### 附件按需下载
- `404 file_missing` 不再直接失败：存储型附件（`imported_file` / `imported_url`）缺失时，调用 `Zotero.Sync.Runner.downloadFile` 触发 Zotero 自身按需下载，Zotero Storage 与 WebDAV 均适用，下载完成后再返回本地路径。
- 该兜底接入 `/item/:key/file`、`/item/:key/path` 与全文读取；错误信息带上 `linkMode`、同步协议、`verified` 与失败原因，便于定位「未登录 / 文件从未上传 / linked file 失效」。
- 下载最长等待 120 秒，超时返回 `504 download_timeout`（下载在后台继续，重试会复用同一任务）。

### 设置面板
- 新增「全文与附件」区块：MinerU Token（掩码显示，仅存本机）、附件自动下载开关、OCR 写回索引开关。
- MinerU Token 同时备份到 `<数据目录>/zotero-agent-mcp/mineru-token`，重装/升级插件后自动恢复，无需重输。

### 测试
- `tools/test_api.sh`、`tools/test_bridge.mjs` 的全文断言固定传 `ocr=never`，避免在已配置 Token 的机器上触发真实 OCR 费用。

## 0.6.5 — 2026-12-06

**修复 Zotero 10 兼容性：`Item#getItemTypeName` 已被移除**

- `plugin/zotero-agent-mcp.js`：新增 `typeName()` 兜底，优先调用 `item.getItemTypeName()`，不存在时回退到 `Zotero.ItemTypes.getName(item.itemTypeID)`。
- 修复 Zotero 10.0.10 下 `zotero_add_item` / `zotero_update_item` / `zotero_get_item` 返回 500 `item.getItemTypeName is not a function` 的问题。
- 兼容旧版 Zotero（`getItemTypeName` 仍存在），无需迁移。

## 0.6.4 — 2026-12-06

**全面排查并修复 MCP 桥接与后端参数别名不一致、字段静默丢弃及条目类型更新缺陷**

### 参数兼容与静默丢弃修复
- 修复用户反馈及全量自查中发现的参数别名兼容问题：桥接层（`bridge/zotero-agent-mcp.mjs`）同时兼容 `snake_case` 与 `camelCase`/常见别名传入：
  - `zotero_add_item`、`zotero_update_item`、`zotero_search`、`zotero_get_schema` 均兼容 `item_type` 与 `itemType`（含 `fields.itemType`）；并在 `zotero_add_item` schema 中提示常用示例（`e.g. journalArticle`）。
  - `zotero_add_item` 兼容 `parent_key`/`parentKey`、`include_ancestors`/`includeAncestors`、`attachment_title`/`attachmentTitle`。
  - `zotero_get_fulltext` 兼容 `max_chars`/`maxChars`；`zotero_search`、`zotero_search_collections`、`zotero_get_tags` 兼容 `query`/`q`。
  - 需传 `key` 的工具兼容 `item_key`/`itemKey`、`collection_key`/`collectionKey`/`collection`、`search_key`/`searchKey`；缺少 `key` 时直接返回可读错误提示，而非请求 `/item/undefined`。
  - `zotero_add_note` 兼容 `html`/`note`/`content`/`text`；`zotero_create_collection` / `zotero_update_collection` 兼容 `parent`/`parent_key`/`parentKey`。
- 后端（`plugin/zotero-agent-mcp.js`）同步修复：
  - `zotero_update_item` 新增支持通过 `item_type`/`itemType` 修改既有条目类型，并修复仅传 `fields.title` 时标题更新被静默忽略的 bug。
  - `applyItemFields` 跳过 `itemType`/`item_type` 避免污染 `skippedFields`；`applyItemCreators` 兼容 `creator_type`/`first_name`/`last_name`。
  - `hCreateItem` 返回体补充 `itemType` 字段；`hSearch`、`hFulltext`、`hNote`、`hTag`、`hSetItemCollections`、`hCreateCollection`、`hUpdateCollection`、`hSearchCollections`、`hTags`、`hSchema` 均支持直接 HTTP 传入 `snake_case` / `camelCase` 别名。

## 0.6.3 — 2026-11-26

**MCP 数据完整拉取与分页修复 / 根集合与未分类枚举 / 实际使用优化**

### 分页与数据完整性修复
- 全部列表工具与 HTTP 端点（`zotero_search`、`zotero_recent`、`zotero_get_collection_items`、`zotero_get_trash`、`zotero_run_search`、`zotero_search_collections`、`zotero_get_tags`）统一支持 `offset` 与更大的 `limit`（常规上限 `500`，传 `compact=true` 时上限提升至 `1000`；`zotero_get_tags` 上限 `5000` 且支持 `query` 过滤）。
- 分页响应统一返回 `total`、`offset`、`limit`、`hasMore`、`nextOffset` 元字段，并使用确定性倒序排序（`dateModified DESC, key DESC`），彻底解决此前单页上限 100 条且无法翻页的问题。

### 根库、未分类与递归集合浏览
- `zotero_get_collection_items` 新增 `key="root"` / `"all"`（遍历全库所有常规条目，包括未归入子集合的根级条目）及 `key="unfiled"`（仅未分类条目）。
- `zotero_get_collection_items` 与 `zotero_search` 新增 `recursive=true` 递归包含子集合条目（自动去重），集合名/路径支持 URL 解码及 `"Parent / Child"` 完整路径匹配。
- `zotero_collections` 在每个集合节点返回直接条目数 `itemCount` 与含子集合的去重总条目数 `totalItemCount`，并在顶层返回 `totalItems` 与 `unfiledItems`。
- 通过 `zotero_add_item`、`zotero_update_item` 或 `zotero_set_item_collections`（`add`/`replace`）将文献归入子分类时，自动向上逐级加入直到第一层级父分类（保证上下级分类文献数一致；如需禁用可传 `includeAncestors: false`）。
- `zotero_recent` 新增 `unfiled=true`、`offset` 与 `compact=true`。

### 其它真实使用问题优化
- 新增 `compact=true` 精简投影模式（剥离长摘要与 `extra` 等大字段），大幅降低大批量拉取时的上下文占用。
- `zotero_search` 允许省略 `query`（在传入 `tag`、`item_type` 或 `collection` 时纯筛选检索）。
- 修复 `zotero_add_item` 仅传 `fields.title` 而省略顶层 `title` 时被错误拒绝或丢失标题的问题；将标签/集合写入上限与 `zotero_delete_tags` 批量上限由 50 提升至 200；`childrenJSON` 子笔记返回新增 `totalChars` 与 `truncated` 提示。

## 0.6.2 — 2026-11-26

**面板体验修复 / 20 个 Agent 客户端覆盖 / 移除限流**

### 修复与体验改进
- 修复设置面板「启用服务」复选框未绑定持久化的 `zotero-agent-mcp.enabled` 偏好导致重新打开面板时取消勾选的 bug。
- 移除偏好面板顶部的重复 `Zotero-Agent-MCP` 标题（Zotero 设置页标题栏已显示），保留紧凑的版本号、运行状态与接口地址行。
- 「接入 agent」卡片内置显著的「未在列表中的客户端？手动接入」指引区块，支持一键复制本地 `node` 通用 `mcpServers` JSON、复制 `npx` 配置及同面板展开/收起配置预览。
- 列表中自动将已安装客户端排在顶部，未安装客户端紧随其后。
- 移除无必要的本地 HTTP 速率限制（`rateLimit` / `429 rate_limited`）及高级设置中的速率输入框，避免高频批量文献读写误触发限流。

### 客户端覆盖扩展（9 → 20 个）
- 新增 **Antigravity**、**WorkBuddy**、**GitHub Copilot CLI**、**Factory (Droid)**、**Kimi Code**、**Oh-My-Pi (OMP)**、**CommandCode**、**Amp**（`amp.mcpServers` 格式）、**Trae**（国际版 / 国内版）、**Windsurf**、**Kiro** 的自动检测、配置合并与技能目录映射。

## 0.6.1 — 2026-11-25

**Windows 路径与客户端接入修复 / CI 与自动发布流水线**

### Windows 兼容性修复
- 修复 `expandPath()`、`joinPath()`、`parentDirPath()` 与 `writeAtomic()` 在 Windows 上未将 `/` 统一归一化为 `\` 导致的 `NS_ERROR_FILE_UNRECOGNIZED_PATH`（`could not parse path`）错误，解决点击「接入」/「全部接入」及启动自动同步写入失败与状态漏检问题；优先使用 `IOUtils.writeUTF8(..., { tmpPath })` 原子写入并带 `move` 回退。
- `clients.json` 补全 Windows 路径探测：`vs-code` 增加 `%APPDATA%/Code` 与 `~/.vscode`，`opencode` 增加 `%USERPROFILE%/.config/opencode/opencode.json` 与 `%APPDATA%/opencode` 探测。
- 跳过 Windows 上无法识别的 Unix 路径（如 `/Applications/...`）与未展开的环境变量占位符；`nodePath()` 按平台拆分探测并在 Windows 上解析 `PATH`、`ProgramFiles(x86)`、`%LOCALAPPDATA%\Programs\nodejs` 与 `scoop\shims`。
- 兼容 Windows 客户端配置文件可能携带的 UTF-8 BOM（`\uFEFF`）。
- 桥接脚本 `bridge/zotero-agent-mcp.mjs` 的 `readFallbackToken()` 优先读取同目录 `token` 文件（兼容自定义 Zotero 数据目录），连接测试显式传入 `--url` 与 `--token`。

### TOML / Skill / 面板改进
- 修复 Codex CLI `tomlHeaderRe()` 中的字符转义错误，`tomlStripSection()` 与 `clientStatus()` 统一支持 `\r?\n` 并能跨 `[mcp_servers.zotero-agent.env]` 节正确检测令牌状态。
- `skillTargets()` / `installSkillOne()` 当客户端根目录（如 `~/.claude`）存在但 `skills/` 子目录尚未创建时自动创建 `skills/` 后写入。
- 偏好面板错误提示（toast）包含具体失败客户端及原因，并延长可读展示时间。

### 构建与发布
- 新增 GitHub Actions CI（`.github/workflows/ci.yml`）与自动发布工作流（`.github/workflows/release.yml`）：推送 `v*` 标签或手动触发即自动执行校验与测试、构建 `zotero-agent-mcp.xpi`、生成符合 Zotero 7+ 规范的 `update.json`（`update_link` + `applications.zotero`）、更新 GitHub Release 并同步发布到 npm（支持 `npx zotero-agent-mcp`）。
- 新增 `tools/test_windows_paths.mjs` 覆盖 Windows/Unix 路径归一化、TOML 转义与 BOM 回归断言；`tools/build.sh` 在无 `zip` 命令环境下支持 Python `zipfile` 回退。

## 0.6.0 — 2026-11-23

**性能 / 视觉 / 接入自动化**

### 加载与连接速度
- 插件启动拆成同步段（种子偏好 + 34 条路由 + 偏好面板）与延迟维护段；维护段（令牌对账、文件释放、审计轮转）在 `readyPromise` 后执行，请求进来时自动等待，启动日志新增 `AgentMCP ready in <N>ms`。`/ping` 新增 `startupMs` 便于回归。
- 数据目录文件改为内容比对写：桥脚本、skill、`clients.json`、`version.txt`、`mcp.json`、`agent-configs.json` 内容未变就不落盘（正常启动零写入）。
- 审计轮转改为每天最多一次（`lastAuditRotate`）。
- MCP 桥：`tools/list` 结果启动时序列化一次；响应改为紧凑 JSON（去掉 2 空格缩进）；新增 `--tools=core`（13 个常用工具，5421 字节）与 `ZERO_AGENT_TOOLS` 环境变量。
- 生成给 agent 的配置默认改为**本地 node 直启**（握手 ~25ms，替代 npx 的 0.5–4s），npx 变体一键切换。

### 工具面精简（上下文成本 −41%）
- 34 个工具名称与参数结构不变；描述压到一句话（最长 62 字符），响应体不再 pretty-print。
- 每个工具补 MCP `annotations`（`readOnlyHint` / `destructiveHint`）。
- `tools/list` 从 20619 字节降到 12130 字节（58.8%），约 3.0k tokens。

### 设置面板（极简三件套 + 高级折叠）
- 重排为：状态条 → 服务/令牌 → 一键接入 → 高级设置（默认收起，同面板折叠）。
- 令牌默认掩码显示，带显示/复制/重新生成（重新生成有确认与影响提示）。
- 删除三个"有代码无节点"的死元素；所有复制动作带 toast 反馈。
- 初始化改用 `MutationObserver`（Zotero 在插入 XHTML 片段**之前**加载 pane 脚本，旧的 50ms 轮询可以去掉）。
- 图标：新增 `plugin/icons/`（48/96 品牌图、32/64 侧栏图、SVG 源），注册 `PreferencePanes.image`，面板内使用内联 SVG 线性图标。

### 客户端接入自动化（直接写入）
- 新增 `plugin/clients.json` 注册表：Claude Code、Claude Desktop、Cursor、Codex CLI、Gemini CLI、ZCode、VS Code、OpenCode、Pi agent，支持用户 `<数据目录>/zotero-agent-mcp/clients.local.json` 覆盖/追加。
- **自动写入**：启动时、点「全部接入」时、重置令牌后，把 `zotero-agent` 合并进各客户端配置（`mcpServers`、VS Code `servers`、OpenCode `mcp`、ZCode `mcp.servers`、Codex `[mcp_servers]` TOML）。
- 合并是**文本级**的：只增改自己那一条，其余条目与格式原样保留；修改前备份 `<file>.zotero-agent-mcp.bak`；临时文件 + rename 原子写入；合并后 JSON 校验失败即放弃。
- 幂等：已同步时零写入。可逐行「撤销」或「撤销全部接入」；「启动时自动同步」可关。
- 「连接测试」用 node 真启一次桥接并回读 `/ping`，输出耗时与工具数；桥新增 `--selftest` 单发模式。
- 路由 skill 一键安装（macOS/Linux 软链，Windows 复制）+ 撤销，写入 `<数据目录>/zotero-agent-mcp/skills-installed.json` 清单，只删除自己装的那份。

### HTTP
- `/ping` 精简：`endpoints`（34 行）移到 `?verbose=1`，新增 `endpointCount` 与 `startupMs`。
- `POST /item` 无 `path` 且无标题时返回 400（此前会创建空条目标题）。

### 兼容性修正（Zotero 10 / Firefox 140）
- 移除 `Services.env` 依赖：HOME 通过 `chrome://zotero/content/osfile.mjs` → `FileUtils` → `dirsvc` → `PathUtils` 逐级解析。
- 新增 `joinPath()`：Gecko 的 `PathUtils.join` 对多段相对组件会抛 `NS_ERROR_FILE_UNRECOGNIZED_PATH`，改为逐段拼接并带字符串回退。
- `Subprocess.call` 不做 PATH 解析，`ln`/`rm` 改用绝对路径探测。

### 工具与文档
- 新增 `tools/bench.mjs`（握手/tools-list 体积基准 + 基线对比）、`tools/make-icons.py`；`tools/build.sh` 生成 `clients-source.js` 并在构建时打印 tools/list 体积；`tools/install-skill.sh` 重写为跨平台并支持 `--undo`。
- `SKILL.md` 更新到 v0.6.0（面板路径、连接测试、`--tools=core` 说明）。
- 测试：`test_api.sh` 增加 `/ping` 精简断言；`test_bridge.mjs` 增加 tools/list 体积、描述长度、annotations、`--tools=core` 断言。

## 0.5.1 — 2026-09-29
- Gemini App（npx 单行命令、`--token` CLI 参数、npm bin）。

## 0.5.0 — 2026-09-20
- 对齐本地 API 全部能力：条目/集合/保存检索的增删改、库级标签、全文索引写入、增量版本、字段自省、多格式导出（34 工具）。

## 0.4.x — 2026-08
- 建条目支持 fields/creators 元数据一次写全；改集合归属；Windows 路径归一化修复。

## 0.1–0.3 — 2026-06
- 首个可用版本：令牌鉴权 + 六作用域 + 审计 + 34 端点骨架、MCP 桥、全文/批注/引文。
