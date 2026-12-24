<p align="center">
  <img src="docs/banner.svg" alt="Zotero-Agent-Zotero" width="100%">
</p>

<h1 align="center">Zotero-Agent-Zotero</h1>

<p align="center">
  <strong>一个简单的“三明治”插件：用两层 Zotero，把你的本机 AI Agent 稳稳夹在中间。</strong>
</p>

<p align="center">
  <a href="https://github.com/JingYangYuan/zotero-agent-zotero/releases/tag/release"><img alt="Version" src="https://img.shields.io/badge/version-v0.99.0-cc2936?style=flat-square"></a>
  <img alt="Zotero" src="https://img.shields.io/badge/Zotero-7%E2%80%9311-38bdf8?style=flat-square">
  <img alt="npm" src="https://img.shields.io/badge/npm-zotero--agent--mcp-34d399?style=flat-square">
  <img alt="License" src="https://img.shields.io/badge/license-MIT-64748b?style=flat-square">
</p>

---

## 什么是“三明治”插件？

| 层级 | 组件 | 职责 |
|---|---|---|
| **上层 · 向外** | **Zotero-Agent** | 进程内 HTTP API + 零依赖 MCP 桥接（11 个精简工具），让外部 AI Agent 安全读写你的 Zotero 文献库 |
| **夹心 · 中枢** | **Local CLI & Parser** | 直连本机 CLI（Claude Code / Codex / Antigravity / Gemini / Pi / ZCode 等）与 MinerU v4 / PyMuPDF 解析管线 |
| **下层 · 向内** | **Agent-Zotero** | Zotero 内置 PDF → Markdown 双语对照阅读器、全文高亮检索、批注双向挂回与原生流式伴读侧栏 |

> **单 XPI 统一安装**：插件 ID 保持 `zotero-agent-mcp@yjy.dev`（无缝覆盖升级并保留原有偏好），npm 包名保持 `zotero-agent-mcp`（`npx --prefer-offline -y zotero-agent-mcp` 照常可用）。

---

## 核心能力

### 1. 上层 · Zotero-Agent（外部 AI Agent 读写通道）
- **11 个精简 MCP 工具**：覆盖检索、浏览、全文读取、引文格式化、入库、元数据/笔记/批注更新、集合管理、保存检索与删除；支持 `--tools=core`（7 个）与 `--tools=readonly`（6 个）。
- **零重复 OCR 缓存复用**：`zotero_get_fulltext` 支持 `source`（`auto` | `agent-zotero` | `bilingual` | `translation` | `zotero` | `mineru`），默认优先读取 `Agent-Zotero` 精校后的 `doc.json` 与 MinerU 缓存。
- **并发伴读元数据**：`zotero_get_item` 支持 `include: ["children", "annotations", "path", "companion"]`，一次返回子件、批注、本地路径与伴读状态（目录、术语表、译文进度、会话摘要）。
- **PDF 批注读写同步**：暴露 `createPDFAnnotation` / `getPDFAnnotations` / `updatePDFAnnotation` / `deletePDFAnnotation`，完整兼容 Zotero 7–11 批注 API。
- **22 个客户端一键接入**：自动探测并原子写入 MCP 配置与 Skill 文件，支持回滚恢复。

### 2. 下层 · Agent-Zotero（双语对照阅读与流式伴读）
- **PDF → 精校 Markdown**：默认支持 MinerU v4（与 `Zotero-Agent` 双向共享 Token、模型、语言与强制 OCR），无 Key 时自动回退本地 PyMuPDF / `pdftotext` / Zotero 索引；内置 13+ 条排版、参考文献去重拆分、脚注上标解析与 LaTeX 公式渲染规则。
- **平滑四模式双语阅读**：支持「上下对照 / 左右并排 / 仅原文 / 仅译文」流畅 FLIP 过渡与同步目录；支持独立「默认翻译」开关，中文文献在中文目标下仅显示原文，切换为其他语言时支持反向翻译。
- **全文高亮检索与底部导航**：左侧检索栏实时高亮全部命中词（`mark.cc-search-hl`），提供命中列表、`⇤ / ↑ / ↓ / ⇥` 快捷跳转、`Cmd/Ctrl+F` / `Enter` / `Shift+Enter` / `Esc` 快捷键；页面底部居中悬浮 **最前 / 后退 / 计数 / 前进 / 最后** 导航栏。
- **划词笔记双向挂回 PDF**：在原文或译文上划词即可引用提问、填入 AI 回答或手写笔记，句级双语对齐挂回原生 PDF，并在左侧阅读器实时同步高亮与编辑。
- **多标签本机 CLI 伴读侧栏**：
  - 独立按 Agent 记忆模型与思考深度，切换 Agent 不串号；
  - 支持多对话标签页、手动重命名（点击 `✎` / 双击 / 右键）与一键「**Agent 命名**」；
  - 侧栏引用单行省略号显示，点击「原文」直达对应段落并高亮 5 秒；
  - 跨文献 `[item:KEY]` 自动显示真实论文标题浮窗，支持「本篇 / 本分类 / 全库」只读 MCP 回调；
  - 界面语言与四类默认提示词、引用防残缺规则、快捷指令标签自动同步（支持 简体中文 / 繁體中文 / English / 日本語）。

---

## MCP 工具一览（11 个）

| 类型 | 工具 | 用途 |
|---|---|---|
| 只读 | `zotero_info` | 查看服务状态（含 `companion` / `mineruConfigured`）、文库列表、字段定义、标签、保存检索与同步版本 |
| 只读 | `zotero_collections` | 浏览集合树或按名称检索集合 |
| 只读 | `zotero_search` | 检索文献或浏览最近修改、指定集合、未分类、回收站与保存检索结果 |
| 只读 | `zotero_get_item` | 获取单条文献元数据，可并发返回 `children`、`annotations`、`path`、`companion` |
| 只读 | `zotero_get_fulltext` | 分段读取全文（支持 `source` 切换精校原文 / 双语 / 译文 / Zotero / MinerU） |
| 只读 | `zotero_cite` | 格式化引文（APA、GB/T 7714 等）或导出 BibTeX / RIS / CSL-JSON / CSV |
| 写入 | `zotero_add_item` | 从本地文件或元数据新建条目，可选附带初始子笔记 |
| 写入 | `zotero_update_item` | 更新元数据、作者、标签、集合、笔记、批注、附件或全文索引，支持从回收站恢复 |
| 写入 | `zotero_manage_collection` | 创建、重命名、移动或从回收站恢复集合 |
| 写入 | `zotero_saved_search` | 创建或更新保存的检索 |
| 删除 | `zotero_delete` | 删除条目、集合、标签或保存检索（条目与集合默认移入回收站） |

---

## 快速开始

### 1. 环境与依赖库条件

| 依赖 | 级别 | 用途与说明 | 安装 / 验证 |
|---|---|---|---|
| **Zotero 7–11** | **必需** | 插件运行宿主（推荐 Zotero 10 / 11） | [zotero.org](https://www.zotero.org/) |
| **Node.js ≥ 18** | **MCP 必需** | 运行零依赖 MCP 桥接器 `zotero-agent-mcp` | `node -v` |
| **本机 AI CLI** | **伴读/翻译必需其一** | 调用 Claude Code / Codex / Antigravity / Gemini / Pi / ZCode 或自定义命令 | 在设置页点击「检测」确认 |
| **MinerU v4 Token** | **推荐** | 云端高精度 PDF→Markdown（公式/表格/强制 OCR），零本地 Python 依赖，两侧插件共享 | [mineru.net/apiManage](https://mineru.net/apiManage) |
| **Python 3 + PyMuPDF (`fitz`)** | 可选（本地离线解析） | 支持双栏排序、页眉去重、断词修复与图片提取；未安装时自动回退 | `pip install pymupdf` |
| **`pdftotext`（Poppler）** | 可选（纯文本回退） | 本地纯文本提取回退；未安装时继续回退到 Zotero 内置全文索引 | macOS: `brew install poppler`<br>Linux: `sudo apt install poppler-utils` |
| **`python3` + `zip`** | 开发者构建可选 | 仅运行 `bash tools/build.sh` 打包 `.xpi` 时需要 | 系统包管理器 |
| **Pillow (`PIL`)** | 开发者重绘图标可选 | 仅运行 `tools/make-icons.py` / `tools/make-az-icons.py` 时需要 | `pip install pillow` |

> **自动降级说明**：PDF 解析默认按 `MinerU → PyMuPDF → pdftotext → Zotero 内置索引` 顺序自动回退；开发者运行 `node tools/test_agent_zotero.mjs` 时，若当前环境未安装 `fitz`（PyMuPDF），会自动改为 `py_compile` 语法检查并跳过双栏 PDF 实跑（CI 环境已支持）。

### 2. 安装插件
从 [GitHub Releases](https://github.com/JingYangYuan/zotero-agent-zotero/releases/tag/release) 下载最新 `zotero-agent-zotero.xpi`，在 Zotero 中依次打开 **工具 → 插件 → 齿轮图标 → Install Plugin From File…** 安装并重启。

> 如先前单独安装过旧版 `Agent-Zotero`，请先卸载旧版；本地运行 `bash tools/install.sh` 会自动清理旧版 `agent-zotero@yjy.dev.xpi`。

### 3. 开启 Zotero 本地通讯
进入 Zotero 设置（Windows：**编辑 → 设置 → 高级 → 杂项**；macOS：**Zotero → 设置 → 高级 → 杂项**），勾选 **「允许此计算机上的其他应用程序与 Zotero 通讯」**：

<p align="center">
  <img src="docs/zotero-allow-communication.png" alt="Zotero 高级设置中开启允许此计算机上的其他应用程序与 Zotero 通讯" width="760">
</p>

### 4. 配置与使用
- **Zotero-Agent 设置页**：填写 MinerU Token（自动与 `Agent-Zotero` 同步）并点击「测试」；在「接入 agent」中点击 **「全部接入」**、**「连接测试」** 与 **「安装 skill」**。
- **Agent-Zotero 设置页**：选择默认解析引擎、伴读 CLI、默认视图与「默认翻译」开关；高级面板支持切换界面语言（自动同步对应语言默认提示词）与自定义提示词模板。
- **阅读与伴读**：在任意文献右键或 PDF 工具栏点击 **「全文」** 打开双语对照阅读器，点击 **「伴读」** 打开右侧流式伴读侧栏。

### 5. MCP 独立启动参数（可选）

```bash
# 默认全量 11 工具
npx --prefer-offline -y zotero-agent-mcp

# 精简高频 7 工具 / 只读 6 工具
npx --prefer-offline -y zotero-agent-mcp --tools=core
npx --prefer-offline -y zotero-agent-mcp --tools=readonly
```

---

## 本地构建与测试

```bash
bash tools/build.sh                    # 生成 build/zotero-agent-zotero.xpi 并校验语法
bash tools/install.sh                  # 安装到本机 Zotero 配置目录
node tools/test_windows_paths.mjs      # Windows 路径规范测试
node tools/test_config_merge.mjs       # 多客户端配置合并幂等测试
node tools/test_mcp_pagination.mjs     # MCP 分页与 11 工具编排测试
node tools/test_agent_zotero.mjs       # Agent-Zotero 烟雾与回归测试
node tools/test_corpus_rules.mjs       # 排版/参考文献/脚注/多语提示词回归测试
node tools/bench.mjs --runs=3          # MCP 握手与体积基准测试
```

---

## 常见问题

- **连接不上 Zotero**：确认 Zotero 正在运行、已勾选「允许此计算机上的其他应用程序与 Zotero 通讯」、本机已安装 Node.js ≥ 18，并在设置页点击「连接测试」。
- **切换 Agent 后提示模型无效**：插件已按 Agent 独立隔离模型与思考深度配置，切换时会自动切换到目标 Agent 自己的模型（未保存则使用默认）。
- **工具返回无权限**：前往 **Zotero-Agent → 高级** 检查对应权限开关。
- **界面语言与提示词**：在任意一侧插件的高级设置中切换 简体中文 / 繁體中文 / English / 日本語，两侧界面与未自定义的默认提示词会自动同步。

## License

MIT License
