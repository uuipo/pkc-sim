// 更新本地「配队模拟站」（混合版：旧版 017d4c3c17 代码 + 最新游戏数据）的**游戏数据**
//
// 用法（在 配队模拟站 目录下）：
//   node 更新数据.mjs
// 若直连 github.io 失败（超时/连接被拒），先设代理再跑（PowerShell）：
//   $env:HTTPS_PROXY='http://127.0.0.1:10808'; $env:NODE_USE_ENV_PROXY='1'; node 更新数据.mjs
//
// 做的事：读线上 index.html 的版本号 → 下载 data/*.pkcd（新版站的数据是 PKCD 格式：
//   'PKCD' + ver + flags + seed + xorshift32 异或 + deflate-raw）→ 解码成 json → 覆盖 data/*.json。
// 只换数据，不动代码（代码固定用带 BOX 功能的旧版 017d4c3c17）。
import fs from 'node:fs'
import zlib from 'node:zlib'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = 'https://ranni0225.github.io/some-random-bugs/'
const ROOT = path.dirname(fileURLToPath(import.meta.url))

const DATA = [
  { pkcd: 'data/game_data_web.pkcd', json: 'data/game_data_web.json', mustHave: ['meta', 'config', 'pokemon'] },
  { pkcd: 'data/reachability_battles.pkcd', json: 'data/reachability_battles.json', mustHave: ['battle_rows', 'regions'] },
  { pkcd: 'data/pokedex_data_web.pkcd', json: 'data/pokedex_data_web.json', mustHave: ['meta', 'entries'] },
]

// ---- PKCD 解码（同 官方新版_58a0b280bf_无BOX/解码pkcd.mjs 里的逻辑）----
function unscramble(buf, seed) {
  let s = ((seed >>> 0) ^ 0x9e3779b9) >>> 0 || 0x6d2b79f5
  const n = buf.length
  let i = 0
  for (; i + 4 <= n; i += 4) {
    s ^= s << 13; s >>>= 0
    s ^= s >>> 17
    s ^= s << 5; s >>>= 0
    buf[i] ^= s & 0xff
    buf[i + 1] ^= (s >>> 8) & 0xff
    buf[i + 2] ^= (s >>> 16) & 0xff
    buf[i + 3] ^= (s >>> 24) & 0xff
  }
  if (i < n) {
    s ^= s << 13; s >>>= 0
    s ^= s >>> 17
    s ^= s << 5; s >>>= 0
    for (let j = 0; i < n; i++, j += 8) buf[i] ^= (s >>> j) & 0xff
  }
  return buf
}
function decodePkcd(buf) {
  if (buf.toString('latin1', 0, 4) !== 'PKCD') throw new Error('不是 PKCD 数据')
  const version = buf[4], flags = buf[5]
  if (version !== 1) throw new Error('不支持的 PKCD 版本 ' + version)
  const seed = buf.readUInt32LE(8)
  const payload = Buffer.from(buf.subarray(12))
  unscramble(payload, seed)
  return flags & 1 ? zlib.inflateRawSync(payload) : payload
}

async function fetchBuf(rel) {
  const url = BASE + rel + '?t=' + Date.now()
  const r = await fetch(url)
  if (!r.ok) throw new Error(`下载失败 ${rel} (HTTP ${r.status})`)
  return Buffer.from(await r.arrayBuffer())
}

const readJson = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'))

async function main() {
  // 1) 线上版本号（只做提示：它变了说明线上代码也更新过）
  let onlineVer = ''
  try {
    onlineVer = /[?&]v=([0-9a-f]{6,})/.exec((await fetchBuf('index.html')).toString('utf8'))?.[1] || ''
  } catch {}
  console.log('线上站代码版本号:', onlineVer || '(没读到)')

  const localGame = readJson('data/game_data_web.json')
  console.log('本地游戏数据:', localGame.meta?.version, 'build', localGame.meta?.build)

  // 2) 下载+解码全部 pkcd
  const got = []
  for (const d of DATA) {
    const raw = await fetchBuf(d.pkcd)
    const jsonBuf = decodePkcd(raw)
    const obj = JSON.parse(jsonBuf.toString('utf8'))
    for (const k of d.mustHave) if (!(k in obj)) throw new Error(`${d.pkcd} 解码后缺 ${k} 字段（数据格式可能变了，先别覆盖）`)
    got.push({ ...d, obj, jsonBuf })
  }

  const newGame = got[0].obj
  console.log('线上游戏数据:', newGame.meta?.version, 'build', newGame.meta?.build, '| 宝可梦', newGame.pokemon?.length, '只')

  if (newGame.meta?.version === localGame.meta?.version && newGame.meta?.build === localGame.meta?.build) {
    console.log('数据已是最新，无需更新。')
    return
  }

  // 3) 覆盖 data/*.json（旧数据备份到 data_backup/旧版本/）
  const bakDir = path.join(ROOT, 'data_backup', String(localGame.meta?.version || 'old') + '-' + String(localGame.meta?.build || ''))
  fs.mkdirSync(bakDir, { recursive: true })
  for (const d of DATA) {
    const cur = path.join(ROOT, d.json)
    if (fs.existsSync(cur)) fs.copyFileSync(cur, path.join(bakDir, path.basename(d.json)))
    fs.writeFileSync(cur, d.jsonBuf)
  }
  console.log('已写入新数据（旧数据备份在 data_backup/' + path.basename(bakDir) + '/）。')
  console.log('浏览器里对 http://127.0.0.1:8931/index.html 按 Ctrl+F5 强刷 → 看「游戏版本号」是否已变。')
  console.log('若加载报错/导入后算不对：说明新版数据与旧代码不兼容，用 data_backup 里的旧数据恢复即可（把文件拷回 data/）。')
}

main().catch((e) => {
  console.error('更新失败：', e.message)
  console.error('若为网络问题：PowerShell 里先 $env:HTTPS_PROXY=\'http://127.0.0.1:10808\'; $env:NODE_USE_ENV_PROXY=\'1\' 再重跑。')
  process.exitCode = 1
})
