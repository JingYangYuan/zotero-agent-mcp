<p align="center">
  <img src="docs/banner.svg" alt="zotero-agent-mcp" width="100%">
</p>

# Zotero-Agent-MCP

让本地 AI Agent 直接读写与整理你的 Zotero 文献库。支持 **Zotero 7–11**，提供精简的 **11 个 MCP 工具**、**22 种客户端一键接入**与内置路由 Skill，开箱即用，无需手动配置本地令牌。

## 核心能力

- **检索与浏览**：按标题、作者、年份、全文、标签、类型或集合查找文献，查看最近修改、未分类条目与回收站。
- **全文与批注**：读取 PDF、EPUB 及笔记全文，获取高亮与批注；扫描版 PDF 可选配置 MinerU Token 自动完成 OCR 识别。
- **入库与整理**：从本地文件或元数据创建文献，修改条目信息与作者，管理集合层级、标签、子笔记与附件归属。
- **引文与导出**：按 APA、GB/T 7714 等 CSL 样式生成引文，或导出为 BibTeX、RIS、CSL-JSON、CSV 等格式。

## MCP 工具一览（11 个）

| 类型 | 工具 | 用途 |
|---|---|---|
| 只读 | `zotero_info` | 查看服务状态、文库列表、字段定义、标签、保存检索与同步版本 |
| 只读 | `zotero_collections` | 浏览集合树或按名称检索集合 |
| 只读 | `zotero_search` | 检索文献或浏览最近修改、指定集合、未分类、回收站与保存检索结果 |
| 只读 | `zotero_get_item` | 获取单条文献元数据，可按需一并返回子附件/笔记、批注与附件路径 |
| 只读 | `zotero_get_fulltext` | 分段读取文献全文（扫描件可自动触发后台 OCR） |
| 只读 | `zotero_cite` | 格式化引文或导出书目 |
| 写入 | `zotero_add_item` | 从本地文件或元数据新建条目，可选附带初始子笔记 |
| 写入 | `zotero_update_item` | 更新元数据、作者、标签、集合归属、笔记、附件或全文索引，也支持从回收站恢复条目 |
| 写入 | `zotero_manage_collection` | 创建、重命名、移动集合，或从回收站恢复集合 |
| 写入 | `zotero_saved_search` | 创建或更新保存的检索 |
| 删除 | `zotero_delete` | 删除条目、集合、标签或保存检索（条目与集合默认移入回收站） |

> 若希望进一步精简上下文，可在启动参数中添加 `--tools=core`（仅保留 7 个高频工具）或 `--tools=readonly`（仅保留 6 个只读工具）。

## 快速开始

### 1. 环境准备

- **Zotero 7–11**（推荐 Zotero 10 / 11）
- **Node.js ≥ 18**（终端运行 `node -v` 验证）

### 2. 安装插件

从 [GitHub Releases](https://github.com/JingYangYuan/zotero-agent-mcp/releases/tag/release) 下载最新 `zotero-agent-mcp.xpi`，打开 Zotero 依次进入 **工具 → 插件 → 齿轮图标 → Install Plugin From File…** 选择安装。插件支持自动检查更新。

### 3. 开启 Zotero 本地通讯

进入 Zotero 设置（Windows：**编辑 → 设置 → 高级 → 杂项**；macOS：**Zotero → 设置 → 高级 → 杂项**），勾选 **「允许此计算机上的其他应用程序与 Zotero 通讯」**：

<p align="center">
  <img src="docs/zotero-allow-communication.png" alt="Zotero 高级设置中开启允许此计算机上的其他应用程序与 Zotero 通讯" width="760">
</p>

### 4. 接入 AI 客户端

打开 Zotero 设置中的 **Zotero-Agent → 接入 agent**，插件会自动识别已安装的客户端，点击 **「全部接入」**（或逐个点击 **「接入」**），完成后点击 **「连接测试」** 确认连通，并按需点击 **「安装 skill」**。

- 默认使用本机 `node` 启动，也可在手动接入卡片中复制 `npx` 配置（`npx --prefer-offline -y zotero-agent-mcp`）。
- 未在列表中的客户端可直接复制通用 `mcpServers` 配置粘贴到对应客户端。

## 支持的客户端（22 个）

Claude Code、Claude Desktop、Cursor、Codex、Gemini CLI、Antigravity、WorkBuddy、GitHub Copilot CLI、Factory (Droid)、Kimi Code、OMP、CommandCode、Amp、ZCode、VS Code、OpenCode、Pi、Trae、Windsurf、Kiro、DeepSeek Harness（提供 YAML 片段手动粘贴）、MiniMax Code。

## 权限与隐私

- **仅限本机访问**：服务随 Zotero 在本地运行，不上传你的文献库数据（仅在你主动填写 MinerU Token 并识别扫描件时，相关 PDF 会发送至 MinerU）。
- **按能力控制权限**：可在 **高级** 设置中独立开关读取、全文、批注、引文/导出、写入与附件下载权限。
- **库白名单与操作日志**：支持限制允许访问的文库，并可开关与查看本地操作审计日志。

## 常见问题

- **提示插件不兼容**：请确认使用的是 Zotero 7–11，并从 Releases 安装最新版 `.xpi`。
- **连接不上 Zotero**：确认 Zotero 正在运行、已开启「允许此计算机上的其他应用程序与 Zotero 通讯」、本机已安装 Node.js ≥ 18，并在插件面板点击「连接测试」查看提示。
- **工具返回无权限**：到 **Zotero-Agent → 高级** 中确认对应权限开关已打开。
- **客户端里仍显示旧的 34 个工具**：重启或重新连接该 AI 客户端的 MCP 服务即可刷新工具列表。
- **界面语言**：在 **Zotero-Agent → 高级** 中可切换 简体中文 / 繁體中文 / English / 日本語。

## License

MIT License
