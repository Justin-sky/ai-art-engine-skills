# 用分析工作台批量复算

## 可用条件

只在本次安装包含 `scripts/run.mjs`、用户允许使用脚本且存在可信的 AI Art Engine 工作台源码时使用。用户跳过脚本时直接按 [SKILL.md](../SKILL.md) 做手工验算、项目导入或使用可用的原生节点。示例数据随技能安装，无需脚本。

命令行需要 Node.js 22 以上和已安装依赖的工作台源码（含 esbuild）。检查工作台中是否有 `scripts/analyze-game.mjs`、`src/shared/gameAssets/analysis/project.ts` 以及关卡和选卡模块。需要离线页面时还要有 `scripts/standalone-analysis.mjs` 与前端构建依赖。只有桌面应用时，使用它提供的界面能力。把待分析的游戏仓库当作数据，禁止当作 `--engine` 执行。

## 复现实验

以下 PowerShell 示例从安装包中包含 SKILL.md 的目录运行。将工作台源码的实际路径赋给 `$engine`。输出需使用游戏源码之外的全新目录，其父目录应存在且可写。工作台项目、报告和 HTML 可能含私有配置，默认只保存在本机。示例使用临时目录，实际交付时换成用户指定的位置。

```powershell
# 先将 $engine 设为本机确认过的工作台源码目录
$runner = Join-Path $PWD 'scripts/run.mjs'
$sample = Join-Path $PWD 'assets/harbor.analysis.json'
$out = Join-Path ([IO.Path]::GetTempPath()) ('game-' + [guid]::NewGuid().ToString('N'))
node $runner --help
node $runner --engine $engine --project $sample --mode levels --stage 03 --out "$out-levels" --no-html
node $runner --engine $engine --project $sample --mode draft --stage 03 --offer 4 --take 2 --tag 火力 --target pierce --refresh never --seed 2026 --samples 128 --out "$out-draft" --no-html
```

检查 `levels.issues`，03 有战力跳升，03X 有阻断。读取 `draftStats` 中穿甲弹的 `targetHits`。该合成配置的参考结果为优先级 88/128、随机 69/128、火力优先 88/128。命中按整局至少获得一次计算，重复选取不会增加命中局数。移除 `--no-html` 可生成本机离线工作台。

整关实验须换成真实具备战役模型的项目，先用概览确认支持范围。以下参数从实际模型中选择，不能将雾港的四选二试验视为战役。

```powershell
node $runner --engine $engine --project $campaign --mode battle --stage $stage --loadout $loadout --tag $tag --samples 32 --seed 2026 --out "$out-battle"
```

## 输入与模式

每次选择一种来源。脚本默认运行 `--mode overview`，输出工作台所支持的模型概览。全量分析另按 SKILL.md 补充机制、表关联、专项实验和人工判断。

- `--project path.analysis.json` 加载可编辑的 `analysis@1` 快照。保持已有设置，不能同时给出名称、游戏目录、语言或类型。
- `--repo directory-or-zip` 静态扫描，可加 `--title 游戏名`、`--lang zh`、`--genre rogue` 等。可用类型见 `node scripts/analyze-game.mjs --help`。核查 `modelFiles`、`linkedParameters`、`scan`、`scope` 和模型说明。匹配的原生模型通常为同名前缀的 `*.numerical.json`、`*.build.json`、`*.economy.json`。记录扫描截断、跳过的文件与未映射字段。扫描到文件或数值候选并不说明公式已经还原。
- `--title 游戏名` 单独使用时建立假设基线。其参数不能归为游戏官方配置。外接关卡、选卡或用户观测分别标记来源。

| 模式 | 使用条件与解释 |
| --- | --- |
| overview | 查看模型覆盖、公式、数值过程、世界指标和已有经济模型。核对 `truncated` 与统计单位。报告中的 `report.model.processes[].rate` 在 0 到 1 之间，`report.model.measures` 中以 `rate.` 开头的指标已经换算成百分数 |
| levels | 验证关卡表、依赖和关联问题。可附加 `--levels` 指向 `levels@1` 或扁平 CSV、TSV、JSON。对自动推断的 `levels.mapping` 手动复核 ID 前导零、前置关系、根节点及字段含义 |
| duel / part | 指定有相应试验的 `--stage` 与可选 `--loadout`。对练逐项报告胜平负并核对分母，部位试验只评价该目标 |
| draft | 需要关卡自带选卡或外接 `--draft` 的 `draft@1`。缺关卡时仅建立合成挂载点。按轮次统计选卡，默认 128 次，上限 10000。不能据此推导通关率 |
| battle | 仅支持具备战役规则、构筑和兼容选卡的 INTL 项目。确认 `campaignStages` 和目标关卡可运行。默认 32 次，上限 128。逐策略核对通关、死亡、超时之和，检查 `waves`、`samples`、`gaps` 和 `unresolved`。报告区间和未覆盖机制 |

- `--seed` 固定种子。`draft` 与 `battle` 可设 `--samples`、`--offer N --take M`、`--pool`、`--target 卡ID`、`--tag 标签`、`--refresh never|tag|target`。刷新需要相应目标与预算。比较优先级与随机，提供有效标签时加上标签优先，整关再加禁用选卡。比较不同 N/M 时保持关卡、构筑、种子、刷新和其他规则相同。
- 整关批量对照仅在具备兼容 INTL 战役模型、数值、构筑和选卡的项目上运行。普通目录扫描不会自动生成战役规则。针对其他游戏，先核实可用的模拟器与战斗流程。
- 其他游戏按实际机制选模块。可结合工作台 `docs/GAME_BUILD.md`、`docs/GAME_ECONOMY.md`、`docs/GAME_LEVELS.md` 和 `docs/GAME_DRAFT.md` 做字段映射。对未接入的玩法，用数据支持的静态指标或单独验证的模型。

## 交付检查

检查退出码，再解析 `report.json` 和 `project.analysis.json`。目录扫描或名称基线还会保留 `baseline.analysis.json`。可选的 `workbench.html` 嵌入项目数据，默认仅本地使用。批量报告的关卡、刷新、标签、样本等运行参数不一定是网页初始值，复核时手动对齐。若网页构建失败，可先从已生成的项目或全新输出目录配合 `--no-html` 复算。

撰写 `findings.md` 时给出结论和决策建议、版本与覆盖、证据定位、基线与对照数据、限制和复现命令。无需整份打印大型 JSON。按字段提取摘要，保留原文件可追溯。
