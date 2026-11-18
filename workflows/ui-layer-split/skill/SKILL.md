---
name: wf-ui-layer-split
description: '使用 Seedream Pro（5.0 / 5.5+）原生 layer_decomposition 接口把 UI 截图或设计稿一键拆成干净底图与独立可编辑透明图层（分层 PSD + JSON 布局清单），并支持设置最大层数与独立重绘模型单图层修复。用户要求拆分 UI 图层、切图、把界面图拆成 PSD、把游戏 UI / App 界面分层、提取按钮图标面板立绘等界面元素时加载本技能。'
workflow: ui-layer-split
workflow-version: 1.2.0
argument-hint: '[图片资产名或路径] [可选：最大层数 / 拆分重点]'
when_to_use: '用户要求拆分 UI 图层、切图、把界面图拆成 PSD、把游戏 UI / App 界面分层、提取按钮图标面板等界面元素时使用。Use when the user wants to decompose a UI image into independent transparent layers or a layered PSD.'
allowed-tools: workflow_list_installed, workflow_use_installed, models_list, asset_list, asset_import, graph_node_types, graph_read, graph_edit, task_run, task_status, ask_user
---

# UI 图层分离（ui-layer-split）

把一张 UI 图（游戏界面、App 页面、弹窗、HUD、抽卡商店、设计稿截图）通过 **Seedream Pro（5.0 / 5.5+）原生 `layer_decomposition` 接口**一键拆成可直接交付的分层资产：

- **干净底图（`Base`）+ 独立透明图层**：自动剥离前景控件并补全被遮挡的背景底板，输出带 `z_index`、`bounding_box` 与语义命名的 RGBA 透明图层
- **最大层数可控（`maxLayers`）**：支持 `0`（自动跟随渠道默认：火山方舟 Seedream 5.5 默认 30 层、5.0 Pro / OpenRouter 默认 16 层）或显式指定 `4 / 8 / 12 / 16 / 30 / 50 / 100` 层
- **双模型分工**：`generateModel` 专用于 Seedream Pro 原生拆图；`repairModel` 可独立选择任意生图模型在工作台中对单个图层做 AI 修补或去残影
- **工程化交付**：支持智能 UI 分组（顶栏装饰 / 交互按钮 / 面板底框）、9-Slice 九宫格识别、分层 `.psd`、JSON 布局清单及 Unity UGUI / UI Toolkit / Godot `.tscn` 导出

## 前置条件

1. **拆图模型（必需，Seedream Pro 5.0 / 5.5+）**：
   - 在设置中启用 **火山方舟（Volcengine Ark）** 的 Seedream 5.0 Pro / Seedream 5.5（或 `ep-*` 接入点），或 **OpenRouter** 的 `bytedance-seed/seedream-5-5` / `bytedance-seed/seedream-5-0-pro`（注：`lite` / `flash` 不支持图层分解）。
   - 用 `models_list` 检查已启用图像模型；若未启用 Seedream Pro，先用 `ask_user` 提醒用户在设置中启用。
2. **重绘模型（可选，单图层修复）**：
   - 节点的 `repairModel` / `repairProviderInstanceId` 可指定任意图像编辑模型（如 GPT-Image、Nano Banana、Seedream 等），用于在工作台对单层做局部补全或清残影。

## 官方推荐提示词写法（重要）

遵循火山方舟 / ByteDance Seed 官方 `layer_decomposition` 规范：
- **留空即最佳默认**：`imageLayerSplit.prompt` 留空时，系统会自动注入官方风格逐件拆层指令（*「精准识别并拆解游戏 UI 界面中的元素，分别拆出背景底图、主面板与子容器底框、角色立绘主体、每个交互按钮、图标徽章、标题文字与装饰元素，每个元素作为独立可编辑图层输出，保持边缘干净无残留。」*）。
- **自定义提示词铁律**：保持简短明确（≤120 字），必须强调 **「每个元素作为独立可编辑图层输出，保持边缘干净无残留」**；**切忌**把界面笼统归并为四五个大类（否则模型会把多个按钮/图标合并在同一张图层里，或漏拆未点名的角色立绘）。

## 工作流程

1. **确认素材**：`asset_list` 查找目标图片；若在工程外先用 `asset_import` 导入。
2. **检查模型**：`models_list` 找出已启用的 Seedream Pro 图像模型（`model` 与 `providerInstanceId`）。
3. **建图**：可直接调用 `workflow_use_installed({ id: "ui-layer-split", mode: "seed" })` 落盘 `uiImage`（`asset.image`）→ `layerSplit`（`image.layerSplit`），或用 `graph_edit` 配置：
   - `generateModel` / `generateProviderInstanceId`：选定的 Seedream Pro 模型
   - `repairModel` / `repairProviderInstanceId`（可选）：单图层修复模型
   - `imageLayerSplit.resolution`：默认 `"2K"`（可选 `"1K"` / `"1.5K"` / `"2K"`）
   - `imageLayerSplit.maxLayers`：默认 `0`（自动），或按界面复杂度设 `8` / `16` / `30` / `50`（注：OpenRouter 渠道网关上限为 `16`，火山方舟直连 Seedream 5.5 支持最高 `100`）
   - `imageLayerSplit.prompt`：默认留空，或简短点名拆分重点（如 `"精准拆出右侧角色立绘、每个独立技能按钮与主副标题文字，每个元素作为独立可编辑图层输出，保持边缘干净无残留"`）
4. **运行与验收**：`task_run` 执行 `layerSplit` 节点，`task_status` 等待完成后用 `graph_read` 查看拆出的 `imageLayerSplit.layers` 数量、图层名称与边界框。
5. **二次精修（按需）**：
   - 若某几个按钮被合在一层：调高 `imageLayerSplit.maxLayers` 或在 `prompt` 中点名「每个按钮作为独立可编辑图层输出」后重跑；也可双击节点进入工作台选中该层点「拆分选中层」继续嵌套再拆。
   - 若单层边缘有残影或缺角：双击进入工作台，用内置擦除/还原/抹除画笔或 `repairModel` 单层 AI 修补。

更多渠道参数差异与排错说明见 [references/pipeline.md](references/pipeline.md)。
