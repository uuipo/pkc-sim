/**
 * 玩法配置默认值、参数白名单归一化与各模式战斗数据构建模块。
 */

import {
  currentBlocBossId,
  currentBlocTaste,
  currentPhase,
  currentTowerWeekKey,
  parisDateKey,
  resolveTowerWeekThemes,
} from "./time_env.js?v=017d4c3c17";

export function resolveEffectiveIsNight(cfg, legacyBool = false, tsMs = Date.now()) {
  const nm = cfg?.nightMode;
  if (nm === "night") return true;
  if (nm === "day") return false;
  if (legacyBool === true) return true;
  return currentPhase(tsMs) === "night";
}
import { hydrateReachabilityIndex } from "./reachability.js?v=017d4c3c17";
import {
  areMonsTeamApart,
  clampInt,
  COSMETIC_BASE_OF,
  fnv1a32,
  formatDexBadgeCode,
  makeParkMiller,
  parseFiniteInt,
  sortByDexOrder,
} from "./utils.js?v=017d4c3c17";

export const TOP_TABS = [
  { key: "progression", label: "地区开荒演进" },
  { key: "stage", label: "玩法配队与模拟" },
];

export const CUSTOM_BOX_MODE_KEY = "box_manager";

export const STAGE_SUB_MODES = [
  { key: "story", label: "主线章节" },
  { key: "league_elite", label: "精英联盟 I–V" },
  { key: "legend_capture", label: "传说/游走捕获" },
  { key: "legend_elite", label: "传说精英战 I–V" },
  { key: "raid", label: "异色团体战" },
  { key: "mega_raid", label: "超级团体战" },
  { key: "candy", label: "糖果工厂" },
  { key: "tower", label: "对战塔" },
  { key: "underground", label: "地下通道" },
  { key: "realtime_boss", label: "宝可方块 & 世界首领" },
];

export const CUSTOM_SUB_MODES = STAGE_SUB_MODES;

export const CUSTOM_NAV_TABS = [
  { key: CUSTOM_BOX_MODE_KEY, label: "BOX 管理" },
  ...STAGE_SUB_MODES,
];

export const BOX_ONLY_STAGE_MODES = new Set(["story", "tower"]);

export function modeSupportsPublicTiers(modeKey) {
  return Boolean(modeKey && modeKey !== "progression" && !BOX_ONLY_STAGE_MODES.has(modeKey));
}

export const RECOMMEND_SUB_MODES = STAGE_SUB_MODES.filter((m) => modeSupportsPublicTiers(m.key));

export const MODE_TABS = [
  { key: "progression", label: "地区开荒演进" },
  ...STAGE_SUB_MODES,
];

export const ALL_TYPES = [
  "normal", "grass", "fire", "water", "electric", "bug",
  "flying", "rock", "poison", "ground", "ice", "fighting",
  "psychic", "ghost", "dragon", "dark", "steel", "fairy",
];

export const CANDY_SAFE_MAX_FLOOR = 300;

export const CANDY_TARGET_OPTIONS = [
  { value: 50, label: "F50 稳通", shortLabel: "目标 F50 稳通" },
  { value: 100, label: "F100 进阶", shortLabel: "目标 F100 进阶" },
  { value: 150, label: "F150+ 极限冲层", shortLabel: "目标 F150+ 冲层" },
];

const VALID_CANDY_TARGETS = new Set([50, 100, 150]);

export const CANDY_PROGRESS_OPTIONS = [
  { value: "mixed", label: "未选择（默认多子混合均值）", shortLabel: "多进度混合", maxDex: 0 },
  { value: "hoenn", label: "丰缘联盟通关（敌方池 #001–#386）", shortLabel: "丰缘 #386", maxDex: 386 },
  { value: "sinnoh", label: "神奥联盟通关（敌方池 #001–#493）", shortLabel: "神奥 #493", maxDex: 493 },
  { value: "unova", label: "合众联盟通关（敌方池 #001–#649）", shortLabel: "合众 #649", maxDex: 649 },
  { value: "kalos", label: "卡洛斯联盟通关（敌方池 #001–#721）", shortLabel: "卡洛斯 #721", maxDex: 721 },
];

const CANDY_PROGRESS_BY_VALUE = new Map(CANDY_PROGRESS_OPTIONS.map((o) => [o.value, o]));
const CANDY_PROGRESS_DEX_TO_VALUE = new Map([
  [386, "hoenn"],
  [493, "sinnoh"],
  [649, "unova"],
]);

export const TYPE_LABELS_ZH = {
  normal: "一般", grass: "草", fire: "火", water: "水", electric: "电", bug: "虫",
  flying: "飞行", rock: "岩石", poison: "毒", ground: "地面", ice: "冰", fighting: "格斗",
  psychic: "超能力", ghost: "幽灵", dragon: "龙", dark: "恶", steel: "钢", fairy: "妖精",
};

export const REGION_LABELS_ZH = {
  kanto: "关都",
  johto: "城都",
  hoenn: "丰缘",
  sinnoh: "神奥",
  unova: "合众",
  kalos: "卡洛斯",
};

export const TASTE_LABELS_ZH = {
  atk: "辣味 (+物攻)",
  def: "酸味 (+物防)",
  spa: "涩味 (+特攻)",
  spd: "苦味 (+特防)",
  spe: "甜味 (+速度)",
  all: "周末多彩日 (5彩虹上限)",
};

const DEFAULT_BLOC_BOSS_IDS = [
  143, 217, 463, 631, 317, 89, 518, 321, 71, 450, 306, 604, 473, 297, 214, 279,
];

export function stripLegendZoneTag(desc) {
  return String(desc ?? "").replace(/\s*\[常规(?:神兽|传说)区\]/g, "");
}

export function getBlocBossIds(gameData) {
  const raw =
    gameData?.config?.BLOC_BOSS?.BOSSES ||
    gameData?.side_modes?.bloc_boss_ids ||
    DEFAULT_BLOC_BOSS_IDS;
  const ids = raw.map(Number).filter((n) => Number.isFinite(n) && n > 0);
  return sortByDexOrder(ids, (id) => id, gameData);
}

function pmShuffle(arr, rng) {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

export function buildStageSearchParams(battlesOrCount) {
  const battles = Array.isArray(battlesOrCount) ? battlesOrCount : null;
  const bCount = Math.max(1, battles ? battles.length : Number(battlesOrCount) || 1);
  const totalEnemies = battles
    ? battles.reduce((sum, b) => sum + (Array.isArray(b?.enemies) ? b.enemies.length : 1), 0)
    : bCount;
  if (bCount >= 24 || totalEnemies >= 60) {
    return { shortlist_size: 22, eval_runs: 18, final_runs: 84, swap_rounds: 1 };
  }
  if (bCount >= 12 || totalEnemies >= 32) {
    return { shortlist_size: 28, eval_runs: 22, final_runs: 96, swap_rounds: 1 };
  }
  if (bCount >= 5 || totalEnemies >= 16) {
    return { shortlist_size: 34, eval_runs: 30, final_runs: 120, swap_rounds: 1 };
  }
  return { shortlist_size: 38, eval_runs: 48, final_runs: 150, swap_rounds: 2 };
}

export function buildCustomBoxSearchParams(battlesOrCount, searchMode = "standard") {
  const deep = searchMode === "deep";
  const battles = Array.isArray(battlesOrCount) ? battlesOrCount : null;
  const bCount = Math.max(1, battles ? battles.length : Number(battlesOrCount) || 1);
  const totalEnemies = battles
    ? battles.reduce((sum, b) => sum + (Array.isArray(b?.enemies) ? b.enemies.length : 1), 0)
    : bCount;
  if (bCount >= 24 || totalEnemies >= 60) {
    return deep
      ? {
          shortlist_size: 44,
          eval_runs: 32,
          final_runs: 120,
          swap_rounds: 2,
          two_swap: true,
          two_swap_rounds: 2,
          beam_width: 4,
          prescore_ban_aware: true,
        }
      : {
          shortlist_size: 28,
          eval_runs: 20,
          final_runs: 84,
          swap_rounds: 1,
          two_swap: true,
          two_swap_rounds: 1,
          beam_width: 2,
          prescore_ban_aware: true,
        };
  }
  if (bCount >= 12 || totalEnemies >= 32) {
    return deep
      ? {
          shortlist_size: 52,
          eval_runs: 42,
          final_runs: 140,
          swap_rounds: 2,
          two_swap: true,
          two_swap_rounds: 2,
          beam_width: 4,
          prescore_ban_aware: true,
        }
      : {
          shortlist_size: 36,
          eval_runs: 26,
          final_runs: 96,
          swap_rounds: 2,
          two_swap: true,
          two_swap_rounds: 1,
          beam_width: 3,
          prescore_ban_aware: true,
        };
  }
  if (bCount >= 5 || totalEnemies >= 16) {
    return deep
      ? {
          shortlist_size: 52,
          eval_runs: 56,
          final_runs: 180,
          swap_rounds: 3,
          two_swap: true,
          two_swap_rounds: 2,
          beam_width: 5,
          prescore_ban_aware: true,
        }
      : {
          shortlist_size: 40,
          eval_runs: 34,
          final_runs: 120,
          swap_rounds: 2,
          two_swap: true,
          two_swap_rounds: 1,
          beam_width: 3,
          prescore_ban_aware: true,
        };
  }
  return deep
    ? {
        shortlist_size: 60,
        eval_runs: 80,
        final_runs: 240,
        swap_rounds: 3,
        two_swap: true,
        two_swap_rounds: 2,
        beam_width: 5,
        prescore_ban_aware: true,
      }
    : {
        shortlist_size: 44,
        eval_runs: 44,
        final_runs: 150,
        swap_rounds: 2,
        two_swap: true,
        two_swap_rounds: 1,
        beam_width: 3,
        prescore_ban_aware: true,
      };
}

function findLegendFightByKey(fights, rawKey) {
  if (!Array.isArray(fights) || !fights.length) return null;
  const s = String(rawKey ?? "").trim();
  if (!s) return null;
  const exact = fights.find((f) => `${f.zone_id}:${f.foe_id}` === s);
  if (exact) return exact;
  const tail = s.includes(":") ? s.slice(s.lastIndexOf(":") + 1) : s;
  const foeId = parseFiniteInt(tail);
  if (foeId !== null && foeId > 0) {
    return fights.find((f) => Number(f.foe_id) === foeId) || null;
  }
  return null;
}

function findMegaChapterFightByKey(fights, rawKey) {
  if (!Array.isArray(fights) || !fights.length) return null;
  const s = String(rawKey ?? "").trim();
  if (!s) return null;
  const exact = fights.find((f) => `${f.key}:${f.mega_id}` === s || f.key === s);
  if (exact) return exact;
  const tail = s.includes(":") ? s.slice(s.lastIndexOf(":") + 1) : s;
  const megaId = parseFiniteInt(tail);
  if (megaId !== null && megaId > 0) {
    return fights.find((f) => Number(f.mega_id) === megaId) || null;
  }
  return null;
}

export function isLegendChromaCapable(gameData, lf) {
  if (!lf) return false;
  if (lf.has_chroma || Number(lf.chroma_stage) > 0) return true;
  const z = gameData?.legendZonesById?.get(Number(lf.zone_id));
  return Boolean(z?.has_chroma);
}

export function getDefaultModeConfig(gameData = null) {
  const ugFloors = Number(gameData?.config?.UNDERGROUND?.FLOORS) || 1000;
  const maxDex = Number(gameData?.maxImplementedDex) || 721;
  return {
    progRegion: "kanto",
    progStarterId: 1,
    progStyle: "f2p",
    progSearchDepth: "standard",
    progIncludePostLeague: true,
    chapterIdx: 48,
    storyKind: "single",
    gauntletKind: "pre_gym",
    storyRegion: "sinnoh",
    levelOverride: null,
    eliteLeagueRegion: "sinnoh",
    eliteLeagueTier: 1,
    legendKey: "150:150",
    legendEliteKey: "487:487",
    legendEliteTier: 1,
    raidSubMode: "shiny",
    raidType: "water",
    raidBossId: 0,
    raidNight: false,
    nightMode: "current",
    raidBotDexMax: maxDex,
    megaSubMode: "mega_zone",
    megaZoneKey: "71501:71501",
    megaZoneTier: 1,
    megaChapterKey: "slowbronite:70801",
    candyType: "dragon",
    candyProgress: "mixed",
    candyDayMode: "current",
    candyTarget: 100,
    candyMaxDex: maxDex,
    towerSubMode: "climb",
    towerWeekMode: "current",
    towerMaxFloor: 500,
    towerMaxDex: maxDex,
    underground: undefined,
    ugSubMode: "single",
    ugTheme: "galleries",
    ugStartFloor: 1,
    ugMaxFloor: ugFloors,
    ugMaxDex: maxDex,
    ugNight: false,
    ugArceusOut: true,
    rtSubMode: "bloc",
    blocBossId: 143,
    blocTaste: currentBlocTaste(Date.now(), DEFAULT_BLOC_BOSS_IDS.length),
  };
}

const raidBossesCache = new WeakMap();

export function getRaidBossesForType(gameData, typeKey) {
  if (!gameData?.pokemon) return [];
  let gdMap = raidBossesCache.get(gameData);
  if (!gdMap) {
    gdMap = new Map();
    raidBossesCache.set(gameData, gdMap);
  }
  const cacheKey = `shiny:${typeKey}`;
  if (gdMap.has(cacheKey)) return gdMap.get(cacheKey);

  const raidCfg = gameData.config?.RAID || {};
  const noBoss = new Set(raidCfg.NO_BOSS || []);
  const noSpecial = new Set(raidCfg.NO_SPECIAL || []);
  const rareOut = new Set((raidCfg.RARE_OUT || []).flatMap((x) => x.ids || []));

  const list = [];
  const maxDex = gameData.maxImplementedDex || 721;
  for (const sp of gameData.pokemon) {
    if (sp.id < 1 || sp.id > maxDex) continue;
    if (sp.legendary || sp.mythical || sp.unique) continue;
    if ((sp.captureRate ?? 255) <= 45) continue;
    if (noBoss.has(sp.id) || noSpecial.has(sp.id) || rareOut.has(sp.id)) continue;
    if (sp.types.includes(typeKey)) {
      list.push(sp);
    }
  }
  const sortedList = sortByDexOrder(list, (sp) => sp, gameData);
  gdMap.set(cacheKey, sortedList);
  return sortedList;
}

export function sanitizeModeConfig(rawCfg, gameData = null, reachIndex = null) {
  hydrateReachabilityIndex(reachIndex);
  const def = getDefaultModeConfig(gameData);
  delete def.underground;
  if (!rawCfg || typeof rawCfg !== "object" || Array.isArray(rawCfg)) {
    return def;
  }

  const regList =
    reachIndex?.region_order ||
    Object.keys(reachIndex?.regions || REGION_LABELS_ZH);
  const validRegions = new Set(regList.length ? regList : Object.keys(REGION_LABELS_ZH));
  const validTypes = new Set(ALL_TYPES);
  const validTastes = new Set(Object.keys(TASTE_LABELS_ZH));
  const maxImplDex = Number(gameData?.maxImplementedDex) || 721;
  const chCount = Array.isArray(reachIndex?.chapters) ? reachIndex.chapters.length : 102;
  const ugCeil = Number(gameData?.config?.UNDERGROUND?.FLOORS) || 1000;

  const progRegion = validRegions.has(rawCfg.progRegion) ? rawCfg.progRegion : def.progRegion;
  const regStarters = (
    reachIndex?.regions?.[progRegion]?.starters?.length
      ? reachIndex.regions[progRegion].starters
      : gameData?.config?.FETE15?.STARTERS?.[progRegion] || []
  ).map(Number);
  const rawProgStarter = parseFiniteInt(rawCfg.progStarterId);
  let progStarterId = regStarters[0] ?? def.progStarterId;
  if (rawProgStarter === 0) {
    progStarterId = 0;
  } else if (rawProgStarter !== null && regStarters.length > 0) {
    const head = gameData?.familyHead ? gameData.familyHead(rawProgStarter) : rawProgStarter;
    if (regStarters.includes(head)) {
      progStarterId = head;
    }
  }

  const progStyle =
    rawCfg.progStyle === "f2p" || rawCfg.progStyle === "full" ? rawCfg.progStyle : def.progStyle;
  const progSearchDepth = rawCfg.progSearchDepth === "deep" ? "deep" : def.progSearchDepth;
  const progIncludePostLeague =
    rawCfg.progIncludePostLeague !== undefined
      ? Boolean(rawCfg.progIncludePostLeague)
      : def.progIncludePostLeague;

  const rawChIdx = parseFiniteInt(rawCfg.chapterIdx);
  const chapterIdx =
    rawChIdx !== null && rawChIdx >= 0 && rawChIdx < chCount ? rawChIdx : def.chapterIdx;

  const validGauntletKinds = new Set([
    "pre_gym",
    "joint",
    "road",
    "league_unhealed",
    "league_healed",
  ]);
  const validStoryKinds = new Set(["single", ...validGauntletKinds]);
  const gauntletKind = validGauntletKinds.has(rawCfg.gauntletKind)
    ? rawCfg.gauntletKind
    : validGauntletKinds.has(rawCfg.storyKind)
      ? rawCfg.storyKind
      : def.gauntletKind;
  const storyKind = validStoryKinds.has(rawCfg.storyKind)
    ? rawCfg.storyKind
    : def.storyKind;
  const storyRegion = validRegions.has(rawCfg.storyRegion) ? rawCfg.storyRegion : def.storyRegion;

  let levelOverride = null;
  if (rawCfg.levelOverride !== null && rawCfg.levelOverride !== undefined && rawCfg.levelOverride !== "") {
    const lv = parseFiniteInt(rawCfg.levelOverride);
    if (lv !== null && lv >= 1 && lv <= 100) {
      levelOverride = lv;
    }
  }

  const eliteLeagueRegion = validRegions.has(rawCfg.eliteLeagueRegion)
    ? rawCfg.eliteLeagueRegion
    : def.eliteLeagueRegion;
  const rawElt = parseFiniteInt(rawCfg.eliteLeagueTier);
  const eliteLeagueTier =
    rawElt !== null && rawElt >= 1 && rawElt <= 5 ? rawElt : def.eliteLeagueTier;

  const legendFights = Array.isArray(reachIndex?.legend_fights) ? reachIndex.legend_fights : [];
  const matchedLegend = findLegendFightByKey(legendFights, rawCfg.legendKey);
  const validLegendKeys = new Set(legendFights.map((f) => `${f.zone_id}:${f.foe_id}`));
  const legendKey =
    validLegendKeys.size === 0
      ? typeof rawCfg.legendKey === "string" && rawCfg.legendKey
        ? rawCfg.legendKey
        : def.legendKey
      : matchedLegend
        ? `${matchedLegend.zone_id}:${matchedLegend.foe_id}`
        : validLegendKeys.has(def.legendKey)
          ? def.legendKey
          : [...validLegendKeys][0];

  const eliteFights = legendFights.filter((f) => f.elite_template != null);
  const matchedElite = findLegendFightByKey(eliteFights, rawCfg.legendEliteKey);
  const validEliteKeys = new Set(eliteFights.map((f) => `${f.zone_id}:${f.foe_id}`));
  const legendEliteKey =
    validEliteKeys.size === 0
      ? typeof rawCfg.legendEliteKey === "string" && rawCfg.legendEliteKey
        ? rawCfg.legendEliteKey
        : def.legendEliteKey
      : matchedElite
        ? `${matchedElite.zone_id}:${matchedElite.foe_id}`
        : validEliteKeys.has(def.legendEliteKey)
          ? def.legendEliteKey
          : [...validEliteKeys][0];

  const resolvedEliteTarget =
    matchedElite || eliteFights.find((f) => `${f.zone_id}:${f.foe_id}` === legendEliteKey);
  const maxEliteTier = resolvedEliteTarget && isLegendChromaCapable(gameData, resolvedEliteTarget) ? 6 : 5;
  const rawLet = parseFiniteInt(rawCfg.legendEliteTier);
  const legendEliteTier =
    rawLet !== null ? Math.min(maxEliteTier, Math.max(1, rawLet)) : def.legendEliteTier;

  const raidSubMode = "shiny";
  const legacyMegaSub =
    rawCfg.raidSubMode === "mega_zone" || rawCfg.raidSubMode === "mega_chapter"
      ? rawCfg.raidSubMode
      : null;
  const megaSubMode =
    rawCfg.megaSubMode === "mega_chapter" || rawCfg.megaSubMode === "mega_zone"
      ? rawCfg.megaSubMode
      : legacyMegaSub || def.megaSubMode;
  const raidType = validTypes.has(rawCfg.raidType) ? rawCfg.raidType : def.raidType;
  const rawRaidBoss = parseFiniteInt(rawCfg.raidBossId);
  let raidBossId = 0;
  if (rawRaidBoss !== null && rawRaidBoss > 0) {
    if (!gameData?.pokemon) {
      raidBossId = rawRaidBoss;
    } else {
      const validBosses = getRaidBossesForType(gameData, raidType);
      if (validBosses.some((b) => b.id === rawRaidBoss)) {
        raidBossId = rawRaidBoss;
      }
    }
  }
  const nightMode =
    rawCfg.nightMode === "day" || rawCfg.nightMode === "night" || rawCfg.nightMode === "current"
      ? rawCfg.nightMode
      : def.nightMode;
  const raidNight =
    rawCfg.nightMode === "day"
      ? false
      : rawCfg.raidNight !== undefined
        ? Boolean(rawCfg.raidNight)
        : def.raidNight;
  const raidBotDexMax = clampInt(rawCfg.raidBotDexMax, 151, maxImplDex, def.raidBotDexMax);

  const megaZones = Array.isArray(reachIndex?.mega_zone_fights) ? reachIndex.mega_zone_fights : [];
  const matchedMegaZone = findLegendFightByKey(megaZones, rawCfg.megaZoneKey);
  const defMegaZone = findLegendFightByKey(megaZones, def.megaZoneKey);
  const megaZoneKey = !megaZones.length
    ? typeof rawCfg.megaZoneKey === "string" && rawCfg.megaZoneKey
      ? rawCfg.megaZoneKey
      : def.megaZoneKey
    : matchedMegaZone
      ? `${matchedMegaZone.zone_id}:${matchedMegaZone.foe_id}`
      : defMegaZone
        ? `${defMegaZone.zone_id}:${defMegaZone.foe_id}`
        : `${megaZones[0].zone_id}:${megaZones[0].foe_id}`;
  const resolvedMegaZone =
    matchedMegaZone || megaZones.find((f) => `${f.zone_id}:${f.foe_id}` === megaZoneKey) || megaZones[0];
  const maxMegaTier = resolvedMegaZone && isLegendChromaCapable(gameData, resolvedMegaZone) ? 6 : 5;
  const rawMzt = parseFiniteInt(rawCfg.megaZoneTier);
  const megaZoneTier =
    rawMzt === 7
      ? 7
      : rawMzt !== null
        ? Math.min(maxMegaTier, Math.max(1, rawMzt))
        : Math.min(maxMegaTier, def.megaZoneTier);

  const megaChapters = Array.isArray(reachIndex?.mega_chapter_fights) ? reachIndex.mega_chapter_fights : [];
  const matchedMegaChapter = findMegaChapterFightByKey(megaChapters, rawCfg.megaChapterKey);
  const defMegaChapter = findMegaChapterFightByKey(megaChapters, def.megaChapterKey);
  const megaChapterKey = !megaChapters.length
    ? typeof rawCfg.megaChapterKey === "string" && rawCfg.megaChapterKey
      ? rawCfg.megaChapterKey
      : def.megaChapterKey
    : matchedMegaChapter
      ? `${matchedMegaChapter.key}:${matchedMegaChapter.mega_id}`
      : defMegaChapter
        ? `${defMegaChapter.key}:${defMegaChapter.mega_id}`
        : `${megaChapters[0].key}:${megaChapters[0].mega_id}`;

  const candyType = validTypes.has(rawCfg.candyType) ? rawCfg.candyType : def.candyType;
  let candyProgress = def.candyProgress;
  if (CANDY_PROGRESS_BY_VALUE.has(rawCfg.candyProgress)) {
    candyProgress = rawCfg.candyProgress;
  } else if (rawCfg.candyProgress === undefined) {
    const rawCd = parseFiniteInt(rawCfg.candyMaxDex);
    if (rawCd !== null && CANDY_PROGRESS_DEX_TO_VALUE.has(rawCd)) {
      candyProgress = CANDY_PROGRESS_DEX_TO_VALUE.get(rawCd);
    }
  }
  const candyDayMode =
    rawCfg.candyDayMode === "current"
      ? "current"
      : rawCfg.candyDayMode === "random"
        ? "random"
        : def.candyDayMode;
  const rawCandyTarget = parseFiniteInt(rawCfg.candyTarget);
  let candyTarget = def.candyTarget;
  if (rawCandyTarget !== null && VALID_CANDY_TARGETS.has(rawCandyTarget)) {
    candyTarget = rawCandyTarget;
  } else if (rawCfg.candyTarget === undefined && rawCfg.candyMaxFloor !== undefined) {
    const legacyFl = clampInt(rawCfg.candyMaxFloor, 20, 500, 500);
    candyTarget = legacyFl <= 65 ? 50 : legacyFl <= 125 ? 100 : legacyFl < 500 ? 150 : 100;
  }
  const candyProgObj = CANDY_PROGRESS_BY_VALUE.get(candyProgress);
  const candyMaxDex =
    candyProgObj && candyProgObj.maxDex > 0
      ? Math.min(maxImplDex, candyProgObj.maxDex)
      : maxImplDex;

  const towerSubMode = "climb";
  const towerWeekMode = rawCfg.towerWeekMode === "random" ? "random" : "current";
  const towerMaxFloor = clampInt(rawCfg.towerMaxFloor, 50, 500, def.towerMaxFloor);
  const towerMaxDex = clampInt(rawCfg.towerMaxDex, 151, maxImplDex, def.towerMaxDex);

  const ugThemes = (gameData?.side_modes?.underground_themes || []).map((u) => u.key);
  const validUgThemes = new Set(
    ugThemes.length ? ugThemes : ["galleries", "crystal", "volcanic", "meadow", "glacier", "swamp"]
  );
  const ugSubMode = rawCfg.ugSubMode === "planner" ? "planner" : "single";
  const ugTheme = validUgThemes.has(rawCfg.ugTheme)
    ? rawCfg.ugTheme
    : validUgThemes.has(def.ugTheme)
      ? def.ugTheme
      : [...validUgThemes][0];
  const ugStartFloor = clampInt(rawCfg.ugStartFloor, 1, ugCeil, def.ugStartFloor);
  const ugMaxFloor = Math.max(
    ugStartFloor,
    clampInt(rawCfg.ugMaxFloor, 50, ugCeil, def.ugMaxFloor)
  );
  const ugMaxDex = clampInt(rawCfg.ugMaxDex, 151, maxImplDex, def.ugMaxDex);
  const ugNight =
    rawCfg.nightMode === "day"
      ? false
      : rawCfg.ugNight !== undefined
        ? Boolean(rawCfg.ugNight)
        : def.ugNight;
  const ugArceusOut =
    rawCfg.ugArceusOut !== undefined ? Boolean(rawCfg.ugArceusOut) : def.ugArceusOut;

  const rtSubMode = rawCfg.rtSubMode === "world_boss" ? "world_boss" : "bloc";
  const blocIds = getBlocBossIds(gameData);
  const validBlocSet = new Set(blocIds);
  const rawBlocId = parseFiniteInt(rawCfg.blocBossId);
  const blocBossId =
    rawBlocId !== null && validBlocSet.has(rawBlocId)
      ? rawBlocId
      : validBlocSet.has(def.blocBossId)
        ? def.blocBossId
        : blocIds[0];
  const blocTaste = validTastes.has(rawCfg.blocTaste) ? rawCfg.blocTaste : def.blocTaste;

  return {
    progRegion,
    progStarterId,
    progStyle,
    progSearchDepth,
    progIncludePostLeague,
    chapterIdx,
    storyKind,
    gauntletKind,
    storyRegion,
    levelOverride,
    eliteLeagueRegion,
    eliteLeagueTier,
    legendKey,
    legendEliteKey,
    legendEliteTier,
    raidSubMode,
    raidType,
    raidBossId,
    raidNight,
    nightMode,
    raidBotDexMax,
    megaSubMode,
    megaZoneKey,
    megaZoneTier,
    megaChapterKey,
    candyType,
    candyProgress,
    candyDayMode,
    candyTarget,
    candyMaxDex,
    towerSubMode,
    towerWeekMode,
    towerMaxFloor,
    towerMaxDex,
    ugSubMode,
    ugTheme,
    ugStartFloor,
    ugMaxFloor,
    ugMaxDex,
    ugNight,
    ugArceusOut,
    rtSubMode,
    blocBossId,
    blocTaste,
  };
}

export function makeRaidBattleSpec(gameData, bossSp, typeKey, _isNight = false) {
  const raidCfg = gameData.config?.RAID || {};
  const bossCfg = raidCfg.BOSS || { HP: 3.3, POWER: 0.7, BST_REF: 500, HP_EXP: 1.8, POWER_EXP: 1.0, ADJ: {} };
  const bst = Math.max(180, bossSp.bst || 500);
  const adj = Number(bossCfg.ADJ?.[String(bossSp.id)] ?? 1.0);
  const hpPower = bossCfg.HP * Math.pow(bossCfg.BST_REF / bst, bossCfg.HP_EXP) * adj;
  const atkPower = bossCfg.POWER * Math.pow(bossCfg.BST_REF / bst, bossCfg.POWER_EXP) * adj;

  const bossTypes = Array.isArray(bossSp.types) ? bossSp.types : [];
  const placeWeather = bossTypes.map((t) => raidCfg.PLACES?.[t]?.weather).find(Boolean) || null;
  const weatherDamage = {};
  if (placeWeather) {
    const baseDmg = gameData.config?.WEATHER?.TYPES?.[placeWeather]?.damage || {};
    Object.assign(weatherDamage, baseDmg);
    const wBoost = Number(raidCfg.WEATHER_BOOST) || 1.2;
    for (const bt of bossTypes) {
      weatherDamage[bt] = Number(((weatherDamage[bt] ?? 1) * wBoost).toFixed(4));
    }
  }

  return {
    id: `raid_${typeKey}_${bossSp.id}`,
    kind: "static",
    enemies: [{ id: bossSp.id, level: 100, shiny: true }],
    is_boss: true,
    in_zone: false,
    slots: 6,
    hp_power: Number(hpPower.toFixed(4)),
    power: Number(atkPower.toFixed(4)),
    weather: placeWeather,
    weather_damage: Object.keys(weatherDamage).length ? weatherDamage : undefined,
    is_night: false,
    level_cap: 100,
    heal_before: true,
  };
}

function isFinalNonLegend(gameData, sp, maxDex = 721, excludeUnique = false) {
  if (!sp || sp.id < 1 || sp.id > maxDex) return false;
  if (sp.legendary || sp.mythical || sp.baby || (excludeUnique && sp.unique)) return false;
  const evos = gameData.evolutions?.forward?.[String(sp.id)] || [];
  return !evos.some((e) => Number(e.to) <= maxDex);
}

export function buildUndergroundBenchmarkBattles(gameData, themeTypes, targetFloor = 100, isNight = false) {
  const ug = gameData.config?.UNDERGROUND || {};
  const lv0 = Number(ug.LV0) || 30;
  const step = Number(ug.STEP) || 0.7;
  const over = Number(ug.OVER) || 0.007;
  const deepFrom = Number(ug.DEEP_FROM) || 200;
  const deepOver = Number(ug.DEEP_OVER) || 0.002;
  const guardMult = Number(ug.GUARD_MULT) || 2.0;
  const rankMax = Number(ug.RANK_MAX ?? gameData.config?.RANK_MAX) || 5;
  const foeRanks = ug.FOE_RANKS;

  const guards = gameData.pokemon
    .filter((sp) => isFinalNonLegend(gameData, sp, 493, true) && sp.id >= 387 && sp.types.some((t) => themeTypes.includes(t)))
    .sort((a, b) => b.bst - a.bst)
    .slice(0, 10);
  const flv = Math.min(100, Math.round(lv0 + step * (targetFloor - 1)));
  const capFl = Math.ceil((100 - lv0) / step) + 1;
  let wildSm = 1.0;
  let guardRank = 0;
  if (foeRanks) {
    const fullAt = Number(foeRanks.FROM) + rankMax * Number(foeRanks.EVERY);
    wildSm = 1 + Math.max(0, targetFloor - fullAt) * (Number(foeRanks.AFTER) || 0);
    if (targetFloor >= Number(foeRanks.FROM)) {
      const t = (targetFloor - Number(foeRanks.FROM)) / Number(foeRanks.EVERY);
      guardRank = t >= rankMax ? rankMax : Math.min(rankMax, Math.floor(t) + 1);
    }
  } else {
    wildSm =
      1 +
      over * Math.max(0, Math.min(targetFloor, deepFrom) - capFl) +
      deepOver * Math.max(0, targetFloor - deepFrom);
  }
  const sm = guardMult * wildSm;
  const used = guards.length ? guards.slice(0, 5) : gameData.pokemon.slice(0, 3);
  return used.map((sp, idx) => ({
    id: `ug_guard_${sp.id}_F${targetFloor}`,
    kind: "trainer",
    is_night: false,
    level_cap: 100,
    heal_before: true,
    weight: idx === 0 ? 1.2 : 1.0,
    enemies: [{ id: sp.id, level: flv, rank: guardRank, stat_mult: Number(sm.toFixed(4)) }],
  }));
}

export function resolveModeSupportsSpeedFarm(mode) {
  return (
    mode === "story" ||
    mode === "story_single" ||
    mode === "story_gauntlet" ||
    mode === "league_elite" ||
    mode === "legend_capture" ||
    mode === "legend_elite" ||
    mode === "mega_raid" ||
    mode === "raid"
  );
}

export function evaluateSpeedStrategyState({
  supportsSpeedFarm = false,
} = {}) {
  if (!supportsSpeedFarm) {
    return {
      allowed: false,
      reason: "该模式以层数/伤害为目标，不适用胜率速杀策略",
    };
  }
  return {
    allowed: true,
    reason: "在保证高胜率的前提下优先压低通关回合数",
  };
}

export function resolveModeContext(mode, cfg, gameData, reachIndex, starterId = 0) {
  hydrateReachabilityIndex(reachIndex);
  const maxImplDex = gameData.maxImplementedDex || 721;
  const normStarter = Number(starterId) || 0;
  const starterHead =
    normStarter && gameData?.familyHead ? gameData.familyHead(normStarter) : normStarter;

  if (mode === CUSTOM_BOX_MODE_KEY) {
    return {
      mode: CUSTOM_BOX_MODE_KEY,
      isBoxManager: true,
      isStoryChapter: false,
      teamSize: 0,
      levelCap: 100,
      maxDexId: maxImplDex,
      maxLegends: -1,
      hasRankAura: false,
      gauntlet: false,
      supportsSpeedFarm: false,
      speedFarm: false,
      battles: [],
      title: "BOX 管理",
    };
  }

  if (mode === "progression") {
    const reg = cfg.progRegion || "kanto";
    const regObj = reachIndex.regions[reg] || reachIndex.regions.kanto;
    const nextZh = regObj.next_region
      ? (reachIndex.regions[regObj.next_region]?.name_zh || REGION_LABELS_ZH[regObj.next_region] || regObj.next_region)
      : "当前全部主线终章";
    const firstTitle = reachIndex.chapters?.[regObj.first_chapter]?.title || regObj.name_zh || REGION_LABELS_ZH[reg] || reg;
    const unlockTitle = reachIndex.chapters?.[regObj.unlock_chapter]?.title || "";
    const spanTxt = unlockTitle && unlockTitle !== firstTitle ? `${firstTitle} → ${unlockTitle}` : firstTitle;
    return {
      mode: "progression",
      isProgression: true,
      region: reg,
      teamSize: 6,
      levelCap: 100,
      maxDexId: maxImplDex,
      maxLegends: 0,
      hasRankAura: false,
      gauntlet: true,
      supportsSpeedFarm: false,
      speedFarm: false,
      battles: [],
      title: `${regObj.name_zh || REGION_LABELS_ZH[reg] || reg}地区开荒演进（${spanTxt} · 解锁${nextZh}）`,
    };
  }

  if (mode === "story" || mode === "story_single" || mode === "story_gauntlet") {
    const effStoryKind =
      mode === "story_single"
        ? "single"
        : mode === "story_gauntlet"
          ? cfg.gauntletKind || "pre_gym"
          : cfg.storyKind || "single";
    if (effStoryKind === "single") {
      const ch = reachIndex.chapters[cfg.chapterIdx] || reachIndex.chapters[0];
      let battles = ch.single_battles;
      if (starterHead && ch.by_starter_battles) {
        for (const [k, v] of Object.entries(ch.by_starter_battles)) {
          const kHead = gameData?.familyHead ? gameData.familyHead(Number(k)) : Number(k);
          if (kHead === starterHead) {
            battles = v;
            break;
          }
        }
      }
      const levelCap = Number(cfg.levelOverride) || ch.level_cap;
      return {
        mode: "story",
        storyKind: "single",
        isStoryChapter: true,
        chapterIdx: ch.index,
        region: ch.region,
        teamSize: 6,
        levelCap,
        maxDexId: ch.max_dex_id,
        maxLegends: -1,
        hasRankAura: false,
        gauntlet: false,
        supportsSpeedFarm: true,
        speedFarm: false,
        battles: battles.map((b) => ({ ...b, level_cap: levelCap })),
        title: `${ch.title} · ${ch.single_desc}`,
      };
    }

    const gk = effStoryKind;
    const sKey = String(starterHead || 0);
    if (gk === "league_healed" || gk === "league_unhealed") {
      const reg = cfg.storyRegion || "sinnoh";
      const rObj = reachIndex.regions[reg] || reachIndex.regions.sinnoh;
      const regChs = reachIndex.chapters.filter((c) => c.region === reg);
      const leagueChs = regChs.filter((c) => c.league);
      const firstLeagueCh = leagueChs[0] || regChs[regChs.length - 1] || reachIndex.chapters[9];
      const lastLeagueCh = leagueChs[leagueChs.length - 1] || regChs[regChs.length - 1] || reachIndex.chapters[13];
      const levelCap = Number(cfg.levelOverride) || lastLeagueCh.level_cap;
      const rawLeagueBattles =
        gk === "league_healed"
          ? rObj.healed_battles
          : rObj.by_starter_league_unhealed?.[sKey] || rObj.unhealed_battles;
      const battles = Number(cfg.levelOverride)
        ? rawLeagueBattles.map((b) => ({ ...b, level_cap: levelCap }))
        : rawLeagueBattles;
      return {
        mode: "story",
        storyKind: gk,
        isStoryChapter: true,
        chapterIdx: lastLeagueCh.index,
        poolChapterIdx: firstLeagueCh.index,
        region: reg,
        teamSize: 6,
        levelCap,
        levelCapMin: Number(firstLeagueCh.level_cap || levelCap),
        levelCapMax: Number(lastLeagueCh.level_cap || levelCap),
        maxDexId: lastLeagueCh.max_dex_id,
        maxLegends: -1,
        hasRankAura: false,
        gauntlet: true,
        supportsSpeedFarm: true,
        speedFarm: false,
        battles,
        title: gk === "league_healed" ? rObj.healed_desc : rObj.unhealed_desc,
      };
    }

    const ch = reachIndex.chapters[cfg.chapterIdx] || reachIndex.chapters[48];
    const levelCap = Number(cfg.levelOverride) || ch.level_cap;
    let battles;
    let title;
    if (gk === "road" && ch.road_battles?.length) {
      battles = ch.road_battles;
      title = `${ch.title} · 道路最长无回血段 (${battles.length}战)`;
    } else if (gk === "joint") {
      battles = ch.by_starter_joint?.[sKey] || ch.joint_battles || ch.pre_gym_battles;
      title = `${ch.title} · ${ch.joint_desc || `长途+馆前联合 (${battles.length}战)`}`;
    } else {
      battles = ch.by_starter_pre_gym?.[sKey] || ch.pre_gym_battles;
      title = `${ch.title} · ${ch.pre_gym_desc}`;
    }
    const scopedBattles = Number(cfg.levelOverride)
      ? battles.map((b) => ({ ...b, level_cap: levelCap }))
      : battles;
    return {
      mode: "story",
      storyKind: gk,
      isStoryChapter: true,
      chapterIdx: ch.index,
      region: ch.region,
      teamSize: 6,
      levelCap,
      maxDexId: ch.max_dex_id,
      maxLegends: -1,
      hasRankAura: false,
      gauntlet: true,
      supportsSpeedFarm: true,
      speedFarm: false,
      battles: scopedBattles,
      title,
    };
  }

  if (mode === "league_elite") {
    const reg = cfg.eliteLeagueRegion || "sinnoh";
    const tier = Math.max(1, Math.min(5, Number(cfg.eliteLeagueTier) || 1));
    const rObj = reachIndex.regions[reg] || reachIndex.regions.sinnoh;
    const battles = (rObj.elite_rooms || []).map((rm) => ({
      ...rm.battle,
      kind: "league_elite",
      elite: tier,
      level_cap: 100,
    }));
    return {
      mode,
      isStoryChapter: false,
      region: reg,
      teamSize: 6,
      levelCap: 100,
      maxDexId: maxImplDex,
      maxLegends: gameData.config?.ELITE?.LEGENDS ?? 1,
      eliteTier: tier,
      hasRankAura: false,
      gauntlet: true,
      supportsSpeedFarm: true,
      speedFarm: false,
      battles,
      title: `${rObj.name_zh || REGION_LABELS_ZH[reg] || reg} 精英联盟 · 精英 ${["I", "II", "III", "IV", "V"][tier - 1]}（${battles.length}连战 · 限带 1 只传说宝可梦）`,
    };
  }

  if (mode === "legend_capture") {
    const lf =
      findLegendFightByKey(reachIndex.legend_fights, cfg.legendKey) ||
      reachIndex.legend_fights[0];
    const b = { ...lf.battle };
    const hasRankAura = !lf.is_roam && Boolean(b.in_zone);
    return {
      mode,
      isStoryChapter: false,
      region: lf.region,
      teamSize: 6,
      levelCap: b.level_cap || 100,
      maxDexId: maxImplDex,
      maxLegends: -1,
      hasRankAura,
      isArceusCapture: lf.foe_id === 493,
      zoneId: lf.zone_id,
      foeId: lf.foe_id,
      gauntlet: false,
      supportsSpeedFarm: true,
      speedFarm: false,
      battles: [b],
      legendFight: lf,
      title: lf.desc,
    };
  }

  if (mode === "legend_elite") {
    const eliteList = reachIndex.legend_fights.filter((f) => f.elite_template != null);
    const lf =
      findLegendFightByKey(eliteList, cfg.legendEliteKey) ||
      eliteList[0];
    const maxTier = isLegendChromaCapable(gameData, lf) ? 6 : 5;
    const tier = Math.max(1, Math.min(maxTier, Number(cfg.legendEliteTier) || 1));
    const { power: _ignoredPower, hp_power: _ignoredHpPower, ...eliteTpl } = lf.elite_template;
    const b = {
      ...eliteTpl,
      elite: tier,
      level_cap: 100,
    };
    const tierLabel = tier === 6 ? "✦" : ["I", "II", "III", "IV", "V"][tier - 1];
    const cleanDesc = stripLegendZoneTag(lf.desc);
    return {
      mode,
      isStoryChapter: false,
      region: lf.region,
      teamSize: 6,
      levelCap: 100,
      maxDexId: maxImplDex,
      maxLegends: gameData.config?.ELITE?.LEGENDS ?? 1,
      eliteTier: tier,
      hasRankAura: false,
      zoneId: lf.zone_id,
      foeId: lf.foe_id,
      gauntlet: false,
      supportsSpeedFarm: true,
      speedFarm: false,
      battles: [b],
      legendFight: lf,
      title: `${cleanDesc} · 精英 ${tierLabel}（限带 1 只传说宝可梦）`,
    };
  }

  if (mode === "mega_raid" || (mode === "raid" && (cfg.raidSubMode === "mega_zone" || cfg.raidSubMode === "mega_chapter"))) {
    const subMode =
      mode === "mega_raid"
        ? cfg.megaSubMode || "mega_zone"
        : cfg.raidSubMode;
    if (subMode === "mega_chapter") {
      const mChapters = reachIndex.mega_chapter_fights || [];
      const mc = findMegaChapterFightByKey(mChapters, cfg.megaChapterKey) || mChapters[0];
      if (mc) {
        const atTxt = Array.isArray(mc.at_zh) && mc.at_zh.length ? mc.at_zh.join("/") : "";
        const regZh = REGION_LABELS_ZH[mc.region] || mc.region;
        return {
          mode: "mega_raid",
          megaSubMode: subMode,
          isStoryChapter: false,
          region: "kalos",
          teamSize: 6,
          levelCap: 100,
          maxDexId: maxImplDex,
          maxLegends: -1,
          hasRankAura: true,
          gauntlet: false,
          supportsSpeedFarm: true,
          speedFarm: false,
          battles: [{ ...mc.battle, level_cap: 100 }],
          megaChapterFight: mc,
          title: `道路天气超级战 · ${formatDexBadgeCode(mc.mega_id, gameData)} ${mc.mega_name_zh} (${regZh} · ${mc.chapter_zh}${atTxt ? ` · ${atTxt}` : ""})`,
        };
      }
    }
    const mZones = reachIndex.mega_zone_fights || [];
    const mf = findLegendFightByKey(mZones, cfg.megaZoneKey) || mZones[0];
    if (mf) {
      const maxT = isLegendChromaCapable(gameData, mf) ? 6 : 5;
      const rawMTier = Number(cfg.megaZoneTier ?? 1);
      const isMegaCapture = rawMTier === 7;
      const mTier = isMegaCapture ? 1 : Math.max(1, Math.min(maxT, rawMTier));
      const { power: _ignoredPower, hp_power: _ignoredHpPower, ...eliteTpl } =
        mf.elite_template || mf.battle || {};
      const b = { ...eliteTpl, elite: mTier, level_cap: 100 };
      const tierLabel = isMegaCapture
        ? "● 捕获"
        : mTier === 6
          ? "✦"
          : ["I", "II", "III", "IV", "V"][Math.max(0, mTier - 1)];
      const cleanDesc = stripLegendZoneTag(mf.desc);
      return {
        mode: "mega_raid",
        megaSubMode: "mega_zone",
        isStoryChapter: false,
        region: mf.region || "kalos",
        teamSize: 6,
        levelCap: 100,
        maxDexId: maxImplDex,
        maxLegends: gameData.config?.ELITE?.LEGENDS ?? 1,
        hasRankAura: false,
        zoneId: mf.zone_id,
        foeId: mf.foe_id,
        eliteTier: mTier,
        isMegaCapture,
        gauntlet: false,
        supportsSpeedFarm: true,
        speedFarm: false,
        battles: [b],
        legendFight: mf,
        title: isMegaCapture
          ? `周二传说超级团体战 · ${cleanDesc} · 前置捕获（● 1% 捕获 · 限带 1 只传说宝可梦）`
          : `周二传说超级团体战 · ${cleanDesc} · 精英 ${tierLabel}（限带 1 只传说宝可梦）`,
      };
    }
  }

  if (mode === "raid") {
    const rType = cfg.raidType || "water";
    const bosses = getRaidBossesForType(gameData, rType);
    let chosenBoss = bosses.find((b) => b.id === Number(cfg.raidBossId));
    if (!chosenBoss) {
      const sorted = [...bosses].sort((a, b) => b.bst - a.bst);
      chosenBoss = sorted[Math.floor(sorted.length * 0.35)] || sorted[0] || gameData.pokemon[0];
    }
    const isNight = false;
    const battle = makeRaidBattleSpec(gameData, chosenBoss, rType, isNight);
    const raidMaxLegends = gameData.config?.RAID?.LEGENDS ?? 1;
    return {
      mode,
      isStoryChapter: false,
      region: "unova",
      teamSize: 2,
      levelCap: 100,
      maxDexId: maxImplDex,
      maxLegends: raidMaxLegends,
      hasRankAura: false,
      gauntlet: false,
      supportsSpeedFarm: true,
      speedFarm: false,
      isNight,
      battles: [battle],
      raidBoss: chosenBoss,
      raidBossPool: bosses,
      title: `异色团体战 [${TYPE_LABELS_ZH[rType]}] · ${formatDexBadgeCode(chosenBoss, gameData)} ${chosenBoss.name_zh}`,
    };
  }

  if (mode === "candy") {
    const cType = cfg.candyType || "dragon";
    const candyProgress = CANDY_PROGRESS_BY_VALUE.has(cfg.candyProgress) ? cfg.candyProgress : "mixed";
    const candyProgObj = CANDY_PROGRESS_BY_VALUE.get(candyProgress) || CANDY_PROGRESS_OPTIONS[0];
    const candyMixedProgress = candyProgress === "mixed";
    const candyMaxDex = candyMixedProgress ? maxImplDex : Math.min(maxImplDex, candyProgObj.maxDex || maxImplDex);
    const candyDayMode = cfg.candyDayMode === "random" ? "random" : "current";
    const candyDayKey = candyDayMode === "current" ? parisDateKey() : "";
    const isNight = false;
    const candyTarget = VALID_CANDY_TARGETS.has(Number(cfg.candyTarget)) ? Number(cfg.candyTarget) : 100;
    const targetOpt = CANDY_TARGET_OPTIONS.find((o) => o.value === candyTarget) || CANDY_TARGET_OPTIONS[1];
    const seedTag = candyDayKey ? `今日 ${candyDayKey}` : "多子混合均值";
    return {
      mode,
      candyProgress,
      candyMixedProgress,
      candyMaxDex,
      candyDayMode,
      candyDayKey,
      candyTarget,
      candySafeMaxFloor: CANDY_SAFE_MAX_FLOOR,
      isNight,
      isStoryChapter: false,
      region: "unova",
      teamSize: 6,
      levelCap: 100,
      maxDexId: candyMaxDex,
      allyMaxDexId: candyMixedProgress ? maxImplDex : candyMaxDex,
      maxLegends: -1,
      hasRankAura: false,
      gauntlet: true,
      supportsSpeedFarm: false,
      speedFarm: false,
      battles: [],
      title: `糖果工厂 [${TYPE_LABELS_ZH[cType]}属性日 · ${candyProgObj.shortLabel} · ${seedTag} · ${targetOpt.shortLabel}]`,
    };
  }

  if (mode === "tower") {
    const towerWeekMode = cfg.towerWeekMode === "random" ? "random" : "current";
    const towerWeekKey = towerWeekMode === "current" ? currentTowerWeekKey() : "";
    const isNight = false;
    const themeFloors = Number(gameData?.config?.TOWER?.THEME_FLOORS) || 10;
    const towerMaxDex = Number(cfg.towerMaxDex) || maxImplDex;
    const towerEffectiveThemes = towerWeekKey
      ? resolveTowerWeekThemes(1, towerWeekKey, themeFloors)
      : [];
    return {
      mode,
      towerSubMode: "climb",
      towerWeekMode,
      towerWeekKey,
      towerEffectiveThemes,
      isNight,
      isStoryChapter: false,
      region: "unova",
      teamSize: 6,
      levelCap: 100,
      maxDexId: towerMaxDex,
      maxLegends: -1,
      hasRankAura: false,
      gauntlet: false,
      supportsSpeedFarm: false,
      speedFarm: false,
      battles: [],
      title: `对战塔 · 全盒自动接力冲层 (${towerWeekKey ? `本周 ${towerWeekKey}` : "跨周随机均值"} · 上限 F${cfg.towerMaxFloor || 500})`,
    };
  }

  if (mode === "underground") {
    const ugFloors = Number(gameData?.config?.UNDERGROUND?.FLOORS) || 1000;
    const ugList = gameData.side_modes?.underground_themes || [];
    const ugObj = ugList.find((u) => u.key === cfg.ugTheme) || ugList[0] || { key: "galleries", name_zh: "坑道", types: ["normal", "bug", "flying"] };
    const maxF = Math.min(ugFloors, Math.max(Number(cfg.ugStartFloor) || 1, Number(cfg.ugMaxFloor) || ugFloors));
    const isNight = false;
    const bench = buildUndergroundBenchmarkBattles(gameData, ugObj.types, Math.max(100, Number(cfg.ugStartFloor) || 100), isNight);
    return {
      mode,
      isNight,
      isStoryChapter: false,
      region: "sinnoh",
      teamSize: 3,
      levelCap: 100,
      maxDexId: cfg.ugMaxDex || maxImplDex,
      maxLegends: -1,
      hasRankAura: false,
      gauntlet: false,
      supportsSpeedFarm: false,
      speedFarm: false,
      battles: bench,
      ugSubMode: cfg.ugSubMode === "planner" ? "planner" : "single",
      ugThemeObj: ugObj,
      ugMaxFloorResolved: maxF,
      title:
        cfg.ugSubMode === "planner"
          ? `神奥地下通道 · 多槽统筹规划（上限 ${maxF}F）`
          : `神奥地下通道 [${ugObj.name_zh} · ${ugObj.types.map((t) => TYPE_LABELS_ZH[t]).join("/")}] · ${cfg.ugStartFloor || 1}F → ${maxF}F`,
    };
  }

  // realtime_boss
  const sub = cfg.rtSubMode || "bloc";
  if (sub === "world_boss") {
    return {
      mode: "world_boss",
      rtSubMode: "world_boss",
      isStoryChapter: false,
      region: "sinnoh",
      teamSize: 18,
      levelCap: 100,
      maxDexId: maxImplDex,
      maxLegends: -1,
      hasRankAura: false,
      zoneId: 493,
      foeId: 493,
      gauntlet: false,
      supportsSpeedFarm: false,
      speedFarm: false,
      battles: [],
      title: `世界首领 #493 阿尔宙斯 · 一阶段破盾战 (3 队 × 6 只不重复)`,
    };
  }
  const bossId = Number(cfg.blocBossId) || 143;
  const bsp = gameData.pokemonById.get(bossId);
  const taste = cfg.blocTaste || "atk";
  return {
    mode: "bloc",
    rtSubMode: "bloc",
    isStoryChapter: false,
    region: "unova",
    teamSize: 10,
    levelCap: 100,
    maxDexId: maxImplDex,
    maxLegends: -1,
    hasRankAura: false,
    gauntlet: false,
    supportsSpeedFarm: false,
    speedFarm: false,
    battles: [],
    blocBossId: bossId,
    blocTaste: taste,
    title: `宝可方块首领 · ${formatDexBadgeCode(bsp || bossId, gameData)} ${bsp?.name_zh || ""} [${TASTE_LABELS_ZH[taste] || taste}] (10 只 150s 实时战)`,
  };
}

export function resolveCustomResultModeKey(modeCtx) {
  if (!modeCtx || !modeCtx.mode) return "";
  if (modeCtx.mode === "tower") {
    return "tower:climb";
  }
  if (modeCtx.mode === "story") {
    return `story:${modeCtx.storyKind || "single"}`;
  }
  if (modeCtx.mode === "underground" && modeCtx.ugSubMode === "planner") {
    return "underground:planner";
  }
  return modeCtx.mode;
}

export function calcWorldBossMonPower(mon, gameData, _allyShinyBonus = 0.1) {
  const sp = gameData.pokemonById.get(Number(mon.id));
  if (!sp) return 0;
  const L = Math.min(100, Math.max(1, Math.trunc(Number(mon.level) || 100)));
  const fixedShinyBonus = Number(gameData?.config?.SHINY_STAT_BONUS ?? 0.1);
  const shinyLocked = Boolean(gameData?.shinyLockedSet?.has(Number(sp.id)));
  const shinyMult = Boolean(mon.shiny) && !shinyLocked ? 1 + fixedShinyBonus : 1.0;
  const rankMax = Math.max(0, Math.trunc(Number(gameData?.config?.RANK_MAX ?? 5)));
  const rankStat = Number(gameData?.config?.RANK_STAT ?? 1.15);
  const effRank = Math.min(rankMax, Math.max(0, Math.trunc(Number(mon.rank) || 0)));
  const rankMult = Math.pow(rankStat, effRank);
  const atk = Math.floor((Math.floor((2 * sp.stats.atk * L) / 100) + 5) * shinyMult * rankMult);
  const spa = Math.floor((Math.floor((2 * sp.stats.spa * L) / 100) + 5) * shinyMult * rankMult);
  return Math.max(atk, spa);
}

export function evalWorldBossTeam6(team6, gameData, allyShinyBonus = 0.1) {
  const perMon = (team6 || []).map((m) => ({
    ...m,
    wbPower: calcWorldBossMonPower(m, gameData, allyShinyBonus),
  }));
  const sumPower = perMon.reduce((acc, x) => acc + x.wbPower, 0);
  const rawDur = !perMon.length || sumPower <= 0 ? 0 : 60 * Math.sqrt(sumPower / 1300);
  const durationS = !perMon.length || sumPower <= 0 ? 0 : Math.min(80, Math.max(20, rawDur));
  const expectedDamage = perMon.reduce((acc, x) => acc + Math.round(x.wbPower * durationS), 0);
  return {
    mons: perMon,
    sumPower,
    durationS: Number(durationS.toFixed(2)),
    capped80: durationS > 0 && rawDur >= 80,
    expectedDamage,
    minDamage: perMon.reduce((acc, x) => acc + Math.round(x.wbPower * durationS * 0.9), 0),
    maxDamage: perMon.reduce((acc, x) => acc + Math.round(x.wbPower * durationS * 1.1), 0),
  };
}

export function simulateWorldBoss18(team18, gameData, allyShinyBonus = 0.1) {
  const padded = [...team18].slice(0, 18);
  const teams = [
    padded.slice(0, 6),
    padded.slice(6, 12),
    padded.slice(12, 18),
  ];
  const evals = teams.map((t) => evalWorldBossTeam6(t, gameData, allyShinyBonus));
  const dailyExpected = evals.reduce((s, e) => s + e.expectedDamage, 0);
  return {
    mode: "world_boss",
    teams: evals,
    dailyExpectedDamage: dailyExpected,
    threeDayExpectedDamage: dailyExpected * 3,
    minShieldPct: Number(((dailyExpected * 3) / 500000 * 100).toFixed(1)),
  };
}

function monBeingKey(mon, sp) {
  if (sp && sp.is_mega) return "mega";
  if (sp && sp.single_group > 0) return `sg_${sp.single_group}`;
  const canonId = COSMETIC_BASE_OF.get(Number(mon.id)) ?? Number(mon.id);
  return `sp_${canonId}_${mon.shiny ? 1 : 0}`;
}

function canFitInWbTeam6(
  teamSlice,
  candItem,
  gameData,
  excludeIdx = -1,
  maxHighRankPerWave = -1,
  highRankThreshold = 3
) {
  let highRankCount = 0;
  for (let idx = 0; idx < teamSlice.length; idx++) {
    if (idx === excludeIdx) continue;
    const other = teamSlice[idx];
    if (!other) continue;
    if (other.beingKey === candItem.beingKey) return false;
    if (other.canonId === candItem.canonId && !other.sourceUid && !candItem.sourceUid) return false;
    if (other.sourceUid && candItem.sourceUid && other.sourceUid === candItem.sourceUid) return false;
    if (areMonsTeamApart(other.mon.id, candItem.mon.id, gameData)) return false;
    if (Number(other.mon.rank || 0) > highRankThreshold) highRankCount++;
  }
  if (
    maxHighRankPerWave >= 0 &&
    Number(candItem.mon.rank || 0) > highRankThreshold &&
    highRankCount >= maxHighRankPerWave
  ) {
    return false;
  }
  return true;
}

export function optimizeWorldBoss18(
  candidatePool,
  gameData,
  maxLegends = -1,
  allyShinyBonus = 0.1,
  growthOpts = null
) {
  const allowLv = Boolean(growthOpts?.allowLevelUp);
  const allowRk = Boolean(growthOpts?.allowRankUp);
  const useGrowth = allowLv || allowRk;
  const noDuplicateSpecies = Boolean(growthOpts?.noDuplicateSpecies);
  const maxHighRankPerWave =
    growthOpts?.maxHighRankPerWave !== undefined ? Number(growthOpts.maxHighRankPerWave) : -1;
  const highRankThreshold =
    growthOpts?.highRankThreshold !== undefined ? Number(growthOpts.highRankThreshold) : 3;
  const keepDualRanks = maxHighRankPerWave >= 0;

  const byId = new Map();
  for (const rawM of candidatePool) {
    const sp = gameData.pokemonById.get(rawM.id);
    if (!sp) continue;
    if (maxLegends === 0 && (sp.legendary || sp.mythical)) continue;
    let m = rawM;
    if (useGrowth) {
      const origLv = Math.min(100, Math.max(1, Math.trunc(Number(rawM.level) || 100)));
      const origRk = Math.min(5, Math.max(0, Math.trunc(Number(rawM.rank) || 0)));
      const effLv = allowLv ? 100 : origLv;
      const effRk = allowRk && effLv >= 100 ? 5 : origRk;
      m = {
        ...rawM,
        level: effLv,
        rank: effRk,
        orig_level: origLv,
        orig_rank: origRk,
      };
    }
    const power = calcWorldBossMonPower(m, gameData, allyShinyBonus);
    const singleGroup = Number(sp.single_group) > 0 ? Number(sp.single_group) : 0;
    const canonId = COSMETIC_BASE_OF.get(Number(m.id)) ?? Number(m.id);
    const rankSuffix = keepDualRanks ? `_r${Number(m.rank || 0)}` : "";
    const poolKey = m.uid
      ? `uid_${m.uid}${rankSuffix}`
      : singleGroup > 0
        ? `id_${Number(m.id)}${rankSuffix}`
        : `sp_${canonId}_${m.shiny ? 1 : 0}${rankSuffix}`;
    const beingKey = monBeingKey(m, sp);
    const sourceUid =
      typeof m.source_uid === "string" && m.source_uid
        ? m.source_uid
        : typeof m.boxUid === "string" && m.boxUid
          ? m.boxUid
          : "";
    const acrossKey = noDuplicateSpecies && !sourceUid
      ? `sp:${canonId}`
      : `${canonId}:${m.shiny ? 1 : 0}`;
    const prev = byId.get(poolKey);
    if (!prev || power > prev.power) {
      byId.set(poolKey, {
        mon: m,
        sp,
        canonId,
        singleGroup,
        beingKey,
        sourceUid,
        acrossKey,
        power,
      });
    }
  }
  const scored = Array.from(byId.values()).sort(
    (a, b) => b.power - a.power || Number(b.mon.rank || 0) - Number(a.mon.rank || 0)
  );

  const teams = [[], [], []];
  const usedSourceUids = new Set();
  const usedAcrossKeys = new Set();
  const usedSingleGroups = new Set();
  const usedMegaIds = new Set();
  const allPlacedItems = [];
  let legCount = 0;

  for (const item of scored) {
    if (teams[0].length + teams[1].length + teams[2].length >= 18) break;
    if (item.sourceUid) {
      if (usedSourceUids.has(item.sourceUid)) continue;
    } else {
      if (usedAcrossKeys.has(item.acrossKey)) continue;
      // 公共虚拟参考池：单账号唯一形态（阿尔宙斯/代欧奇希斯/酋雷姆/谢米/骑拉帝纳/胡帕等）跨 3 队唯一
      if (item.singleGroup > 0 && usedSingleGroups.has(item.singleGroup)) continue;
      // 公共虚拟参考池：同一超级进化石形态跨 3 队唯一
      if (item.sp.is_mega && usedMegaIds.has(Number(item.sp.id))) continue;
      // 公共虚拟参考池：合体耗材互斥（#643 vs #64602，#644 vs #64601）跨 3 队唯一
      if (allPlacedItems.some((prev) => areMonsTeamApart(prev.mon.id, item.mon.id, gameData))) {
        continue;
      }
    }

    const isLeg = item.sp.legendary || item.sp.mythical;
    if (isLeg && maxLegends >= 0 && legCount >= maxLegends) continue;
    let placed = false;
    for (let t = 0; t < 3; t++) {
      if (
        teams[t].length < 6 &&
        canFitInWbTeam6(
          teams[t],
          item,
          gameData,
          -1,
          maxHighRankPerWave,
          highRankThreshold
        )
      ) {
        teams[t].push(item);
        placed = true;
        break;
      }
    }
    if (placed) {
      allPlacedItems.push(item);
      if (item.sourceUid) usedSourceUids.add(item.sourceUid);
      else usedAcrossKeys.add(item.acrossKey);
      if (item.singleGroup > 0) usedSingleGroups.add(item.singleGroup);
      if (item.sp.is_mega) usedMegaIds.add(Number(item.sp.id));
      if (isLeg) legCount++;
    }
  }

  const calcTeamsScore = (ts) => {
    let total = 0;
    for (let t = 0; t < 3; t++) {
      const sumP = ts[t].reduce((s, x) => s + x.power, 0);
      const dur = sumP > 0 ? Math.min(80, Math.max(20, 60 * Math.sqrt(sumP / 1300))) : 0;
      total += sumP * dur;
    }
    return total;
  };

  let bestScore = calcTeamsScore(teams);
  let improved = true;
  let guard = 0;
  while (improved && guard++ < 80) {
    improved = false;
    for (let tA = 0; tA < 3; tA++) {
      for (let tB = tA + 1; tB < 3; tB++) {
        for (let i = 0; i < teams[tA].length; i++) {
          for (let j = 0; j < teams[tB].length; j++) {
            const itemA = teams[tA][i];
            const itemB = teams[tB][j];
            if (
              !canFitInWbTeam6(
                teams[tA],
                itemB,
                gameData,
                i,
                maxHighRankPerWave,
                highRankThreshold
              )
            ) {
              continue;
            }
            if (
              !canFitInWbTeam6(
                teams[tB],
                itemA,
                gameData,
                j,
                maxHighRankPerWave,
                highRankThreshold
              )
            ) {
              continue;
            }
            teams[tA][i] = itemB;
            teams[tB][j] = itemA;
            const sc = calcTeamsScore(teams);
            if (sc > bestScore + 0.5) {
              bestScore = sc;
              improved = true;
            } else {
              teams[tA][i] = itemA;
              teams[tB][j] = itemB;
            }
          }
        }
      }
    }
  }

  teams.sort((a, b) => {
    const sa = a.reduce((s, x) => s + x.power, 0);
    const sb = b.reduce((s, x) => s + x.power, 0);
    return sb - sa;
  });
  const final18 = teams.flat().map((x) => ({ ...x.mon }));
  return {
    team: final18,
    sim: simulateWorldBoss18(final18, gameData, allyShinyBonus),
  };
}
