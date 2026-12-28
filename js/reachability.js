/**
 * 可达池解包、环境条件过滤与入门/实战双档候选池构建模块。
 */

import { resolveEnvSnapshot } from "./time_env.js?v=017d4c3c17";
import { COSMETIC_BASE_OF, formatDexId } from "./utils.js?v=017d4c3c17";

// 合众 Ch.66 三曜市按所选御三家赠送的对应花椰/爆香/冷水猴
const UNOVA_GIFT_MONKEY_BY_STARTER = {
  495: 515, // 藤藤蛇 -> 冷水猴
  498: 511, // 暖暖猪 -> 花椰猴
  501: 513, // 水水獭 -> 爆香猴
};

const starterFilterSetsCache = new WeakMap();
const starterLinesCache = new WeakMap();

function isExcludedSpecial(sp) {
  return Boolean(!sp || sp.is_special || sp.id >= 90000);
}

export function makeOptimalTaste(sp, preferSpdTank = false) {
  if (!sp || !sp.stats) return null;
  const useAtk = sp.stats.atk >= sp.stats.spa;
  const hated = useAtk ? "spa" : "atk";
  if (preferSpdTank) {
    return { h: hated, up: { spd: 25 } };
  }
  return { h: hated, up: { [useAtk ? "atk" : "spa"]: 25 } };
}

export function unpackOriginRow(row, strings) {
  const [
    id,
    srcIdx,
    srcCh,
    encRate,
    catchProb,
    effRate,
    tagIdxs,
    seasons,
    weathers,
    phases,
    tide,
    acqIdx,
    rateIdx,
    costMoney,
    regIdx,
  ] = row;
  const tags = new Set((tagIdxs || []).map((i) => strings[i]));
  return {
    id,
    source_type: strings[srcIdx] || "wild",
    source_chapter: srcCh >= 0 ? srcCh : null,
    source_region: regIdx !== undefined ? (strings[regIdx] || null) : null,
    encounter_rate: encRate,
    catch_prob: catchProb,
    effective_catch_rate: effRate,
    tags,
    seasons: seasons || [],
    weathers: weathers || [],
    phases: phases || [],
    tide: tide || null,
    acquisition: strings[acqIdx] || "",
    rate_summary: strings[rateIdx] || "",
    cost_money: Number(costMoney) || 0,
  };
}

/**
 * 从 baseId 出发收集整条前向进化链物种 ID。
 */
export function collectEvolutionFamily(gameData, baseId) {
  const start = Number(baseId) || 0;
  if (!start) return [];
  const fwd = gameData.evolutions?.forward || {};
  const visited = new Set([start]);
  const queue = [start];
  while (queue.length > 0) {
    const cur = queue.shift();
    for (const br of fwd[String(cur)] || []) {
      const toId = Number(br.to);
      if (toId && !visited.has(toId)) {
        visited.add(toId);
        queue.push(toId);
      }
    }
  }
  for (const sp of gameData.pokemon || []) {
    if (sp.is_mega && Number.isInteger(sp.base_id) && visited.has(Number(sp.base_id))) {
      visited.add(Number(sp.id));
    }
  }
  return Array.from(visited);
}

/**
 * 就地还原由 build_reachability_index.py 去重后的 origin_rows / battle_rows 索引引用（幂等）。
 */
export function hydrateReachabilityIndex(ri) {
  if (!ri || typeof ri !== "object" || ri._hydrated) return ri;
  const originRows = Array.isArray(ri.origin_rows) ? ri.origin_rows : null;
  const battleRows = Array.isArray(ri.battle_rows) ? ri.battle_rows : null;
  const mapRows = (list, table) => {
    if (!table || !Array.isArray(list) || list.length === 0 || typeof list[0] !== "number") {
      return list;
    }
    return list.map((idx) => table[idx]);
  };
  const mapDictRows = (dictObj, table) => {
    if (!table || !dictObj || typeof dictObj !== "object") return;
    for (const k of Object.keys(dictObj)) {
      dictObj[k] = mapRows(dictObj[k], table);
    }
  };

  if (Array.isArray(ri.chapters)) {
    for (const ch of ri.chapters) {
      if (!ch || typeof ch !== "object") continue;
      if (originRows) {
        if (ch.origins) ch.origins = mapRows(ch.origins, originRows);
        if (ch.f2p_origins) ch.f2p_origins = mapRows(ch.f2p_origins, originRows);
        if (ch.non_gift_monkey_origins) {
          ch.non_gift_monkey_origins = mapRows(ch.non_gift_monkey_origins, originRows);
        }
      }
      if (battleRows) {
        if (ch.single_battles) ch.single_battles = mapRows(ch.single_battles, battleRows);
        if (ch.road_battles) ch.road_battles = mapRows(ch.road_battles, battleRows);
        if (ch.pre_gym_battles) ch.pre_gym_battles = mapRows(ch.pre_gym_battles, battleRows);
        if (ch.joint_battles) ch.joint_battles = mapRows(ch.joint_battles, battleRows);
        mapDictRows(ch.by_starter_battles, battleRows);
        mapDictRows(ch.by_starter_pre_gym, battleRows);
        mapDictRows(ch.by_starter_joint, battleRows);
      }
    }
  }

  if (ri.regions && typeof ri.regions === "object") {
    for (const reg of Object.values(ri.regions)) {
      if (!reg || typeof reg !== "object") continue;
      if (originRows) {
        if (reg.pool_region) reg.pool_region = mapRows(reg.pool_region, originRows);
        if (reg.pool_region_f2p) reg.pool_region_f2p = mapRows(reg.pool_region_f2p, originRows);
        if (reg.pool_upto) reg.pool_upto = mapRows(reg.pool_upto, originRows);
        if (reg.pool_f2p) reg.pool_f2p = mapRows(reg.pool_f2p, originRows);
      }
      if (battleRows) {
        if (reg.healed_battles) reg.healed_battles = mapRows(reg.healed_battles, battleRows);
        if (reg.unhealed_battles) reg.unhealed_battles = mapRows(reg.unhealed_battles, battleRows);
        mapDictRows(reg.by_starter_league_unhealed, battleRows);
      }
    }
  }

  Object.defineProperty(ri, "_hydrated", { value: true, configurable: true });
  return ri;
}

/**
 * 构建指定地区的御三家进化系信息。
 */
export function getRegionStarterLines(gameData, reachIndex, regKey) {
  hydrateReachabilityIndex(reachIndex);
  let byReg = starterLinesCache.get(gameData);
  if (!byReg || byReg.reachIndex !== reachIndex) {
    byReg = { reachIndex, map: new Map() };
    starterLinesCache.set(gameData, byReg);
  }
  if (byReg.map.has(regKey)) return byReg.map.get(regKey);
  const regObj = reachIndex?.regions?.[regKey];
  const baseIds = regObj?.starters?.length
    ? regObj.starters
    : gameData.config?.FETE15?.STARTERS?.[regKey] || [];
  const res = baseIds.map((baseId) => {
    const fam = collectEvolutionFamily(gameData, baseId);
    const sp = gameData.pokemonById.get(baseId);
    const monkey = UNOVA_GIFT_MONKEY_BY_STARTER[baseId] || null;
    return {
      base_id: baseId,
      family_ids: fam,
      final_id: fam[fam.length - 1] || baseId,
      name_zh: sp?.name_zh || formatDexId(baseId),
      gift_monkey: monkey,
    };
  });
  byReg.map.set(regKey, res);
  return res;
}

function getStarterFilterSets(gameData, reachIndex, starterId) {
  const num = Number(starterId) || 0;
  let cacheEntry = starterFilterSetsCache.get(gameData);
  if (!cacheEntry || cacheEntry.reachIndex !== reachIndex) {
    const regKeys = reachIndex.region_order || Object.keys(reachIndex.regions || {});
    const allStarterFamilyIds = new Set();
    const linesByReg = new Map();
    for (const rk of regKeys) {
      const lines = getRegionStarterLines(gameData, reachIndex, rk);
      linesByReg.set(rk, lines);
      for (const l of lines) {
        for (const fid of l.family_ids) allStarterFamilyIds.add(fid);
      }
    }
    cacheEntry = {
      reachIndex,
      regKeys,
      allStarterFamilyIds,
      linesByReg,
      byStarterId: new Map(),
    };
    starterFilterSetsCache.set(gameData, cacheEntry);
  }

  if (cacheEntry.byStarterId.has(num)) {
    return cacheEntry.byStarterId.get(num);
  }

  const { regKeys, allStarterFamilyIds, linesByReg } = cacheEntry;

  if (!num) {
    const emptyRes = {
      allStarterFamilyIds,
      starterFamilySet: null,
      starterOwnFamilySet: null,
      blockedRegionalStarters: null,
      blockedMonkeys: null,
    };
    cacheEntry.byStarterId.set(0, emptyRes);
    return emptyRes;
  }

  for (const rk of regKeys) {
    const lines = linesByReg.get(rk) || [];
    const hit = lines.find((l) => l.family_ids.includes(num));
    if (hit) {
      const ownSet = new Set(hit.family_ids);
      const famSet = new Set(hit.family_ids);
      if (hit.gift_monkey) {
        for (const mid of collectEvolutionFamily(gameData, hit.gift_monkey)) {
          famSet.add(mid);
        }
      }
      const blockedStarters = new Set();
      const blocked = new Set();
      for (const other of lines) {
        if (other !== hit) {
          for (const sid of other.family_ids) blockedStarters.add(sid);
          if (other.gift_monkey) {
            for (const mid of collectEvolutionFamily(gameData, other.gift_monkey)) {
              blocked.add(mid);
            }
          }
        }
      }
      const foundRes = {
        allStarterFamilyIds,
        starterFamilySet: famSet,
        starterOwnFamilySet: ownSet,
        blockedRegionalStarters: blockedStarters.size ? blockedStarters : null,
        blockedMonkeys: blocked.size ? blocked : null,
      };
      cacheEntry.byStarterId.set(num, foundRes);
      return foundRes;
    }
  }

  const ownSet = new Set(collectEvolutionFamily(gameData, num));
  const fallbackRes = {
    allStarterFamilyIds,
    starterFamilySet: ownSet,
    starterOwnFamilySet: ownSet,
    blockedRegionalStarters: null,
    blockedMonkeys: null,
  };
  cacheEntry.byStarterId.set(num, fallbackRes);
  return fallbackRes;
}

export function originPassesFilters(orig, filters, env) {
  if (!orig) return false;
  const tags = orig.tags;

  if (!filters.include_legends && tags.has("legendary")) {
    return false;
  }
  if (filters.starterOwnFamilySet?.has(orig.id)) {
    return true;
  }
  if (filters.blockedRegionalStarters?.has(orig.id)) {
    if (filters.exclude_wild_starters || tags.has("starter")) {
      return false;
    }
  }
  if (filters.exclude_casino && tags.has("casino")) return false;
  if (filters.exclude_daily && (tags.has("daily_spot") || tags.has("honey_tree"))) return false;
  if (filters.exclude_expensive && tags.has("expensive_item")) return false;
  if (filters.exclude_phenom && tags.has("phenom")) return false;
  if (filters.exclude_underground && tags.has("underground")) return false;
  if (filters.exclude_quest_static && (tags.has("quest_static") || tags.has("spiritomb_quest"))) return false;
  if (filters.exclude_postgame_mega && tags.has("postgame_mega")) return false;

  if (filters.no_weather && (tags.has("weather") || orig.weathers.length > 0)) {
    return false;
  }

  if (filters.no_night && tags.has("night_only")) return false;
  if (filters.no_day && tags.has("day_only")) return false;
  if (env.phase && env.phase !== "any") {
    if (env.phase === "night" && tags.has("day_only")) return false;
    if ((env.phase === "day" || env.phase === "morning") && tags.has("night_only")) return false;
    if (orig.phases.length > 0) {
      const ok =
        orig.phases.includes(env.phase) ||
        (env.phase === "morning" && orig.phases.includes("day"));
      if (!ok) return false;
    }
  }

  if (filters.no_season_locked && (tags.has("season") || orig.seasons.length > 0)) {
    return false;
  }
  if (env.season && env.season !== "any" && orig.seasons.length > 0) {
    if (!orig.seasons.includes(env.season)) return false;
  }

  if (filters.no_tide_locked && (tags.has("low_tide") || tags.has("high_tide") || orig.tide)) {
    return false;
  }
  if (env.tide && env.tide !== "any") {
    if (env.tide === "low" && tags.has("high_tide")) return false;
    if (env.tide === "high" && tags.has("low_tide")) return false;
    if (orig.tide && orig.tide !== env.tide) return false;
  }

  if (env.moon && env.moon !== "any") {
    if (tags.has("moon_full") && env.moon !== "full") return false;
    if (tags.has("moon_new") && env.moon !== "new") return false;
    if ((tags.has("moon_full") || tags.has("moon_new")) && (env.phase === "day" || env.phase === "morning")) {
      return false;
    }
  }

  const minEnc = Number(filters.min_encounter_rate) || 0;
  const minCatch = Number(filters.min_catch_rate) || 0;
  const isGuaranteed =
    orig.source_type === "gift" ||
    orig.source_type === "fossil" ||
    tags.has("starter");

  if (!isGuaranteed) {
    if (minEnc > 0 && orig.encounter_rate < minEnc - 1e-9) return false;
    if (minCatch > 0 && orig.effective_catch_rate < minCatch - 1e-9) return false;
  }

  return true;
}

/**
 * 解析主线章节或通关后模式的可达来源与互斥组。
 */
export function resolveStandardOrigins(gameData, reachIndex, modeContext, userFilters = {}) {
  hydrateReachabilityIndex(reachIndex);
  const strings = reachIndex.strings || [];
  const tideMs = gameData.story?.tide_ms || 10800000;
  const env = resolveEnvSnapshot(userFilters, Date.now(), tideMs);

  const starterId = Number(userFilters.starter_id) || 0;
  const excludeWildStarters = userFilters.allow_wild_starters ? false : true;
  const {
    allStarterFamilyIds,
    starterFamilySet,
    starterOwnFamilySet,
    blockedRegionalStarters,
    blockedMonkeys,
  } = getStarterFilterSets(gameData, reachIndex, starterId);

  let rawPrimary = [];
  let rawFallback = [];
  let rawNonGiftMonkeys = [];
  let exclusiveGroups = [];
  let levelCap = modeContext.levelCap || 100;
  let maxDexId = modeContext.maxDexId || gameData.maxImplementedDex || 721;
  let unlockedItems = null;

  let baseExclGroups = [];
  if (modeContext.isStoryChapter) {
    const chIdx = modeContext.poolChapterIdx ?? modeContext.chapterIdx;
    const chEntry = reachIndex.chapters[chIdx] || reachIndex.chapters[0];
    rawPrimary = chEntry.origins || [];
    rawFallback = chEntry.f2p_origins || [];
    rawNonGiftMonkeys = chEntry.non_gift_monkey_origins || [];
    baseExclGroups = !excludeWildStarters
      ? chEntry.exclusive_groups || []
      : userFilters.exclude_phenom && chEntry.f2p_exclusive_groups
        ? chEntry.f2p_exclusive_groups
        : chEntry.std_exclusive_groups || chEntry.exclusive_groups || [];
    levelCap = modeContext.levelCap || chEntry.level_cap || 50;
    maxDexId = chEntry.max_dex_id || gameData.maxImplementedDex || 721;
    unlockedItems = chEntry.items || [];
  } else {
    const scope = userFilters.pool_scope || "all";
    const regOrder = reachIndex?.region_order || ["kanto", "johto", "hoenn", "sinnoh", "unova", "kalos"];
    const lastReg = regOrder[regOrder.length - 1] || "kalos";
    const regKey = scope === "all" ? lastReg : (modeContext.region || lastReg);
    const regEntry = reachIndex.regions[regKey] || reachIndex.regions[lastReg] || reachIndex.regions.unova;
    rawPrimary = scope === "region" ? regEntry.pool_region : regEntry.pool_upto;
    rawFallback = scope === "region" ? (regEntry.pool_region_f2p || regEntry.pool_f2p || []) : (regEntry.pool_f2p || []);
    levelCap = modeContext.levelCap || 100;
    maxDexId = scope === "all" ? (gameData.maxImplementedDex || 721) : (gameData.regionsByKey?.get(regKey)?.dex?.[1] || gameData.maxImplementedDex || 721);
  }

  const fbMap = new Map();
  for (const row of rawFallback) {
    const unpackedFb = unpackOriginRow(row, strings);
    if (
      !modeContext.isStoryChapter &&
      userFilters.pool_scope === "region" &&
      unpackedFb.source_region &&
      unpackedFb.source_region !== (modeContext.region || "")
    ) {
      continue;
    }
    fbMap.set(row[0], unpackedFb);
  }
  const nonGiftMonkeyMap = new Map();
  for (const row of rawNonGiftMonkeys) {
    nonGiftMonkeyMap.set(row[0], unpackOriginRow(row, strings));
  }

  const effFilters = {
    ...userFilters,
    exclude_wild_starters: excludeWildStarters,
    include_legends: Boolean(userFilters.include_legends),
    starterFamilySet,
    starterOwnFamilySet,
    blockedRegionalStarters,
  };

  const results = [];
  for (const row of rawPrimary) {
    let orig = unpackOriginRow(row, strings);
    if (effFilters.exclude_wild_starters && allStarterFamilyIds.has(orig.id)) {
      if (blockedRegionalStarters?.has(orig.id)) {
        continue;
      }
      if (!orig.tags.has("starter")) {
        const giftOrig = fbMap.get(orig.id);
        if (!giftOrig) continue;
        orig = giftOrig;
      }
    }
    if (blockedMonkeys && blockedMonkeys.has(orig.id)) {
      if (modeContext.isStoryChapter) {
        const altMonkey = nonGiftMonkeyMap.get(orig.id);
        if (altMonkey && originPassesFilters(altMonkey, effFilters, env)) {
          results.push(altMonkey);
        }
        continue;
      }
      if (effFilters.exclude_phenom && (orig.source_type === "gift" || orig.acquisition.includes("剧情赠送"))) {
        continue;
      }
    }
    if (originPassesFilters(orig, effFilters, env)) {
      results.push(orig);
    } else {
      const fb = fbMap.get(orig.id);
      if (fb && originPassesFilters(fb, effFilters, env)) {
        results.push(fb);
      }
    }
  }

  if (modeContext.isStoryChapter) {
    const resultIds = new Set(results.map((o) => o.id));
    const hasDitto = resultIds.has(132);
    exclusiveGroups = [];
    for (const grp of baseExclGroups) {
      if (starterId && starterFamilySet && grp.some((gid) => starterFamilySet.has(gid))) {
        if (effFilters.exclude_wild_starters) {
          continue;
        }
        const headsInGrp = new Set(
          grp.filter((gid) => resultIds.has(gid)).map((gid) => gameData.familyHead(gid))
        );
        if (headsInGrp.size < 2) {
          continue;
        }
      }
      const active = grp.filter((gid) => resultIds.has(gid));
      if (active.length >= 2) exclusiveGroups.push(active);
    }
    if (!starterId && !effFilters.exclude_wild_starters) {
      const giftStarterIds = new Set(
        results.filter((o) => o.tags.has("starter") && allStarterFamilyIds.has(o.id)).map((o) => o.id)
      );
      if (giftStarterIds.size >= 2) {
        const regKeys = reachIndex?.region_order || Object.keys(reachIndex?.regions || {});
        for (const rk of regKeys) {
          const lines = getRegionStarterLines(gameData, reachIndex, rk);
          const groupFamIds = [];
          const activeHeads = new Set();
          for (const line of lines) {
            for (const fid of line.family_ids) {
              if (giftStarterIds.has(fid)) {
                groupFamIds.push(fid);
                activeHeads.add(line.base_id);
              }
            }
          }
          if (activeHeads.size >= 2) {
            groupFamIds.sort((a, b) => a - b);
            const key = groupFamIds.join(",");
            if (!exclusiveGroups.some((g) => g.join(",") === key)) {
              exclusiveGroups.push(groupFamIds);
            }
          }
        }
      }
    }
    if (starterId && starterOwnFamilySet && !hasDitto) {
      const ownActive = [...starterOwnFamilySet].filter((id) => resultIds.has(id)).sort((a, b) => a - b);
      if (ownActive.length >= 2) {
        const rawStarterOrig = rawPrimary.find((r) => r[0] === ownActive[0]);
        const unpackedStarter = rawStarterOrig ? unpackOriginRow(rawStarterOrig, strings) : null;
        const wildRepeatable =
          !effFilters.exclude_wild_starters &&
          unpackedStarter &&
          originPassesFilters(unpackedStarter, { ...effFilters, starterOwnFamilySet: null }, env) &&
          !unpackedStarter.tags.has("starter");
        if (!wildRepeatable) exclusiveGroups.push(ownActive);
      }
      if (starterFamilySet) {
        const monkeyActive = [...starterFamilySet]
          .filter((id) => !starterOwnFamilySet.has(id) && resultIds.has(id))
          .sort((a, b) => a - b);
        if (monkeyActive.length >= 2) {
          const altBase = nonGiftMonkeyMap.get(monkeyActive[0]);
          if (!(altBase && originPassesFilters(altBase, effFilters, env))) {
            exclusiveGroups.push(monkeyActive);
          }
        }
      }
    }
  }

  return {
    origins: results,
    exclusiveGroups,
    levelCap,
    maxDexId,
    unlockedItems,
    env,
  };
}

const ARCEUS_PLATE_IDS = Array.from({ length: 17 }, (_, i) => 49301 + i);
const DEOXYS_FORM_IDS = [38601, 38602, 38603];
const TUESDAY_MEGA_BY_BASE = new Map([
  [150, [71501, 71502]],
  [380, [73801]],
  [381, [73811]],
  [382, [73821]],
  [383, [73831]],
  [384, [73841]],
  [719, [77191]],
]);
const TUESDAY_BASE_BY_MEGA = new Map([
  [71501, 150],
  [71502, 150],
  [73801, 380],
  [73811, 381],
  [73821, 382],
  [73831, 383],
  [73841, 384],
  [77191, 719],
]);

function getAllLegendZones(gameData) {
  const lz = gameData?.legend_zones || {};
  const list = [...(lz.zones || []), ...(lz.roam_zones || [])];
  if (lz.world_boss) list.push(lz.world_boss);
  return list;
}

function addSpecialFormDependents(idSet) {
  let added = false;
  if (idSet.has(493)) {
    for (const pid of ARCEUS_PLATE_IDS) {
      if (!idSet.has(pid)) {
        idSet.add(pid);
        added = true;
      }
    }
  }
  if (idSet.has(386)) {
    for (const did of DEOXYS_FORM_IDS) {
      if (!idSet.has(did)) {
        idSet.add(did);
        added = true;
      }
    }
  }
  for (const [baseId, megaIds] of TUESDAY_MEGA_BY_BASE.entries()) {
    if (idSet.has(baseId)) {
      for (const mid of megaIds) {
        if (!idSet.has(mid)) {
          idSet.add(mid);
          added = true;
        }
      }
    }
  }
  return added;
}

function collectCondPrereqIds(cond, zone, gameData, riddlesMap, eliteItemsMap, outSet) {
  if (!cond || typeof cond !== "object") return;
  const kind = cond.kind;
  const zoneId = Number(zone?.id) || 0;
  const isRoam = Boolean(zone?.roam);

  if (kind === "owns") {
    for (const rawId of cond.ids || []) {
      const id = Number(rawId);
      if (!id || (isRoam && id === zoneId)) continue;
      outSet.add(id);
    }
    return;
  }

  if (kind === "door") {
    const riddle = riddlesMap?.[String(cond.key || "")];
    if (riddle) {
      for (const rawId of riddle.team || []) {
        const id = Number(rawId);
        if (id) outSet.add(id);
      }
      if (riddle.id != null) {
        const id = Number(riddle.id);
        if (id) outSet.add(id);
      }
    }
    return;
  }

  if (kind === "elite") {
    const zReq = Number(cond.zone);
    if (zReq > 0) outSet.add(zReq);
    return;
  }

  if (kind === "item") {
    const elReq = eliteItemsMap?.[String(cond.item || "")];
    if (Array.isArray(elReq) && elReq.length >= 2) {
      const zReq = Number(elReq[0]);
      if (zReq > 0) outSet.add(zReq);
    }
    return;
  }

  if (kind === "dex") {
    const dexRange = cond.dex || zone?.dex;
    if (Array.isArray(dexRange) && dexRange.length >= 2) {
      const lo = Number(dexRange[0]);
      const hi = Number(dexRange[1]);
      for (const sp of gameData.pokemon || []) {
        if (sp.id >= lo && sp.id <= hi && sp.legendary && !sp.mythical && sp.id !== zoneId) {
          outSet.add(sp.id);
        }
      }
    }
    return;
  }

  if (kind === "types") {
    const reqTypes = Array.isArray(cond.types) ? cond.types : [];
    const dexRange = cond.dex || zone?.dex;
    if (reqTypes.length > 0 && Array.isArray(dexRange) && dexRange.length >= 2) {
      const lo = Number(dexRange[0]);
      let hi = Number(dexRange[1]);
      if (Array.isArray(zone?.dex) && zone.dex.length >= 1) {
        hi = Math.min(hi, Number(zone.dex[0]) - 1);
      }
      for (const sp of gameData.pokemon || []) {
        if (sp.id >= lo && sp.id <= hi && sp.legendary && !sp.mythical) {
          if ((sp.types || []).some((t) => reqTypes.includes(t))) {
            outSet.add(sp.id);
          }
        }
      }
    }
    return;
  }

  if (kind === "all") {
    for (const sub of cond.list || []) {
      collectCondPrereqIds(sub, zone, gameData, riddlesMap, eliteItemsMap, outSet);
    }
  }
}

function condIsBlocked(
  cond,
  zone,
  gameData,
  blockedIds,
  targetZoneId,
  completedEliteTier,
  riddlesMap,
  eliteItemsMap
) {
  if (!cond || typeof cond !== "object") return false;
  const kind = cond.kind;
  const zoneId = Number(zone?.id) || 0;
  const isRoam = Boolean(zone?.roam);

  if (kind === "owns") {
    return (cond.ids || []).some((rawId) => {
      const id = Number(rawId);
      if (isRoam && id === zoneId) return false;
      return blockedIds.has(id);
    });
  }

  if (kind === "door") {
    const riddle = riddlesMap?.[String(cond.key || "")];
    if (!riddle) return false;
    const reqTeam = (riddle.team || []).map(Number);
    if (riddle.id != null) reqTeam.push(Number(riddle.id));
    return reqTeam.some((rid) => blockedIds.has(rid));
  }

  if (kind === "elite") {
    const zReq = Number(cond.zone) || -1;
    const tReq = Number(cond.tier) || 1;
    return blockedIds.has(zReq) || (zReq === targetZoneId && tReq > completedEliteTier);
  }

  if (kind === "item") {
    const elReq = eliteItemsMap?.[String(cond.item || "")];
    if (Array.isArray(elReq) && elReq.length >= 2) {
      const zReq = Number(elReq[0]);
      const tReq = Number(elReq[1]);
      return blockedIds.has(zReq) || (zReq === targetZoneId && tReq > completedEliteTier);
    }
    return false;
  }

  if (kind === "dex") {
    const dexRange = cond.dex || zone?.dex;
    if (Array.isArray(dexRange) && dexRange.length >= 2) {
      const lo = Number(dexRange[0]);
      const hi = Number(dexRange[1]);
      for (const sp of gameData.pokemon || []) {
        if (sp.id >= lo && sp.id <= hi && sp.legendary && !sp.mythical && blockedIds.has(sp.id)) {
          return true;
        }
      }
    }
    return false;
  }

  if (kind === "types") {
    const reqTypes = Array.isArray(cond.types) ? cond.types : [];
    const dexRange = cond.dex || zone?.dex;
    if (reqTypes.length > 0 && Array.isArray(dexRange) && dexRange.length >= 2) {
      const lo = Number(dexRange[0]);
      let hi = Number(dexRange[1]);
      if (Array.isArray(zone?.dex) && zone.dex.length >= 1) {
        hi = Math.min(hi, Number(zone.dex[0]) - 1);
      }
      for (const sp of gameData.pokemon || []) {
        if (sp.id >= lo && sp.id <= hi && sp.legendary && !sp.mythical) {
          if ((sp.types || []).some((t) => reqTypes.includes(t)) && blockedIds.has(sp.id)) {
            return true;
          }
        }
      }
    }
    return false;
  }

  if (kind === "all") {
    return (cond.list || []).some((sub) =>
      condIsBlocked(
        sub,
        zone,
        gameData,
        blockedIds,
        targetZoneId,
        completedEliteTier,
        riddlesMap,
        eliteItemsMap
      )
    );
  }

  return false;
}

export const PUBLIC_TIER_KEYS = Object.freeze(["low", "mid", "high"]);

export const TUESDAY_SUPREME_MEGA_IDS = new Set([
  71501, 71502, 73801, 73811, 73821, 73831, 73841, 77191,
]);

export function normalizePublicTierKey(rawTier) {
  if (rawTier === "low" || rawTier === "f2p") return "low";
  if (rawTier === "high" || rawTier === "endgame") return "high";
  return "mid";
}

function resolveMidCarrySlotCap(mode) {
  if (mode === "raid") return 1;
  if (mode === "underground") return 1;
  if (mode === "bloc") return 4;
  if (mode === "world_boss") return 2;
  return 2;
}

/**
 * 计算进入目标战斗时尚未解锁的传说/幻之宝可梦 ID 集合。
 */
export function computeBlockedLegendIds(gameData, modeContext) {
  const blocked = new Set();
  if (!gameData || !modeContext) return blocked;
  const mode = modeContext.mode;
  const foeId = Number(modeContext.foeId ?? modeContext.legendFight?.foe_id) || 0;
  const targetZoneId = Number(modeContext.zoneId ?? modeContext.legendFight?.zone_id) || foeId;
  const isLegendCapture = mode === "legend_capture";
  const isLegendElite = mode === "legend_elite";
  const isMegaZone = mode === "mega_raid" && modeContext.megaSubMode === "mega_zone";
  const isMegaCapture = isMegaZone && Boolean(modeContext.isMegaCapture);
  if (!isLegendCapture && !isLegendElite && !isMegaZone) return blocked;

  const allZones = getAllLegendZones(gameData);
  const riddlesMap = gameData.legend_zones?.riddles || {};
  const eliteItemsMap = gameData.config?.ELITE?.ITEMS || {};

  let completedEliteTier;
  if (isLegendCapture || isMegaCapture) {
    if (foeId > 0) blocked.add(foeId);
    addSpecialFormDependents(blocked);
    completedEliteTier = -1;
  } else {
    completedEliteTier = Math.max(0, (Number(modeContext.eliteTier) || 1) - 1);
  }

  for (let iter = 0; iter < 12; iter++) {
    let added = false;
    for (const lz of allZones) {
      const lzId = Number(lz.id);
      if (
        condIsBlocked(
          lz.cond,
          lz,
          gameData,
          blocked,
          targetZoneId,
          completedEliteTier,
          riddlesMap,
          eliteItemsMap
        )
      ) {
        const ids = [lzId, ...(lz.forms || []).map(Number)];
        for (const id of ids) {
          if (id > 0 && !blocked.has(id)) {
            blocked.add(id);
            added = true;
          }
        }
      }
    }
    if (addSpecialFormDependents(blocked)) added = true;
    if (!added) break;
  }

  return blocked;
}

/**
 * 计算解锁目标战斗前必定已经拥有的前置传说/幻之宝可梦闭包集合。
 */
export function computePrerequisiteLegendIds(gameData, modeContext) {
  const prereqs = new Set();
  if (!gameData || !modeContext) return prereqs;
  const mode = modeContext.mode;
  const foeId = Number(modeContext.foeId ?? modeContext.legendFight?.foe_id) || 0;
  const targetZoneId = Number(modeContext.zoneId ?? modeContext.legendFight?.zone_id) || foeId;
  const isLegendCapture = mode === "legend_capture";
  const isLegendElite = mode === "legend_elite";
  const isMegaZone = mode === "mega_raid" && modeContext.megaSubMode === "mega_zone";
  const isMegaCapture = isMegaZone && Boolean(modeContext.isMegaCapture);
  if (!isLegendCapture && !isLegendElite && !isMegaZone) return prereqs;

  const blocked = computeBlockedLegendIds(gameData, modeContext);
  const allZones = getAllLegendZones(gameData);
  const zoneById = new Map();
  for (const lz of allZones) {
    zoneById.set(Number(lz.id), lz);
  }
  const riddlesMap = gameData.legend_zones?.riddles || {};
  const eliteItemsMap = gameData.config?.ELITE?.ITEMS || {};

  const visitedZones = new Set();
  const queue = [];

  const enqueuePrereqId = (id) => {
    const num = Number(id);
    if (!num || blocked.has(num)) return;
    const sp = gameData.pokemonById?.get(num);
    if (isExcludedSpecial(sp) || (!sp.legendary && !sp.mythical)) return;
    if (!prereqs.has(num)) {
      prereqs.add(num);
      queue.push(num);
    }
  };

  if ((isLegendElite || (isMegaZone && !isMegaCapture)) && foeId > 0) {
    enqueuePrereqId(foeId);
  }
  if (isMegaZone && foeId > 0) {
    const baseLegendId =
      TUESDAY_BASE_BY_MEGA.get(foeId) || Number(gameData.pokemonById?.get(foeId)?.base_id) || 0;
    if (baseLegendId > 0) enqueuePrereqId(baseLegendId);
  }
  if (DEOXYS_FORM_IDS.includes(foeId)) {
    enqueuePrereqId(386);
  }
  if (ARCEUS_PLATE_IDS.includes(foeId)) {
    enqueuePrereqId(493);
  }

  const targetZone = zoneById.get(targetZoneId);
  if (targetZone) {
    if (isLegendElite && Array.isArray(targetZone.forms)) {
      for (const formId of targetZone.forms) {
        enqueuePrereqId(formId);
      }
    }
    visitedZones.add(targetZoneId);
    const direct = new Set();
    collectCondPrereqIds(targetZone.cond, targetZone, gameData, riddlesMap, eliteItemsMap, direct);
    for (const id of direct) enqueuePrereqId(id);
  }

  while (queue.length > 0) {
    const curId = queue.shift();
    if (DEOXYS_FORM_IDS.includes(curId)) enqueuePrereqId(386);
    if (ARCEUS_PLATE_IDS.includes(curId)) enqueuePrereqId(493);
    if (visitedZones.has(curId)) continue;
    visitedZones.add(curId);
    const z = zoneById.get(curId);
    if (!z) continue;
    const direct = new Set();
    collectCondPrereqIds(z.cond, z, gameData, riddlesMap, eliteItemsMap, direct);
    for (const id of direct) enqueuePrereqId(id);
  }

  return prereqs;
}

/**
 * 构建平民档 (low) / 中配档 (mid) / 高配档 (high) 三档公共参考作业候选池与约束参数。
 */
export function buildTierCandidatePool({
  tier,
  gameData,
  reachIndex,
  modeContext,
  userFilters = {},
}) {
  hydrateReachabilityIndex(reachIndex);
  const normTier = normalizePublicTierKey(tier);
  const shinyLockedSet = gameData.shinyLockedSet || new Set();
  const isStory = Boolean(modeContext.isStoryChapter);
  const hasRankAura = Boolean(modeContext.hasRankAura);
  const isArceusCapture = Boolean(modeContext.isArceusCapture);
  const defaultMaxLegends = modeContext.maxLegends ?? -1;
  const allowStoryTaste = (modeContext.chapterIdx ?? 0) >= 66;
  const blockedLegends = isStory ? new Set() : computeBlockedLegendIds(gameData, modeContext);
  const isCosmeticRedundant = (id) => {
    if (isStory) return false;
    const base = COSMETIC_BASE_OF.get(Number(id));
    return Boolean(base && gameData.pokemonById.has(base) && !blockedLegends.has(base));
  };
  const isSpeciesShinyLocked = (sp) => {
    if (!sp) return true;
    if (shinyLockedSet.has(Number(sp.id))) return true;
    if (sp.base_id && shinyLockedSet.has(Number(sp.base_id))) return true;
    return false;
  };

  const maxImplDex = gameData.maxImplementedDex || 721;
  const candyAllyDexCap =
    !isStory &&
    modeContext.mode === "candy" &&
    Number(modeContext.allyMaxDexId) > 0 &&
    Number(modeContext.allyMaxDexId) < maxImplDex
      ? Number(modeContext.allyMaxDexId)
      : 0;
  const passesCandyDexCap = (sp) => {
    if (!candyAllyDexCap) return true;
    if (!sp || sp.is_mega) return false;
    const baseNum = Number(sp.base_id || sp.num || sp.id);
    return baseNum > 0 && baseNum <= candyAllyDexCap;
  };

  const allowRegularMegas = !isStory && !candyAllyDexCap;
  const maxRegularMegas = allowRegularMegas ? 1 : 0;

  // 1. 平民档（low）：非异色 · 非传说（+ 必经前置传说）· 限 1 只常规超级进化 · 全员 2 阶（升阶光环关 0 阶避光环）+ 满宝可方块
  if (normTier === "low") {
    const prereqLegends = isStory ? new Set() : computePrerequisiteLegendIds(gameData, modeContext);
    const lowFilters = {
      ...userFilters,
      include_legends: false,
      allow_wild_starters: !isStory ? true : Boolean(userFilters.allow_wild_starters),
      no_night: false,
      no_day: false,
      no_weather: false,
      no_season_locked: false,
      no_tide_locked: false,
      exclude_casino: false,
      exclude_daily: false,
      exclude_expensive: false,
      exclude_phenom: false,
      exclude_underground: false,
      exclude_quest_static: false,
      min_encounter_rate: 0,
      min_catch_rate: 0,
      pool_scope: isStory ? "upto" : "all",
    };
    const std = resolveStandardOrigins(gameData, reachIndex, modeContext, lowFilters);
    const lowRank = isStory || hasRankAura ? 0 : 2;
    const seen = new Set();
    const pool = [];
    const pushLowMon = (sp) => {
      if (
        isExcludedSpecial(sp) ||
        sp.is_unown ||
        TUESDAY_SUPREME_MEGA_IDS.has(sp.id) ||
        (!allowRegularMegas && sp.is_mega) ||
        sp.legendary ||
        sp.mythical ||
        isCosmeticRedundant(sp.id) ||
        !passesCandyDexCap(sp) ||
        seen.has(sp.id)
      ) {
        return;
      }
      seen.add(sp.id);
      const preferSpd = !isStory && isArceusCapture && sp.types.includes("ghost");
      const taste = isStory
        ? allowStoryTaste
          ? makeOptimalTaste(sp, false)
          : null
        : makeOptimalTaste(sp, preferSpd);
      pool.push({
        id: sp.id,
        level: std.levelCap,
        shiny: false,
        rank: lowRank,
        taste,
        ban: [],
      });
    };

    for (const o of std.origins) {
      const sp = gameData.pokemonById.get(o.id);
      if (sp) pushLowMon(sp);
    }
    if (!isStory) {
      for (const sp of gameData.pokemon) {
        pushLowMon(sp);
      }
      for (const pid of prereqLegends) {
        const sp = gameData.pokemonById.get(pid);
        if (
          isExcludedSpecial(sp) ||
          sp.is_mega ||
          TUESDAY_SUPREME_MEGA_IDS.has(pid) ||
          !passesCandyDexCap(sp) ||
          seen.has(pid)
        ) {
          continue;
        }
        seen.add(pid);
        const preferSpd = isArceusCapture && sp.types.includes("ghost");
        pool.push({
          id: pid,
          level: std.levelCap,
          shiny: false,
          rank: lowRank,
          taste: makeOptimalTaste(sp, preferSpd),
          ban: [],
        });
      }
    }

    const legNote = prereqLegends.size > 0 ? "非传说(+必经前置)" : "非传说";
    const megaNote = allowRegularMegas ? "1常规超级" : "无超级进化";
    const rankNote = isStory ? "0阶" : hasRankAura ? "0阶避光环" : "2阶";
    const tasteNote = isStory && !allowStoryTaste ? "" : " + 满宝可方块";
    return {
      tier: "low",
      label: "平民档",
      subLabel: `${legNote} · ${megaNote} · 非异色 · ${rankNote}${tasteNote}`,
      pool,
      speciesCount: seen.size,
      allyShinyBonus: 0.1,
      origins: std.origins,
      constraints: {
        max_legends: prereqLegends.size > 0 ? defaultMaxLegends : 0,
        max_megas: maxRegularMegas,
        no_duplicate_species: true,
        allow_shiny_pair: false,
        respect_single_form: true,
        respect_team_apart: true,
        base_only: isStory,
        max_high_rank_slots: -1,
        high_rank_threshold: 3,
        forbid_status_role_high_rank: false,
        max_high_rank_per_wave: -1,
        exclusive_groups: isStory ? std.exclusiveGroups : [],
      },
      levelCap: std.levelCap,
    };
  }

  const tierMaxLegends = isStory ? 0 : defaultMaxLegends;
  const sharedFilters = {
    ...userFilters,
    include_legends: tierMaxLegends !== 0,
    allow_wild_starters: true,
    no_night: false,
    no_day: false,
    no_weather: false,
    no_season_locked: false,
    no_tide_locked: false,
    exclude_casino: false,
    exclude_daily: false,
    exclude_expensive: false,
    exclude_phenom: false,
    exclude_underground: false,
    exclude_quest_static: false,
    min_encounter_rate: 0,
    min_catch_rate: 0,
    pool_scope: isStory ? "upto" : "all",
  };
  const std = resolveStandardOrigins(gameData, reachIndex, modeContext, sharedFilters);
  const legTag =
    tierMaxLegends === 0 ? "无传说" : tierMaxLegends < 0 ? "常规传说" : `限${tierMaxLegends}常规传说`;
  const megaTag = allowRegularMegas ? "1常规超级" : "无超级进化";

  // 2. 中配档（mid）：非异色 · 常规传说 + 限 1 常规超级（禁 8 只周二至尊）· 直伤主力 5 阶（限额）+ 其余/辅助 3 阶（光环关可 0 阶）+ 满方块
  if (normTier === "mid") {
    const carryCap = isStory ? -1 : resolveMidCarrySlotCap(modeContext.mode);
    const candidateRanks = isStory ? [0] : hasRankAura ? [0, 3, 5] : [3, 5];
    const seen = new Set();
    const pool = [];
    const pushMidSpecies = (sp) => {
      if (
        isExcludedSpecial(sp) ||
        sp.is_unown ||
        TUESDAY_SUPREME_MEGA_IDS.has(sp.id) ||
        (!allowRegularMegas && sp.is_mega) ||
        isCosmeticRedundant(sp.id) ||
        blockedLegends.has(sp.id) ||
        !passesCandyDexCap(sp) ||
        seen.has(sp.id)
      ) {
        return;
      }
      if (tierMaxLegends === 0 && (sp.legendary || sp.mythical)) return;
      seen.add(sp.id);
      const preferSpd = !isStory && isArceusCapture && sp.types.includes("ghost");
      const taste = isStory
        ? allowStoryTaste
          ? makeOptimalTaste(sp, false)
          : null
        : makeOptimalTaste(sp, preferSpd);
      for (const rk of candidateRanks) {
        pool.push({
          id: sp.id,
          level: std.levelCap,
          shiny: false,
          rank: rk,
          taste,
          ban: [],
        });
      }
    };

    for (const o of std.origins) {
      const sp = gameData.pokemonById.get(o.id);
      if (sp) pushMidSpecies(sp);
    }
    if (!isStory) {
      for (const sp of gameData.pokemon) {
        pushMidSpecies(sp);
      }
    }

    const capUnit = modeContext.mode === "world_boss" ? "只/队" : "只";
    const supRankTxt = hasRankAura ? "3或0阶" : "3阶";
    const midSubLabel = isStory
      ? allowStoryTaste
        ? "本章全阵容 · 非异色 · 0阶 + 满宝可方块"
        : "本章全阵容 · 非异色 · 0阶"
      : `${legTag}/${megaTag}(禁周二至尊) · 非异色 · 主力5阶(限${carryCap}${capUnit})+其余${supRankTxt} + 满宝可方块`;
    return {
      tier: "mid",
      label: "中配档",
      subLabel: midSubLabel,
      pool,
      speciesCount: seen.size,
      allyShinyBonus: 0.1,
      origins: std.origins,
      constraints: {
        max_legends: tierMaxLegends,
        max_megas: maxRegularMegas,
        no_duplicate_species: true,
        allow_shiny_pair: false,
        respect_single_form: true,
        respect_team_apart: true,
        base_only: false,
        max_high_rank_slots: modeContext.mode === "world_boss" ? -1 : carryCap,
        high_rank_threshold: 3,
        forbid_status_role_high_rank: !isStory,
        max_high_rank_per_wave: modeContext.mode === "world_boss" ? carryCap : -1,
        exclusive_groups: isStory ? std.exclusiveGroups : [],
      },
      levelCap: std.levelCap,
    };
  }

  // 3. 高配档（high）：非传说全异色（剔除锁闪，+10% 异色图鉴加成）+ 常规传说非异色 · 全员 5 阶 + 满方块 · 限 1 常规超级 · 禁 8 只周二至尊
  const highRank = isStory ? 0 : 5;
  const seen = new Set();
  const pool = [];
  const pushHighSpecies = (sp) => {
    if (
      isExcludedSpecial(sp) ||
      sp.is_unown ||
      TUESDAY_SUPREME_MEGA_IDS.has(sp.id) ||
      (!allowRegularMegas && sp.is_mega) ||
      isCosmeticRedundant(sp.id) ||
      blockedLegends.has(sp.id) ||
      !passesCandyDexCap(sp) ||
      seen.has(sp.id)
    ) {
      return;
    }
    const isLeg = Boolean(sp.legendary || sp.mythical);
    if (tierMaxLegends === 0 && isLeg) return;
    seen.add(sp.id);
    const monShiny = !isStory && !isLeg && !isSpeciesShinyLocked(sp);
    const preferSpd = !isStory && isArceusCapture && sp.types.includes("ghost");
    const taste = isStory
      ? allowStoryTaste
        ? makeOptimalTaste(sp, false)
        : null
      : makeOptimalTaste(sp, preferSpd);
    pool.push({
      id: sp.id,
      level: std.levelCap,
      shiny: monShiny,
      ...(monShiny ? { shiny_bonus: 0.1 } : {}),
      rank: highRank,
      taste,
      ban: [],
    });
  };

  for (const o of std.origins) {
    const sp = gameData.pokemonById.get(o.id);
    if (sp) pushHighSpecies(sp);
  }
  if (!isStory) {
    for (const sp of gameData.pokemon) {
      pushHighSpecies(sp);
    }
  }

  const highSubLabel = isStory
    ? "本章全阵容 · 0阶"
    : `非传说全异色(+10%) + ${legTag}非异色 · ${megaTag}(禁周二至尊) · 全员5阶 + 满宝可方块`;
  return {
    tier: "high",
    label: "高配档",
    subLabel: highSubLabel,
    pool,
    speciesCount: seen.size,
    allyShinyBonus: 0.1,
    origins: std.origins,
    constraints: {
      max_legends: tierMaxLegends,
      max_megas: maxRegularMegas,
      no_duplicate_species: true,
      allow_shiny_pair: false,
      respect_single_form: true,
      respect_team_apart: true,
      base_only: false,
      max_high_rank_slots: -1,
      high_rank_threshold: 3,
      forbid_status_role_high_rank: false,
      max_high_rank_per_wave: -1,
      exclusive_groups: isStory ? std.exclusiveGroups : [],
    },
    levelCap: std.levelCap,
  };
}
