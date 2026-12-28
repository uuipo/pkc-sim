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
