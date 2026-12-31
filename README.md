# Poke'Catch 配队推荐与地区演进工具（本地镜像 · 带 BOX 功能的混合版）

## 这是什么（2026-12-28 发生变化）

- 线上站：https://ranni0225.github.io/some-random-bugs/ （GitHub 仓库 `ranni0225/some-random-bugs` 已 404，只能从 Pages 站抓）
- **2026-12-28 线上更新到 `58a0b280bf`（游戏数据 0.6.35 / build 4683d5b759），把「基于 BOX」的整块功能删掉了**：
  - 删掉：顶部「导入 BOX」按钮、我的 BOX 管理中心（粘贴「练度信息」Markdown 导入 BOX）、「我的 BOX 配队与微调」视图、「基于 BOX 自动配队」；
  - 换成：「全图鉴模板配队与微调」（候选池 = 全满级全图鉴模板：毕业满配 / 标准满级 两个预设）+「基于模板自动配队」；
  - 新版 JS 被混淆（javascript-obfuscator）+ 拆成 chunk；数据改为 `.pkcd`（`PKCD` 魔数 + xorshift32 异或 + deflate-raw 压缩）。
- **本目录 = 旧版 `017d4c3c17` 的代码（带完整 BOX 功能、未混淆）+ 新版 0.6.35 的数据**（混合）：
  - 功能 = 旧版全套（导入 BOX / 我的 BOX 配队与微调 / 基于 BOX 自动配队 / 全盒接力 等都在）；
  - 数据 = 最新（0.6.35）。新旧数据 schema 一致（910 只宝可梦；`config` 只多 `SAVE_BLOB`、`DEV_WORD` 两键），旧版 app 吃新数据没问题——已实测：加载无报错、三档参考作业计算正常出结果（胜率 100%）。
- 新版官方（无 BOX 功能）的镜像单独放在 `../官方新版_58a0b280bf_无BOX/`，并带一个 `解码pkcd.mjs`（把线上 `.pkcd` 转成 `.json`）。
- 纯旧版（`017d4c3c17` + 0.6.342 数据）备份在 `../配队模拟站_备份_017d4c3c17/`。

## 启动

双击 **`启动配队模拟站.ps1`**（需要 PowerShell 执行策略允许脚本；受限时右键 →「使用 PowerShell 运行」）。它会：

1. 用本地 Python（`C:\Users\admin\AppData\Local\Programs\Python\Python311\python.exe`）在 `127.0.0.1:8931` 起一个静态服务器
2. 自动打开浏览器 → `http://127.0.0.1:8931/index.html`

图鉴页：`http://127.0.0.1:8931/pokedex.html`

**为什么不能直接双击 index.html**：站点用 ES Modules + `fetch` 数据文件（`data/*.json`）+ Web Worker + WASM，浏览器对 `file://` 会拦截（CORS/模块加载限制），必须走 HTTP 服务器。

## 目录结构

```
index.html            配队推荐/地区演进主页面
pokedex.html          全图鉴与获取速查页
css/                  6 个样式表
js/                   23 个 ES 模块 + worker.js（后台 WASM Worker）
wasm/                 pokecatch_engine.js / .wasm（C++20 战斗引擎）
data/                 game_data_web.json / pokedex_data_web.json / reachability_battles.json（已换成 0.6.35 数据）
custom/links.json     可选导航链接（线上为空数组 []）
```

## 与油猴脚本导出的配合

- 油猴脚本 `../pokeboom-box-export.user.js` 点「复制BOX练度数据（练度信息 Markdown）」得到 `# 练度信息` 开头的 Markdown（旧书签 `../pokeboom-pcbox-bookmarklet.txt` 也行）。
- 在本站顶部点「导入 BOX」→ 粘贴该 Markdown →「解析并导入 BOX」→「我的 BOX 配队与微调 / 基于 BOX 自动配队」即可用。

### 好友宠物借出（2026-12-31 新增，配合油猴脚本 v1.4.0 的 `## 好友借出` 段）

- 导入时解析 `## 好友借出` 表格 → `customState.importedLoans`（localStorage `pkc_sim_custom_v1` 持久化）；侧栏显示 `已导入 BOX：N 只 · 好友借出 M 只`；导入提示带 `已同步…、好友借出 M 只（可借 K）`。
- **开关**：左侧设置里 `使用好友借出宠物（可借 N 只）` 勾选框（`customState.useFriendLoans`，默认开；只在支持的玩法显示）。取消勾选 = 完全不使用借出宠物。`FRIEND_LOAN_MODES = ["underground","league_elite","legend_elite","legend_capture","mega_raid"]`（见 `custom_box.js`）。
- **游戏内支持借出的玩法**（PokeBoom 前端队伍选择器带「好友借出的」页签的上下文：`under / raid / league / zone`，排除 `zone:493` 阿尔宙斯 与 `zone:wb` 世界首领）→ 对应本站模式：
  - 地下通道 `under` → **地下通道 · 多槽统筹规划**（每槽 3 人队 ≤1 借；借入槽位收益 ×(1+友谊加成)，只乘碎片/神奇糖果/进化道具，**晶洞数量不变**；同一只借出宠物只能用于 1 个槽）
  - 联盟 `league:<地区>`（含精英联盟队伍选择器同 key）→ **精英联盟 I–V**（每队 6 只 ≤1 借，无掉落加成）
  - 传说区域 `zone:<id>` → **传说/游走捕获**、**传说精英战 I–V**（每队 ≤1 借）
  - 团体战 `raid:<地区>`（2 自家 + 最多 4 借）→ **超级团体战**（本站 6 人队模型，保守按 ≤1 借处理）；**异色团体战**（本站是「自家 2 只 + 路人」小模型）暂不接；**主线章节 / 糖果工厂 / 对战塔 / 世界首领** 不接
- **通用自动配队**（精英联盟/传说精英战/传说捕获/超级团体战）接入方式：先按 BOX 算出最佳队 → 把「队里 1 只 → 借出池前 6（按强度）」逐个 `executeCustomSimCall` 模拟比较 → **变好才采用** → 用正式 runs 重跑最终模拟 → 名册/结果卡打 `isLoan/loanOwner/loanTier` 标 `借：好友（友谊等级）`。`今日已用` / `今日已用（下矿）` / `挖矿中` / `地区未通关` 的不参与。
- 结果标注：地下通道槽位行 `借用 小白（好朋友） 加成 +3%（₽/碎片/道具，晶洞不变）`；宠物卡 `借：小白（好朋友） +3%`；汇总条 `好友借出 N 槽（加成已计入）`；自动配队阵容槽位把「BOX」标签换成 `借：好友（等级）`。
- 借来的超级形态（`#248-M` 这种）不走「需持有超级石」过滤（`hasMegaStoneForMon` 对 `mon.isLoan` 直接 true；借来就是该形态）。
- **超级形态「每队 1 只」修复（2027-01-01）**：游戏规则「每支队伍只能有一只超级进化宝可梦」把我方 + 好友借出的算在一起 —— 借来的超级形态不能和自家超级形态同队（也不能同种超级形态两只）。现在自动配队（`custom_engine.js`，`validateSquadSlice`）与地下通道多槽统筹（`underground_planner.js`，`ugTeamIsLegalForWeb`）的借出替换试验都会先校验换入后的整队合法性，不合法（如 2 只超级形态）直接跳过该次试验；队里已有自家超级形态时，借来的超级形态只会去替换掉那个槽位。回归：`../_build/e2e/e2e_bug2_mega_loan.mjs`（4 个借出玩法）、`../_build/e2e/e2e_bug2_ug_loan.mjs`（多槽统筹）。
- 规则来源：游戏内说明（`每支队伍只能借用 1 只` / `+3% / +6% / +10% / +15%，晶洞数量不变` / 团体战 `最多可借 4 只，和你自己的 2 只一起出战`）+ 数据 `config.FRIENDS.LOOT=[.03,.06,.1,.15]`、`LEVELS=[1,15,40,80]`。
- **借出状态 / 「只能借一次」+ 借冷却（2027-01-01 v1.7.1 补）**：游戏 worker 的 `loans()`/`validateLoans()` 规则 = `blocked = used-today || occupied`：
  - `今日已用`：`bonds.used[uid] === 巴黎当日`（**借冷却 = 到巴黎 00:00 重置**：`left = midnight(now)-now`，不是 24 小时）；当天每只借出宠只能借一次（`今天已借用`）。
  - `今日已用（下矿）`（v1.7.2 油猴）：`used` 是今天且 `bonds.credits` 里有今天 `reason:"under"` 记录（地下通道收矿结算）→ 已下过矿、冷却到巴黎 00:00；不可借（`available` 只认「可借」）。
  - `挖矿中`（occupied）：该借出宠正躺在你的 `under.slots[].team` 里挖矿 → 也不能借（v1.7.1 油猴新增此状态；以前只判 used）。
  - `地区未通关`：未通关神奥或该宠所属地区联盟。
  - 模拟站：只有状态「可借」的 `available=true` 参与自动配队 / 多槽统筹；侧栏新增**「好友借出名单（可借 N / 共 M）」**折叠列表逐只显示 姓名/好友/加成/状态（不可用的置灰）。
- 好友借出名单来源：油猴 v1.6.0 起导出前会自己同源 `GET /api/friends`（和游戏好友页「刷新」同协议）拉最新名单（`list[].loans`），不再依赖存档里过期的 `bonds.list`；失败退回存档。`## 好友借出` Markdown 格式不变，本站解析不用改。
- 改过的文件：`js/custom_box.js`（`normalizeImportedLoans`、`FRIEND_LOAN_MODES`、`parseUserscriptBoxMarkdown` 好友借出段、`normalizeCustomState`/`writeCustomSimStateNow` 持久化 `importedLoans`+`useFriendLoans`、`hasMegaStoneForMon` isLoan、roster 保留 isLoan）、`js/custom_controller.js`（导入写入 importedLoans、清空 BOX 清借出、反馈文案、`data-custom-use-loans` 开关）、`js/custom_engine.js`（`autoBuildTeamFromBox` 借出替换搜索 + 打标）、`js/underground_planner.js`（借出候选池受 `useFriendLoans` 控制 + 替换优化 + 加成计入）、`js/custom_renderer.js` + `js/app.js`（侧栏开关 + 徽章）、`js/tier_renderer.js`（`renderMonMiniCard` 借出徽章）、`css/custom_sim.css`；`index.html`/`pokedex.html` 删掉「公告 / 配套油猴辅助插件与安装说明」整块。

### 一键同步：油猴 v1.5.0 的 `#pbkbox=` 自动导入

- 油猴弹窗点「⚡ 同步到模拟站（本地 8931 / GitHub Pages）」→ 练度信息 Markdown 经 `deflate-raw` 压缩 + base64url → 打开 `index.html#pbkbox=1.<payload>`（`#` 后不上传服务器）。
- 本站 `app.js` 的 `initApp()`：开头 `parsePbkBoxHash(location.hash)` 取 payload → `history.replaceState` 清 hash → `decodePbkBoxPayload()` 用 `DecompressionStream('deflate-raw')` 解压（ver=1；ver=0 为未压缩兜底）→ `customCtrl.importBoxMarkdownText(md, document)` 导入 → 若不在 stage 则 `switchTopTab("stage")` 切到「玩法配队与模拟」BOX 视图。
- 与既有 `#s=<base64url json>` 分享状态互不影响（`#pbkbox=` 时 `decodeShareState` 返回 null，照常加载）；导入后本站自己会把 hash 换成 `#s=` 状态。
- 相关函数：`parsePbkBoxHash / base64UrlToBytes / inflateRawBytes / decodePbkBoxPayload`（`js/app.js` 顶部）。

### 地下通道自动对表 + 进入页面手动计算（2027-01-01，配套油猴 v1.7.0）

- 油猴 v1.7.0 导出新增 `## 地下通道` 段（存档 `S.under`：有探险队的槽位用 `slots[].theme`「进行中」，空槽位用 `next[bay]`「下一次」预告；`今日已派出`=`under.sent`（上海日界 `under.day`，不是今天按 0），`最高层`=`under.best`）。
- 导入（`custom_box.js` `parseUserscriptBoxMarkdown` → `underInfo`；`custom_controller.js` `applyImportedUnderInfo`）时自动对表 `ugPlanner`：
  - `bays[0..3].theme` ← 表里的主题（国服 key 别名 `bones→ossuary`、`nest→hideout`）；
  - `remainingRuns`（今日剩余次数）= `PER_DAY + PER_BOUGHT[按槽位数] − sent`（钳 1..10；4 槽 → 12 次/天）；
  - `maxStartFloor` = `max(floor ∈ [1,25,50,75,100,150] 且 floor ≤ 最高层)`。
  - 导入提示：`地下通道（槽位主题 4/4 · 今日剩余 9 次 · 出发层上限 100）`。
- **「进入页面自动计算」改为开关（默认关 = 手动）**：以前带 `#s=` 的加载/刷新/分享链接会在 `initApp` 结束时自动 `handleRunCalculation()`（BOX 视图自动配队 / 多槽统筹直接开算）。现在 `customState.autoRunOnLoad` 默认 `false`：进站/刷新不自动算，点「运行」按钮才算；左侧设置勾选框「进入页面自动计算（关闭 = 手动）」（`data-custom-auto-run-on-load`）可恢复旧行为。`hashchange` 同样受控。
- 坑：无 gameData 的 `normalizeUgPlannerState`（`writeCustomSimStateNow` 持久化路径）原本只认 6 个基础主题，会把 `ossuary/hideout` 写回默认 → 已加 `cachedUgThemeKeys` 缓存带 gameData 时的主题列表。

### 导入自动「标记已用」：`## 地下通道已用`（2027-01-01，配套油猴 v1.7.3）

- 油猴 v1.7.3 新增导出段 `## 地下通道已用`（**自有**宝可梦：`下矿中` = 在 `under.slots[].team` 里挖矿；`已下矿` = `under.used`（`under.day`=今天上海日界才算 —— 游戏 send 时写 `used[uid]=1`、换日清空））。
- 模拟站导入时：`custom_box.js` 解析 → `underUsed`（`{id, level, rank, shiny, status}` 行）；`resolveUnderUsedBoxUids(importedBox, underUsed)` 按 `编号+异色+等级+等阶` 匹配 BOX 个体 uid（退而 `编号+异色`，每个个体只匹配一次）；`custom_controller.js` 把这些 uid 并入 `ugExcludedUids`（今日已出战排除），导入反馈 `下矿已用 N 只（已自动标为今日已出战）`。多槽统筹 / 自动配队自动跳过这些个体（同物种其他个体仍可选）；「今日已出战排除」面板能看到 chips（点 × 取消）。
- 旧版模拟站/其他解析器不认 `## 地下通道已用` 段 → 忽略（向后兼容；`## BOX` 表格不加列）。
- 回归：`../_build/e2e/e2e_v173_sim.mjs`（Chrome CDP）。

### 地下通道 · 结果卡片「标记已用」单只按钮（2026-12-31）

- 多槽统筹结果里，每只**来自 BOX** 的出战宝可梦卡片右侧多了一个按钮：`标记已用`（点击 → 该 uid 进 `customState.ugExcludedUids`「今日已出战排除」→ 按钮变 `已用 ✓`，再点取消；借出宠物（`loan`）没有该按钮）。
- 走新属性 `data-ugp-toggle-used-uid`，在 `handleResultClick` 里处理（toggle `ugExcludedUids` → `markCustomResultStale()` → `refreshCustomPanels({updateBoxList:true,updateRoster:true,updateResult:true})` → 状态栏提示 `已标记为今日已出戰（共排除 N 只）`）；结果卡片 `is-ug-used` 时虚线边框。与「将本轮规划队伍全部标记已出战」按钮 / 「今日已出战排除」面板是同一个 `ugExcludedUids` 体系。

### 数据：按国服 PokeBoom 对齐（2026-12-31）

`data/game_data_web.json` 原本是**国际服** PokeCatch 0.6.35（ranni 站抽的）。国服 PokeBoom(pokeboom-online.club) 是独立分支、更新滞后（2026-12-31 时点）→ 本目录加了一个「国服对齐」脚本，把国服 bundle 里能抽到的数值覆盖进 0.6.35 底：

```
cd 配队模拟站
node 对齐国服.mjs
```

- 下载 `https://pokeboom-online.club/` → 解析 `/static/<hash>/browser-entry.js` → 抽 `a.CONFIG`（对象字面量）/ `a.POKEDEX`（1–649）/ `a.MOVES`（641）→ 以 `data/game_data_web.json` 为底**深度覆盖**：
  - config：国服有的键用国服值（22 键实际有变化：SHINY_RATE、TIER_MIN、TIERS、TEAM_APART、SPEEDS、OFFLINE_*、DRAIN、BUDDY_KOS、PENSION、TOWER、CANDY_RUN、DAILY_SPOTS、ELITE、TOWN_EVENT、UNDERGROUND、RAID、CASINOS、SHOP、ONLINE_TRADE）；国服没有的键保留 0.6.35（FRIENDS、SHINY_DEX、MEGA_RAID…）
  - `learnAll`：1–649 全换成国服 POKEDEX.learn（643 只不同——国际服 0.6.35 已改过学习表）
  - 招式：按国服覆盖命中/分类（实际只有暗黑洞 `dark-void` 命中 60→50 一变）
  - **650–721 卡洛斯 / 45 个 gen6 招式 / legend_zones / story / reachability 保留 0.6.35**（国服静态 bundle 只有 1–649，卡洛斯走服务器下发，抽不到）
  - `meta.cnAlign` 记录对齐时间与来源 hash
- **卡洛斯 650–721（晚些补全）**：国服静态 bundle 没有 650+（服务器下发）→ 由 `对齐国服_卡洛斯.mjs` 读 `../pbk_kalos_dump.json`（在 PokeBoom 登录页 Console 导出的 `/api/pokedex?id=<id>&shiny=0` 卡洛斯 123 条详情）→ 解析「能力六维」+「招式表（等级/中文招名）」→ 覆盖 **97 条**的学习表（种族值对比 0 差异；26 条未遇见形态 ??? 无数据保留原 0.6.35）；「进化」招 → 0 级（与 0.6.35 的 `[0, move]` 一致）；中文招名用本地 `moves.name_zh` 反查 key（`死亡之翼`→`oblivion-wing` 归天之翼 特例）。这步之前的备份：`data_backup/0.6.35-4683d5b759-cn-align-nokalos/`。
- 旧数据备份：`data_backup/0.6.35-4683d5b759-intl/game_data_web.json`（回滚：拷回 `data/` 覆盖即可）。
- **2027-01-01 修正：`config.UNDERGROUND` 改回国际服 0.6.35 值（1000 层深层系统）** —— 国服游戏运行时由 `local-start-worker.js` 的「expedition update」（`installExpeditionUpdate` / `prepareDepth`）给地下通道打补丁：`floorLimit(depthRules=2)=1000`（`depthRules=1`→500，旧 300）、12 个主题（`ancient` +fairy；加 lush 繁茂/industrial 工业/frozen 冰封/bones 骸骨/nest 巢穴/meteor 陨石）、`PER_BOUGHT=gains[1,1,0]`、LOOT 200 档、`FOE_RANKS(100/50/0.01)`+`EXTRA_FIGHTS(250→400, max 2)`、`START_BONUS` 等 —— 与 0.6.35 的 `UNDERGROUND` 完全一致；国服静态 bundle 里的 `FLOORS:300 / THEMES:6 / PER_BOUGHT:[1,1,2] / LOOT 150 档` 只是 patch 前的旧底（之前「按国服对齐」误用了它，导致模拟站「目标层数上限」被卡 300、主题缺 6 个、`今日剩余` perDay 算成 12 而不是 10）。已回滚 `data/game_data_web.json` 的 `config.UNDERGROUND` 为 `data_backup/0.6.35-4683d5b759-intl/` 的值（`meta.undergroundRestore` 记录），并让 `对齐国服.mjs` 跳过 `UNDERGROUND`。
- 注意：国际服后续版本（0.6.401）与国服差异：国服**无** 0.6.401 的新键（ARCEUS_FORM_STAT/POWER_IF/MOVE_DATA/BASE_STATS/WHATS_NEW/TYPE_BONUS 等，实测国服 bundle 0 命中）。所以**别跑 `更新数据.mjs`**（它拉的是国际服最新）；等 `对齐国服.mjs` 的抽取结果，或等国服跟进再更新。

## 更新（线上更新后怎么跟）

线上站更新后，**游戏数据**可以跟着更（只换数据、不动代码 = 保留 BOX 功能）：

```
cd 配队模拟站
node 更新数据.mjs
```

- 脚本：读线上 `index.html` 版本号 → 下载线上 `data/*.pkcd`（`game_data_web` / `reachability_battles` / `pokedex_data_web`）→ PKCD 解码（`PKCD` 魔数 + xorshift32 异或 + deflate-raw）→ 覆盖本目录 `data/*.json`；旧数据自动备份到 `data_backup/<旧版本>-<build>/`（可回滚）。已是最新则直接提示、不覆盖。
- 直连 github.io 失败时（PowerShell 先设代理）：
  ```
  $env:HTTPS_PROXY='http://127.0.0.1:10808'; $env:NODE_USE_ENV_PROXY='1'; node 更新数据.mjs
  ```
- 更新完在浏览器 Ctrl+F5 强刷，看页面「游戏版本号」是否变了。脚本会先检查解码结果的关键字段（pokemon/config/battle_rows/entries），缺了就不覆盖并提示数据格式变了。
- **限制**：只跟数据（数值/配置/图鉴）。若新版**改了战斗规则需要新 wasm 引擎/新代码**（新版代码是混淆的无 BOX 版），旧代码+旧引擎可能算不准——到那时再评估；一般数据 schema 兼容就能继续用。
- 抓线上「新版代码」用 `../官方新版_58a0b280bf_无BOX/更新镜像.mjs`（抓到的是无 BOX 的混淆版；**别在本目录跑**，会把带 BOX 的旧代码覆盖掉，需要时从 `../配队模拟站_备份_017d4c3c17/` 恢复）。
- 备份：`../配队模拟站_备份_017d4c3c17/` = 2026-12-27 的纯旧版镜像（017d4c3c17 代码 + 0.6.342 数据）。

## 数据来源（是否逆向）

站内 `data/game_data_web.json` 的 `meta` 自带来历：

```json
{"build":"4683d5b759","shell":"250560a4c2","version":"0.6.35","cdn":"https://pokecatch-online.app/",
 "app_js":"app.js","lang_zh_hans":"lang-zh-Hans.426d170911.js",
 "extracted_at":"2026-12-27T23:14:21Z","source_mode":"offline","extractor":"node-vm"}
```

→ 数据是用 **Node VM 离线执行官方游戏的 `app.js`** 提取出来的（`extractor: node-vm`，`source_mode: offline`），即**对官方前端 JS 包做逆向/数据挖掘**得到。战斗数值（`wasm/pokecatch_engine.wasm`，C++20 编译）是按官方规则**重写**的模拟引擎，不是官方代码。**第三方未授权工具**，与官方/任天堂无关。

## 注意事项

- **宝可梦贴图是外链的**：站点按 PokeAPI → Pokémon Showdown → `pokecatch-online.app/assets/pokemon/art` 的顺序取图，本地镜像**没有打包图片**——断网时只有文字数据，图片加载需要联网。
- 线上站若哪天关了，镜像就是最后一份。
- 该站是第三方社区工具，与任天堂/GF/TPC 无关。
