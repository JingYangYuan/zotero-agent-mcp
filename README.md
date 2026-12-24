<p align="center">
  <img src="docs/banner.svg" alt="zotero-agent-zotero" width="100%">
</p>

# Zotero-Agent-Zotero

统一整合 **Zotero-Agent**（本地 HTTP API + 零依赖 MCP 桥接，11 个精简工具）与 **Agent-Zotero**（PDF → 结构化 Markdown 上下/左右双语对照阅读 + 本机 CLI 流式伴读）的单一 **Zotero 7–11** 插件。

> **单 XPI 安装**：插件 ID 保持 `zotero-agent-mcp@yjy.dev`（无缝覆盖升级并保留原有偏好），npm 包名保持 `zotero-agent-mcp`（`npx --prefer-offline -y zotero-agent-mcp` 照常可用）。

## 核心能力

### 1. Zotero-Agent（MCP 文献库操作通道）
- **检索与浏览**：按标题、作者、年份、全文、标签、类型或集合查找文献，查看最近修改、未分类条目与回收站。
- **精校全文与双语读取**：`zotero_get_fulltext` 支持 `source`（`auto` | `agent-zotero` | `bilingual` | `translation` | `zotero` | `mineru`），默认优先复用 `Agent-Zotero` 精校后的 `doc.json` 与 MinerU 缓存，避免重复 OCR 付费。
- **伴读结构化元数据**：`zotero_get_item` 支持 `include: ["children", "annotations", "path", "companion"]`，可一次并发获取子件（含 `tags`/`role`）、批注、本地路径与 `Agent-Zotero` 伴读状态（目录 TOC、术语表 `glossary`、译文进度、会话摘要）。
- **入库与整理**：从本地文件或元数据创建文献，修改条目信息与作者，管理集合层级、标签、子笔记与附件归属；支持 APA、GB/T 7714 等 CSL 引文与 BibTeX/RIS/CSL-JSON/CSV 导出。

### 2. Agent-Zotero（双语对照与 CLI 伴读）
- **PDF → 结构化 Markdown**：默认支持 MinerU v4（与 `Zotero-Agent` 双向共享 Token、模型、语言、强制 OCR 与缓存），无 Key 时自动回退本地 PyMuPDF / `pdftotext` / Zotero 索引。
- **双语对照阅读页**：支持上下对照 / 左右并排 / 仅原文 / 仅译文切换，自动提取核心术语表并支持段落级回溯跳转。
- **本机 CLI 流式伴读**：直接调用 Claude Code、Antigravity、Codex、Gemini、WorkBuddy、Pi、DeepSeek Harness、ZCode、MiniMax Code、Kimi Code、OMP 或自定义命令行工具，支持按「本篇 / 本分类 / 全库」范围经由 `zotero-agent` MCP 只读按需回调跨文献综合。

## MCP 工具一览（11 个）

| 类型 | 工具 | 用途 |
|---|---|---|
| 只读 | `zotero_info` | 查看服务状态（含 `companion` / `mineruConfigured`）、文库列表、字段定义、标签、保存检索与同步版本 |
| 只读 | `zotero_collections` | 浏览集合树或按名称检索集合 |
| 只读 | `zotero_search` | 检索文献或浏览最近修改、指定集合、未分类、回收站与保存检索结果 |
| 只读 | `zotero_get_item` | 获取单条文献元数据，可按需并发返回 `children`、`annotations`、`path`、`companion` |
| 只读 | `zotero_get_fulltext` | 分段读取全文（支持 `source` 切换精校原文/双语/译文/Zotero/MinerU，扫描件后台 OCR） |
| 只读 | `zotero_cite` | 格式化引文或导出书目 |
| 写入 | `zotero_add_item` | 从本地文件或元数据新建条目，可选附带初始子笔记 |
| 写入 | `zotero_update_item` | 更新元数据、作者、标签、集合归属、笔记、附件或全文索引，也支持从回收站恢复条目 |
| 写入 | `zotero_manage_collection` | 创建、重命名、移动集合，或从回收站恢复集合 |
| 写入 | `zotero_saved_search` | 创建或更新保存的检索 |
| 删除 | `zotero_delete` | 删除条目、集合、标签或保存检索（条目与集合默认移入回收站） |

> 若希望进一步精简上下文，可在启动参数中添加 `--tools=core`（7 个高频工具）或 `--tools=readonly`（6 个只读工具）。

## 快速开始

### 1. 环境准备
- **Zotero 7–11**（推荐 Zotero 10 / 11）
- **Node.js ≥ 18**（终端运行 `node -v` 验证）

### 2. 安装插件
从 [GitHub Releases](https://github.com/JingYangYuan/zotero-agent-zotero/releases/tag/release) 下载最新 `zotero-agent-zotero.xpi`，打开 Zotero 依次进入 **工具 → 插件 → 齿轮图标 → Install Plugin From File…** 选择安装。
> 如先前单独安装过旧版 `Agent-Zotero`，请卸载旧版后再重启（本地运行 `bash tools/install.sh` 会自动清理旧版 `agent-zotero@yjy.dev.xpi`）。

### 3. 开启 Zotero 本地通讯
进入 Zotero 设置（Windows：**编辑 → 设置 → 高级 → 杂项**；macOS：**Zotero → 设置 → 高级 → 杂项**），勾选 **「允许此计算机上的其他应用程序与 Zotero 通讯」**：

<p align="center">
  <img src="docs/zotero-allow-communication.png" alt="Zotero 高级设置中开启允许此计算机上的其他应用程序与 Zotero 通讯" width="760">
</p>

### 4. 配置与接入
- **Zotero-Agent 设置页**：填写 MinerU Token（自动与 `Agent-Zotero` 同步）并点击「测试」校验；在「接入 agent」中点击 **「全部接入」**、**「连接测试」** 与 **「安装 skill」**。
- **Agent-Zotero 设置页**：配置默认解析引擎、伴读 CLI、双语阅读视图与提示词模板。

## 常见问题

- **连接不上 Zotero**：确认 Zotero 正在运行、已开启「允许此计算机上的其他应用程序与 Zotero 通讯」、本机已安装 Node.js ≥ 18，并在面板点击「连接测试」。
- **工具返回无权限**：到 **Zotero-Agent → 高级** 中确认对应权限开关已打开。
- **界面语言**：在 **Zotero-Agent → 高级** 中可切换 简体中文 / 繁體中文 / English / 日本語。

## License

MIT License
