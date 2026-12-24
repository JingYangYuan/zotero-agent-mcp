---
name: zotero-agent
description: 本机 Zotero 文献库操作的统一通道：检索、读写元数据、建/删条目与集合、笔记标签、全文、引文、归档，全部走 zotero-agent MCP 插件的 11 个整合工具（--tools=core 为 7 个，--tools=readonly 为 6 个）。禁止直接调用 Zotero 本地 API（127.0.0.1:23119/api/**）或 Connector 接口。当任务涉及操作 Zotero、查文献库、文献入库/归档/补元数据/建集合时使用。
---

# Zotero 操作路由（zotero-agent MCP）

本机 Zotero（7–11.x）由 **Zotero-Agent-Zotero 插件**（v0.99.0+，内嵌 Zotero-Agent 与 Agent-Zotero）提供 MCP 服务，工具前缀 `zotero_`。
本技能是 Zotero 操作的**唯一路由指引**，与其它技能（如文献综述流程技能）中的 Zotero 工具名冲突时，**以本技能为准**。

## 路由铁律

1. **一切 Zotero 操作走 zotero-agent MCP 工具**。插件运行在 Zotero 进程内，能力是本地 API 的超集。
2. **禁止**直接 curl/requests 调用：
   - `http://127.0.0.1:23119/api/**`（Zotero 本地 API v3——写操作还要弹窗授权、维护一次性 key，历史上造成过通道混乱）
   - `http://127.0.0.1:23119/connector/**`（Connector 接口）
3. **缺工具时停下报告**：如果下表没有覆盖所需操作，明确告诉用户"zotero-agent 插件暂不支持 X"，由用户决定是否升级插件；**不要**绕行本地 API。
4. 任何旧文档/旧技能里出现的本地 API 直写配方（Server-ID + authorize 换 key + curl POST /api/users/0/items）**已废弃**。

## 启动自检（每个涉及 Zotero 的任务开始时）

1. `zotero_info {action: "ping"}`（默认即 `ping`）——确认插件在线、版本 ≥ 0.99.0、`write` 作用域开启、`companion` 与 `mineruConfigured` 状态就绪。返回里只有 `endpointCount`，要看全部路由用 HTTP `GET /zotero-agent-mcp/ping?verbose=1`。
2. **按任务核对前提**：需要建/入集合先 `zotero_collections` 确认现有目录树；要补改元数据先 `zotero_info {action: "schema", item_type: "journalArticle"}` 核对字段名。
3. 涉及批量写（>10 条）时，先在日志里登记计划（建多少、改多少、入哪些集合），再执行。
4. 如果只看到 7 个工具说明客户端启用了 `--tools=core`（或 6 个只读工具 `--tools=readonly`）：缺管理/删除工具时请让用户改用默认 `full` 集（11 个工具），不要绕行本地 API。

## 连接不上时（交给用户操作，不要自己改配置）

- Zotero 设置 → **Zotero-Agent** →「接入 agent」：插件启动时会自动把 MCP 配置合并写入已安装客户端的配置文件；逐行可「更新 / 撤销」，异常时点「连接测试」。
- 同一面板的「连接测试」会用 node 真启一次桥接并回读 `/ping`，输出耗时与工具数；失败会给出原因（Zotero 没开 / 未开启本地通讯 / node 缺失）。
- 需要自检命令时可直接执行：`node <Zotero 数据目录>/zotero-agent-mcp/zotero-agent-mcp.mjs --selftest`。

## 工具速查（11 个，按权限分组）

### 只读（6 个）
| 工具 | 职责与核心用法 |
|---|---|
| `zotero_info` | 探活、库列表、字段自省、增量版本、标签、保存检索：`action`: `"ping"`(默认) \| `"libraries"` \| `"schema"`(`item_type`) \| `"versions"`(`type`, `since`, `limit`, `offset`) \| `"tags"`(`query`, `limit`, `offset`) \| `"searches"` |
| `zotero_collections` | 不传 `query` 返回完整集合树（含 `itemCount`、`totalItemCount` 与全库/未分类总数）；传 `query` 按名/路径检索并支持 `limit`/`offset` 分页 |
| `zotero_search` | 统一列表与检索：`scope`: `"search"`(默认) \| `"recent"` \| `"collection"` \| `"unfiled"` \| `"trash"` \| `"saved_search"`；支持 `query`、`mode`（`title`\|`everything`）、`collection`（key/名/`Parent / Child`/`root`/`unfiled`）、`saved_search`、`tag`、`item_type`、`recursive`、`compact`、`limit`/`offset`、`library`（传 `collection` 且不传过滤词时自动走集合列表） |
| `zotero_get_item` | 取单条完整元数据与子件摘要（附件/笔记带 `tags`、`title` 与 `role` 标记）；可传 `include`: `["children", "annotations", "path", "companion"]` 并发取回子件、批注、本地路径与 Agent-Zotero 伴读状态（目录 TOC、术语表 `glossary`、译文进度、会话列表） |
| `zotero_get_fulltext` | 读全文（`offset`/`max_chars` 分页，默认 200k）：`source` 支持 `"auto"`（默认，优先复用 Agent-Zotero 精校 `doc.json` 与 MinerU 缓存，避免重复 OCR）\| `"agent-zotero"` \| `"bilingual"` \| `"translation"` \| `"zotero"` \| `"mineru"`；扫描件后台走 MinerU OCR（`ocr`: `auto`\|`force`\|`never`） |
| `zotero_cite` | 引文格式化与导出：`format`（`bibliography`/`citation`/`bibtex`/`ris`/`csljson`/`csv`/`biblatex` 等）+ `style`（如 `apa`、`chinese-gb7714-2005-numeric`） |

> 扫描版 PDF 没有文字层时：`zotero_get_fulltext` 提交 MinerU OCR 后**立即返回** `{status:"pending", jobId, mineruState, deadlineMs}`，解析在 Zotero 后台继续（约 10 秒轮询一次），不需要等待或反复轮询，可以继续做别的事；稍后用同一 `key` 再调即可取回结果，完成时会自动写缓存与 Zotero 全文索引。600 秒内未完成则报 `502 ocr_timeout`，可传 `ocr:"force"` 重新提交。完成后再次读取通常返回 `sourceType:"fulltext-cache"`（已写回索引）；`ocr:"force"` 会真正重跑并返回 `pending`，之后 `auto` 读取通常仍是 `fulltext-cache`，只有索引写回失败时才返回 `mineru-cache`。附件文件不在本机时会自动经 Zotero 同步下载；`ocr:"never"` 关闭 OCR。OCR 图片会解压到缓存目录并改写为本地 `file://` 路径。

### 非破坏性写入（4 个）
| 工具 | 职责与核心用法 |
|---|---|
| `zotero_add_item` | 建条目（支持本地文件 `path`+`mode`=`import`\|`link` 或省略 `path` 纯元数据建库）：可一次传入 `item_type`、`title`、`fields`、`creators`、`tags`、`collections`（子分类自动同步祖先分类），并可选附带 `note` 创建初始子笔记；挂到既有条目传 `parent_key`+`path` |
| `zotero_update_item` | 单条目统一变更入口：元数据/类型/作者/回收站恢复（`title`/`item_type`/`fields`/`creators`/`deleted:false`/`version`）、全量替换标签（`tags`）或增量标签（`add_tags`/`remove_tags`，不可与 `tags` 混用）、集合归属（`collections`+`collections_mode`=`replace`\|`add`\|`remove`）、改笔记正文（`note`）、新增子笔记（`add_note`）、挂载附件（`attach_file:{path,mode?,title?,recognize?}`）、写全文索引（`fulltext`） |
| `zotero_manage_collection` | 集合创建与变更：`action:"create"`（`name`, `parent?`）或 `action:"update"`（`key`, `name?`, `parent?` 传 `null` 移至顶层, `deleted:false` 从回收站恢复） |
| `zotero_saved_search` | 保存的检索创建与变更：`action:"create"`（`name`, `conditions:[{condition,operator,value}]`）或 `action:"update"`（`key`, `name?`, `conditions?`） |

### 破坏性删除（1 个）
| 工具 | 职责与核心用法 |
|---|---|
| `zotero_delete` | 唯一删除入口：`target`: `"item"` \| `"collection"` \| `"tags"` \| `"saved_search"`；条目/集合传 `key`，默认 `permanent=false` 移入回收站，仅显式 `permanent:true` 永删；整库删标签传 `tags`（最多 200 个） |

## 常见旧名对照（请勿再调用旧工具名）

| 旧习惯 / 其它技能工具名 | 现用工具与参数 |
|---|---|
| `zotero_ping` / `zotero_libraries` / `zotero_get_schema` / `zotero_versions` / `zotero_get_tags` / `zotero_get_searches` | `zotero_info`（指定 `action`） |
| `zotero_search_collections` | `zotero_collections`（传 `query`） |
| `zotero_recent` / `zotero_get_collection_items` / `zotero_get_trash` / `zotero_run_search` | `zotero_search`（指定 `scope`） |
| `zotero_get_children` / `zotero_get_annotations` / `zotero_get_attachment_path` | `zotero_get_item`（传 `include`） |
| `zotero_set_item_collections` / `zotero_add_tag` / `zotero_add_note` / `zotero_attach_file` / `zotero_set_fulltext` | `zotero_update_item` |
| `zotero_create_collection` / `zotero_update_collection` | `zotero_manage_collection` |
| `zotero_create_search` / `zotero_update_search` | `zotero_saved_search` |
| `zotero_delete_item` / `zotero_delete_collection` / `zotero_delete_tags` / `zotero_delete_search` | `zotero_delete` |
| `zotero_export_bibliography` | `zotero_cite` |
| `zotero_semantic_search` | 无——用 `zotero_search` `mode: "everything"` |
| pyzotero local client / curl 直写本地 API | 全部废弃，一律走上述 11 个 MCP 工具 |

## 写操作礼仪

- **删除先入回收站**：`zotero_delete` 对 `item`/`collection` 默认仅进回收站；仅用户明确要求永久删除才传 `permanent: true`。恢复条目用 `zotero_update_item {key, deleted: false}`，恢复集合用 `zotero_manage_collection {action: "update", key, deleted: false}`。
- **改元数据先读后写**：先 `zotero_get_item` 看当前值再 `zotero_update_item`。`version` 仅信息性，Zotero 本地保存后版本号异步分配，不要依赖它做并发锁。
- **字段名先自省**：不确定字段名先 `zotero_info {action: "schema", item_type: "..."}`；无效字段名会出现在返回的 `skippedFields` 里——**每次写完检查 `skippedFields`**。
- **集合归属保留原分类用 `add`**：`zotero_update_item` 传 `collections` 时默认 `collections_mode: "replace"`；追加分类请显式传 `collections_mode: "add"`。归入子分类会自动同步祖先分类直至第一层级（禁用传 `include_ancestors: false`）。
- **测试/探针数据**打标签 `zotero-agent-mcp-e2e`，方便事后辨认清理。

## 故障排查

- 报 "Cannot reach Zotero AgentMCP" → Zotero 没开或插件被禁用：让用户打开 Zotero，设置 → Zotero-Agent 确认「启用服务」勾选，并确认 Zotero 高级设置已允许本地通讯，再点「连接测试」。
- `403 scope_disabled` → 面板「高级设置」打开对应作用域。
- 写条目报字段被跳过 → 查看 `skippedFields`，用 `zotero_info {action: "schema"}` 核对字段名。
- 修改插件源码后 → 运行 `bash tools/build.sh` 重新打包 `.xpi` 并安装，脚本会输出 `tools/list` 体积与握手耗时。
