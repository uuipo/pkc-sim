/**
 * 自定义模拟数据模型、油猴 Markdown BOX 解析、地区异色图鉴加成与本地持久化模块。
 */

import { ALL_TYPES } from "./modes.js?v=20270101d";
import {
  VALID_RARITY_FILTER_KEYS,
  VALID_REGION_FILTER_KEYS,
  createEmptyMoveRule,
  createEmptyStatRule,
  normalizeMoveRules,
  normalizeStatRules,
  normalizeTypePair,
} from "./mon_filter.js?v=20270101d";
import { clampInt } from "./utils.js?v=20270101d";

export const CUSTOM_STORAGE_KEY = "pkc_sim_custom_v1";
export const GREASYFORK_HELPER_URL =
  "https://greasyfork.org/zh-CN/scripts/609205-poke-catch%E8%BE%85%E5%8A%A9%E5%B7%A5%E5%85%B7";

export const TASTE_STAT_KEYS = ["atk", "def", "spa", "spd", "spe"];
export const TASTE_STAT_LABELS = {
  atk: "物攻",
  def: "物防",
  spa: "特攻",
  spd: "特防",
  spe: "速度",
};

// 周二传说超级团体战直捕的 8 只永久超级/原始传说与幻之形态（不可卸石还原普通形态）
export const PERMANENT_MEGA_IDS = new Set([
  71501, 71502, 73801, 73811, 73821, 73831, 73841, 77191,
]);

export function canUnequipMegaMon(monOrId, gameData) {
  if (!gameData?.pokemonById) return false;
  const rawId =
    typeof monOrId === "object" && monOrId !== null ? Number(monOrId.id) : Number(monOrId);
  const sp = gameData.pokemonById.get(rawId);
  if (!sp || !sp.is_mega) return false;
  if (PERMANENT_MEGA_IDS.has(Number(sp.id)) || sp.legendary || sp.mythical) return false;
  const baseId = Number(sp.base_id || sp.num || 0);
  return baseId > 0 && baseId !== Number(sp.id) && gameData.pokemonById.has(baseId);
}

export function getUnequippedBaseId(monOrId, gameData) {
  if (!canUnequipMegaMon(monOrId, gameData)) return null;
  const rawId =
    typeof monOrId === "object" && monOrId !== null ? Number(monOrId.id) : Number(monOrId);
  const sp = gameData.pokemonById.get(rawId);
  const baseId = Number(sp?.base_id || sp?.num || 0);
  return baseId > 0 && gameData?.pokemonById?.has(baseId) ? baseId : null;
}

export const SHINY_DEX_REGIONS = [
  { key: "kanto", label: "关都", min: 1, max: 151 },
  { key: "johto", label: "城都", min: 152, max: 251 },
  { key: "hoenn", label: "丰缘", min: 252, max: 386 },
  { key: "sinnoh", label: "神奥", min: 387, max: 493 },
  { key: "unova", label: "合众", min: 494, max: 649 },
  { key: "kalos", label: "卡洛斯", min: 650, max: 721 },
];

const SHINY_REGION_ALIASES = {
  kanto: "kanto",
  关都: "kanto",
  kanto2: "johto",
  johto: "johto",
  城都: "johto",
  hoenn: "hoenn",
  丰缘: "hoenn",
  sinnoh: "sinnoh",
  神奥: "sinnoh",
  unova: "unova",
  合众: "unova",
  kalos: "kalos",
  卡洛斯: "kalos",
};

const PLATE_NAME_TO_FORM_ID = new Map([
  ["火球石板", 49301], ["flameplate", 49301], ["flame-plate", 49301],
  ["水滴石板", 49302], ["splashplate", 49302], ["splash-plate", 49302],
  ["碧绿石板", 49303], ["meadowplate", 49303], ["meadow-plate", 49303],
  ["雷电石板", 49304], ["zapplate", 49304], ["zap-plate", 49304],
  ["冰柱石板", 49305], ["icicleplate", 49305], ["icicle-plate", 49305],
  ["拳头石板", 49306], ["fistplate", 49306], ["fist-plate", 49306],
  ["剧毒石板", 49307], ["toxicplate", 49307], ["toxic-plate", 49307],
  ["大地石板", 49308], ["earthplate", 49308], ["earth-plate", 49308],
  ["蓝天石板", 49309], ["skyplate", 49309], ["sky-plate", 49309],
  ["神奇石板", 49310], ["mindplate", 49310], ["mind-plate", 49310],
  ["玉虫石板", 49311], ["insectplate", 49311], ["insect-plate", 49311],
  ["岩石石板", 49312], ["stoneplate", 49312], ["stone-plate", 49312],
  ["妖怪石板", 49313], ["spookyplate", 49313], ["spooky-plate", 49313],
  ["龙之石板", 49314], ["dracoplate", 49314], ["draco-plate", 49314],
  ["恶颜石板", 49315], ["dreadplate", 49315], ["dread-plate", 49315],
  ["钢铁石板", 49316], ["ironplate", 49316], ["iron-plate", 49316],
  ["妖精石板", 49317], ["pixieplate", 49317], ["pixie-plate", 49317],
]);

const BOX_TASTE_STAT_ALIASES = {
  攻击: "atk",
  物攻: "atk",
  防御: "def",
  物防: "def",
  特攻: "spa",
  特防: "spd",
  速度: "spe",
};

const ROMAN_RANK_MAP = {
  I: 1,
  II: 2,
  III: 3,
  IV: 4,
  V: 5,
  "Ⅰ": 1,
  "Ⅱ": 2,
  "Ⅲ": 3,
  "Ⅳ": 4,
  "Ⅴ": 5,
};

export const ROMAN_RANKS = ["0", "I", "II", "III", "IV", "V"];

export const TIER_KEY_LABELS = {
  common: "常见",
  uncommon: "少见",
  rare: "稀有",
  legendary: "传说",
  mega: "至尊",
  unique: "独一无二",
};

export const BOX_SORT_OPTIONS = [
  { value: "dex_asc", label: "图鉴 ID" },
  { value: "level_desc", label: "等级降序" },
  { value: "rank_desc", label: "等阶降序" },
  { value: "bst_desc", label: "种族总和降序" },
];

export const UG_VALID_START_FLOORS = [1, 25, 50, 75, 100, 150];
export const DEFAULT_UG_PLANNER_THEMES = ["crystal", "flooded", "ancient", "galleries"];
// 2027-01-01：记住带 gameData 归一化时见过的主题列表 —— writeCustomSimStateNow 等无 gameData 的持久化路径
// 之前会退回 6 个基础主题，把 ossuary/hideout 等（骨头/巢穴）主题写回默认值（槽位主题导入后被重置的坑）
let cachedUgThemeKeys = null;

export function normalizeUgPlannerState(raw, gameData = null) {
  const themeKeys = (gameData?.side_modes?.underground_themes || []).map((t) => t.key).filter(Boolean);
  if (themeKeys.length) cachedUgThemeKeys = themeKeys;
  const fallbackKeys =
    cachedUgThemeKeys && cachedUgThemeKeys.length
      ? cachedUgThemeKeys
      : ["flooded", "volcanic", "crystal", "dark", "ancient", "galleries"];
  const validThemes = new Set(themeKeys.length ? themeKeys : fallbackKeys);
  const fallbackList = [...validThemes];
  const rawBays = Array.isArray(raw?.bays) ? raw.bays : [];
  const bays = [0, 1, 2, 3].map((idx) => {
    const item = rawBays[idx];
    const prefDefault = DEFAULT_UG_PLANNER_THEMES[idx] || fallbackList[idx % fallbackList.length];
    const theme = validThemes.has(item?.theme)
      ? item.theme
      : validThemes.has(prefDefault)
        ? prefDefault
        : fallbackList[0];
    return {
      theme,
      ignored: Boolean(item?.ignored),
    };
  });
  const subView = raw?.subView === "planner" ? "planner" : "single";
  const strategy = raw?.strategy === "max_depth" ? "max_depth" : "total_value";
  const remainingRuns = clampInt(raw?.remainingRuns ?? 8, 1, 10, 8);
  const rawMaxStart = Number(raw?.maxStartFloor);
  const maxStartFloor = UG_VALID_START_FLOORS.includes(rawMaxStart) ? rawMaxStart : 150;
  return {
    subView,
    strategy,
    remainingRuns,
    maxStartFloor,
    bays,
  };
}

function clampShinyBonus(val, fallback = 0.2) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(0.2, Math.max(0, Math.round(n * 50) / 50));
}

export function normalizeShinyBonusByRegion(rawMap, fallbackBonus = 0.2) {
  const fb = clampShinyBonus(fallbackBonus, 0.2);
  const out = {};
  for (const reg of SHINY_DEX_REGIONS) {
    const rawVal = rawMap && typeof rawMap === "object" ? rawMap[reg.key] : undefined;
    out[reg.key] = rawVal !== undefined && rawVal !== null ? clampShinyBonus(rawVal, fb) : fb;
  }
  return out;
}

export function getSpeciesShinyDexRegion(monOrId, gameData) {
  const rawId = typeof monOrId === "object" && monOrId !== null ? Number(monOrId.id) : Number(monOrId);
  const sp = gameData?.pokemonById?.get(rawId);
  const effId = sp?.is_mega && sp?.base_id ? Number(sp.base_id) : rawId;
  const effSp = gameData?.pokemonById?.get(effId) || sp;
  if (effSp?.region && SHINY_REGION_ALIASES[effSp.region]) return SHINY_REGION_ALIASES[effSp.region];
  const dexNum = Number(effSp?.num || effSp?.base_id || effSp?.id || effId);
  const found = SHINY_DEX_REGIONS.find((r) => dexNum >= r.min && dexNum <= r.max);
  return found ? found.key : "kanto";
}

export function resolveMonShinyBonus(mon, customState, gameData) {
  const fallback = clampShinyBonus(customState?.allyShinyBonus ?? 0.2, 0.2);
  const byReg = customState?.allyShinyBonusByRegion;
  if (!byReg || typeof byReg !== "object") return fallback;
  const regKey = getSpeciesShinyDexRegion(mon, gameData);
  return regKey in byReg ? clampShinyBonus(byReg[regKey], fallback) : fallback;
}

export function formatShinyBonusSummary(customState) {
  const fallback = clampShinyBonus(customState?.allyShinyBonus ?? 0.2, 0.2);
  const byReg = normalizeShinyBonusByRegion(customState?.allyShinyBonusByRegion, fallback);
  const vals = SHINY_DEX_REGIONS.map((r) => Math.round(byReg[r.key] * 100));
  if (vals.every((v) => v === vals[0])) {
    return `异色图鉴 +${vals[0]}%`;
  }
  return `地区异色加成 ${SHINY_DEX_REGIONS.map((r, i) => `${r.label[0]}${vals[i]}%`).join("/")}`;
}

let uidSeq = 1;
function nextCustomUid(prefix = "cm") {
  return `${prefix}_${uidSeq++}_${Math.random().toString(36).slice(2, 6)}`;
}

export function createDefaultBoxFilter() {
  return {
    q: "",
    reg: "",
    type: "",
    type2: "",
    rarity: "",
    minRank: 0,
    sort: "dex_asc",
    onlyBox: false,
    statRules: [createEmptyStatRule()],
    moveRules: [createEmptyMoveRule()],
    curLevelOnly: false,
    onlyShiny: false,
    onlyTaste: false,
    onlySelected: false,
    onlyUnselected: false,
    advOpen: false,
    pageSize: 60,
    page: 1,
  };
}

export function normalizeBoxFilter(raw) {
  const def = createDefaultBoxFilter();
  if (!raw || typeof raw !== "object") return def;
  const sortValid = BOX_SORT_OPTIONS.some((o) => o.value === raw.sort) ? raw.sort : def.sort;
  const pageSize = Number(raw.pageSize) === 120 ? 120 : 60;
  const reg = typeof raw.reg === "string" && VALID_REGION_FILTER_KEYS.has(raw.reg) ? raw.reg : "";
  const { type, type2 } = normalizeTypePair(raw.type, raw.type2);
  let rarity = typeof raw.rarity === "string" && VALID_RARITY_FILTER_KEYS.has(raw.rarity) ? raw.rarity : "";
  if (!rarity) {
    if (raw.onlyMega) rarity = "all_mega";
    else if (raw.onlyLegend) rarity = "all_legend";
  }
  return {
    q: typeof raw.q === "string" ? raw.q : "",
    reg,
    type,
    type2,
    rarity,
    minRank: clampInt(raw.minRank ?? 0, 0, 5, 0),
    sort: sortValid,
    onlyBox: Boolean(raw.onlyBox),
    statRules: normalizeStatRules(raw.statRules, { preserveEmpty: true }),
    moveRules: normalizeMoveRules(raw.moveRules, { preserveEmpty: true }),
    curLevelOnly: Boolean(raw.curLevelOnly),
    onlyShiny: Boolean(raw.onlyShiny),
    onlyTaste: Boolean(raw.onlyTaste),
    onlySelected: Boolean(raw.onlySelected),
    onlyUnselected: Boolean(raw.onlyUnselected) && !raw.onlySelected,
    advOpen: Boolean(raw.advOpen),
    pageSize,
    page: Math.max(1, clampInt(raw.page ?? 1, 1, 9999, 1)),
  };
}

export function normalizeCustomTaste(rawTaste) {
  if (!rawTaste || typeof rawTaste !== "object") return null;
  const h = TASTE_STAT_KEYS.includes(rawTaste.h) ? rawTaste.h : "";
  if (!h) return null;
  const up = {};
  if (Array.isArray(rawTaste.up)) {
    for (const k of rawTaste.up) {
      if (TASTE_STAT_KEYS.includes(k) && k !== h) up[k] = 25;
    }
  } else if (rawTaste.up && typeof rawTaste.up === "object") {
    for (const [k, rawVal] of Object.entries(rawTaste.up)) {
      const val = Number(rawVal);
      if (TASTE_STAT_KEYS.includes(k) && k !== h && Number.isFinite(val) && val > 0) {
        up[k] = Math.min(25, Math.max(0.1, Number(val.toFixed(1))));
      }
    }
  }
  if (!Object.keys(up).length) return null;
  return { h, up, n: Math.max(0, Math.trunc(Number(rawTaste.n) || 0)) };
}

/**
 * 游戏内「好友借出宠物」适用的玩法（PokeBoom 队伍选择器带「好友借出的」页签的上下文）：
 *   under（地下通道）/ league:<region>（联盟战，含精英联盟队伍）/ zone:<id>（传说区域，除阿尔宙斯 zone:493、世界首领 zone:wb）/ raid（团体战：2 自家 + 最多 4 借）
 * 对应本站模式：underground / league_elite / legend_elite / legend_capture / mega_raid。
 * 异色团体战（raid）在本站是「自家 2 只 + 路人补齐」的小模型，暂不接借出；story 主线章节暂不接。
 */
export const FRIEND_LOAN_MODES = ["underground", "league_elite", "legend_elite", "legend_capture", "mega_raid"];

/**
 * 归一化「好友借出」宠物（PokeBoom 2026-12-31 上线的好友宠物借出）。
 * 来源：油猴脚本导出的 `## 好友借出` Markdown 段。
 * bonus 为小数（0.03 = +3%，游戏内对地下通道回程的 ₽ / 碎片 / 道具加成，晶洞不变）。
 */
export function normalizeImportedLoans(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    const r = raw[i];
    if (!r || typeof r !== "object") continue;
    const id = Math.trunc(Number(r.id));
    if (!Number.isFinite(id) || id <= 0) continue;
    const shiny = Boolean(r.shiny);
    const bonusRaw = Number(r.bonus);
    const status = typeof r.status === "string" ? r.status.trim() : "";
    const rawReg = String(r.reg || "").trim();
    const reg = rawReg
      ? SHINY_REGION_ALIASES[rawReg.toLowerCase()] || SHINY_REGION_ALIASES[rawReg] || ""
      : "";
    out.push({
      uid: typeof r.uid === "string" && r.uid ? r.uid : `loan_${i + 1}_${id}_${shiny ? 1 : 0}`,
      id,
      level: clampInt(r.level ?? 100, 1, 100, 100),
      rank: clampInt(r.rank ?? 0, 0, 5, 0),
      shiny,
      taste: normalizeCustomTaste(r.taste),
      ban: Array.isArray(r.ban) ? [...new Set(r.ban.map(String).filter(Boolean))] : [],
      owner: typeof r.owner === "string" ? r.owner.trim() : "",
      tier: typeof r.tier === "string" ? r.tier.trim() : "",
      bonus: Number.isFinite(bonusRaw) ? Math.max(0, Math.min(0.5, bonusRaw)) : 0,
      reg,
      status,
      available: r.available !== undefined ? Boolean(r.available) : status ? status === "可借" : true,
    });
  }
  return out;
}

export function createCustomMonEntry(id, overrides = {}) {
  const rawUnequip = Math.trunc(Number(overrides.unequipFromMegaId) || 0);
  const rawOrigLv = Math.trunc(Number(overrides.origLevel ?? overrides.orig_level ?? 0));
  const rawOrigRkRaw = overrides.origRank ?? overrides.orig_rank;
  const rawOrigRk =
    rawOrigRkRaw !== undefined && rawOrigRkRaw !== null && rawOrigRkRaw !== ""
      ? Math.trunc(Number(rawOrigRkRaw))
      : -1;
  const entry = {
    uid: typeof overrides.uid === "string" && overrides.uid ? overrides.uid : nextCustomUid(),
    boxUid: typeof overrides.boxUid === "string" ? overrides.boxUid : "",
    unequipFromMegaId: rawUnequip > 0 ? rawUnequip : 0,
    id: Math.trunc(Number(id)) || 6,
    level: clampInt(overrides.level ?? 100, 1, 100, 100),
    rank: clampInt(overrides.rank ?? 0, 0, 5, 0),
    shiny: Boolean(overrides.shiny),
    taste: normalizeCustomTaste(overrides.taste),
    ban: Array.isArray(overrides.ban) ? [...new Set(overrides.ban.map(String).filter(Boolean))] : [],
    enabled: overrides.enabled !== false,
  };
  if (rawOrigLv > 0 && rawOrigLv <= 100) entry.origLevel = rawOrigLv;
  if (rawOrigRk >= 0 && rawOrigRk <= 5) entry.origRank = rawOrigRk;
  if (typeof overrides.reg === "string" && overrides.reg.trim()) {
    const rawReg = overrides.reg.trim();
    const mappedReg = SHINY_REGION_ALIASES[rawReg.toLowerCase()] || SHINY_REGION_ALIASES[rawReg] || "";
    if (mappedReg) entry.reg = mappedReg;
  }
  const rawXp = Math.max(0, Math.trunc(Number(overrides.xp) || 0));
  if (rawXp > 0 && entry.level < 100 && !(rawOrigLv > 0 && entry.level > rawOrigLv)) {
    entry.xp = rawXp;
  }
  return entry;
}

const statusMoveCache = new WeakMap();
const damagingMoveCache = new WeakMap();
const lookupMapCache = new WeakMap();

export function getLearnableStatusMoves(sp, level, gameData) {
  if (!sp || !gameData?.moves) return [];
  const lvCap = clampInt(level, 1, 100, 100);
  let gdMap = statusMoveCache.get(gameData);
  if (!gdMap) {
    gdMap = new Map();
    statusMoveCache.set(gameData, gdMap);
  }
  const cacheKey = `${sp.id}:${lvCap}`;
  const cached = gdMap.get(cacheKey);
  if (cached) return cached;

  const rawLearn = sp.learnAll || sp.learn_all || [];
  const statusMovesObj = gameData.status?.moves || {};
  const seen = new Set();
  const list = [];
  for (const row of rawLearn) {
    if (!Array.isArray(row) || row.length < 2) continue;
    const reqLv = Math.trunc(Number(row[0]) || 1);
    const key = String(row[1] || "");
    if (!key || reqLv > lvCap || seen.has(key)) continue;
    const mv = gameData.moves[key];
    if (!mv) continue;
    const isStatus = (mv.power ?? 0) <= 0 && (mv.status_effect != null || statusMovesObj[key] != null);
    if (isStatus) {
      seen.add(key);
      list.push({
        key,
        name_zh: mv.name_zh || key,
        level: reqLv,
        status: mv.status_effect?.status || statusMovesObj[key]?.[0] || "",
      });
    }
  }
  gdMap.set(cacheKey, list);
  return list;
}

export function hasEffectiveDamagingMove(sp, level, bans, gameData) {
  if (!sp || !gameData?.moves) return true;
  const lvCap = clampInt(level, 1, 100, 100);
  const banArr = Array.isArray(bans) && bans.length ? [...new Set(bans.map(String))].sort() : [];
  let gdMap = damagingMoveCache.get(gameData);
  if (!gdMap) {
    gdMap = new Map();
    damagingMoveCache.set(gameData, gdMap);
  }
  const cacheKey = `${sp.id}:${lvCap}:${banArr.join(",")}`;
  if (gdMap.has(cacheKey)) return gdMap.get(cacheKey);

  const banSet = new Set(banArr);
  let ok = false;
  for (const row of sp.learnAll || sp.learn_all || []) {
    if (!Array.isArray(row) || row.length < 2) continue;
    const reqLv = Math.trunc(Number(row[0]) || 1);
    const key = String(row[1] || "");
    if (reqLv > lvCap || banSet.has(key)) continue;
    const mv = gameData.moves[key];
    if (mv && !mv.blacklisted && Number(mv.power || 0) > 0) {
      ok = true;
      break;
    }
  }
  gdMap.set(cacheKey, ok);
  return ok;
}

export function pruneInvalidBansForLevel(mon, gameData) {
  if (!mon || !Array.isArray(mon.ban) || !mon.ban.length || !gameData?.pokemonById) return;
  const sp = gameData.pokemonById.get(Number(mon.id));
  if (!sp) return;
  const validKeys = new Set(getLearnableStatusMoves(sp, mon.level, gameData).map((m) => m.key));
  mon.ban = mon.ban.filter((k) => validKeys.has(k));
}

/**
 * 将油猴脚本输出的百分比增益（`0..20%`）反解回方块点数（`0..25`）。
 * 原公式：pct = 20 * (0.6 * (1 - (1 - m)^2) + 0.4 * m), m = v / 25。
 */
function invertTastePctToPoints(pct) {
  const y = Math.min(1, Math.max(0, Number(pct) / 20));
  if (y <= 0) return 0;
  if (y >= 1) return 25;
  const disc = Math.max(0, 2.56 - 2.4 * y);
  const m = (1.6 - Math.sqrt(disc)) / 1.2;
  return Math.min(25, Math.max(0.1, Number((25 * m).toFixed(1))));
}

function buildPokemonLookupMaps(gameData) {
  if (gameData && lookupMapCache.has(gameData)) {
    return lookupMapCache.get(gameData);
  }
  const byName = new Map();
  const megaByBaseAndTag = new Map();
  for (const sp of gameData?.pokemon || []) {
    const names = [sp.name_zh, sp.raw_name_zh, sp.name_en, sp.name_fr, sp.name, sp.key];
    for (const raw of names) {
      if (typeof raw === "string" && raw.trim()) {
        const clean = raw.replace(/\s+/g, "").toLowerCase();
        if (!byName.has(clean)) byName.set(clean, sp.id);
        const noPunct = raw.replace(/[#\s·()（）.\-_]+/g, "").toLowerCase();
        if (noPunct && !byName.has(noPunct)) byName.set(noPunct, sp.id);
      }
    }
    if (sp.is_mega && sp.base_id) {
      const id = Number(sp.id);
      const tag =
        id === 73821 || id === 73831
          ? "P"
          : id === 70061 || id === 71501
            ? "MX"
            : id === 70062 || id === 71502 || id % 10 === 2
              ? "MY"
              : "M";
      megaByBaseAndTag.set(`${sp.base_id}:${tag}`, id);
      if (sp.name_zh) {
        const cleanZh = sp.name_zh.replace(/[#\s·()（）]+/g, "").toLowerCase();
        if (!byName.has(cleanZh)) byName.set(cleanZh, id);
      }
    }
  }
  const byMove = new Map();
  for (const [mKey, mv] of Object.entries(gameData?.moves || {})) {
    if (!mKey || !mv || typeof mv !== "object") continue;
    const canonKey = String(mv.key || mKey);
    for (const raw of [canonKey, mKey, mv.name_zh, mv.name_en, mv.name_fr, mv.name]) {
      if (typeof raw === "string" && raw.trim()) {
        const clean = raw.replace(/\s+/g, "").toLowerCase();
        if (!byMove.has(clean)) byMove.set(clean, canonKey);
        const noPunct = raw.replace(/[#\s·()（）.\-_]+/g, "").toLowerCase();
        if (noPunct && !byMove.has(noPunct)) byMove.set(noPunct, canonKey);
      }
    }
  }
  const result = { byName, megaByBaseAndTag, byMove };
  if (gameData) lookupMapCache.set(gameData, result);
  return result;
}

function resolveSpeciesIdFromCells(codeCell, nameCell, gameData, maps) {
  const code = String(codeCell || "").trim().replace(/\s+/g, "");
  if (code) {
    const specialPika = /^#?0*25-(\d{5})$/.exec(code);
    if (specialPika) {
      const id = Number(specialPika[1]);
      if (gameData.pokemonById.has(id)) return id;
    }
    const megaMatch = /^#?(\d+)-(MX|MY|M|P)$/i.exec(code);
    if (megaMatch) {
      const base = Number(megaMatch[1]);
      const tag = megaMatch[2].toUpperCase();
      const found = maps.megaByBaseAndTag.get(`${base}:${tag}`);
      if (found) return found;
    }
    const formMatch = /^#?(\d+)-(\d{1,2})$/.exec(code);
    if (formMatch) {
      const base = Number(formMatch[1]);
      const sub = Number(formMatch[2]);
      const id = base * 100 + sub;
      if (gameData.pokemonById.has(id)) return id;
    }
    const unownMatch = /^#?201-([A-Z!?])$/i.exec(code);
    if (unownMatch) {
      const ch = unownMatch[1].toUpperCase();
      const idx = "ABCDEFGHIJKLMNOPQRSTUVWXYZ!?".indexOf(ch);
      if (idx === 0 && gameData.pokemonById.has(201)) return 201;
      if (idx > 0 && gameData.pokemonById.has(20100 + idx)) return 20100 + idx;
    }
    const direct = /^#?(\d+)$/.exec(code);
    if (direct) {
      const id = Number(direct[1]);
      if (gameData.pokemonById.has(id)) return id;
    }
  }

  const rawName = String(nameCell || "").trim();
  if (rawName) {
    const clean = rawName.replace(/\s+/g, "").toLowerCase();
    if (maps.byName.has(clean)) return maps.byName.get(clean);
    const noPunct = rawName.replace(/[#\s·()（）.\-_]+/g, "").toLowerCase();
    if (maps.byName.has(noPunct)) return maps.byName.get(noPunct);
  }
  return null;
}

function parseRankValue(rawRank) {
  const s = String(rawRank ?? "").trim().replace(/阶$/u, "");
  if (s in ROMAN_RANK_MAP) return ROMAN_RANK_MAP[s];
  const m = /\d+/.exec(s);
  return m ? clampInt(Number(m[0]), 0, 5, 0) : 0;
}

function parseTasteCells(hasTasteCell, incCell, decCell) {
  const incStr = String(incCell || "").trim();
  const decStr = String(decCell || "").trim();
  if (!incStr && !decStr) return null;
  if (hasTasteCell && /^(否|false|0|-|无)$/i.test(String(hasTasteCell).trim())) return null;

  let h = "";
  for (const [alias, key] of Object.entries(BOX_TASTE_STAT_ALIASES)) {
    if (decStr.includes(alias)) {
      h = key;
      break;
    }
  }
  if (!h) {
    const lowDec = decStr.toLowerCase();
    h = TASTE_STAT_KEYS.find((k) => lowDec.includes(k)) || "";
  }
  const up = {};
  for (const seg of incStr.split(/[\/,，]+/)) {
    const s = seg.trim();
    if (!s) continue;
    let statKey = "";
    for (const [alias, key] of Object.entries(BOX_TASTE_STAT_ALIASES)) {
      if (s.includes(alias)) {
        statKey = key;
        break;
      }
    }
    if (!statKey) {
      const lowS = s.toLowerCase();
      statKey = TASTE_STAT_KEYS.find((k) => lowS.includes(k)) || "";
    }
    if (!statKey || statKey === h) continue;
    const pctMatch = /([0-9]+(?:\.[0-9]+)?)\s*%/.exec(s);
    up[statKey] = pctMatch ? invertTastePctToPoints(Number(pctMatch[1])) : 25;
  }
  if (!h || !Object.keys(up).length) return null;
  return { h, up, n: 0 };
}

export function normalizeOwnedPlates(raw) {
  if (!raw || typeof raw !== "object" || !raw.known) return null;
  const ids = Array.isArray(raw.ids)
    ? [...new Set(raw.ids.map((x) => Math.trunc(Number(x))).filter((n) => n >= 49301 && n <= 49317))]
    : [];
  return { known: true, ids };
}

export function normalizeRegionProgress(raw) {
  if (!raw || typeof raw !== "object" || !raw.known) return null;
  const cleared = {};
  const unlocked = {};
  if (raw.cleared && typeof raw.cleared === "object") {
    for (const r of SHINY_DEX_REGIONS) {
      if (r.key in raw.cleared) cleared[r.key] = Boolean(raw.cleared[r.key]);
    }
  }
  if (raw.unlocked && typeof raw.unlocked === "object") {
    for (const r of SHINY_DEX_REGIONS) {
      if (r.key in raw.unlocked) unlocked[r.key] = Boolean(raw.unlocked[r.key]);
    }
  }
  if (!Object.keys(cleared).length) return null;
  const rawLink = typeof raw.linkTo === "string" ? raw.linkTo.trim() : "";
  const linkTo = SHINY_REGION_ALIASES[rawLink.toLowerCase()] || SHINY_REGION_ALIASES[rawLink] || "";
  return { known: true, cleared, unlocked, linkTo };
}

function parseBanMovesCell(banCell, maps) {
  const raw = String(banCell ?? "").trim();
  if (!raw || /^(-|—|–|无|否|none)$/i.test(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const tok of raw.split(/[\/、,，;；]+/)) {
    const s = tok.trim();
    if (!s || /^(-|—|–|无|否|none)$/i.test(s)) continue;
    const clean = s.replace(/\s+/g, "").toLowerCase();
    const noPunct = s.replace(/[#\s·()（）.\-_]+/g, "").toLowerCase();
    const hit = maps?.byMove?.get(clean) || maps?.byMove?.get(noPunct) || "";
    if (hit && !seen.has(hit)) {
      seen.add(hit);
      out.push(hit);
    }
  }
  return out;
}

export function normalizeOwnedMegaStones(raw) {
  if (!raw || typeof raw !== "object" || !raw.known) return null;
  const toIdArr = (arr) =>
    Array.isArray(arr)
      ? [...new Set(arr.map((x) => Math.trunc(Number(x))).filter((n) => Number.isFinite(n) && n > 0))]
      : [];
  return {
    known: true,
    knownIds: toIdArr(raw.knownIds),
    normal: toIdArr(raw.normal),
    shiny: toIdArr(raw.shiny),
  };
}

export function hasMegaStoneForMon(mon, customState, gameData) {
  if (!mon || !gameData?.pokemonById) return true;
  if (mon.isLoan) return true; // 好友借出的超级形态自带形态，不需要自己的超级石
  const sp = gameData.pokemonById.get(Number(mon.id));
  if (!sp || !sp.is_mega) return true;
  const stones = customState?.known ? customState : customState?.ownedMegaStones;
  if (!stones?.known) return true;
  const knownSet = new Set(stones.knownIds || []);
  if (knownSet.size > 0 && !knownSet.has(Number(sp.id))) return true;
  const ownedList = mon.shiny ? stones.shiny : stones.normal;
  return Array.isArray(ownedList) && ownedList.includes(Number(sp.id));
}

function makeTableColReader(headers, cells) {
  return (name, fallbackIdx) => {
    if (headers) {
      const idx = headers.indexOf(name);
      if (idx >= 0) return cells[idx] ?? "";
    }
    return fallbackIdx < cells.length ? cells[fallbackIdx] : "";
  };
}

/**
 * 解析油猴脚本剪贴板 `# 练度信息` / `## BOX` Markdown 表格，
 * 并同步解析 `### 超级石` / `### 超级进化石` 与 `### 异色图鉴加成` 表格（若存在）。
 */
export function parseUserscriptBoxMarkdown(rawText, gameData) {
  if (!rawText || !gameData?.pokemonById) {
    return {
      items: [],
      skipped: 0,
      error: "请粘贴油猴脚本导出的 Markdown 文本",
      ownedMegaStones: null,
      shinyBonusByRegion: null,
      ownedPlates: null,
      regionProgress: null,
      loans: [],
      loansSkipped: 0,
      underUsed: [],
    };
  }
  const lines = String(rawText).replace(/\r\n/g, "\n").split("\n");
  const maps = buildPokemonLookupMaps(gameData);

  const hasHeadings = lines.some((l) => /^##\s+/i.test(l.trim()));
  let section = hasHeadings && lines.some((l) => /^##\s*BOX\b/i.test(l.trim())) ? "" : "box";

  let boxHeaders = null;
  let megaHeaders = null;
  let shinyDexHeaders = null;
  let itemsHeaders = null;
  let storyProgHeaders = null;
  const items = [];
  let skipped = 0;

  let sawMegaSection = false;
  const megaKnownIds = new Set();
  const megaNormalOwned = new Set();
  const megaShinyOwned = new Set();

  let sawShinyDexSection = false;
  const parsedShinyBonus = {};

  let sawItemsSection = false;
  const parsedOwnedPlates = new Set();

  let sawStoryProgressSection = false;
  const parsedRegCleared = {};
  const parsedRegUnlocked = {};
  let parsedLinkTo = "";

  let sawLoansSection = false;
  let loanHeaders = null;
  const parsedLoans = [];
  let loansSkipped = 0;

  // 2027-01-01 v1.7.0 油猴新增：`## 地下通道` 段（当前/预告槽位主题 + 今日已派出 + 最高层）→ 预填地下通道多槽统筹
  let sawUnderSection = false;
  let underHeaders = null;
  const parsedUnderBays = [];
  let parsedUnderSent = null;
  let parsedUnderBest = 0;

  // 2027-01-01 v1.7.3 油猴新增：`## 地下通道已用` 段（今日已出发 / 下矿中的自有宝可梦）→ 导入时自动加入 ugExcludedUids
  let sawUnderUsedSection = false;
  let underUsedHeaders = null;
  const parsedUnderUsed = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^###\s+/i.test(line)) {
      if (/^###\s*超级(?:进化)?石/i.test(line)) {
        section = "mega";
        sawMegaSection = true;
        megaHeaders = null;
      } else if (/^###\s*异色图鉴加成/i.test(line)) {
        section = "shiny_dex";
        sawShinyDexSection = true;
        shinyDexHeaders = null;
      } else if (/^###\s*道具(?:$|\s|[（(])/i.test(line)) {
        section = "items";
        sawItemsSection = true;
        itemsHeaders = null;
      } else if (/^###\s*主线与地区进度(?:$|\s|[（(])/i.test(line)) {
        section = "story_progress";
        sawStoryProgressSection = true;
        storyProgHeaders = null;
      } else if (section === "mega" || section === "shiny_dex" || section === "items" || section === "story_progress") {
        section = "";
      }
      continue;
    }
    if (/^##\s+/i.test(line)) {
      if (/^##\s*BOX\b/i.test(line)) {
        section = "box";
        boxHeaders = null;
      } else if (/^##\s*好友借出/i.test(line)) {
        section = "loans";
        loanHeaders = null;
        sawLoansSection = true;
      } else if (/^##\s*地下通道已用/i.test(line)) {
        section = "under_used";
        underUsedHeaders = null;
        sawUnderUsedSection = true;
      } else if (/^##\s*地下通道/i.test(line)) {
        section = "under";
        underHeaders = null;
        sawUnderSection = true;
      } else {
        section = "";
      }
      continue;
    }
    if (section === "story_progress" && !line.startsWith("|")) {
      const linkMatch = /跨区通行中[（(]目标[：:]\s*([^，,）)\s]+)/.exec(line);
      if (linkMatch) {
        const lk = linkMatch[1].trim();
        parsedLinkTo = SHINY_REGION_ALIASES[lk.toLowerCase()] || SHINY_REGION_ALIASES[lk] || "";
      }
      continue;
    }
    if (section === "under" && !line.startsWith("|")) {
      // 概览行：`今日已派出 3 次 · 最高层 130 · 槽位 4 个`
      const sentMatch = /今日已派出\s*(\d+)\s*次/.exec(line);
      if (sentMatch) parsedUnderSent = Number(sentMatch[1]);
      const bestMatch = /最高层\s*(\d+)/.exec(line);
      if (bestMatch) parsedUnderBest = Number(bestMatch[1]);
      continue;
    }
    if (!line.startsWith("|")) continue;

    const cells = line
      .slice(1, line.endsWith("|") ? -1 : line.length)
      .split(/(?<!\\)\|/)
      .map((c) => c.replace(/\\\|/g, "|").trim());

    if (cells.every((c) => /^:?-+:?$/.test(c))) continue;

    if (section === "box") {
      if (!boxHeaders && cells.some((c) => c.includes("编号") || c.includes("名称") || c.includes("等级"))) {
        boxHeaders = cells;
        continue;
      }
      const col = makeTableColReader(boxHeaders, cells);
      const codeCell = col("编号", 0);
      const nameCell = col("名称", 1);
      const lvCell = col("等级", 2);
      const rankCell = col("等阶", 3);
      const shinyCell = boxHeaders
        ? boxHeaders.indexOf("异色") >= 0
          ? col("异色", 4)
          : col("闪光", 4)
        : col("闪光", 4);
      const tasteFlagCell = col("宝可方块", 5);
      const incCell = col("增益属性", 6);
      const decCell = col("减益属性", 7);
      const banCell = boxHeaders && boxHeaders.indexOf("禁用招式") >= 0 ? col("禁用招式", 8) : col("禁用变化技", 8);
      const regCell = boxHeaders ? (boxHeaders.indexOf("捕获地区") >= 0 ? col("捕获地区", 9) : "") : (cells.length >= 10 ? col("捕获地区", 9) : "");

      const id = resolveSpeciesIdFromCells(codeCell, nameCell, gameData, maps);
      if (!id || !gameData.pokemonById.has(id)) {
        skipped++;
        continue;
      }
      const lvMatch = /\d+/.exec(String(lvCell));
      const level = lvMatch ? clampInt(Number(lvMatch[0]), 1, 100, 100) : 100;
      const rank = parseRankValue(rankCell);
      const shiny = /^(是|true|yes|y|1|✨)$/i.test(String(shinyCell).trim());
      const taste = parseTasteCells(tasteFlagCell, incCell, decCell);
      const ban = parseBanMovesCell(banCell, maps);
      const rawReg = String(regCell || "").trim();
      const reg = rawReg ? (SHINY_REGION_ALIASES[rawReg.toLowerCase()] || SHINY_REGION_ALIASES[rawReg] || "") : "";

      items.push(
        createCustomMonEntry(id, {
          uid: `box_${items.length + 1}_${id}_${shiny ? 1 : 0}`,
          level,
          rank,
          shiny,
          taste,
          ban,
          ...(reg ? { reg } : {}),
          enabled: true,
        })
      );
    } else if (section === "mega") {
      if (!megaHeaders && cells.some((c) => c.includes("超级宝可梦") || c.includes("普通石"))) {
        megaHeaders = cells;
        continue;
      }
      const mCol = makeTableColReader(megaHeaders, cells);
      const monCell = mCol("超级宝可梦", 1);
      const normCell = mCol("普通石", 3);
      const shinyCell = mCol("异色石", 4);
      const firstTok = monCell.split(/\s+/)[0] || "";
      const restName = monCell.slice(firstTok.length).trim();
      const megaId = resolveSpeciesIdFromCells(firstTok, restName || monCell, gameData, maps);
      if (!megaId || !gameData.pokemonById.has(megaId)) continue;
      megaKnownIds.add(megaId);
      const isOwnedStone = (txt) => /已使用|已持有|已解锁|已有|是|true|1/i.test(String(txt || "").trim());
      if (isOwnedStone(normCell)) megaNormalOwned.add(megaId);
      if (isOwnedStone(shinyCell)) megaShinyOwned.add(megaId);
    } else if (section === "shiny_dex") {
      if (!shinyDexHeaders && cells.some((c) => c.includes("地区") || c.includes("加成"))) {
        shinyDexHeaders = cells;
        continue;
      }
      const sCol = makeTableColReader(shinyDexHeaders, cells);
      const regRaw = String(sCol("地区", 0) || "").trim().toLowerCase();
      const bonusRaw = String(sCol("属性加成", 2) || sCol("加成", 2) || "").trim();
      const regKey = SHINY_REGION_ALIASES[regRaw] || SHINY_REGION_ALIASES[String(sCol("地区", 0) || "").trim()];
      const pctMatch = /([0-9]+(?:\.[0-9]+)?)\s*%/.exec(bonusRaw);
      if (regKey && pctMatch) {
        parsedShinyBonus[regKey] = clampShinyBonus(Number(pctMatch[1]) / 100, 0);
      }
    } else if (section === "items") {
      if (!itemsHeaders && cells.some((c) => c.includes("名称") || c.includes("数量"))) {
        itemsHeaders = cells;
        continue;
      }
      const iCol = makeTableColReader(itemsHeaders, cells);
      const nameRaw = String(iCol("名称", 1) || "").trim();
      const cntMatch = /\d+/.exec(String(iCol("数量", 2) || ""));
      const cnt = cntMatch ? Number(cntMatch[0]) : 0;
      if (cnt > 0 && nameRaw) {
        const cleanName = nameRaw.replace(/\s+/g, "").toLowerCase();
        const plateFormId = PLATE_NAME_TO_FORM_ID.get(nameRaw) || PLATE_NAME_TO_FORM_ID.get(cleanName);
        if (plateFormId) parsedOwnedPlates.add(plateFormId);
      }
    } else if (section === "story_progress") {
      if (!storyProgHeaders && cells.some((c) => c.includes("地区") || c.includes("状态"))) {
        storyProgHeaders = cells;
        continue;
      }
      const pCol = makeTableColReader(storyProgHeaders, cells);
      const regRaw = String(pCol("地区", 0) || "").trim();
      const statusRaw = String(pCol("状态", 1) || "").trim();
      const regKey = SHINY_REGION_ALIASES[regRaw.toLowerCase()] || SHINY_REGION_ALIASES[regRaw];
      if (regKey && statusRaw) {
        parsedRegCleared[regKey] = /已通关/.test(statusRaw);
        parsedRegUnlocked[regKey] = !/未解锁/.test(statusRaw);
      }
    } else if (section === "loans") {
      if (!loanHeaders && cells.some((c) => c.includes("编号") || c.includes("好友"))) {
        loanHeaders = cells;
        continue;
      }
      const lCol = makeTableColReader(loanHeaders, cells);
      const lCode = lCol("编号", 0);
      const lName = lCol("名称", 1);
      const lLv = lCol("等级", 2);
      const lRank = lCol("等阶", 3);
      const lShiny = lCol("异色", 4);
      const lTasteFlag = lCol("宝可方块", 5);
      const lInc = lCol("增益属性", 6);
      const lDec = lCol("减益属性", 7);
      const lOwner = lCol("好友", 8);
      const lTier = lCol("友谊等级", 9);
      const lBonus = lCol("加成", 10);
      const lReg = lCol("地区", 11);
      const lStatus = lCol("状态", 12);
      const lid = resolveSpeciesIdFromCells(lCode, lName, gameData, maps);
      if (!lid || !gameData.pokemonById.has(lid)) {
        loansSkipped++;
        continue;
      }
      const lLvMatch = /\d+/.exec(String(lLv));
      const lLevel = lLvMatch ? clampInt(Number(lLvMatch[0]), 1, 100, 100) : 100;
      const lRankVal = parseRankValue(lRank);
      const lShinyVal = /^(是|true|yes|y|1|✨)$/i.test(String(lShiny).trim());
      const lTasteVal = parseTasteCells(lTasteFlag, lInc, lDec);
      const lBonusMatch = /(\d+(?:\.\d+)?)\s*%/.exec(String(lBonus));
      const lBonusVal = lBonusMatch ? Math.max(0, Math.min(0.5, Number(lBonusMatch[1]) / 100)) : 0;
      const lRegRaw = String(lReg || "").trim();
      const lRegKey = lRegRaw
        ? SHINY_REGION_ALIASES[lRegRaw.toLowerCase()] || SHINY_REGION_ALIASES[lRegRaw] || ""
        : "";
      const lStatusRaw = String(lStatus || "").trim();
      parsedLoans.push({
        id: lid,
        level: lLevel,
        rank: lRankVal,
        shiny: lShinyVal,
        taste: lTasteVal,
        ban: [],
        owner: String(lOwner || "").trim(),
        tier: String(lTier || "").trim(),
        bonus: lBonusVal,
        reg: lRegKey,
        status: lStatusRaw || "可借",
        available: lStatusRaw ? lStatusRaw === "可借" : true,
      });
    } else if (section === "under") {
      // `## 地下通道` 表：| 槽位 | 地层主题 | 状态 | 出发层 | 结束时间 |
      if (!underHeaders && cells.some((c) => c.includes("槽位") || c.includes("地层主题"))) {
        underHeaders = cells;
        continue;
      }
      const uCol = makeTableColReader(underHeaders, cells);
      const ubayNum = Number((/\d+/.exec(String(uCol("槽位", 0))) || [])[0]);
      const utheme = String(uCol("地层主题", 1) || "").trim().toLowerCase();
      const ustatus = String(uCol("状态", 2) || "").trim();
      if (Number.isInteger(ubayNum) && ubayNum >= 1 && utheme) {
        parsedUnderBays.push({ bay: ubayNum - 1, theme: utheme, active: /进行中|当前/.test(ustatus) });
      }
    } else if (section === "under_used") {
      // `## 地下通道已用` 表：| 编号 | 名称 | 等级 | 等阶 | 异色 | 状态 |（状态：下矿中 / 已下矿）
      if (!underUsedHeaders && cells.some((c) => c.includes("编号") || c.includes("名称"))) {
        underUsedHeaders = cells;
        continue;
      }
      const uuCol = makeTableColReader(underUsedHeaders, cells);
      const uuCode = uuCol("编号", 0);
      const uuName = uuCol("名称", 1);
      const uuLv = uuCol("等级", 2);
      const uuRank = uuCol("等阶", 3);
      const uuShiny = uuCol("异色", 4);
      const uuStatus = uuCol("状态", 5);
      const uuId = resolveSpeciesIdFromCells(uuCode, uuName, gameData, maps);
      if (!uuId || !gameData.pokemonById.has(uuId)) continue;
      const uuLvMatch = /\d+/.exec(String(uuLv));
      const uuLevel = uuLvMatch ? clampInt(Number(uuLvMatch[0]), 1, 100, 100) : 100;
      parsedUnderUsed.push({
        id: uuId,
        level: uuLevel,
        rank: parseRankValue(uuRank),
        shiny: /^(是|true|yes|y|1|✨)$/i.test(String(uuShiny).trim()),
        status: String(uuStatus || "").trim(),
      });
    }
  }

  const ownedMegaStones =
    sawMegaSection && megaKnownIds.size > 0
      ? {
          known: true,
          knownIds: [...megaKnownIds],
          normal: [...megaNormalOwned],
          shiny: [...megaShinyOwned],
        }
      : null;

  const shinyBonusByRegion =
    sawShinyDexSection && Object.keys(parsedShinyBonus).length > 0
      ? normalizeShinyBonusByRegion(parsedShinyBonus, 0)
      : null;

  const ownedPlates = sawItemsSection
    ? { known: true, ids: [...parsedOwnedPlates].sort((a, b) => a - b) }
    : null;

  const regionProgress =
    sawStoryProgressSection && Object.keys(parsedRegCleared).length > 0
      ? {
          known: true,
          cleared: parsedRegCleared,
          unlocked: parsedRegUnlocked,
          linkTo: parsedLinkTo,
        }
      : null;

  const loans = normalizeImportedLoans(parsedLoans);

  // 地下通道（油猴 v1.7.0 新段）：{sent, best, bays:[{bay, theme, active}]}；没这段/全空 → null
  const underInfo =
    sawUnderSection && (parsedUnderBays.length || parsedUnderSent !== null || parsedUnderBest > 0)
      ? { sent: parsedUnderSent, best: parsedUnderBest, bays: parsedUnderBays }
      : null;

  // 地下通道已用（油猴 v1.7.3 新段）：[{id, level, rank, shiny, status}]；没这段 → 空数组
  const underUsed = sawUnderUsedSection ? parsedUnderUsed : [];

  if (!items.length) {
    return {
      items: [],
      skipped,
      error: "未识别到有效的 BOX 宝可梦表格行（需包含编号、名称、等级等字段）",
      ownedMegaStones,
      shinyBonusByRegion,
      ownedPlates,
      regionProgress,
      loans,
      loansSkipped,
      underInfo,
      underUsed,
    };
  }
  return {
    items,
    skipped,
    error: "",
    ownedMegaStones,
    shinyBonusByRegion,
    ownedPlates,
    regionProgress,
    loans,
    loansSkipped,
    underInfo,
    underUsed,
  };
}

// 2027-01-01 v1.7.3：`## 地下通道已用` 行 → 匹配 importedBox 个体 uid（导入时自动加入 ugExcludedUids「今日已出战排除」）
//   匹配优先级：id+异色+等级+等阶（精确）→ 退而 id+异色；每个 BOX 个体只匹配一次
export function resolveUnderUsedBoxUids(importedBox, underUsedRows) {
  const box = Array.isArray(importedBox) ? importedBox : [];
  const rows = Array.isArray(underUsedRows) ? underUsedRows : [];
  const out = [];
  const taken = new Set();
  for (const row of rows) {
    if (!row) continue;
    const id = Number(row.id);
    const shiny = Boolean(row.shiny);
    const level = Number(row.level);
    const rank = Number(row.rank);
    let hit =
      box.find(
        (b) =>
          b &&
          b.uid &&
          !taken.has(b.uid) &&
          Number(b.id) === id &&
          Boolean(b.shiny) === shiny &&
          Number(b.level) === level &&
          Number(b.rank) === rank
      ) || null;
    if (!hit) {
      hit =
        box.find(
          (b) => b && b.uid && !taken.has(b.uid) && Number(b.id) === id && Boolean(b.shiny) === shiny
        ) || null;
    }
    if (!hit) continue;
    taken.add(hit.uid);
    if (!out.includes(hit.uid)) out.push(hit.uid);
  }
  return out;
}

export function isDefaultPlaceholderRoster(roster) {
  const defaultIds = [6, 130, 94, 445, 376, 248];
  if (!Array.isArray(roster) || roster.length !== defaultIds.length) return false;
  return roster.every(
    (m, i) =>
      m &&
      !m.boxUid &&
      Number(m.id) === defaultIds[i] &&
      Number(m.level) === 100 &&
      Number(m.rank) === 3 &&
      !m.shiny &&
      !m.taste &&
      (!Array.isArray(m.ban) || m.ban.length === 0)
  );
}

/**
 * 重新导入新 BOX 时，按 `boxUid`（及物种+异色回退，防新增捕获导致行号偏移）热同步在编 `roster` 的最新等级、等阶、异色与口味。
 */
export function syncRosterWithImportedBox(prevRoster, newBox, gameData = null) {
  const boxList = Array.isArray(newBox) ? newBox : [];
  if (!Array.isArray(prevRoster) || !prevRoster.length || !boxList.length) {
    return { roster: Array.isArray(prevRoster) ? [...prevRoster] : [], syncedCount: 0, updatedCount: 0 };
  }
  const byUid = new Map(boxList.map((b) => [b.uid, b]));
  const claimedUids = new Set();
  const nextRoster = prevRoster.map((r) => ({ ...r }));

  // Pass 1: exact uid + species match
  const matchedAt = new Array(nextRoster.length).fill(null);
  for (let i = 0; i < nextRoster.length; i++) {
    const r = nextRoster[i];
    if (!r.boxUid || claimedUids.has(r.boxUid)) continue;
    const targetBoxId = Number(r.unequipFromMegaId) > 0 ? Number(r.unequipFromMegaId) : Number(r.id);
    const hit = byUid.get(r.boxUid);
    if (hit && Number(hit.id) === targetBoxId) {
      matchedAt[i] = hit;
      claimedUids.add(hit.uid);
    }
  }

  // Pass 2: fallback species + shiny match (handles shifted row index or public-tier loaded slots)
  for (let i = 0; i < nextRoster.length; i++) {
    if (matchedAt[i]) continue;
    const r = nextRoster[i];
    const targetBoxId = Number(r.unequipFromMegaId) > 0 ? Number(r.unequipFromMegaId) : Number(r.id);
    const cands = boxList.filter(
      (b) =>
        !claimedUids.has(b.uid) &&
        Number(b.id) === targetBoxId &&
        Boolean(b.shiny) === Boolean(r.shiny)
    );
    if (!cands.length && r.boxUid) {
      const loose = boxList.filter((b) => !claimedUids.has(b.uid) && Number(b.id) === targetBoxId);
      cands.push(...loose);
    }
    if (cands.length) {
      cands.sort(
        (a, b) =>
          Math.abs(Number(a.rank || 0) - Number(r.rank || 0)) -
            Math.abs(Number(b.rank || 0) - Number(r.rank || 0)) ||
          b.rank - a.rank ||
          b.level - a.level
      );
      matchedAt[i] = cands[0];
      claimedUids.add(cands[0].uid);
    }
  }

  let syncedCount = 0;
  let updatedCount = 0;
  for (let i = 0; i < nextRoster.length; i++) {
    const r = nextRoster[i];
    const hit = matchedAt[i];
    if (!hit) {
      if (r.boxUid) {
        r.boxUid = "";
      }
      continue;
    }
    syncedCount++;
    const tasteChanged = JSON.stringify(r.taste || null) !== JSON.stringify(hit.taste || null);
    const statChanged =
      r.boxUid !== hit.uid ||
      Number(r.level) !== Number(hit.level) ||
      Number(r.rank) !== Number(hit.rank) ||
      Boolean(r.shiny) !== Boolean(hit.shiny) ||
      tasteChanged;
    if (statChanged) updatedCount++;
    r.boxUid = hit.uid;
    r.level = hit.level;
    r.rank = hit.rank;
    r.shiny = Boolean(hit.shiny);
    r.taste = hit.taste ? structuredClone(hit.taste) : null;
    if (hit.reg) r.reg = hit.reg;
    else delete r.reg;
    delete r.origLevel;
    delete r.origRank;
    if ((!Array.isArray(r.ban) || r.ban.length === 0) && Array.isArray(hit.ban) && hit.ban.length > 0) {
      r.ban = [...hit.ban];
    }
    if (gameData) pruneInvalidBansForLevel(r, gameData);
  }
  return { roster: nextRoster, syncedCount, updatedCount };
}

export function getDefaultCustomRoster(gameData) {
  const candidates = [6, 130, 94, 445, 376, 248];
  const list = [];
  for (const id of candidates) {
    if (gameData?.pokemonById?.has(id)) {
      list.push(createCustomMonEntry(id, { level: 100, rank: 3, shiny: false }));
    }
  }
  return list.length ? list : [createCustomMonEntry(gameData?.pokemon?.[0]?.id || 6, { level: 100 })];
}

function normalizeTowerBansMap(rawMap, validBoxUidSet = null) {
  if (!rawMap || typeof rawMap !== "object" || Array.isArray(rawMap)) return {};
  const out = {};
  for (const [uid, rawList] of Object.entries(rawMap)) {
    const cleanUid = String(uid || "").trim();
    if (!cleanUid) continue;
    if (validBoxUidSet && !validBoxUidSet.has(cleanUid)) continue;
    if (!Array.isArray(rawList)) continue;
    const cleaned = [...new Set(rawList.map(String).filter(Boolean))];
    if (cleaned.length > 0) out[cleanUid] = cleaned;
  }
  return out;
}

/**
 * 与 C++ `calc_six_stat_total`（含 battle_sim.hpp `calc_stats` 与 `taste_mult`）保持 1:1 一致的 6 项面板总和计算，
 * 用于对战塔入塔顺位排序与同单品去重（v0.6.24 起按个体所属地区异色图鉴加成计算）。
 */
export function calcTowerMonSixStatSum(mon, gameData, allyShinyBonus = 0.1) {
  const sp = gameData?.pokemonById?.get(Number(mon?.id));
  if (!sp || !sp.stats) return 0;
  const flv = clampInt(mon?.level ?? 100, 1, 100, 100);
  const rankMax = Number(gameData?.config?.RANK_MAX ?? 5);
  const rankStat = Number(gameData?.config?.RANK_STAT ?? 1.15);
  const rank = Math.min(rankMax, Math.max(0, Math.trunc(Number(mon?.rank) || 0)));
  const rankMult = Math.pow(rankStat, rank);
  const shinyLocked = Boolean(gameData?.shinyLockedSet?.has(Number(sp.id)));
  const effShiny = Boolean(mon?.shiny) && !shinyLocked;
  const shinyBonus =
    Number.isFinite(Number(allyShinyBonus)) && Number(allyShinyBonus) >= 0
      ? Number(allyShinyBonus)
      : 0.1;
  const mult = (effShiny ? 1 + shinyBonus : 1) * rankMult;

  const tCfg = gameData?.config?.TASTE || {};
  const tasteMax = Number(tCfg.MAX ?? 25.0);
  const tasteCap = Number(tCfg.CAP ?? 0.2);
  const tasteLin = Number(tCfg.LIN ?? 0.4);
  const tasteDis0 = Number(tCfg.DIS0 ?? 0.2);
  const taste = mon?.taste && typeof mon.taste === "object" ? mon.taste : null;
  const tasteActive = Boolean(taste && taste.h && taste.up && Object.keys(taste.up).length);

  const calcOther = (base, key) => {
    let tm = 1.0;
    if (tasteActive) {
      const rawUp = Number(taste.up?.[key] || 0);
      const m = Math.min(Math.max(rawUp, 0), tasteMax) / tasteMax;
      const eff = tasteCap * ((1 - tasteLin) * (1 - (1 - m) * (1 - m)) + tasteLin * m);
      tm = 1 + eff - (taste.h === key ? tasteDis0 : 0);
    }
    return Math.max(1, Math.floor((Math.floor((2 * base * flv) / 100) + 5) * mult * tm));
  };

  const hp = Math.max(1, Math.floor((Math.floor((2 * sp.stats.hp * flv) / 100) + flv + 10) * mult));
  return (
    hp +
    calcOther(sp.stats.atk, "atk") +
    calcOther(sp.stats.def, "def") +
    calcOther(sp.stats.spa, "spa") +
    calcOther(sp.stats.spd, "spd") +
    calcOther(sp.stats.spe, "spe")
  );
}

/**
 * 按官方 `Tower.newRun` / C++ `handle_simulate_tower` 完全一致规则构建对战塔全盒顺位名单：
 * 对满足条件的精灵计算 6 项面板总和（按个体基础物种所属地区异色图鉴加成计算），按面板总和降序稳定排序并按 `single_group || id` 去重，
 * 同时汇总全部 `#493` 阿尔宙斯石板形态到对应出战位的 `forms` 数组。
 */
export function buildTowerClimbRoster(customState, gameData, options = {}) {
  const {
    lv100 = Boolean(customState?.autoTeamLv100 || customState?.autoTeamAllowLevelUp),
    includeBans = true,
    growthOverrides = null,
  } = options;
  const importedBox = Array.isArray(customState?.importedBox) ? customState.importedBox : [];
  const fromImportedBox = importedBox.length > 0;
  const sourceList = fromImportedBox
    ? importedBox.filter((m) => hasMegaStoneForMon(m, customState, gameData))
    : (customState?.roster || []).filter((m) => m.enabled !== false);
  const towerBans = normalizeTowerBansMap(customState?.towerBans);
  const getOverride = (uid) => {
    if (!growthOverrides || !uid) return null;
    if (growthOverrides instanceof Map) return growthOverrides.get(uid) || null;
    return typeof growthOverrides === "object" ? growthOverrides[uid] || null : null;
  };

  const arceusFormsSet = new Set();
  const entries = [];
  for (let i = 0; i < sourceList.length; i++) {
    const src = sourceList[i];
    const uid = String(src.boxUid || src.uid || `tw_${i}`);
    const ov = getOverride(uid);
    const effId = ov?.id && gameData?.pokemonById?.has(Number(ov.id)) ? Number(ov.id) : Number(src?.id);
    const sp = gameData?.pokemonById?.get(effId);
    if (!sp || sp.unique) continue;
    const realLv = clampInt(src.level, 1, 100, 100);
    const realRk = clampInt(src.rank, 0, 5, 0);
    const effLv = ov?.level !== undefined
      ? clampInt(ov.level, 1, 100, realLv)
      : fromImportedBox && lv100
        ? 100
        : realLv;
    const effRk = ov?.rank !== undefined ? clampInt(ov.rank, 0, 5, realRk) : realRk;
    const origLv = ov?.origLevel !== undefined ? Number(ov.origLevel) : effLv > realLv ? realLv : 0;
    const origRk = ov?.origRank !== undefined ? Number(ov.origRank) : effRk > realRk ? realRk : -1;
    const gkey = sp.single_group > 0 ? Number(sp.single_group) : Number(sp.id);
    if (gkey === 493) {
      arceusFormsSet.add(Number(sp.id));
      for (const fid of src.forms || []) arceusFormsSet.add(Number(fid));
    }
    const rawBans = includeBans
      ? fromImportedBox
        ? towerBans[uid] || src.ban || []
        : src.ban || []
      : [];
    const mon = {
      ...createCustomMonEntry(sp.id, {
        uid: src.uid || uid,
        boxUid: uid,
        level: effLv,
        rank: effRk,
        origLevel: origLv > 0 ? origLv : undefined,
        origRank: origRk >= 0 ? origRk : undefined,
        shiny: src.shiny,
        taste: src.taste,
        ban: rawBans,
        enabled: true,
      }),
      boxUid: uid,
      source_uid: uid,
    };
    if (rawBans.length) pruneInvalidBansForLevel(mon, gameData);
    const monShinyBonus = resolveMonShinyBonus(mon, customState, gameData);
    entries.push({
      mon,
      statSum: calcTowerMonSixStatSum(mon, gameData, monShinyBonus),
      gkey,
      origIdx: i,
    });
  }

  entries.sort((a, b) => b.statSum - a.statSum || a.origIdx - b.origIdx);

  const arceusForms = [...arceusFormsSet].filter((x) => Number.isFinite(x) && x > 0).sort((a, b) => a - b);
  const seenGrp = new Set();
  const seenSourceUid = new Set();
  const fullBox = [];
  for (const e of entries) {
    if (e.mon.source_uid && seenSourceUid.has(e.mon.source_uid)) continue;
    if (seenGrp.has(e.gkey)) continue;
    seenGrp.add(e.gkey);
    if (e.mon.source_uid) seenSourceUid.add(e.mon.source_uid);
    const outMon = { ...e.mon, statSum: e.statSum };
    if (e.gkey === 493 && arceusForms.length > 1) {
      outMon.forms = [...arceusForms];
    }
    fullBox.push(outMon);
  }

  return {
    fullBox,
    rawEligibleCount: entries.length,
    fromImportedBox,
  };
}

export function normalizeCustomState(raw, gameData = null) {
  const bonusRaw = Number(raw?.allyShinyBonus);
  const allyShinyBonus = Number.isFinite(bonusRaw) ? clampShinyBonus(bonusRaw, 0.2) : 0.2;
  const allyShinyBonusByRegion = normalizeShinyBonusByRegion(raw?.allyShinyBonusByRegion, allyShinyBonus);
  const ignoreLegality = Boolean(raw?.ignoreLegality);
  const simRuns = clampInt(raw?.simRuns ?? 200, 20, 1000, 200);
  const autoTeamLv100 = Boolean(raw?.autoTeamLv100 || raw?.autoTeamAllowLevelUp);
  const autoTeamAllowLevelUp = autoTeamLv100;
  const autoTeamAllowRankUp = Boolean(raw?.autoTeamAllowRankUp);
  const autoTeamAllowUnequipMega = Boolean(raw?.autoTeamAllowUnequipMega);
  const autoTeamSearchMode = raw?.autoTeamSearchMode === "deep" ? "deep" : "standard";

  let importedBox = Array.isArray(raw?.importedBox)
    ? raw.importedBox
        .map((m) => createCustomMonEntry(m?.id, m))
        .filter((m) => !gameData?.pokemonById || gameData.pokemonById.has(m.id))
    : [];

  let roster = Array.isArray(raw?.roster)
    ? raw.roster
        .map((m) => {
          const entry = createCustomMonEntry(m?.id, m);
          if (m && m.isLoan) {
            entry.isLoan = true;
            entry.loanOwner = typeof m.loanOwner === "string" ? m.loanOwner : "";
            entry.loanTier = typeof m.loanTier === "string" ? m.loanTier : "";
            entry.loanBonus = Number(m.loanBonus) || 0;
          }
          return entry;
        })
        .filter((m) => !gameData?.pokemonById || gameData.pokemonById.has(m.id))
    : [];

  // 旧版缓存迁移：若曾整盒导入进 roster（>18 只）且尚无 importedBox，则迁入 importedBox 并默认 0 选
  if (!importedBox.length && roster.length > 18) {
    importedBox = roster.map((m, i) => ({ ...m, uid: m.uid || `box_${i + 1}_${m.id}`, boxUid: "" }));
    roster = [];
  }

  // 仅当既没有 BOX 也没有已选阵容、且并非用户主动清空时，才回填默认示例队
  if (!roster.length && !importedBox.length && !raw?.explicitEmpty && gameData?.pokemonById) {
    roster = getDefaultCustomRoster(gameData);
  }

  const rawUgExcluded = Array.isArray(raw?.ugExcludedUids)
    ? [...new Set(raw.ugExcludedUids.map((u) => String(u || "").trim()).filter(Boolean))]
    : [];
  const validBoxUidSet = new Set(importedBox.map((m) => m.uid).filter(Boolean));
  const ugExcludedUids =
    importedBox.length > 0 ? rawUgExcluded.filter((u) => validBoxUidSet.has(u)) : rawUgExcluded;
  const towerBans = normalizeTowerBansMap(
    raw?.towerBans,
    importedBox.length > 0 ? validBoxUidSet : null
  );

  return {
    roster,
    importedBox,
    importedLoans: normalizeImportedLoans(raw?.importedLoans).filter(
      (l) => !gameData?.pokemonById || gameData.pokemonById.has(l.id)
    ),
    useFriendLoans: raw?.useFriendLoans !== false,
    ownedMegaStones: normalizeOwnedMegaStones(raw?.ownedMegaStones),
    ownedPlates: normalizeOwnedPlates(raw?.ownedPlates),
    regionProgress: normalizeRegionProgress(raw?.regionProgress),
    ugExcludedUids,
    ugPlanner: normalizeUgPlannerState(raw?.ugPlanner, gameData),
    towerBans,
    boxFilter: normalizeBoxFilter(raw?.boxFilter),
    allyShinyBonus,
    allyShinyBonusByRegion,
    ignoreLegality,
    simRuns,
    autoTeamLv100,
    autoTeamAllowLevelUp,
    autoTeamAllowRankUp,
    autoTeamAllowUnequipMega,
    autoTeamSearchMode,
    // 2027-01-01：进入页面（带 #s= 链接/刷新）是否自动开始计算。默认 false = 手动（点运行按钮才算）
    autoRunOnLoad: raw?.autoRunOnLoad === true,
    pasteText: typeof raw?.pasteText === "string" ? raw.pasteText : "",
  };
}

export function loadCustomSimState(gameData = null) {
  try {
    if (typeof localStorage === "undefined") return normalizeCustomState({}, gameData);
    const rawStr = localStorage.getItem(CUSTOM_STORAGE_KEY);
    if (!rawStr) return normalizeCustomState({}, gameData);
    return normalizeCustomState(JSON.parse(rawStr), gameData);
  } catch {
    return normalizeCustomState({}, gameData);
  }
}

let pendingSaveTimer = null;
let pendingSaveState = null;

function writeCustomSimStateNow(customState) {
  try {
    if (typeof localStorage === "undefined" || !customState) return;
    localStorage.setItem(
      CUSTOM_STORAGE_KEY,
      JSON.stringify({
        roster: customState.roster || [],
        importedBox: customState.importedBox || [],
        importedLoans: normalizeImportedLoans(customState.importedLoans),
        useFriendLoans: customState.useFriendLoans !== false,
        ownedMegaStones: customState.ownedMegaStones || null,
        ownedPlates: customState.ownedPlates || null,
        regionProgress: customState.regionProgress || null,
        ugExcludedUids: Array.isArray(customState.ugExcludedUids) ? customState.ugExcludedUids : [],
        ugPlanner: normalizeUgPlannerState(customState.ugPlanner),
        towerBans: normalizeTowerBansMap(customState.towerBans),
        boxFilter: normalizeBoxFilter(customState.boxFilter),
        allyShinyBonus: customState.allyShinyBonus ?? 0.2,
        allyShinyBonusByRegion: normalizeShinyBonusByRegion(
          customState.allyShinyBonusByRegion,
          customState.allyShinyBonus ?? 0.2
        ),
        ignoreLegality: Boolean(customState.ignoreLegality),
        simRuns: customState.simRuns ?? 200,
        autoTeamLv100: Boolean(customState.autoTeamLv100 || customState.autoTeamAllowLevelUp),
        autoTeamAllowLevelUp: Boolean(customState.autoTeamLv100 || customState.autoTeamAllowLevelUp),
        autoTeamAllowRankUp: Boolean(customState.autoTeamAllowRankUp),
        autoTeamAllowUnequipMega: Boolean(customState.autoTeamAllowUnequipMega),
        autoTeamSearchMode: customState.autoTeamSearchMode === "deep" ? "deep" : "standard",
        autoRunOnLoad: Boolean(customState.autoRunOnLoad),
        explicitEmpty:
          (customState.roster?.length || 0) === 0 && (customState.importedBox?.length || 0) === 0,
      })
    );
  } catch {
    // 忽略隐私模式或配额异常
  }
}

export function saveCustomSimState(customState) {
  if (!customState) return;
  pendingSaveState = customState;
  if (typeof setTimeout !== "function") {
    writeCustomSimStateNow(customState);
    pendingSaveState = null;
    return;
  }
  if (pendingSaveTimer) clearTimeout(pendingSaveTimer);
  pendingSaveTimer = setTimeout(() => {
    pendingSaveTimer = null;
    if (pendingSaveState) {
      writeCustomSimStateNow(pendingSaveState);
      pendingSaveState = null;
    }
  }, 250);
}

export function flushSaveCustomSimState(customState = null) {
  if (pendingSaveTimer) {
    clearTimeout(pendingSaveTimer);
    pendingSaveTimer = null;
  }
  const target = customState || pendingSaveState;
  pendingSaveState = null;
  if (target) writeCustomSimStateNow(target);
}
