// 「按国服 PokeBoom 对齐」第二段：卡洛斯 650–721（+卡洛斯形态）的种族值 / 学习表
//
// 背景：国服 PokeBoom 的静态 bundle 只有 1–649，650–721 卡洛斯由服务器下发（走 /api/pokedex）。
//   把用户在 PokeBoom 页面 Console 里导出的 `pbk_kalos_dump.json`（/api/pokedex?id=<id>&shiny=0 的 123 条）
//   解析出「能力六维（html 里的 能力 总计 … HP 攻击 防御 特攻 特防 速度）」+「招式表（moves html：等级/中文招名）」，
//   覆盖进 data/game_data_web.json 的 650–721（+卡洛斯形态）：
//     - stats：国服值（实测 97 条与 0.6.35 完全一致，无变化）
//     - learnAll：国服学习表（「进化」→ 0 级，跟 0.6.35 里进化招 [0, move] 的编码一致；中文招名用本地 moves.name_zh 反查 key）
//     - 没抓到数据的形态（??? 未遇见的，26 条）：保留原 0.6.35 数据
//
// 用法（在 配队模拟站 目录下）：
//   node 对齐国服_卡洛斯.mjs [pbk_kalos_dump.json 路径]   （默认 ../pbk_kalos_dump.json）
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.dirname(fileURLToPath(import.meta.url))
const GD_PATH = path.join(ROOT, 'data', 'game_data_web.json')
const DUMP_PATH = process.argv[2] ? path.resolve(process.argv[2]) : path.join(ROOT, '..', 'pbk_kalos_dump.json')

// 国服中文招名与 0.6.35 name_zh 不同的个别映射
const MOVE_ALIAS = { '死亡之翼': 'oblivion-wing' }

function stripTags(s) { return String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() }
function parseStats(html) {
  const t = stripTags(html)
  const m = /能力\s*总计\s*(\d+)[^\d]*HP\s*(\d+)\s*攻击\s*(\d+)\s*防御\s*(\d+)\s*特攻\s*(\d+)\s*特防\s*(\d+)\s*速度\s*(\d+)/.exec(t)
  if (!m) return null
  return { hp: +m[2], atk: +m[3], def: +m[4], spa: +m[5], spd: +m[6], spe: +m[7] }
}
function parseMoves(html) {
  const out = []
  const re = /<li class="mvd-row">([\s\S]*?)<\/li>/g
  let m
  while ((m = re.exec(html || ''))) {
    const seg = m[1]
    const lvM = /<span class="mvd-lv">([^<]*)<\/span>/.exec(seg)
    const nm = /<span class="n">([\s\S]*?)<small>/.exec(seg)
    const from = /<span class="mvd-from">([^<]*)<\/span>/.exec(seg)
    let name = nm ? stripTags(nm[1]) : ''
    if (from) name = name.replace(stripTags(from[1]), '').trim()
    const lvRaw = lvM ? stripTags(lvM[1]) : ''
    out.push({ lvRaw, name })
  }
  return out
}

const dump = JSON.parse(fs.readFileSync(DUMP_PATH, 'utf8'))
const gd = JSON.parse(fs.readFileSync(GD_PATH, 'utf8'))
const byId = new Map(gd.pokemon.map((p) => [p.id, p]))
const zhToKey = new Map()
for (const [k, m] of Object.entries(gd.moves)) if (m.name_zh) zhToKey.set(String(m.name_zh).trim(), k)

const stat = { patched: 0, statsChanged: 0, learnChanged: 0, noStats: 0, unmatched: new Map(), unmatchedList: [], missingInGd: [] }

for (const [ks, v] of Object.entries(dump)) {
  const id = Number(ks)
  const g = byId.get(id)
  if (!g) { stat.missingInGd.push(id); continue }
  const st = parseStats(v.html)
  if (st) {
    const before = JSON.stringify(g.stats)
    g.stats = st
    g.bst = st.hp + st.atk + st.def + st.spa + st.spd + st.spe
    if (JSON.stringify(g.stats) !== before) stat.statsChanged++
  } else stat.noStats++
  const mv = parseMoves(v.moves)
  if (mv.length) {
    const learn = []
    for (const x of mv) {
      const key = zhToKey.get(x.name) || MOVE_ALIAS[x.name] || null
      if (!key) { stat.unmatched.set(x.name, (stat.unmatched.get(x.name) || 0) + 1); continue }
      const lv = x.lvRaw === '进化' ? 0 : Number(x.lvRaw)
      if (!Number.isFinite(lv)) continue
      learn.push([lv, key])
    }
    if (learn.length) {
      const before = JSON.stringify(g.learnAll)
      g.learnAll = learn
      if (JSON.stringify(g.learnAll) !== before) stat.learnChanged++
      stat.patched++
    }
  }
}

gd.meta = {
  ...gd.meta,
  cnAlign: {
    ...(gd.meta.cnAlign || {}),
    kalos: {
      at: new Date().toISOString(),
      source: 'pbk_kalos_dump.json (/api/pokedex?id=… 123 条 卡洛斯)',
      patched: stat.patched,
      learnChanged: stat.learnChanged,
      statsChanged: stat.statsChanged,
      noStats: stat.noStats,
    },
  },
}

const bakDir = path.join(ROOT, 'data_backup', `${gd.meta.version}-${gd.meta.build}-cn-align-nokalos`)
fs.mkdirSync(bakDir, { recursive: true })
const bakPath = path.join(bakDir, 'game_data_web.json')
if (!fs.existsSync(bakPath)) {
  // 注意：此时 data 已经是第一段（bundle config/learn/move）对齐后的状态；这步之前的备份。
  // 真正的原始 0.6.35 国际服备份在 data_backup/0.6.35-4683d5b759-intl/。
  fs.copyFileSync(GD_PATH, bakPath)
  console.log('已备份「卡洛斯对齐前」数据 →', path.relative(ROOT, bakPath))
}

fs.writeFileSync(GD_PATH, JSON.stringify(gd))
console.log('卡洛斯对齐完成：')
console.log('  抓到能力/招式的条目:', stat.patched, '| 无数据(未遇见形态):', stat.noStats)
console.log('  学习表有变化:', stat.learnChanged, '| 种族值有变化:', stat.statsChanged)
console.log('  没匹配到的招名:', stat.unmatched.size, [...stat.unmatched.keys()].slice(0, 20).join(', ') || '-')
console.log('  data 里没有的国服图鉴 id:', stat.missingInGd.length, stat.missingInGd.slice(0, 20).join(',') || '-')
console.log('完成。浏览器 Ctrl+F5 强刷生效。')
