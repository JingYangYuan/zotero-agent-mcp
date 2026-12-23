<p align="center">
  <img src="docs/banner.svg" alt="zotero-agent-mcp" width="100%">
</p>

# Zotero-Agent-MCP

面向本地 AI Agent 的 **Zotero 7–11** 全能 MCP 插件与零依赖 stdio 桥接器（已在 Zotero 10 / 11 验证）。在 Zotero 内置 HTTP 服务（`127.0.0.1:23119/zotero-agent-mcp/`）上运行进程内直调接口，底层保留 **34 个完整 HTTP 端点**，MCP 桥接层重构精简为 **11 个资源聚合工具**、支持 **22 种客户端自动接入**、完整分页遍历与内建路由 Skill，无需绕行原生 `/api/**` 或处理写操作授权弹窗。

适用场景：文献全库检索与增量同步、PDF/EPUB 全文分页读取、批注与子笔记提取、批量元数据建库与归类整理、引文样式渲染与条目导出。

## 能力矩阵（34 HTTP 端点 → 11 MCP 工具）

插件在 Zotero 进程内直接访问核心对象模型与数据库索引，HTTP 层保持 34 个正交端点；MCP 桥接层（`bridge/zotero-agent-mcp.mjs`）按「只读 6 / 非破坏性写入 4 / 破坏性删除 1」聚合编排为 11 个高内聚工具：

| 权限组 | MCP 工具（11 个） | 覆盖能力与对应 HTTP 端点 | 作用域 |
|---|---|---|---|
| 只读 | `zotero_info` | 状态、库列表、字段自省、增量版本、标签、保存检索（`GET /ping`、`/libraries`、`/schema`、`/versions`、`/tags`、`/searches`） | public / read |
| 只读 | `zotero_collections` | 集合树（含 `itemCount`/`totalItemCount`）或按名/路径检索分页（`GET /collections`、`/collections/search`） | read |
| 只读 | `zotero_search` | 统一列表与检索：条件检索、最近修改、集合/根库/未分类遍历、回收站、执行保存检索（`GET /search`、`/items/recent`、`/collection/:key/items`、`/items/trash`、`/search/:key/items`） | read |
| 只读 | `zotero_get_item` | 单条元数据 + 子附件/笔记摘要；可选 `include: ["children","annotations","path"]` 并发聚合返回（`GET /item/:key`、`/children`、`/annotations`、`/path`） | read / annotations / files |
| 只读 | `zotero_get_fulltext` | PDF/EPUB/笔记全文分页读取；扫描件后台 MinerU OCR（`ocr=auto\|force\|never`，`GET /item/:key/fulltext`） | fulltext |
| 只读 | `zotero_cite` | 引文格式化与导出（CSL / BibTeX / RIS / CSL-JSON / CSV 等，`GET /item/:key/cite`） | export |
| 写入 | `zotero_add_item` | 本地文件或纯元数据建库，一次写入字段/作者/标签/集合，可选附带初始子笔记（`POST /item` + 可选 `POST /note`） | write |
| 写入 | `zotero_update_item` | 单条目统一变更：改元数据/类型/作者/回收站恢复、全量或增量增删标签、改集合归属、改/加子笔记、挂载本地文件、写全文索引（`POST /item/:key/update`、`/collections`、`/tag`、`/note`、`/attach`、`/fulltext/set`） | write / fulltext |
| 写入 | `zotero_manage_collection` | 创建、改名、移动集合或从回收站恢复（`POST /collection`、`/collection/:key/update`） | write |
| 写入 | `zotero_saved_search` | 创建或更新保存的检索（`POST /searches`、`/search/:key/update`） | write |
| 删除 | `zotero_delete` | 统一删除入口：`item` / `collection`（默认进回收站，`permanent:true` 永删）、`tags`（整库删）、`saved_search`（`POST */delete`） | write |

标准数据流：

```text
探活(zotero_info) -> 发现(zotero_collections) -> 检索或分页拉取(zotero_search) -> 细读(zotero_get_item / zotero_get_fulltext) -> 写库归类(zotero_add_item / zotero_update_item) -> 引文导出(zotero_cite)
```

分页、层级与全库遍历约定（v0.6.3+ / v0.9.0）：

- **统一分页与精简投影**：`zotero_search`、`zotero_collections(query)`、`zotero_info(action="tags"|"versions")` 均支持 `offset` 与 `limit`（常规条目上限 `500`，传 `compact: true` 时上限提升至 `1000`；`tags`/`versions` 上限 `5000`），响应固定包含 `total`、`offset`、`limit`、`hasMore`、`nextOffset` 与确定性排序（`dateModified DESC, key DESC`）。
- **根库、未分类与递归浏览**：`zotero_search` 支持 `collection="root"` / `"all"` / `"unfiled"` 或 `scope="unfiled"`/`"recent"`/`"trash"`/`"saved_search"`，支持 `recursive=true` 与 `"Parent / Child"` 路径匹配；`zotero_collections` 返回每个集合的直接条目数 `itemCount`、含子集合的去重总数 `totalItemCount`，以及顶层 `totalItems` 和 `unfiledItems`。
- **子分类自动向上级同步归类**：通过 `zotero_add_item` 或 `zotero_update_item`（`collections_mode`=`add`/`replace`）将文献归入子分类时，自动向上逐级加入所有祖先集合直至第一层级分类，保证上下层文献数量一致（需禁用时传 `include_ancestors: false`）。
- **参数别名自动兼容与多库错误码**：MCP 桥接层同时兼容下划线与驼峰参数名（如 `item_type`/`itemType`、`parent_key`/`parentKey`、`max_chars`/`maxChars`、`collections_mode`/`collectionsMode`）；`library` 参数支持 `user`（默认）、数字 `libraryID` 或 `all`（检索）；错误统一返回 `{error, message}`（`403` 作用域关闭 / `404` 不存在 / `400` 参数错误 / `409` 只读库 / `415` 无法提取 / `503` 服务禁用）。

## 安装与初始化

> **环境要求**：支持 **Zotero 7–11**（`strict_min_version: 7.0.0`，`strict_max_version: 11.*`）；运行 MCP 桥接器需本机已安装 **Node.js ≥ 18**，并在 Zotero 高级设置中开启本地通讯授权。

### 1. 安装 Node.js（≥ 18）

MCP stdio 桥接器依赖本机 Node.js（支持 `node` 直启与 `npx`）：

- **Windows**：打开 PowerShell 或命令提示符运行 `winget install OpenJS.NodeJS.LTS`，或前往 [nodejs.org](https://nodejs.org/) 下载 Windows **LTS 安装包**（`.msi`）按默认选项安装。
- **macOS**：运行 `brew install node`，或从 [nodejs.org](https://nodejs.org/) 下载 macOS `.pkg` 安装包。
- **Linux**：使用系统包管理器或 `nvm install --lts` 安装 Node.js 18+。

安装完成后打开新终端验证版本号（应输出 `v18.x` 及以上，推荐 `v20` / `v22` / `v24`）：

```bash
node -v
```

> 若此前已打开 Zotero 或 AI 客户端，安装完 Node.js 后请**重启 Zotero 与对应客户端**，以加载更新后的环境变量。

### 2. 安装 Zotero 插件

从 [GitHub Releases](https://github.com/JingYangYuan/zotero-agent-mcp/releases/tag/release) 下载最新版 `zotero-agent-mcp.xpi`，或从源码本地打包：

```bash
git clone https://github.com/JingYangYuan/zotero-agent-mcp.git
cd zotero-agent-mcp
bash tools/build.sh
```

在 Zotero 中依次打开 **工具 → 插件 → 齿轮图标 → Install Plugin From File…**，选择 `build/zotero-agent-mcp.xpi` 安装。插件通过 `update.json` 自动检查后续版本更新。

### 3. 开启 Zotero 本地通讯授权（必做）

安装完成后，进入 Zotero 高级设置的「杂项」面板（**Windows：`编辑 → 设置 → 高级 → 杂项`**；**macOS：`Zotero → 设置 → 高级 → 杂项`**），勾选 **「允许此计算机上的其他应用程序与 Zotero 通讯」**（开启后 `http://localhost:23119/api/` 端口服务才会监听，插件路由与 MCP 桥接才能正常连接）：

<p align="center">
  <img src="docs/zotero-allow-communication.png" alt="Zotero 高级设置中开启允许此计算机上的其他应用程序与 Zotero 通讯" width="760">
</p>

### 4. 启动方式与工具集档位

桥接脚本随插件启动自动释放至 `<Zotero 数据目录>/zotero-agent-mcp/zotero-agent-mcp.mjs`，也可直接通过 `npx` 启动：

| 启动方式 | 执行命令 | 适用场景 |
|---|---|---|
| 本地 `node` 直启（默认） | `node "<Zotero 数据目录>/zotero-agent-mcp/zotero-agent-mcp.mjs"` | 可访问本地文件系统的全部客户端，握手延迟约 25–33 ms |
| `npx` 零配置拉起 | `npx --prefer-offline -y zotero-agent-mcp` | 沙盒客户端或不想绑定本机路径时使用 |
| 精简核心工具集 | 在参数追加 `--tools=core`（或设置 `ZOTERO_AGENT_TOOLS=core`） | 仅暴露 7 个高频核心工具（或 `--tools=readonly` 暴露 6 个只读工具） |

### 5. 直接 HTTP 调用示例

```bash
curl http://127.0.0.1:23119/zotero-agent-mcp/ping
curl "http://127.0.0.1:23119/zotero-agent-mcp/collection/root/items?compact=true&limit=200&offset=0"
curl "http://127.0.0.1:23119/zotero-agent-mcp/item/<KEY>/fulltext?maxChars=20000"
curl -X POST -H "Content-Type: application/json" \
  -d '{"itemType":"journalArticle","title":"平台用工研究","creators":[{"name":"张三"}],"fields":{"date":"2024","publicationTitle":"社会学研究"},"collections":["研究子专题"],"tags":["agent"]}' \
  http://127.0.0.1:23119/zotero-agent-mcp/item
```

## 客户端适配（22 个）

插件启动时自动扫描已安装的客户端并合并写入 `zotero-agent` 配置：

| 客户端 | 配置文件路径 | 配置格式 |
|---|---|---|
| Claude Code | `~/.claude.json` | `mcpServers` JSON |
| Claude Desktop | `~/Library/Application Support/Claude/claude_desktop_config.json`（Win: `%APPDATA%\Claude\…`） | `mcpServers` JSON |
| Cursor | `~/.cursor/mcp.json` | `mcpServers` JSON |
| Codex CLI | `~/.codex/config.toml` | `[mcp_servers.zotero-agent]` TOML |
| Gemini CLI | `~/.gemini/settings.json` | `mcpServers` JSON |
| Antigravity | `~/.gemini/config/mcp_config.json` / `~/.gemini/antigravity/mcp_config.json` | `mcpServers` JSON |
| WorkBuddy | `~/.workbuddy/mcp.json` | `mcpServers` JSON |
| GitHub Copilot CLI | `~/.copilot/mcp-config.json` | `mcpServers` JSON |
| Factory (Droid) | `~/.factory/mcp.json` | `mcpServers` JSON |
| Kimi Code | `~/.kimi-code/mcp.json` / `~/.kimi/mcp.json` | `mcpServers` JSON |
| Oh-My-Pi (OMP) | `~/.omp/agent/mcp.json` | `mcpServers` JSON |
| CommandCode | `~/.commandcode/mcp.json` | `mcpServers` JSON |
| Amp | `~/.config/amp/settings.json`（Win: `%APPDATA%\amp\settings.json`） | `amp.mcpServers` JSON |
| ZCode | `~/.zcode/cli/config.json` | `mcp.servers` JSON |
| VS Code | `~/Library/Application Support/Code/User/mcp.json` 或 `.vscode/mcp.json` | `servers` JSON |
| OpenCode | `~/.config/opencode/opencode.json` | `mcp`（`type: local`）JSON |
| Pi agent | `~/.pi/agent/mcp.json` | `mcpServers` JSON |
| Trae | `%APPDATA%\Trae\User\mcp.json` / `Trae CN` / `~/.trae/mcp.json` | `mcpServers` JSON |
| Windsurf | `~/.codeium/windsurf/mcp_config.json` | `mcpServers` JSON |
| Kiro | `~/.kiro/settings/mcp.json` | `mcpServers` JSON |

扩展与手动接入说明：

- **面板一键管理**：打开 Zotero 设置面板的 **Zotero-Agent → 接入 agent**（Windows：**编辑 → 设置**；macOS：**Zotero → 设置**），已安装客户端自动置顶并标注 `已接入 / 未接入 / 未安装`，内置「未覆盖客户端手动接入」卡片（一键复制通用 `node` / `npx` JSON 与预览）及真实 `node` **连接测试**。
- **自定义注册表与片段**：在 `<Zotero 数据目录>/zotero-agent-mcp/clients.local.json` 中按 `id` 追加或覆盖客户端条目；全部客户端的 `node`/`npx` 参考片段会导出在 `agent-configs.json`。

## 工作机制与安全模型

1. **服务注册**：Zotero 启动时在内置 HTTP server 注册 `/zotero-agent-mcp/*` 端点并绑定至 `127.0.0.1`，读取 `enabled` 偏好持久化运行开关。
2. **资源释放与配置同步**：自动将最新桥接脚本、Skill 与客户端注册表写入数据目录，按 `merge-only` 规则合并已安装客户端配置（仅增改 `zotero-agent` 节点，首次写入前保留 `.zotero-agent-mcp.bak` 备份，写入采用原子临时文件替换）。
3. **桥接调用**：AI 客户端通过零依赖 Node stdio 桥接转发 JSON-RPC 请求至本地 HTTP 端点，默认加载精简后的 11 个工具（按只读/写入/删除严格分离）并带 MCP annotations 提示。
4. **作用域与审计**：默认开启六大功能作用域，可在设置面板高级设置中逐项开关或设置库白名单；请求与写入事件按日/大小轮转记录至 `~/Zotero/zotero-agent-mcp-audit.jsonl`。

### 设置面板概览

| 面板区块 | 提供的能力 |
|---|---|
| 状态栏 | 版本号 · 运行状态 · 当前实际 `baseUrl`（跟随 Zotero 端口） |
| 服务控制 | 持久化启用开关 |
| 界面语言 | 高级展开区可切换 简体中文 / 繁體中文 / English / 日本語 |
| 全文与附件 | MinerU Token（掩码显示，升级后保留） · 附件缺失时自动同步下载 · OCR 结果写回全文索引 |
| 接入 agent | 22 个客户端逐行状态与 `[接入]` / `[更新]` / `[撤销]` · 前 11 个置顶、其余收纳 · 全部接入 · 连接测试 · 自动同步 · 安装/撤销 Skill · 手动接入复制卡 |
| 高级设置 | 六个功能作用域开关 · 库白名单 · 审计日志开关与查看 · 打开桥接目录 · 复制通用 `curl` |

**扫描件与未下载附件**：PDF 没有文字层时，`zotero_get_fulltext` 提交 MinerU 精准解析后**立即返回** `status: "pending"`，解析在 Zotero 后台继续（约 10 秒轮询一次），不需要等待，可以继续做别的事；稍后用同一 `key` 再调即可取回文本（不会重复提交或重复计费），600 秒未完成报 `502 ocr_timeout`。完成后再次读取通常返回 `sourceType: "fulltext-cache"`（已写回索引）；`ocr:"force"` 会真正重跑并返回 `status: "pending"`（有文字层的 PDF 也会被 OCR 结果覆盖原生全文缓存），之后 `auto` 读取通常仍是 `fulltext-cache`，只有索引写回失败时才返回 `mineru-cache`。识别结果（含图片，图片链接改写为本地 `file://`）缓存到 `<数据目录>/zotero-agent-mcp/mineru/`，缓存键为附件大小 + 修改时间，替换 PDF 后自动失效。附件文件不在本机时（Zotero 文件「按需下载」、WebDAV 未同步），`/item/:key/path` 与全文读取会调用 Zotero 自身的文件同步按需下载，再返回本地路径。

**附件与集合的边界**：`zotero_update_item(attach_file)` / `zotero_add_item(path)` 入库前拒绝超过 500MB 的文件（`413 file_too_large`），并校验 PDF 的 `%PDF-` 头与 `%%EOF` 尾（`415 invalid_pdf`），避免 Zotero 全文索引在损坏文件上失控。集合删除默认进回收站、可 `zotero_manage_collection {action:"update", key, deleted:false}` 恢复，`permanent:true` 才永久删除；`zotero_search {scope:"trash"}` 同时列出回收站里的集合。`zotero_info {action:"versions"}` 支持 `limit`（默认 500）与 `offset`。

## 性能与测试

经 `tools/bench.mjs` 与回归脚本验证的典型指标：

| 指标 | 实测表现 |
|---|---|
| `tools/list` 上下文占用（全量 11 工具） | `6766 B`（约 `1.69k` tokens，占 `v0.5.1` 基线 `20619 B` 的 `32.8%`，相比 `v0.8.1` 的 `11960 B` 再降 `43.4%`） |
| `--tools=core` / `--tools=readonly` | 7 个核心工具 / 6 个只读工具 |
| 单次本地 HTTP 调用耗时 | `0–1 ms` |
| 桥接冷启动握手（`initialize → tools/list`） | macOS Zotero 空闲约 `25 ms` / 并发约 `33 ms`；Windows CI 基线约 `82–145 ms` |

运行全套离线与真机校验：

```bash
bash tools/build.sh                                # 构建 xpi 并检查内嵌源码同步
node --check plugin/zotero-agent-mcp.js
node --check plugin/bootstrap.js
node --check plugin/prefs.js
node --check bridge/zotero-agent-mcp.mjs
node tools/test_windows_paths.mjs                  # Windows 路径规范化与原样写入测试（235 项）
node tools/test_config_merge.mjs                   # 客户端 JSON / TOML 合并与撤销幂等测试（49 项）
node tools/test_mcp_pagination.mjs                 # 分页、compact 模式、祖级归类与桥接转发测试
node tools/bench.mjs --runs=3                      # 握手延迟与 tools/list 字节预算校验
```

真机全端点 E2E（需 Zotero 运行）：

```bash
RUN_NOTE_TEST=1 CREATE_ITEM_TEST=1 MANAGE_TEST=1 bash tools/test_api.sh
CREATE_ITEM_TEST=1 MANAGE_TEST=1 node tools/test_bridge.mjs
```

## 故障排查

- **提示插件不兼容或文件损坏**：确认使用的是 **Zotero 7–11**，并从 [Releases](https://github.com/JingYangYuan/zotero-agent-mcp/releases/tag/release) 下载完整 `.xpi` 安装，且 `manifest.json` 的 `update_url` 与 `strict_max_version`（`11.*`）未被篡改。
- **Agent 连不上本地服务**：先在高级设置「杂项」页（Windows：**编辑 → 设置 → 高级 → 杂项**；macOS：**Zotero → 设置 → 高级 → 杂项**）确认已勾选 **「允许此计算机上的其他应用程序与 Zotero 通讯」**，再打开插件面板点击「连接测试」；常见问题还包括 Zotero 未开启、客户端使用旧路径或本机未安装 Node.js（≥ 18）。
- **工具返回 `403 scope_disabled`**：请到面板「高级设置」打开对应作用域（如 `write` / `fulltext`）。
- **工具数量少于 11 个**：检查客户端启动参数是否带了 `--tools=core`（7 个工具）或 `--tools=readonly`（6 个工具），移除该参数即可恢复全部 11 个工具。
- **`npx` 拉起缓慢或失败**：优先使用面板默认写入的本地 `node` 直启配置；Windows 用户注意不要跨缓存代理盲目重试，确认使用 `npx --prefer-offline -y zotero-agent-mcp`。

## 仓库目录结构

```text
zotero-agent-mcp/
├── .github/workflows/           # CI 验证与 tag 自动构建发布（GitHub Releases + npm OIDC）
├── bridge/
│   └── zotero-agent-mcp.mjs     # 零依赖 Node MCP stdio 桥接器（11 工具）
├── docs/
│   ├── banner.svg               # 仓库视觉横幅
│   └── zotero-allow-communication.png  # Zotero 本地通讯授权设置截图
├── plugin/
│   ├── manifest.json            # Zotero 插件清单与自动更新入口
│   ├── bootstrap.js             # 插件生命周期钩子
│   ├── zotero-agent-mcp.js      # HTTP 路由、分页引擎、客户端配置器与核心逻辑
│   ├── prefs.xhtml / prefs.js   # Zotero 设置面板 UI
│   ├── clients.json             # 22 个客户端路径与配置格式注册表
│   ├── icons/                   # 插件图标资源（SVG + PNG）
│   ├── skill/SKILL.md           # 内置 Agent Zotero 操作路由 Skill
│   └── *-source.js              # build.sh 生成的内置脚本资源
├── tools/
│   ├── build.sh                 # 打包 XPI 与生成内置 source 模块
│   ├── bench.mjs / bench-baseline.json
│   ├── test_windows_paths.mjs   # Windows 路径展开与写入回归
│   ├── test_config_merge.mjs    # 客户端配置合并幂等回归
│   ├── test_mcp_pagination.mjs  # 分页、祖级集合同步与桥接参数校验
│   ├── test_bridge.mjs          # 真机 MCP E2E 测试
│   ├── test_api.sh              # 真机 HTTP 全端点测试
│   └── install-skill.sh / make-icons.py
├── package.json                 # npm 包清单（zotero-agent-mcp）
├── CHANGELOG.md                 # 版本更新日志
├── DESIGN.md                    # 设计决策与架构说明
└── README.md
```

## License

MIT License
