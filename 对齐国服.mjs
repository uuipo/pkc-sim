// 「按国服 PokeBoom 对齐」本地模拟站游戏数据
//
// 背景：本站 data/*.json 来自 ranni 站（数据抽自**国际服** PokeCatch 0.6.35 / 0.6.401）。
//   国服 PokeBoom(pokeboom-online.club) 是独立分支、更新滞后：其前端 bundle 里能抽到的
//   config / 图鉴(1–649) / 招式(641) 与国际服 0.6.35 有差异（见下）。
// 用法（在 配队模拟站 目录下）：
//   node 对齐国服.mjs
// 做的事：
//   1) 下载国服 https://pokeboom-online.club/ 首页 → 解析 /static/<hash>/browser-entry.js → 下载 bundle
//   2) 从 bundle 里抽出：a.CONFIG（对象字面量）、a.POKEDEX（1–649 的图鉴字面量）、a.MOVES（招式）
//   3) 以本目录 data/game_data_web.json 为底（0.6.35 国际服，含 650–721 卡洛斯）：
//        - config：国服值**深度覆盖** 0.6.35（国服有的键用国服值；国服没有的键保留 0.6.35，供模拟器代码/卡洛斯用）
//        - pokemon 1–649：learnAll ← 国服 POKEDEX.learn（[[level, move], …]）
//        - moves：命中/威力 按国服覆盖（如实测只有 dark-void 命中 60→50 一处）
//        - 650–721 卡洛斯、legend_zones、story、reachability 等保留 0.6.35（国服静态 bundle 里没有：卡洛斯由国服服务器下发）
//   4) 旧文件备份到 data_backup/<version>-<build>-intl/game_data_web.json
//
// 注意：国服 bundle 里 POKEDEX 只有 1–649（+未知图腾/特殊形态运行时 push），**没有 650–721 卡洛斯**；
//   卡洛斯数据（种族值/学习表/招式）没法从静态文件抽（国服走服务器下发的 adventure 内容）。
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const ROOT = path.dirname(fileURLToPath(import.meta.url))
const GD_PATH = path.join(ROOT, 'data', 'game_data_web.json')
const SITE = 'https://pokeboom-online.club/'

// ---------- 工具：JS 字面量括号扫描（跳过字符串/模板/注释） ----------
function scanEnd(s, start) {
  let depth = 0, k = start
  const n = s.length
  while (k < n) {
    const c = s[k]
    if (c === "'" || c === '"') {
      const q = c; k++
      while (k < n) { if (s[k] === '\\') k += 2; else if (s[k] === q) { k++; break } else k++ }
      continue
    }
    if (c === '`') {
      k++; let td = 0
      while (k < n) {
        if (s[k] === '\\') { k += 2; continue }
        if (s[k] === '`' && td === 0) { k++; break }
        if (s[k] === '$' && s[k + 1] === '{') { td++; k += 2; continue }
        if (td > 0 && s[k] === '}') { td--; k++; continue }
        if (td > 0 && s[k] === '{') { td++; k++; continue }
        k++
      }
      continue
    }
    if (c === '/' && s[k + 1] === '/') { while (k < n && s[k] !== '\n') k++; continue }
    if (c === '/' && s[k + 1] === '*') { k += 2; while (k < n && !(s[k] === '*' && s[k + 1] === '/')) k++; k += 2; continue }
    if (c === '{' || c === '[') depth++
    else if (c === '}' || c === ']') { depth--; if (depth === 0) return k + 1 }
    k++
  }
  return -1
}
function extractLiteral(src, anchor) {
  const i = src.indexOf(anchor)
  if (i < 0) throw new Error('bundle 里找不到锚点：' + anchor)
  let k = src.indexOf('=', i) + 1
  while (k < src.length && src[k] !== '{' && src[k] !== '[') k++
  const end = scanEnd(src, k)
  return src.slice(k, end)
}
function evalLiteral(lit) {
  const sandbox = { console, Math, Number, String, Object, Array, JSON, Date, RegExp, isFinite, parseInt, parseFloat, Infinity, NaN }
  vm.createContext(sandbox)
  vm.runInContext('globalThis.__v = ' + lit + ';', sandbox, { timeout: 15000 })
  return sandbox.__v
}

// ---------- 深度覆盖：国服值覆盖，国服没有的键保留 ----------
function jsonClone(x) { const j = JSON.stringify(x); return j === undefined ? x : JSON.parse(j) }
function overrideDeep(base, over) {
  if (typeof over === 'function') return base
  if (Array.isArray(over)) return jsonClone(over)
  if (over && typeof over === 'object' && base && typeof base === 'object' && !Array.isArray(base)) {
    const out = { ...base }
    for (const k of Object.keys(over)) { if (typeof over[k] === 'function') continue; out[k] = overrideDeep(base[k], over[k]) }
    return out
  }
  return jsonClone(over)
}

function applyToGameData(gd, pbk) {
  const stat = { cfgKeys: 0, cfgChanged: 0, learnChanged: 0, moveChanged: 0, moveDiffs: [], missingPokemon: 0 }
  // 1) config：跳过 VERSION（国服 bundle 里 VERSION 是 getter 读 CHANGELOG，取不到真值），其余国服键覆盖
  //    2027-01-01：跳过 UNDERGROUND —— 国服游戏运行时用 local-start-worker.js 的「expedition update」
  //    (installExpeditionUpdate / prepareDepth) 把地下通道升级为 1000 层深层系统：depthRules=2 时 floorLimit=1000、
  //    12 个主题（ancient+fairy，加 lush/industrial/frozen/bones/nest/meteor）、PER_BOUGHT=gains[1,1,0]、
  //    LOOT 200 档、FOE_RANKS(100/50/0.01)+EXTRA_FIGHTS(250→400, max2) 等 —— 等价于国际服 0.6.35 的 UNDERGROUND 配置
  //    （国服静态 bundle 里的 300 层旧值只是 patch 前的底）。所以这里保留 0.6.35 的 UNDERGROUND 不覆盖。
  for (const k of Object.keys(pbk.config)) {
    if (k === 'VERSION' || k === 'UNDERGROUND') continue
    stat.cfgKeys++
    const before = JSON.stringify(gd.config[k])
    gd.config[k] = overrideDeep(gd.config[k], pbk.config[k])
    if (JSON.stringify(gd.config[k]) !== before) stat.cfgChanged++
  }
  // 2) learnAll（1–649）
  const byId = new Map(gd.pokemon.map((p) => [p.id, p]))
  for (const p of pbk.dex) {
    const q = byId.get(p.id)
    if (!q) { stat.missingPokemon++; continue }
    if (Array.isArray(p.learn)) {
      const before = JSON.stringify(q.learnAll)
      q.learnAll = p.learn.map(([lv, mv]) => [lv, mv])
      if (JSON.stringify(q.learnAll) !== before) stat.learnChanged++
    }
  }
  // 3) moves：命中/威力/分类按国服（保留 0.6.35 的 power_raw/power_learn/min_power/status_effect 等派生字段）
  for (const [k, pm] of Object.entries(pbk.moves)) {
    const q = gd.moves[k]
    if (!q) continue // 国服没有这招（卡洛斯 gen6 招式等）→ 保留 0.6.35
    const before = JSON.stringify(q)
    if (Number.isFinite(Number(pm.acc)) && Number(pm.acc) !== Number(q.acc_raw)) {
      const ratio = q.acc_raw > 0 && q.acc ? q.acc / q.acc_raw : 1
      q.acc_raw = Number(pm.acc)
      q.acc = Number(pm.acc) * ratio
    }
    if (pm.cat && q.cat !== pm.cat) q.cat = pm.cat
    if (pm.type && q.type !== pm.type) q.type = pm.type
    if (JSON.stringify(q) !== before) { stat.moveChanged++; if (stat.moveDiffs.length < 30) stat.moveDiffs.push([k, before.slice(0, 80), JSON.stringify(q).slice(0, 80)]) }
  }
  return stat
}

async function fetchText(url) {
  const r = await fetch(url, { headers: { 'cache-control': 'no-cache' } })
  if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`)
  return await r.text()
}

async function main() {
  console.log('1) 下载国服 PokeBoom 首页 & bundle …')
  const html = await fetchText(SITE)
  const hm = /\/static\/([a-f0-9]{24})\/browser-entry\.js/.exec(html)
  if (!hm) throw new Error('没在首页找到 /static/<hash>/browser-entry.js')
  const hash = hm[1]
  console.log('   bundle hash:', hash)
  const bundle = await fetchText(SITE + 'static/' + hash + '/browser-entry.js')
  console.log('   bundle 大小:', (bundle.length / 1048576).toFixed(2), 'MB')

  console.log('2) 抽取国服 CONFIG / POKEDEX / MOVES …')
  const pbkConfigRaw = evalLiteral(extractLiteral(bundle, 'a.CONFIG='))
  const pbkDex = evalLiteral(extractLiteral(bundle, 'a.POKEDEX='))
  const pbkMoves = evalLiteral(extractLiteral(bundle, 'a.MOVES='))
  console.log('   config keys:', Object.keys(pbkConfigRaw).length, '| POKEDEX:', pbkDex.length, '| MOVES:', Object.keys(pbkMoves).length)

  console.log('3) 读取本地 data/game_data_web.json（0.6.35 国际服底）…')
  const gd = JSON.parse(fs.readFileSync(GD_PATH, 'utf8'))
  console.log('   本地 meta:', gd.meta.version, gd.meta.build)

  // 备份（只备份第一次）
  const bakDir = path.join(ROOT, 'data_backup', `${gd.meta.version}-${gd.meta.build}-intl`)
  fs.mkdirSync(bakDir, { recursive: true })
  const bakPath = path.join(bakDir, 'game_data_web.json')
  if (!fs.existsSync(bakPath)) {
    fs.copyFileSync(GD_PATH, bakPath)
    console.log('   已备份旧数据 →', path.relative(ROOT, bakPath))
  } else {
    console.log('   备份已存在（首次备份保留不动）:', path.relative(ROOT, bakPath))
  }

  console.log('4) 应用国服对齐 …')
  const stat = applyToGameData(gd, { config: pbkConfigRaw, dex: pbkDex, moves: pbkMoves })
  gd.meta = {
    ...gd.meta,
    cnAlign: {
      at: new Date().toISOString(),
      source: 'pokeboom-online.club browser-entry ' + hash,
      note: '国服 PokeBoom 对齐：config（国服值深度覆盖）、1–649 学习表、招式命中（暗黑洞 60→50）；650–721 卡洛斯由 对齐国服_卡洛斯.mjs（/api/pokedex 导出）另补；legend_zones/story/reachability 仍为 0.6.35 国际服',
    },
  }
  fs.writeFileSync(GD_PATH, JSON.stringify(gd))
  console.log('   完成：config 覆盖', stat.cfgKeys, '键（值有变化', stat.cfgChanged, '）；学习表变动', stat.learnChanged, '只；招式变动', stat.moveChanged, '条', JSON.stringify(stat.moveDiffs).slice(0, 500))
  console.log('   没匹配到的国服图鉴条目:', stat.missingPokemon)
  console.log('\n完成。浏览器里 Ctrl+F5 强刷（或重启本地服务）生效。')
  console.log('若要回滚：把 data_backup/' + path.basename(bakDir) + '/game_data_web.json 拷回 data/ 覆盖。')
}

main().catch((e) => {
  console.error('对齐失败：', e.message)
  console.error('若为网络失败（连不上 pokeboom-online.club），可改用本地已下载的 bundle：')
  console.error("  set B=path\\to\\browser-entry.js  （然后自行把 fetchText 部分换成 fs.readFileSync(B,'utf8')）")
  process.exitCode = 1
})



