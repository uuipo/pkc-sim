/**
 * 游戏实时时钟、本地日历季节、UTC 潮汐与巴黎月相计算辅助模块。
 */

import { fnv1a32, makeParkMiller } from "./utils.js?v=017d4c3c17";

export const SEASONS = ["spring", "summer", "autumn", "winter"];

// 锁定官方 Object.keys(Game.TYPES) 顺序以保证对战塔每周双属性伪随机种子一致（UI 下拉顺序请使用 modes.js 的 ALL_TYPES）
export const TOWER_TYPES = [
  "normal", "fire", "water", "grass", "electric", "ice",
  "fighting", "poison", "ground", "flying", "psychic", "bug",
  "rock", "ghost", "dragon", "dark", "steel", "fairy",
];

const DAYFILE_CACHE_KEY = "pokecatch_web_dayfile_v1";
export const VALID_BLOC_TASTES = ["atk", "def", "spa", "spd", "spe", "all"];
const FALLBACK_BLOC_BOSS_IDS = [
  143, 217, 463, 631, 317, 89, 518, 321, 71, 450, 306, 604, 473, 297, 214, 279,
];

const parisFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Paris",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function parisDateKey(tsMs = Date.now()) {
  const parts = parisFmt.formatToParts(new Date(tsMs));
  let y = "1970";
  let m = "01";
  let d = "01";
  for (const p of parts) {
    if (p.type === "year") y = p.value;
    else if (p.type === "month") m = p.value;
    else if (p.type === "day") d = p.value;
  }
  return `${y}-${m}-${d}`;
}

/**
 * 本地日历季节：自 1970-01-01 起每 3 个本地日历日轮换。
 */
export function currentSeason(tsMs = Date.now()) {
  const d = new Date(tsMs);
  const days = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
  const idx = (((Math.floor(days / 3)) % 4) + 4) % 4;
  return SEASONS[idx];
}

/**
 * 本地昼夜时段：08:00-10:00 清晨，10:00-20:00 白天，20:00-08:00 夜晚。
 */
export function currentPhase(tsMs = Date.now()) {
  const h = new Date(tsMs).getHours();
  if (h >= 20 || h < 8) return "night";
  if (h >= 10) return "day";
  return "morning";
}

/**
 * UTC 3 小时周期潮汐（退潮 / 涨潮）。
 */
export function currentTide(tsMs = Date.now(), tideMs = 10800000) {
  const step = Math.max(1, Number(tideMs) || 10800000);
  return Math.floor(tsMs / step) % 2 === 0 ? "low" : "high";
}

/**
 * 巴黎时区 8 日月相周期（偏移 -28,800,000 ms 对齐 08:00 分界）。
 */
export function currentMoon(tsMs = Date.now()) {
  const key = parisDateKey(tsMs - 28800000);
  const [y, m, d] = key.split("-").map(Number);
  const days = Math.floor(Date.UTC(y, m - 1, d) / 86400000);
  const idx = ((days % 8) + 8) % 8;
  if (idx === 0 || idx === 1) return "full";
  if (idx === 4 || idx === 5) return "new";
  return idx < 4 ? "wane" : "wax";
}

/**
 * 对战塔每周种子日期键（ISO 周一 00:00 UTC）。
 */
export function currentTowerWeekKey(tsMs = Date.now()) {
  const d = new Date(tsMs);
  const diffFromMon = (d.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - diffFromMon))
    .toISOString()
    .slice(0, 10);
}

/**
 * 对战塔指定层对应的楼层区间（默认每 10 层一个双属性主题）。
 */
export function resolveTowerFloorBracket(floor = 250, themeFloors = 10) {
  const tf = Math.max(1, Math.trunc(Number(themeFloors) || 10));
  const f = Math.max(1, Math.trunc(Number(floor) || 1));
  const start = Math.floor((f - 1) / tf) * tf + 1;
  return { start, end: start + tf - 1 };
}

/**
 * 对战塔每周固定双属性主题推算（与官方 a.Tower ka() 及 C++ side_modes.hpp 一致）。
 */
export function resolveTowerWeekThemes(floor = 250, weekKey = currentTowerWeekKey(), themeFloors = 10) {
  const tf = Math.max(1, Math.trunc(Number(themeFloors) || 10));
  const pairsPerCycle = TOWER_TYPES.length / 2;
  const f0 = Math.max(1, Math.trunc(Number(floor) || 1)) - 1;
  const cycle = Math.floor(f0 / (tf * pairsPerCycle));
  const rng = makeParkMiller(fnv1a32(`${weekKey}|${cycle}`));
  const shuffled = [...TOWER_TYPES];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = tmp;
  }
  const pairIdx = Math.floor((f0 % (tf * pairsPerCycle)) / tf);
  return [shuffled[2 * pairIdx], shuffled[2 * pairIdx + 1]];
}

/**
 * 读取本地缓存的当日 DayFile（糖果工厂属性与宝可方块首领/口味；旧版缺少 v=2 标记的缓存自动失效重拉）。
 */
export function readCachedCandyDayFile(tsMs = Date.now()) {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(DAYFILE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const dayKey = parisDateKey(tsMs);
    if (parsed?.v === 2 && parsed?.day === dayKey && TOWER_TYPES.includes(parsed?.candyType)) {
      const out = { day: dayKey, candyType: parsed.candyType, source: "cache" };
      if (Number.isInteger(parsed.blocBossId) && parsed.blocBossId > 0) {
        out.blocBossId = parsed.blocBossId;
      }
      if (VALID_BLOC_TASTES.includes(parsed.blocTaste)) {
        out.blocTaste = parsed.blocTaste;
      }
      return out;
    }
  } catch {
    // 忽略本地存储读取异常
  }
  return null;
}

/**
 * 静默拉取官方公开 DayFile 获取当日糖果工厂属性及宝可方块首领/口味；失败/超时/换日窗口内返回 null 且不输出错误日志。
 */
export async function fetchTodayCandyDayFile(
  gameData,
  { tsMs = Date.now(), fetchImpl = globalThis.fetch, timeoutMs = 4000 } = {}
) {
  const cached = readCachedCandyDayFile(tsMs);
  if (cached) return cached;
  const df = gameData?.config?.DAY_FILE;
  if (!df?.ON || !df?.URL || typeof fetchImpl !== "function") return null;

  const dayKey = parisDateKey(tsMs);
  const baseUrl = String(df.URL).replace(/\/?$/, "/");
  const remoteUrl = `${baseUrl}${dayKey}.json`;
  const hasAbort = typeof AbortController === "function";
  const controller = hasAbort ? new AbortController() : null;
  const timer =
    hasAbort && timeoutMs > 0
      ? setTimeout(() => {
          try {
            controller.abort();
          } catch {
            // 忽略取消异常
          }
        }, timeoutMs)
      : null;

  try {
    const resp = await fetchImpl(remoteUrl, {
      cache: "default",
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!resp || !resp.ok) return null;
    const data = await resp.json();
    const candyType = data?.candy?.type;
    if (!TOWER_TYPES.includes(candyType)) return null;
    if (data?.day && String(data.day) !== dayKey) return null;
    if (data?.candy?.day && String(data.candy.day) !== dayKey) return null;

    const rawBoss = Math.trunc(Number(data?.bloc?.boss) || 0);
    const validBoss =
      rawBoss > 0 && (!gameData?.pokemonById || gameData.pokemonById.has(rawBoss)) ? rawBoss : 0;
    const rawTaste = typeof data?.bloc?.taste === "string" ? data.bloc.taste.trim() : "";
    const validTaste = VALID_BLOC_TASTES.includes(rawTaste) ? rawTaste : "";

    const cachePayload = {
      v: 2,
      day: dayKey,
      candyType,
      ...(validBoss > 0 ? { blocBossId: validBoss } : {}),
      ...(validTaste ? { blocTaste: validTaste } : {}),
    };
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(DAYFILE_CACHE_KEY, JSON.stringify(cachePayload));
      }
    } catch {
      // 忽略本地存储写入异常
    }
    const out = { day: dayKey, candyType, source: "remote" };
    if (validBoss > 0) out.blocBossId = validBoss;
    if (validTaste) out.blocTaste = validTaste;
    return out;
  } catch {
    return null;
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

/**
 * 宝可方块首领每日首领离线兜底推算（与官方本地哈希种子一致）。
 */
export function currentBlocBossId(tsMs = Date.now(), bossIds = FALLBACK_BLOC_BOSS_IDS) {
  const list = Array.isArray(bossIds) && bossIds.length ? bossIds : FALLBACK_BLOC_BOSS_IDS;
  const key = parisDateKey(tsMs);
  const rng = makeParkMiller(fnv1a32(`bloc|${key}`));
  const idx = Math.floor(rng() * list.length);
  return Number(list[idx]) || 143;
}

/**
 * 宝可方块首领每日口味（周一至周五伪随机抽取，周末固定为 all）。
 */
export function currentBlocTaste(tsMs = Date.now(), bossesLen = 16) {
  const key = parisDateKey(tsMs);
  const rng = makeParkMiller(fnv1a32(`bloc|${key}`));
  Math.floor(rng() * Math.max(1, bossesLen));
  const dow = new Date(`${key}T12:00:00Z`).getUTCDay();
  if (dow === 0 || dow === 6) return "all";
  const tastes = ["atk", "def", "spa", "spd", "spe"];
  return tastes[Math.floor(rng() * tastes.length)] || "atk";
}

export function resolveEnvSnapshot(filters = {}, tsMs = Date.now(), tideMs = 10800000) {
  return {
    season: filters.season === "current" ? currentSeason(tsMs) : (filters.season || "any"),
    phase: filters.phase === "current" ? currentPhase(tsMs) : (filters.phase || "any"),
    tide: filters.tide === "current" ? currentTide(tsMs, tideMs) : (filters.tide || "any"),
    moon: filters.moon === "current" ? currentMoon(tsMs) : (filters.moon || "any"),
  };
}
