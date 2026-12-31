/**
 * 神奥地下通道多槽统筹规划模块（基于 C++/WASM workerPool 并发执行，零 JS 战斗循环）。
 */

import {
  UG_VALID_START_FLOORS,
  calcTowerMonSixStatSum,
  createCustomMonEntry,
  getLearnableStatusMoves,
  getUnequippedBaseId,
  hasEffectiveDamagingMove,
  hasMegaStoneForMon,
  normalizeUgPlannerState,
  resolveMonShinyBonus,
} from "./custom_box.js?v=017d4c3c17";
import { summarizeCustomGrowthDiffs, toEngineMonSpec } from "./custom_engine.js?v=017d4c3c17";
import { TYPE_LABELS_ZH, resolveEffectiveIsNight } from "./modes.js?v=017d4c3c17";
import { areMonsTeamApart, clampInt, formatDexBadgeCode } from "./utils.js?v=017d4c3c17";

export const UG_GEM_SHARD_PRICES = [100, 170, 340, 1000, 5000];
export const UG_RARE_CANDY_SHARD_VALUE = 10;
export const UG_UNCOLLECTED_PLATE_SHARD_VALUE = 1000;
export const UG_UNCOLLECTED_EVO_SHARD_VALUE = 340;

const UG_SINNOH_EVO_TARGETS = [
  [113],
  [464],
  [466],
  [467],
  [477],
  [461],
  [472],
];

const UG_CROSS_EVO_TARGETS = [
  [[186, 199], 251],
  [[208, 212], 251],
  [[230], 251],
  [[350], 386],
  [[367], 386],
  [[368], 386],
];

export function getCandidateUndergroundStartFloors(maxStartFloor = 150) {
  const cap = Math.max(1, Math.trunc(Number(maxStartFloor) || 150));
  const list = UG_VALID_START_FLOORS.filter((f) => f <= cap);
  return list.length ? list : [1];
}

export function computeUndergroundTripValue(expectedLoot, options = {}) {
  const loot = expectedLoot && typeof expectedLoot === "object" ? expectedLoot : {};
  const kalosUnlocked = options.kalosUnlocked !== undefined ? Boolean(options.kalosUnlocked) : true;
  const hasUncollectedPlates = Boolean(options.hasUncollectedPlates);
  const evoSinnohRatio = Math.max(0, Math.min(1, Number(options.uncollectedEvoSinnohRatio) || 0));
  const evoCrossRatio = Math.max(0, Math.min(1, Number(options.uncollectedEvoCrossRatio) || 0));

  const shardsValue = Number(loot.shards) || 0;
  const lowTierGeodesValue =
    UG_GEM_SHARD_PRICES[0] * (Number(loot.geode_common) || 0) +
    UG_GEM_SHARD_PRICES[1] * (Number(loot.geode_uncommon) || 0) +
    UG_GEM_SHARD_PRICES[2] * (Number(loot.geode_rare) || 0) +
    UG_GEM_SHARD_PRICES[3] * (Number(loot.geode_legend) || 0);
  const megaGeodeValue = UG_GEM_SHARD_PRICES[4] * (Number(loot.geode_mega) || 0);
  const rareCandyValue = UG_RARE_CANDY_SHARD_VALUE * (Number(loot.rare_candy) || 0);
  const plateValue = hasUncollectedPlates ? UG_UNCOLLECTED_PLATE_SHARD_VALUE * (Number(loot.plate) || 0) : 0;
  const evoValue =
    UG_UNCOLLECTED_EVO_SHARD_VALUE * evoSinnohRatio * (Number(loot.evo_sinnoh) || 0) +
    UG_UNCOLLECTED_EVO_SHARD_VALUE * evoCrossRatio * (Number(loot.evo_cross) || 0);

  const lootBonus = Math.max(0, Number(options.lootBonus) || 0);
  const bonusMult = 1 + lootBonus;
  return (shardsValue + rareCandyValue + evoValue) * bonusMult + lowTierGeodesValue + megaGeodeValue + plateValue;
}

export function summarizeUndergroundExpectedLoot(expectedLoot, options = {}) {
  const loot = expectedLoot && typeof expectedLoot === "object" ? expectedLoot : {};
  const kalosUnlocked = options.kalosUnlocked !== undefined ? Boolean(options.kalosUnlocked) : true;
  const lootBonus = Math.max(0, Number(options.lootBonus) || 0);
  const bonusMult = 1 + lootBonus;
  const shards = (Number(loot.shards) || 0) * bonusMult;
  const rareCandy = (Number(loot.rare_candy) || 0) * bonusMult;
  const g0 = Number(loot.geode_common) || 0;
  const g1 = Number(loot.geode_uncommon) || 0;
  const g2 = Number(loot.geode_rare) || 0;
  const g3 = Number(loot.geode_legend) || 0;
  const g4 = Number(loot.geode_mega) || 0;
  const totalGeodes = g0 + g1 + g2 + g3 + g4;
  return {
    shards,
    rareCandy,
    geodes: [g0, g1, g2, g3, g4],
    totalGeodes,
    legendGeodes: g3,
    megaGeodes: g4,
    highGeodes: g3 + g4,
    lootBonus,
  };
}

export function formatUndergroundGeodeBreakdownZh(summary) {
  if (!summary) return "0.0";
  const totalText = Number(summary.totalGeodes || 0).toFixed(1);
  const parts = [];
  if (Number(summary.legendGeodes || 0) >= 0.05) parts.push(`传说 ${Number(summary.legendGeodes).toFixed(1)}`);
  if (Number(summary.megaGeodes || 0) >= 0.05) parts.push(`至尊 ${Number(summary.megaGeodes).toFixed(2)}`);
  return parts.length ? `${totalText}（${parts.join(" / ")}）` : totalText;
}

export function formatUndergroundDurationZh(durationMin) {
  const totalMinutes = Math.max(1, Math.round(Number(durationMin) || 0));
  if (totalMinutes < 60) return `约 ${totalMinutes} 分钟`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `约 ${hours} 小时 ${minutes} 分钟`;
}

export function selectOptimalUndergroundStartFloor(floorEvals, options = {}) {
  const list = Array.isArray(floorEvals)
    ? floorEvals
        .map((entry) => ({
          ...entry,
          startFloor: Math.max(1, Math.trunc(Number(entry?.startFloor ?? entry?.start_floor) || 1)),
          value: Math.max(0, Number(entry?.value) || 0),
          durationMin: Math.max(0, Number(entry?.durationMin ?? entry?.avg_duration_min) || 0),
          avgFloor: Number(entry?.avgFloor ?? entry?.avg_floor) || 0,
        }))
        .sort((a, b) => a.startFloor - b.startFloor)
    : [];
  if (!list.length) return null;

  const objective = options.objective === "depth" ? "depth" : "value";
  const minRatio = options.minValueRatio != null ? Number(options.minValueRatio) : 0.95;
  const nearMin = options.nearDurationMin != null ? Number(options.nearDurationMin) : 0.5;
  let maxAvgFloor = 0;
  for (const item of list) {
    if (item.avgFloor > maxAvgFloor) maxAvgFloor = item.avgFloor;
  }
  const workingList =
    objective === "depth" && maxAvgFloor > 0
      ? list.filter((entry) => entry.avgFloor >= maxAvgFloor - 0.5 - 1e-9)
      : list;

  let maxValue = 0;
  for (const item of workingList) {
    if (item.value > maxValue) maxValue = item.value;
  }
  if (!(maxValue > 0)) {
    const fallback = workingList[0] || list[0];
    return {
      recommendedFloor: fallback.startFloor,
      durationMin: fallback.durationMin,
      durationText: formatUndergroundDurationZh(fallback.durationMin),
      value: fallback.value,
      maxValue: 0,
      thresholdValue: 0,
      qualifiedFloors: [fallback.startFloor],
      evaluations: list,
    };
  }

  const thresholdValue = maxValue * minRatio - 1e-9;
  const qualified = workingList.filter((entry) => entry.value >= thresholdValue);
  let best = qualified[0];
  for (let i = 1; i < qualified.length; i++) {
    const candidate = qualified[i];
    const bestRounded = Math.max(1, Math.round(best.durationMin));
    const candidateRounded = Math.max(1, Math.round(candidate.durationMin));
    const isNearDuration =
      bestRounded === candidateRounded || Math.abs(candidate.durationMin - best.durationMin) <= nearMin;
    if (isNearDuration) {
      if (candidate.startFloor > best.startFloor) best = candidate;
    } else if (candidate.durationMin < best.durationMin) {
      best = candidate;
    }
  }

  return {
    recommendedFloor: best.startFloor,
    durationMin: best.durationMin,
    durationText: formatUndergroundDurationZh(best.durationMin),
    value: best.value,
    maxValue,
    thresholdValue: maxValue * minRatio,
    qualifiedFloors: qualified.map((entry) => entry.startFloor),
    evaluations: list,
  };
}

export function ugTeamIsLegalForWeb(team, gameData) {
  if (!Array.isArray(team) || team.length !== 3 || !gameData?.pokemonById) return false;
  let megaCount = 0;
  const seenPhys = new Set();
  const seenSpecies = new Set();
  const seenSingle = new Set();
  for (let i = 0; i < team.length; i++) {
    const mon = team[i];
    const sp = gameData.pokemonById.get(Number(mon?.id));
    if (!sp) return false;
    const physUid = String(mon?.source_uid || mon?.boxUid || mon?.uid || "");
    if (physUid) {
      if (seenPhys.has(physUid)) return false;
      seenPhys.add(physUid);
    }
    if (sp.is_mega) {
      megaCount++;
      if (megaCount > 1) return false;
    }
    const dupKey =
      sp.is_mega || sp.single_group > 0 ? String(sp.id) : `${sp.id}:${mon.shiny ? 1 : 0}`;
    if (seenSpecies.has(dupKey)) return false;
    seenSpecies.add(dupKey);
    if (sp.single_group > 0) {
      if (seenSingle.has(sp.single_group)) return false;
      seenSingle.add(sp.single_group);
    }
    for (let j = 0; j < i; j++) {
      if (areMonsTeamApart(sp.id, Number(team[j]?.id), gameData)) return false;
    }
  }
  return true;
}

function resolveThemeMeta(themeKey, gameData) {
  const ugList = gameData?.side_modes?.underground_themes || [];
  const found =
    ugList.find((u) => u.key === themeKey) ||
    ugList[0] || {
      key: themeKey || "galleries",
      name_zh: "坑道",
      types: ["normal", "bug", "flying"],
    };
  return {
    themeKey: found.key,
    themeNameZh: found.name_zh || found.key,
    themeTypes: Array.isArray(found.types) && found.types.length ? found.types.slice() : ["normal", "bug", "flying"],
    themeTypesLabel: (found.types || []).map((t) => TYPE_LABELS_ZH[t] || t).join("/"),
  };
}

export function detectBoxCollectionContext(importedBox, maxDex, cfgSnapshot, customState = null) {
  const kalosUnlocked = maxDex >= 650;
  let hasArceus = false;
  const ownedPlates = new Set();
  const ownedIds = new Set();
  for (const mon of importedBox) {
    const id = Number(mon?.id);
    if (Number.isInteger(id) && id > 0) ownedIds.add(id);
    if (id === 493 || (id >= 49301 && id <= 49317)) {
      hasArceus = true;
      if (id >= 49301 && id <= 49317) ownedPlates.add(id);
    }
  }
  if (Array.isArray(customState?.ownedPlates?.ids)) {
    for (const pid of customState.ownedPlates.ids) {
      const n = Math.trunc(Number(pid));
      if (n >= 49301 && n <= 49317) ownedPlates.add(n);
    }
  }
  const arceusUnlocked =
    cfgSnapshot?.ugArceusOut !== undefined ? Boolean(cfgSnapshot.ugArceusOut) : hasArceus;
  const totalPlates = 17;
  const hasUncollectedPlates = arceusUnlocked && ownedPlates.size < totalPlates;

  let sinnohMissing = 0;
  for (const targetIds of UG_SINNOH_EVO_TARGETS) {
    if (!targetIds.some((tid) => ownedIds.has(tid))) sinnohMissing++;
  }
  const uncollectedEvoSinnohRatio = UG_SINNOH_EVO_TARGETS.length
    ? sinnohMissing / UG_SINNOH_EVO_TARGETS.length
    : 0;

  let crossEligible = 0;
  let crossMissing = 0;
  for (const [targetIds, reqDex] of UG_CROSS_EVO_TARGETS) {
    if (maxDex < reqDex) continue;
    crossEligible++;
    if (!targetIds.some((tid) => ownedIds.has(tid))) crossMissing++;
  }
  const uncollectedEvoCrossRatio = crossEligible > 0 ? crossMissing / crossEligible : 0;

  return {
    kalosUnlocked,
    arceusUnlocked,
    hasUncollectedPlates,
    uncollectedEvoSinnohRatio,
    uncollectedEvoCrossRatio,
  };
}

async function evaluateTeamAcrossStartFloorsWasm({
  team,
  themeTypes,
  candidateFloors,
  maxFloor,
  maxDex,
  isNight,
  arceusUnlocked,
  kalosUnlocked,
  hasUncollectedPlates,
  uncollectedEvoSinnohRatio = 0,
  uncollectedEvoCrossRatio = 0,
  regionXpMult = 0,
  allyLevelCap = 0,
  shinyBonus,
  runs,
  seed,
  objective,
  workerPool,
}) {
  const floors = Array.isArray(candidateFloors) && candidateFloors.length ? candidateFloors : [1];
  const sims = await Promise.all(
    floors.map((startFloor) =>
      workerPool.call({
        mode: "simulate_underground",
        team,
        theme_types: themeTypes,
        start_floor: startFloor,
        max_floor: maxFloor,
        max_dex: maxDex,
        is_night: isNight,
        arceus_unlocked: arceusUnlocked,
        official_duration: true,
        ...(regionXpMult > 0 ? { region_xp_mult: regionXpMult } : {}),
        ...(allyLevelCap > 0 ? { ally_level_cap: allyLevelCap } : {}),
        ally_shiny_bonus: shinyBonus,
        runs,
        seed,
      })
    )
  );
  const evaluations = floors.map((startFloor, idx) => {
    const sim = sims[idx] || {};
    const value = computeUndergroundTripValue(sim.expected_loot, {
      kalosUnlocked,
      hasUncollectedPlates,
      uncollectedEvoSinnohRatio,
      uncollectedEvoCrossRatio,
    });
    return {
      startFloor,
      value,
      durationMin: Number(sim.avg_duration_min) || 0,
      avgFloor: Number(sim.avg_floor) || 0,
      p10Floor: Number(sim.p10_floor) || 0,
      p15Floor: Number(sim.p15_floor ?? sim.p10_floor) || 0,
      p20Floor: Number(sim.p20_floor ?? sim.p10_floor) || 0,
      p90Floor: Number(sim.p90_floor) || 0,
      expectedLoot: sim.expected_loot || null,
    };
  });
  return selectOptimalUndergroundStartFloor(evaluations, { objective });
}

async function scorePoolForBayWasm({
  pool,
  bayInfo,
  candidateFloors,
  maxFloor,
  maxDex,
  isNight,
  arceusUnlocked,
  kalosUnlocked,
  hasUncollectedPlates,
  uncollectedEvoSinnohRatio = 0,
  uncollectedEvoCrossRatio = 0,
  regionXpMult = 0,
  allyLevelCap = 0,
  shinyBonus,
  searchMode,
  growthPayload,
  recRuns,
  adviceRuns,
  objective,
  seed,
  workerPool,
}) {
  const physSet = new Set(pool.map((c) => c.source_uid));
  if (physSet.size < 3) return null;
  const rec = await workerPool.call({
    mode: "recommend_underground",
    candidate_pool: pool,
    excluded_uids: [],
    theme_types: bayInfo.themeTypes,
    start_floor: candidateFloors[0] || 1,
    max_floor: maxFloor,
    max_dex: maxDex,
    is_night: isNight,
    arceus_unlocked: arceusUnlocked,
    official_duration: true,
    ...(regionXpMult > 0 ? { region_xp_mult: regionXpMult } : {}),
    ...(allyLevelCap > 0 ? { ally_level_cap: allyLevelCap } : {}),
    ally_shiny_bonus: shinyBonus,
    max_legends: -1,
    max_megas: 1,
    respect_team_apart: true,
    allow_shiny_pair: true,
    base_only: false,
    optimize_bans: true,
    search_depth: searchMode,
    final_runs: recRuns,
    seed: seed + bayInfo.bay * 31,
    ...(growthPayload ? { growth: growthPayload } : {}),
  });
  const team = Array.isArray(rec?.team) ? rec.team : [];
  if (team.length < 3) return null;
  const advice = await evaluateTeamAcrossStartFloorsWasm({
    team,
    themeTypes: bayInfo.themeTypes,
    candidateFloors,
    maxFloor,
    maxDex,
    isNight,
    arceusUnlocked,
    kalosUnlocked,
    hasUncollectedPlates,
    uncollectedEvoSinnohRatio,
    uncollectedEvoCrossRatio,
    regionXpMult,
    allyLevelCap,
    shinyBonus,
    runs: adviceRuns,
    seed: seed + bayInfo.bay * 31,
    objective,
    workerPool,
  });
  const pickedEval =
    advice?.evaluations?.find((e) => e.startFloor === advice.recommendedFloor) ||
    advice?.evaluations?.[0] ||
    null;
  return {
    team,
    advice,
    value: Number(pickedEval?.value ?? advice?.value ?? 0),
    avgFloor: Number(pickedEval?.avgFloor ?? 0),
  };
}

function mapRawTeamToRosterAndSpecs(rawTeam, candMeta, boxByUid, customState, gameData) {
  const rosterEntries = [];
  const engineTeam = [];
  for (const tm of rawTeam) {
    const meta =
      Number.isInteger(tm.cand_idx) && tm.cand_idx >= 0 && tm.cand_idx < candMeta.length
        ? candMeta[tm.cand_idx]
        : null;
    const physUid =
      meta?.boxMon?.uid ||
      tm.source_uid ||
      (typeof tm.uid === "string" ? tm.uid.replace(/:unequip$/, "") : "");
    const src = meta?.boxMon || (physUid ? boxByUid.get(physUid) : null) || null;
    let unequipFromMegaId = Number(meta?.unequipFromMegaId || tm.unequipFromMegaId || 0);
    if (!unequipFromMegaId && tm.unequip_mega && src && getUnequippedBaseId(src, gameData) === Number(tm.id)) {
      unequipFromMegaId = Number(src.id);
    }
    const origLv = Number(tm.orig_level ?? tm.origLevel ?? src?.level ?? 0);
    const origRk =
      tm.orig_rank !== undefined
        ? Number(tm.orig_rank)
        : tm.origRank !== undefined
          ? Number(tm.origRank)
          : src
            ? Number(src.rank)
            : -1;
    const effLv = clampInt(tm.level ?? src?.level ?? 100, 1, 100, 100);
    const effRk = clampInt(tm.rank ?? src?.rank ?? 0, 0, 5, 0);
    const keepOrigLv = origLv > 0 && effLv > origLv ? origLv : undefined;
    const keepOrigRk = origRk >= 0 && effRk > origRk ? origRk : undefined;
    const ban = Array.isArray(tm.ban) ? [...new Set(tm.ban.map(String).filter(Boolean))] : [];

    const rosterMon = createCustomMonEntry(tm.id, {
      boxUid: src?.uid || physUid || "",
      unequipFromMegaId,
      level: effLv,
      rank: effRk,
      origLevel: keepOrigLv,
      origRank: keepOrigRk,
      xp: keepOrigLv ? 0 : Math.max(0, Math.trunc(Number(src?.xp ?? tm.xp ?? 0))),
      shiny: Boolean(src ? src.shiny : tm.shiny),
      taste: src?.taste ?? tm.taste ?? null,
      ban,
      enabled: true,
    });
    rosterEntries.push(rosterMon);

    const spec = toEngineMonSpec(rosterMon, customState, gameData);
    engineTeam.push({
      ...spec,
      uid: rosterMon.boxUid || rosterMon.uid,
      source_uid: rosterMon.boxUid || rosterMon.uid,
      ...(keepOrigLv ? { origLevel: keepOrigLv, orig_level: keepOrigLv } : {}),
      ...(keepOrigRk !== undefined ? { origRank: keepOrigRk, orig_rank: keepOrigRk } : {}),
      unequip_mega: Boolean(unequipFromMegaId > 0),
      unequipFromMegaId,
    });
  }
  return { rosterEntries, engineTeam };
}

async function refineBayBansAndBuildNotes({
  rosterEntries,
  engineTeam,
  bayInfo,
  recommendedFloor,
  maxFloor,
  maxDex,
  isNight,
  arceusUnlocked,
  kalosUnlocked,
  hasUncollectedPlates,
  uncollectedEvoSinnohRatio = 0,
  uncollectedEvoCrossRatio = 0,
  regionXpMult = 0,
  allyLevelCap = 0,
  shinyBonus,
  runs,
  seed,
  gameData,
  workerPool,
}) {
  let curTeam = engineTeam.map((m) => ({ ...m, ban: [...(m.ban || [])] }));
  const evalAtStart = async (teamToEval) => {
    const sim = await workerPool.call({
      mode: "simulate_underground",
      team: teamToEval,
      theme_types: bayInfo.themeTypes,
      start_floor: recommendedFloor,
      max_floor: maxFloor,
      max_dex: maxDex,
      is_night: isNight,
      arceus_unlocked: arceusUnlocked,
      official_duration: true,
      ...(regionXpMult > 0 ? { region_xp_mult: regionXpMult } : {}),
      ...(allyLevelCap > 0 ? { ally_level_cap: allyLevelCap } : {}),
      ally_shiny_bonus: shinyBonus,
      runs,
      seed,
    });
    return {
      sim,
      avgFloor: Number(sim?.avg_floor) || 0,
      value: computeUndergroundTripValue(sim?.expected_loot, {
        kalosUnlocked,
        hasUncollectedPlates,
        uncollectedEvoSinnohRatio,
        uncollectedEvoCrossRatio,
      }),
    };
  };

  let curEval = await evalAtStart(curTeam);
  // 1-pass status-move coordinate polish & redundant-ban pruning (against BOX live bans)
  for (let i = 0; i < curTeam.length; i++) {
    const mon = curTeam[i];
    const sp = gameData.pokemonById.get(Number(mon.id));
    if (!sp) continue;
    const statusMoves = getLearnableStatusMoves(sp, mon.level, gameData);
    if (!statusMoves.length) continue;
    for (const sm of statusMoves) {
      const curSet = new Set(mon.ban || []);
      const wasBanned = curSet.has(sm.key);
      const trialBan = wasBanned ? [...curSet].filter((k) => k !== sm.key) : [...curSet, sm.key];
      if (!hasEffectiveDamagingMove(sp, mon.level, trialBan, gameData)) continue;
      const trialTeam = curTeam.map((x, idx) => (idx === i ? { ...x, ban: trialBan } : x));
      const trialEval = await evalAtStart(trialTeam);
      if (wasBanned) {
        // Drop redundant ban if unbanning does not lose floor/value
        if (trialEval.avgFloor >= curEval.avgFloor - 0.3 && trialEval.value >= curEval.value * 0.995) {
          curTeam = trialTeam;
          curEval = trialEval;
        }
      } else if (trialEval.avgFloor > curEval.avgFloor + 1.0 || trialEval.value > curEval.value * 1.015) {
        curTeam = trialTeam;
        curEval = trialEval;
      }
    }
  }

  const nextRosterEntries = rosterEntries.map((rm, idx) => ({
    ...rm,
    ban: [...(curTeam[idx]?.ban || [])],
  }));

  const banNotes = [];
  for (const rm of nextRosterEntries) {
    if (!rm.ban?.length) continue;
    const sp = gameData.pokemonById.get(Number(rm.id));
    if (!sp) continue;
    const statusMap = new Map(getLearnableStatusMoves(sp, rm.level, gameData).map((m) => [m.key, m.name_zh]));
    const bannedNames = rm.ban.map((k) => statusMap.get(k) || gameData.moves?.[k]?.name_zh || k).filter(Boolean);
    if (bannedNames.length) {
      banNotes.push(`${formatDexBadgeCode(sp, gameData)} ${sp.name_zh}：禁用「${bannedNames.join("、")}」`);
    }
  }

  return {
    rosterEntries: nextRosterEntries,
    engineTeam: curTeam,
    banNotes,
  };
}

export async function planUndergroundBaysWasm({
  customState,
  modeCtx,
  cfgSnapshot,
  gameData,
  workerPool,
  onProgress,
}) {
  const box = Array.isArray(customState?.importedBox) ? customState.importedBox : [];
  if (!box.length) {
    throw new Error("请先在「BOX 管理」从油猴脚本导入个人 BOX，再执行地下通道多槽统筹规划");
  }

  const ugPlanner = normalizeUgPlannerState(customState.ugPlanner, gameData);
  const strategy = ugPlanner.strategy === "max_depth" ? "max_depth" : "total_value";
  const remainingRuns = clampInt(ugPlanner.remainingRuns, 1, 10, 8);
  const candidateFloors = getCandidateUndergroundStartFloors(ugPlanner.maxStartFloor);

  const searchMode = customState.autoTeamSearchMode === "deep" ? "deep" : "standard";
  const isDeep = searchMode === "deep";
  const recRuns = isDeep ? 45 : 22;
  const adviceRuns = isDeep ? 36 : 18;
  const swapRuns = isDeep ? 28 : 14;
  const finalRuns = 200;

  const allowLv = Boolean(customState.autoTeamLv100 || customState.autoTeamAllowLevelUp);
  const allowRk = Boolean(customState.autoTeamAllowRankUp);
  const allowUnequipMega = Boolean(customState.autoTeamAllowUnequipMega);
  const growthPayload =
    allowLv || allowRk
      ? {
          allow_level_up: allowLv,
          allow_rank_up: allowRk,
          region_xp_mult: 1.35,
        }
      : null;

  const maxFloor = Math.min(
    Number(gameData?.config?.UNDERGROUND?.FLOORS) || 1000,
    Math.max(100, Number(cfgSnapshot?.ugMaxFloor || modeCtx?.ugMaxFloorResolved) || 1000)
  );
  const maxDex = Number(cfgSnapshot?.ugMaxDex ?? modeCtx?.maxDexId) || gameData.maxImplementedDex || 721;
  const isNight = false;
  const regionXpMult = Number(modeCtx?.ugRegionXpMult ?? cfgSnapshot?.ugRegionXpMult) || 0;
  const allyLevelCap = Number(modeCtx?.ugAllyLevelCap ?? cfgSnapshot?.ugAllyLevelCap) || 0;
  const shinyBonus = Number(customState.allyShinyBonus ?? 0.2);
  const {
    kalosUnlocked,
    arceusUnlocked,
    hasUncollectedPlates,
    uncollectedEvoSinnohRatio,
    uncollectedEvoCrossRatio,
  } = detectBoxCollectionContext(box, maxDex, cfgSnapshot, customState);

  const ugExcludedSet = new Set(
    (Array.isArray(customState.ugExcludedUids) ? customState.ugExcludedUids : [])
      .map((u) => String(u || "").trim())
      .filter(Boolean)
  );

  const boxByUid = new Map();
  const candidatePool = [];
  const candMeta = [];
  const physPowerMap = new Map();

  // ---- 好友借出宠物（PokeBoom 2026-12-31 上线）----
  // 游戏规则：地下通道每支队伍最多借 1 只（借入槽位回程 ₽/碎片/道具 ×(1+友谊加成)，晶洞数量不变）；
  // 同一只借出宠物只能用于 1 个槽（不能同时在两处挖矿）。借出池来自油猴导出的 `## 好友借出`（状态=可借 才参与）。
  // 借来的超级形态自带形态，不需要我们自己的超级石 → 不走 hasMegaStoneForMon 过滤。
  const loanCandidates = [];
  if (customState?.useFriendLoans !== false) {
    const rawLoans = Array.isArray(customState.importedLoans) ? customState.importedLoans : [];
    for (const ln of rawLoans) {
      if (!ln || ln.available === false) continue;
      const id = Number(ln.id);
      if (!Number.isInteger(id) || !gameData.pokemonById.has(id)) continue;
      const loanUid = String(ln.uid || `loan_${loanCandidates.length + 1}_${id}`);
      const loanMon = createCustomMonEntry(id, {
        uid: loanUid,
        boxUid: loanUid,
        level: ln.level,
        rank: ln.rank,
        shiny: ln.shiny,
        taste: ln.taste,
        ban: [],
        enabled: true,
      });
      loanCandidates.push({
        uid: loanUid,
        boxMon: loanMon,
        spec: {
          ...toEngineMonSpec(loanMon, customState, gameData),
          uid: loanUid,
          source_uid: loanUid,
        },
        loan: {
          uid: loanUid,
          owner: ln.owner || "",
          tier: ln.tier || "",
          bonus: Math.max(0, Number(ln.bonus) || 0),
          reg: ln.reg || "",
        },
      });
    }
  }
  const loanByUid = new Map(loanCandidates.map((lc) => [lc.uid, lc]));
  for (const lc of loanCandidates) boxByUid.set(lc.uid, lc.boxMon);

  for (let idx = 0; idx < box.length; idx++) {
    const m = box[idx];
    const physUid = String(m.uid || `box_${idx}`);
    boxByUid.set(physUid, m);
    if (ugExcludedSet.has(physUid)) continue;
    if (!hasMegaStoneForMon(m, customState, gameData)) continue;

    const realLv = clampInt(m.level, 1, 100, 100);
    const origSpec = toEngineMonSpec(
      {
        ...m,
        level: realLv,
        ban: [],
        boxUid: physUid,
        unequipFromMegaId: 0,
      },
      customState,
      gameData
    );
    const candIdx = candidatePool.length;
    candidatePool.push({
      ...origSpec,
      uid: physUid,
      source_uid: physUid,
      cand_idx: candIdx,
    });
    candMeta.push({ boxMon: m, unequipFromMegaId: 0 });
    physPowerMap.set(
      physUid,
      calcTowerMonSixStatSum(m, gameData, resolveMonShinyBonus(m, customState, gameData))
    );

    if (allowUnequipMega) {
      const baseId = getUnequippedBaseId(m, gameData);
      if (baseId) {
        const unequipSpec = toEngineMonSpec(
          {
            ...m,
            id: baseId,
            level: realLv,
            ban: [],
            boxUid: physUid,
            unequipFromMegaId: Number(m.id),
          },
          customState,
          gameData
        );
        candidatePool.push({
          ...unequipSpec,
          uid: `${physUid}:unequip`,
          source_uid: physUid,
          unequip_mega: true,
          cand_idx: candidatePool.length,
        });
        candMeta.push({ boxMon: m, unequipFromMegaId: Number(m.id) });
      }
    }
  }

  const allBays = ugPlanner.bays.map((b, idx) => ({
    bay: idx,
    ignored: Boolean(b.ignored),
    ...resolveThemeMeta(b.theme, gameData),
  }));

  const bayResultsMap = new Map();
  const activeBays = [];
  for (const bayInfo of allBays) {
    if (bayInfo.ignored) {
      bayResultsMap.set(bayInfo.bay, {
        bay: bayInfo.bay,
        themeKey: bayInfo.themeKey,
        themeNameZh: bayInfo.themeNameZh,
        themeTypes: bayInfo.themeTypes,
        themeTypesLabel: bayInfo.themeTypesLabel,
        ignored: true,
        status: "ignored",
        reason: "已忽略",
        team: [],
        rosterEntries: [],
        advice: null,
        recommendedFloor: 1,
        value: 0,
        avgFloor: 0,
        p20Floor: 0,
        durationMin: 0,
        durationText: "",
        expectedLoot: null,
        lootSummary: null,
        banNotes: [],
        growthSummary: null,
      });
    } else {
      activeBays.push(bayInfo);
    }
  }

  if (!activeBays.length) {
    throw new Error("当前 4 个地下通道槽位均已设为「忽略」，请至少启用 1 个槽位后再执行统筹规划");
  }
  if (physPowerMap.size < 3) {
    throw new Error("当前 BOX 中未标记今日已出战的可用宝可梦不足 3 只，请先取消部分已出战标记或导入完整 BOX");
  }

  const seed = 42;
  const dispatchCap = Math.min(activeBays.length, remainingRuns);
  let availPool = candidatePool.slice();
  let reservedCarryCount = 0;

  const removePhysUids = (pool, team) => {
    const usedPhys = new Set(team.map((m) => String(m.source_uid || m.uid || "").replace(/:unequip$/, "")));
    return pool.filter((c) => !usedPhys.has(c.source_uid));
  };

  const commonScoreArgs = {
    candidateFloors,
    maxFloor,
    maxDex,
    isNight,
    arceusUnlocked,
    kalosUnlocked,
    hasUncollectedPlates,
    uncollectedEvoSinnohRatio,
    uncollectedEvoCrossRatio,
    regionXpMult,
    allyLevelCap,
    shinyBonus,
    searchMode,
    growthPayload,
    recRuns,
    adviceRuns,
    seed,
    workerPool,
  };

  const plannedEntries = [];
  if (strategy === "max_depth") {
    const pending = activeBays.slice();
    for (let step = 0; step < dispatchCap && pending.length > 0; step++) {
      onProgress?.(`正在执行极限冲层统筹（求解第 ${step + 1}/${dispatchCap} 个启用槽位）...`);
      const packs = await Promise.all(
        pending.map((bayInfo) =>
          scorePoolForBayWasm({
            ...commonScoreArgs,
            pool: availPool,
            bayInfo,
            objective: "depth",
          })
        )
      );
      let bestIdx = -1;
      let bestPack = null;
      for (let i = 0; i < pending.length; i++) {
        const pack = packs[i];
        if (!pack) continue;
        if (
          !bestPack ||
          pack.avgFloor > bestPack.avgFloor + 0.05 ||
          (Math.abs(pack.avgFloor - bestPack.avgFloor) <= 0.05 && pack.value > bestPack.value)
        ) {
          bestIdx = i;
          bestPack = pack;
        }
      }
      if (bestIdx < 0 || !bestPack) break;
      const chosenBay = pending.splice(bestIdx, 1)[0];
      availPool = removePhysUids(availPool, bestPack.team);
      plannedEntries.push({ bayInfo: chosenBay, ...bestPack });
    }
    for (const skippedBay of pending) {
      const hasEnoughRuns = activeBays.length <= dispatchCap;
      bayResultsMap.set(skippedBay.bay, {
        bay: skippedBay.bay,
        themeKey: skippedBay.themeKey,
        themeNameZh: skippedBay.themeNameZh,
        themeTypes: skippedBay.themeTypes,
        themeTypesLabel: skippedBay.themeTypesLabel,
        ignored: false,
        status: hasEnoughRuns ? "skipped_no_mons" : "skipped_no_runs",
        reason: hasEnoughRuns ? "可用未出战宝可梦不足 3 只" : "今日剩余次数不足，本轮无需派发",
        team: [],
        rosterEntries: [],
        advice: null,
        recommendedFloor: 1,
        value: 0,
        avgFloor: 0,
        p20Floor: 0,
        durationMin: 0,
        durationText: "",
        expectedLoot: null,
        lootSummary: null,
        banNotes: [],
        growthSummary: null,
      });
    }
  } else {
    // total_value strategy
    const availPhysList = [...physPowerMap.entries()].sort((a, b) => b[1] - a[1]).map(([uid]) => uid);
    const totalTeamsPossible = Math.min(remainingRuns, Math.floor(availPhysList.length / 3));
    const futureBatches =
      remainingRuns > dispatchCap ? Math.max(0, Math.min(totalTeamsPossible - dispatchCap, 6)) : 0;

    let workingPool = availPool.slice();
    if (futureBatches > 0 && availPhysList.length >= (dispatchCap + futureBatches) * 3) {
      const reservePhysSet = new Set(availPhysList.slice(dispatchCap, dispatchCap + futureBatches));
      if (reservePhysSet.size > 0 && availPhysList.length - reservePhysSet.size >= dispatchCap * 3) {
        workingPool = availPool.filter((c) => !reservePhysSet.has(c.source_uid));
        reservedCarryCount = reservePhysSet.size;
      }
    }

    const pending = activeBays.slice();
    if (pending.length > dispatchCap) {
      onProgress?.("剩余次数少于启用槽位，正在并发优选高收益地层槽位...");
      const previews = await Promise.all(
        pending.map((bayInfo) =>
          scorePoolForBayWasm({
            ...commonScoreArgs,
            pool: workingPool,
            bayInfo,
            recRuns: Math.max(12, Math.floor(recRuns * 0.7)),
            adviceRuns: Math.max(10, Math.floor(adviceRuns * 0.7)),
            objective: "value",
          })
        )
      );
      const rankedBays = pending
        .map((bayInfo, idx) => ({ bayInfo, score: previews[idx]?.value || 0 }))
        .sort((a, b) => b.score - a.score);
      const keepSet = new Set(rankedBays.slice(0, dispatchCap).map((x) => x.bayInfo.bay));
      for (const item of rankedBays.slice(dispatchCap)) {
        bayResultsMap.set(item.bayInfo.bay, {
          bay: item.bayInfo.bay,
          themeKey: item.bayInfo.themeKey,
          themeNameZh: item.bayInfo.themeNameZh,
          themeTypes: item.bayInfo.themeTypes,
          themeTypesLabel: item.bayInfo.themeTypesLabel,
          ignored: false,
          status: "skipped_no_runs",
          reason: "今日剩余次数不足，本轮优选更高收益槽位",
          team: [],
          rosterEntries: [],
          advice: null,
          recommendedFloor: 1,
          value: 0,
          avgFloor: 0,
          p20Floor: 0,
          durationMin: 0,
          durationText: "",
          expectedLoot: null,
          lootSummary: null,
          banNotes: [],
          growthSummary: null,
        });
      }
      pending.length = 0;
      for (const item of rankedBays) {
        if (keepSet.has(item.bayInfo.bay)) pending.push(item.bayInfo);
      }
    }

    const workingPhysRanked = [...new Set(workingPool.map((c) => c.source_uid))].sort(
      (a, b) => (physPowerMap.get(b) || 0) - (physPowerMap.get(a) || 0)
    );
    const carrySeeds = reservedCarryCount > 0 ? workingPhysRanked.slice(0, pending.length) : [];
    const usedSeedIds = new Set();

    for (let step = 0; step < pending.length; step++) {
      const bayInfo = pending[step];
      onProgress?.(`正在优化总收益阵容（第 ${step + 1}/${pending.length} 槽：${bayInfo.themeNameZh}）...`);
      let subPool = workingPool;
      if (reservedCarryCount > 0 && carrySeeds.length === pending.length) {
        const otherSeeds = new Set(carrySeeds.filter((uid, idx) => idx !== step && !usedSeedIds.has(uid)));
        const filtered = workingPool.filter((c) => !otherSeeds.has(c.source_uid));
        if (new Set(filtered.map((c) => c.source_uid)).size >= 3) {
          subPool = filtered;
        }
      }
      const scored = await scorePoolForBayWasm({
        ...commonScoreArgs,
        pool: subPool,
        bayInfo,
        objective: "value",
      });
      if (!scored) {
        bayResultsMap.set(bayInfo.bay, {
          bay: bayInfo.bay,
          themeKey: bayInfo.themeKey,
          themeNameZh: bayInfo.themeNameZh,
          themeTypes: bayInfo.themeTypes,
          themeTypesLabel: bayInfo.themeTypesLabel,
          ignored: false,
          status: "skipped_no_mons",
          reason: "可用未出战宝可梦不足 3 只",
          team: [],
          rosterEntries: [],
          advice: null,
          recommendedFloor: 1,
          value: 0,
          avgFloor: 0,
          p20Floor: 0,
          durationMin: 0,
          durationText: "",
          expectedLoot: null,
          lootSummary: null,
          banNotes: [],
          growthSummary: null,
        });
        continue;
      }
      for (const m of scored.team) {
        usedSeedIds.add(String(m.source_uid || m.uid || "").replace(/:unequip$/, ""));
      }
      workingPool = removePhysUids(workingPool, scored.team);
      plannedEntries.push({ bayInfo, ...scored });
    }

    // 1-pass 2-opt cross-bay swap on matched CRN swapRuns
    if (plannedEntries.length >= 2) {
      onProgress?.("正在执行跨槽位队员交换调优...");
      const baseAdvices = await Promise.all(
        plannedEntries.map((entry) =>
          evaluateTeamAcrossStartFloorsWasm({
            team: entry.team,
            themeTypes: entry.bayInfo.themeTypes,
            candidateFloors,
            maxFloor,
            maxDex,
            isNight,
            arceusUnlocked,
            kalosUnlocked,
            hasUncollectedPlates,
            uncollectedEvoSinnohRatio,
            uncollectedEvoCrossRatio,
            regionXpMult,
            allyLevelCap,
            shinyBonus,
            runs: swapRuns,
            seed: seed + entry.bayInfo.bay * 31,
            objective: "value",
            workerPool,
          })
        )
      );
      for (let idx = 0; idx < plannedEntries.length; idx++) {
        const entry = plannedEntries[idx];
        const adv = baseAdvices[idx];
        const ev = adv?.evaluations?.find((e) => e.startFloor === adv.recommendedFloor) || adv?.evaluations?.[0];
        entry.advice = adv;
        entry.value = Number(ev?.value ?? adv?.value ?? entry.value ?? 0);
        entry.avgFloor = Number(ev?.avgFloor ?? entry.avgFloor ?? 0);
      }

      for (let a = 0; a < plannedEntries.length; a++) {
        for (let b = a + 1; b < plannedEntries.length; b++) {
          let improved = true;
          let guard = 0;
          while (improved && guard < 4) {
            guard++;
            improved = false;
            const ea = plannedEntries[a];
            const eb = plannedEntries[b];
            const baseSum = ea.value + eb.value;
            const swapTrials = [];
            for (let ia = 0; ia < 3; ia++) {
              for (let ib = 0; ib < 3; ib++) {
                const ta = ea.team.slice();
                const tb = eb.team.slice();
                const tmp = ta[ia];
                ta[ia] = tb[ib];
                tb[ib] = tmp;
                if (!ugTeamIsLegalForWeb(ta, gameData) || !ugTeamIsLegalForWeb(tb, gameData)) continue;
                swapTrials.push({ ta, tb });
              }
            }
            if (!swapTrials.length) break;
            const trialResults = await Promise.all(
              swapTrials.map(async ({ ta, tb }) => {
                const [advA, advB] = await Promise.all([
                  evaluateTeamAcrossStartFloorsWasm({
                    team: ta,
                    themeTypes: ea.bayInfo.themeTypes,
                    candidateFloors,
                    maxFloor,
                    maxDex,
                    isNight,
                    arceusUnlocked,
                    kalosUnlocked,
                    hasUncollectedPlates,
                    uncollectedEvoSinnohRatio,
                    uncollectedEvoCrossRatio,
                    regionXpMult,
                    allyLevelCap,
                    shinyBonus,
                    runs: swapRuns,
                    seed: seed + ea.bayInfo.bay * 31,
                    objective: "value",
                    workerPool,
                  }),
                  evaluateTeamAcrossStartFloorsWasm({
                    team: tb,
                    themeTypes: eb.bayInfo.themeTypes,
                    candidateFloors,
                    maxFloor,
                    maxDex,
                    isNight,
                    arceusUnlocked,
                    kalosUnlocked,
                    hasUncollectedPlates,
                    uncollectedEvoSinnohRatio,
                    uncollectedEvoCrossRatio,
                    regionXpMult,
                    allyLevelCap,
                    shinyBonus,
                    runs: swapRuns,
                    seed: seed + eb.bayInfo.bay * 31,
                    objective: "value",
                    workerPool,
                  }),
                ]);
                const evA = advA?.evaluations?.find((e) => e.startFloor === advA.recommendedFloor) || advA?.evaluations?.[0];
                const evB = advB?.evaluations?.find((e) => e.startFloor === advB.recommendedFloor) || advB?.evaluations?.[0];
                const valA = Number(evA?.value ?? advA?.value ?? 0);
                const valB = Number(evB?.value ?? advB?.value ?? 0);
                return {
                  ta,
                  tb,
                  advA,
                  advB,
                  valA,
                  valB,
                  sumVal: valA + valB,
                  floorA: Number(evA?.avgFloor ?? 0),
                  floorB: Number(evB?.avgFloor ?? 0),
                };
              })
            );
            let bestSwap = null;
            for (const tr of trialResults) {
              if (tr.sumVal > baseSum + 1e-3 && (!bestSwap || tr.sumVal > bestSwap.sumVal)) {
                bestSwap = tr;
              }
            }
            if (bestSwap) {
              ea.team = bestSwap.ta;
              ea.advice = bestSwap.advA;
              ea.value = bestSwap.valA;
              ea.avgFloor = bestSwap.floorA;
              eb.team = bestSwap.tb;
              eb.advice = bestSwap.advB;
              eb.value = bestSwap.valB;
              eb.avgFloor = bestSwap.floorB;
              improved = true;
            }
          }
        }
      }
    }
  }

  // ---- 好友借出宠物优化：每槽最多替换 1 只（同一只借出宠物只能用于 1 个槽），加成计入价值 ----
  const evalLoanAdjustedValue = (ev, bonus) => {
    if (ev?.expectedLoot) {
      return computeUndergroundTripValue(ev.expectedLoot, {
        kalosUnlocked,
        hasUncollectedPlates,
        uncollectedEvoSinnohRatio,
        uncollectedEvoCrossRatio,
        lootBonus: bonus,
      });
    }
    return Number(ev?.value) || 0;
  };
  const pickAdviceEval = (adv) =>
    adv?.evaluations?.find((e) => e.startFloor === adv.recommendedFloor) || adv?.evaluations?.[0] || null;

  if (loanCandidates.length && plannedEntries.length) {
    onProgress?.("正在评估好友借出宠物（每槽最多借 1 只，友谊加成计入收益）...");
    const loanTrialRuns = Math.max(8, Math.min(swapRuns, isDeep ? 14 : 9));
    const maxLoansPerBay = 8;
    const loanUsedUids = new Set();
    const themeMultOf = (sp, themeTypes) => {
      if (!sp || !Array.isArray(sp.types) || !sp.types.length || !themeTypes.length) return 1;
      let best = 0;
      for (const atk of sp.types) {
        for (const def of themeTypes) {
          const m = Number(gameData.type_chart?.[atk]?.[def] ?? 1);
          if (m > best) best = m;
        }
      }
      return best || 1;
    };
    for (const entry of plannedEntries) {
      if (!entry || !Array.isArray(entry.team) || entry.team.length < 3) continue;
      const bayInfo = entry.bayInfo;
      const availLoans = loanCandidates.filter((lc) => !loanUsedUids.has(lc.uid));
      if (!availLoans.length) break;
      const ranked = availLoans
        .map((lc) => {
          const sp = gameData.pokemonById.get(Number(lc.spec.id));
          const power = calcTowerMonSixStatSum(lc.boxMon, gameData, shinyBonus) || 0;
          return { lc, score: power * themeMultOf(sp, bayInfo.themeTypes) * (1 + lc.loan.bonus) };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, maxLoansPerBay)
        .map((x) => x.lc);
      const trialObjective = strategy === "max_depth" ? "depth" : "value";
      const baseAdvice = await evaluateTeamAcrossStartFloorsWasm({
        team: entry.team,
        themeTypes: bayInfo.themeTypes,
        candidateFloors,
        maxFloor,
        maxDex,
        isNight,
        arceusUnlocked,
        kalosUnlocked,
        hasUncollectedPlates,
        uncollectedEvoSinnohRatio,
        uncollectedEvoCrossRatio,
        regionXpMult,
        allyLevelCap,
        shinyBonus,
        runs: loanTrialRuns,
        seed: seed + bayInfo.bay * 31,
        objective: trialObjective,
        workerPool,
      });
      const baseEv = pickAdviceEval(baseAdvice);
      const baseAdjValue = evalLoanAdjustedValue(baseEv, 0);
      const baseAvgFloor = Number(baseEv?.avgFloor ?? entry.avgFloor ?? 0);
      const trials = [];
      for (let slot = 0; slot < entry.team.length; slot++) {
        for (const lc of ranked) {
          const team = entry.team.slice();
          team[slot] = lc.spec;
          // 借入后整队仍须合法（与跨槽互换同一把尺 ugTeamIsLegalForWeb）：
          // 单队最多 1 只超级进化宝可梦 —— 借来的超级形态与自家超级形态不能同队（只能替换掉原来那只超级形态）
          if (!ugTeamIsLegalForWeb(team, gameData)) continue;
          trials.push({ slot, lc, team });
        }
      }
      const trialResults = await Promise.all(
        trials.map(async (tr) => {
          const adv = await evaluateTeamAcrossStartFloorsWasm({
            team: tr.team,
            themeTypes: bayInfo.themeTypes,
            candidateFloors,
            maxFloor,
            maxDex,
            isNight,
            arceusUnlocked,
            kalosUnlocked,
            hasUncollectedPlates,
            uncollectedEvoSinnohRatio,
            uncollectedEvoCrossRatio,
            regionXpMult,
            allyLevelCap,
            shinyBonus,
            runs: loanTrialRuns,
            seed: seed + bayInfo.bay * 31,
            objective: trialObjective,
            workerPool,
          });
          const ev = pickAdviceEval(adv);
          return {
            ...tr,
            adv,
            ev,
            adjValue: evalLoanAdjustedValue(ev, tr.lc.loan.bonus),
            avgFloor: Number(ev?.avgFloor ?? 0),
          };
        })
      );
      let best = null;
      for (const tr of trialResults) {
        if (!tr.ev) continue;
        if (!best) {
          best = tr;
          continue;
        }
        if (strategy === "max_depth") {
          if (
            tr.avgFloor > best.avgFloor + 0.05 ||
            (Math.abs(tr.avgFloor - best.avgFloor) <= 0.05 && tr.adjValue > best.adjValue)
          ) {
            best = tr;
          }
        } else if (tr.adjValue > best.adjValue) {
          best = tr;
        }
      }
      if (!best) continue;
      const worthIt =
        strategy === "max_depth"
          ? best.avgFloor > baseAvgFloor + 0.5 ||
            (best.avgFloor >= baseAvgFloor - 0.05 && best.adjValue > baseAdjValue * 1.005)
          : best.adjValue > baseAdjValue * 1.005;
      if (!worthIt) continue;
      entry.team = best.team;
      entry.advice = best.adv;
      entry.value = best.adjValue;
      entry.avgFloor = best.avgFloor;
      entry.loanUid = best.lc.uid;
      entry.loanBonus = best.lc.loan.bonus;
      entry.loanInfo = best.lc.loan;
      loanUsedUids.add(best.lc.uid);
    }
  }

  onProgress?.("正在校验各槽位最佳出发层、变化技禁用与期望战利品...");
  await Promise.all(
    plannedEntries.map(async (entry) => {
      const mapped = mapRawTeamToRosterAndSpecs(entry.team, candMeta, boxByUid, customState, gameData);
      // 给借出的队员打上标记（渲染时显示「借：好友名 +X%」）
      for (const rm of mapped.rosterEntries) {
        const lc = rm.boxUid ? loanByUid.get(rm.boxUid) : null;
        if (lc) {
          rm.isLoan = true;
          rm.loanOwner = lc.loan.owner;
          rm.loanTier = lc.loan.tier;
          rm.loanBonus = lc.loan.bonus;
        }
      }
      const initFloor = entry.advice?.recommendedFloor || candidateFloors[0] || 1;
      const refined = await refineBayBansAndBuildNotes({
        rosterEntries: mapped.rosterEntries,
        engineTeam: mapped.engineTeam,
        bayInfo: entry.bayInfo,
        recommendedFloor: initFloor,
        maxFloor,
        maxDex,
        isNight,
        arceusUnlocked,
        kalosUnlocked,
        hasUncollectedPlates,
        uncollectedEvoSinnohRatio,
        uncollectedEvoCrossRatio,
        regionXpMult,
        allyLevelCap,
        shinyBonus,
        runs: Math.max(20, adviceRuns),
        seed: seed + entry.bayInfo.bay * 31,
        gameData,
        workerPool,
      });
      const finalAdvice = await evaluateTeamAcrossStartFloorsWasm({
        team: refined.engineTeam,
        themeTypes: entry.bayInfo.themeTypes,
        candidateFloors,
        maxFloor,
        maxDex,
        isNight,
        arceusUnlocked,
        kalosUnlocked,
        hasUncollectedPlates,
        uncollectedEvoSinnohRatio,
        uncollectedEvoCrossRatio,
        regionXpMult,
        allyLevelCap,
        shinyBonus,
        runs: finalRuns,
        seed,
        objective: strategy === "max_depth" ? "depth" : "value",
        workerPool,
      });
      const pickedEv =
        finalAdvice?.evaluations?.find((e) => e.startFloor === finalAdvice.recommendedFloor) ||
        finalAdvice?.evaluations?.[0] ||
        null;
      const expectedLoot = pickedEv?.expectedLoot || null;
      const bayLoanBonus = Math.max(0, Number(entry.loanBonus) || 0);
      const lootSummary = expectedLoot
        ? summarizeUndergroundExpectedLoot(expectedLoot, { kalosUnlocked, lootBonus: bayLoanBonus })
        : null;
      const bayValue = expectedLoot
        ? computeUndergroundTripValue(expectedLoot, {
            kalosUnlocked,
            hasUncollectedPlates,
            uncollectedEvoSinnohRatio,
            uncollectedEvoCrossRatio,
            lootBonus: bayLoanBonus,
          })
        : Number(pickedEv?.value ?? finalAdvice?.value ?? entry.value ?? 0);
      const growthSummary = summarizeCustomGrowthDiffs(refined.rosterEntries, gameData);

      bayResultsMap.set(entry.bayInfo.bay, {
        bay: entry.bayInfo.bay,
        themeKey: entry.bayInfo.themeKey,
        themeNameZh: entry.bayInfo.themeNameZh,
        themeTypes: entry.bayInfo.themeTypes,
        themeTypesLabel: entry.bayInfo.themeTypesLabel,
        ignored: false,
        status: "planned",
        reason: "",
        team: refined.engineTeam,
        rosterEntries: refined.rosterEntries,
        advice: finalAdvice,
        recommendedFloor: finalAdvice?.recommendedFloor || initFloor,
        value: bayValue,
        avgFloor: Number(pickedEv?.avgFloor ?? entry.avgFloor ?? 0),
        p20Floor: Number(pickedEv?.p20Floor ?? 0),
        durationMin: Number(pickedEv?.durationMin ?? finalAdvice?.durationMin ?? 0),
        durationText: finalAdvice?.durationText || formatUndergroundDurationZh(pickedEv?.durationMin || 0),
        expectedLoot,
        lootSummary,
        loan: entry.loanInfo || null,
        loanBonus: bayLoanBonus,
        banNotes: refined.banNotes,
        growthSummary,
      });
    })
  );

  const orderedBays = allBays.map((b) => bayResultsMap.get(b.bay)).filter(Boolean);
  const aggLoot = {
    shards: 0,
    rareCandy: 0,
    totalGeodes: 0,
    legendGeodes: 0,
    megaGeodes: 0,
  };
  const allPlannedRosters = [];
  let plannedCount = 0;
  let totalExpectedValue = 0;
  for (const b of orderedBays) {
    if (b.status !== "planned") continue;
    plannedCount++;
    totalExpectedValue += Number(b.value) || 0;
    allPlannedRosters.push(...(b.rosterEntries || []));
    if (b.lootSummary) {
      aggLoot.shards += b.lootSummary.shards;
      aggLoot.rareCandy += b.lootSummary.rareCandy;
      aggLoot.totalGeodes += b.lootSummary.totalGeodes;
      aggLoot.legendGeodes += b.lootSummary.legendGeodes;
      aggLoot.megaGeodes += b.lootSummary.megaGeodes;
    }
  }

  return {
    strategy,
    searchMode,
    remainingRuns,
    maxStartFloor: ugPlanner.maxStartFloor,
    candidateFloors,
    kalosUnlocked,
    arceusUnlocked,
    activeBayCount: activeBays.length,
    ignoredBayCount: allBays.length - activeBays.length,
    plannedCount,
    reservedCarryCount,
    totalExpectedValue,
    aggLoot,
    overallGrowthSummary: summarizeCustomGrowthDiffs(allPlannedRosters, gameData),
    bays: orderedBays,
  };
}
