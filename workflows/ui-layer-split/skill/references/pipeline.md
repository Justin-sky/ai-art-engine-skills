# Seedream Pro 原生拆层原理、渠道参数与排错

代码：`src/shared/graph/imageLayerSplit.ts` + 执行器 `src/shared/graph/execute/imageEdit.ts`（`executeLayerSplitNode`）。

## 1. 流水线架构

```mermaid
flowchart LR
  A["源图 (UI / 海报 / 设计稿)"] --> B["Seedream Pro 原生 layer_decomposition"]
  B --> C["z_index=0 干净底图 (Base)"]
  B --> D["z_index>=1 独立透明图层 + bounding_box + 语义命名"]
  C & D --> E["本地叠合预览 / 智能 UI 分组 / 9-Slice 识别"]
  E --> F["单层画笔精修 & repairModel 单图层 AI 修复"]
  F --> G["导出分层 PSD / JSON 布局清单 / Unity & Godot 代码"]
```

## 2. 各渠道 `maxLayers`（`max_images`）行为对照

| 渠道 | 支持模型 | `maxLayers = 0`（自动） | 手动指定上限范围 | 透传字段 |
| --- | --- | --- | --- | --- |
| **火山方舟直连（Volcengine Ark）** | `doubao-seedream-5-5*` / `ep-*` | 官方默认 **30 层** | **2 ~ 100 层** | 顶层 `layer_decomposition: true` + `layer_decomposition_options.max_images` |
| **火山方舟直连（Volcengine Ark）** | `doubao-seedream-5-0-pro*` | 官方默认 **16 层** | **2 ~ 16 层** | 顶层 `layer_decomposition: true` + `layer_decomposition_options.max_images` |
| **OpenRouter** | `bytedance-seed/seedream-5-5`、`bytedance-seed/seedream-5-0-pro` | 默认 **16 层** | **2 ~ 16 层**（超出自动封顶 16） | `provider: { only: ["seed"], options: { seed: { layer_decomposition: true, layer_decomposition_options: { max_images } } } }` |

> 注意：`seedream-*-lite` 与 `seedream-*-flash` 不支持 `layer_decomposition`，模型下拉框已自动过滤。

## 3. 官方推荐提示词预设（内置 6 套）

| 预设 ID | 适用场景 | 核心拆解指令要点 |
| --- | --- | --- |
| `auto-all` | 通用全元素（海报/封面/插画） | 拆解画面所有主体、背景底图、前景文字与装饰元素，每个元素作为独立可编辑图层输出 |
| `ui-standard` | 游戏 UI 精拆（默认） | 分别拆出背景底图、主面板与子容器底框、角色立绘主体、每个交互按钮、图标徽章、标题文字与装饰元素 |
| `ui-hud` | 战斗 HUD | 分别拆出场景背景、头像框、每根血条与蓝条槽、小地图与资源栏、每个独立技能按钮与状态图标 |
| `ui-popup` | 弹窗对话框 | 分别拆出背景遮罩与主底板、顶部标题横幅与角花、每个奖励槽位与子面板、底部每个按钮与关闭按钮 |
| `ui-inventory` | 背包养成 | 分别拆出背景底图与角色立绘、左侧每个页签按钮、右侧物品槽位与容器面板、顶部资源栏及底部操作按钮 |
| `ui-card` | 抽卡商店 | 分别拆出舞台背景底图、核心立绘主体与展示底框、每个稀有度徽章与价格角标、顶部资源栏及每个抽卡/购买按钮 |

## 4. 常见问题与处理

| 现象 | 原因与解决办法 |
| --- | --- |
| 报「当前模型未返回图层。请在设置中启用并选择 Seedream Pro（5.0 / 5.5+）」 | 节点未选模型且默认模型不是 Seedream Pro，或选用了不支持拆层的渠道。在节点上显式选择火山方舟或 OpenRouter 的 Seedream 5.0 Pro / 5.5 模型 |
| 多个按钮或图标被合在同一图层 | 1) 将 `maxLayers` 调高（火山方舟 5.5 可设 30/50）；2) 检查提示词是否写成了按大类归并，改为强调「每个按钮/图标作为独立可编辑图层输出」；3) 在工作台中选中该层点击「拆分选中层」做二次拆分 |
| 角色立绘留在底图没拆出来 | 避免在提示词中只列框线与按钮（未提及的主体会被归入底图）；留空使用默认提示词或显式点名「角色立绘主体」 |
| 单层局部有遮挡残缺或边缘杂边 | 双击进入工作台，使用右侧「单层画笔 / AI 修补」面板：小瑕疵用擦除/抹除/还原画笔，大块补全用已配置的 `repairModel` 一键 AI 修补 |
