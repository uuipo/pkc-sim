/**
 * 整地区开荒至解锁下一地区的分阶段阵容演进计算模块。
 */

import { hydrateReachabilityIndex, resolveStandardOrigins } from "./reachability.js?v=017d4c3c17";
import { REGION_LABELS_ZH } from "./modes.js?v=017d4c3c17";
import { areMonsTeamApart, COSMETIC_DUP_PAIRS } from "./utils.js?v=017d4c3c17";

function xpForNextLevel(lv) {
  const L = Math.max(1, Math.min(99, Number(lv) || 1));
  const baseXp = Math.floor(0.8 * Math.pow(L, 2.4) + 10.0);
  const g0 = Math.pow(Math.pow(400.0 / 10.0, 1.0 / 13.0), 1.0 / 8.0);
  const growth = Math.pow(g0, Math.max(0, L - 10));
  return Math.floor(baseXp * growth * 3.0);
}

export function computeLeagueXpSavedPct(fromCap, safeLv) {
  if (!safeLv || safeLv >= 100 || fromCap >= 100) return 0;
  let totalNeed = 0;
  let savedNeed = 0;
  for (let lv = fromCap; lv < 100; lv++) {
    const cost = xpForNextLevel(lv);
    totalNeed += cost;
    if (lv >= safeLv) savedNeed += cost;
  }
  return totalNeed > 0 ? (savedNeed / totalNeed) * 100 : 0;
}

function buildEffectiveFilters(style, userFilters, starterId) {
  if (style === "f2p" || style === "speedrun") {
    return {
      ...userFilters,
      starter_id: Number(starterId) || 0,
      include_legends: false,
      allow_wild_starters: false,
      no_weather: true,
      no_season_locked: true,
      no_tide_locked: true,
      exclude_casino: true,
      exclude_daily: true,
      exclude_expensive: true,
      exclude_phenom: true,
      exclude_underground: true,
      exclude_quest_static: true,
      exclude_postgame_mega: true,
      min_encounter_rate: Math.max(0.05, Number(userFilters.min_encounter_rate) || 0),
      min_catch_rate: Math.max(0.005, Number(userFilters.min_catch_rate) || 0),
    };
  }
  return {
    ...userFilters,
    starter_id: Number(starterId) || 0,
    include_legends: false,
    allow_wild_starters: false,
    exclude_postgame_mega: true,
  };
}

function resolveByStarterMap(byStarterObj, starterId, gameData) {
  if (!byStarterObj || !starterId) return null;
  const stNum = Number(starterId) || 0;
  const direct = byStarterObj[String(stNum)];
  if (direct) return direct;
  const targetHead = gameData?.familyHead ? gameData.familyHead(stNum) : stNum;
  if (byStarterObj[String(targetHead)]) return byStarterObj[String(targetHead)];
  for (const [k, v] of Object.entries(byStarterObj)) {
    const kHead = gameData?.familyHead ? gameData.familyHead(Number(k)) : Number(k);
    if (kHead === targetHead) return v;
  }
  return null;
}

export function buildChapterBattleSequence(ch, starterId, gameData = null) {
  const singleBattles = (
    resolveByStarterMap(ch.by_starter_battles, starterId, gameData) ||
    ch.single_battles ||
    []
  ).map((b) => ({
    ...b,
    level_cap: ch.level_cap,
  }));

  if (ch.needs_road_gauntlet) {
    if (ch.has_long_road) {
      const jointRaw =
        resolveByStarterMap(ch.by_starter_joint, starterId, gameData) ||
        ch.joint_battles ||
        ch.road_battles ||
        [];
      if (jointRaw.length) {
        return {
          gauntlet: true,
          battles: jointRaw.map((b, idx) => ({
            ...b,
            level_cap: ch.level_cap,
            heal_before: idx === 0 ? true : Boolean(b.heal_before),
          })),
        };
      }
    }
    const preGymRaw =
      resolveByStarterMap(ch.by_starter_pre_gym, starterId, gameData) ||
      ch.pre_gym_battles ||
      [];
    if (preGymRaw.length) {
      return {
        gauntlet: true,
        battles: preGymRaw.map((b, idx) => ({
          ...b,
          level_cap: ch.level_cap,
          heal_before: idx === 0,
          weight: idx === preGymRaw.length - 1 ? 1.5 : (b.weight ?? 1.0),
        })),
      };
    }
  }
  return { gauntlet: false, battles: singleBattles };
}

export function buildRegionMilestones(region, starterId, includePostLeague, reachIndex, gameData = null) {
  hydrateReachabilityIndex(reachIndex);
  const regMeta = reachIndex?.regions?.[region];
  if (!regMeta) throw new Error(`未知地区: ${region}`);

  const firstCh = regMeta.first_chapter;
  const leagueFirst = regMeta.league_first_chapter;
  const leagueLast = regMeta.league_last_chapter;
  const unlockCh = regMeta.unlock_chapter ?? leagueLast;

  const milestones = [];
  const preLeagueEnd = leagueFirst != null && leagueFirst > firstCh ? leagueFirst - 1 : unlockCh;

  for (let cIdx = firstCh; cIdx <= preLeagueEnd; cIdx++) {
    const entry = reachIndex.chapters?.[cIdx];
    if (!entry) continue;
    const { gauntlet, battles } = buildChapterBattleSequence(entry, starterId, gameData);
    milestones.push({
      key: `ch_${cIdx}`,
      isLeague: false,
      isUnlockFinale: cIdx === unlockCh && !(leagueFirst != null && leagueLast != null),
      chapterIdx: cIdx,
      poolChapterIdx: cIdx,
      levelCap: Number(entry.level_cap || 100),
      title: entry.title || `Ch.${String(cIdx).padStart(2, "0")}`,
      singleDesc: entry.single_desc || "",
      gauntlet,
      hasLongRoad: Boolean(entry.has_long_road),
      hasPreGym: Boolean(entry.has_pre_gym),
      roadCount: entry.road_battles?.length || 0,
      preGymCount: entry.pre_gym_battles?.length || 0,
      battles,
    });
  }

  if (leagueFirst != null && leagueLast != null) {
    const lBattles =
      resolveByStarterMap(regMeta.by_starter_league_unhealed, starterId, gameData) ||
      regMeta.unhealed_battles ||
      regMeta.healed_battles ||
      [];
    const roomCaps = [];
    for (let cIdx = leagueFirst; cIdx <= leagueLast; cIdx++) {
      const lc = reachIndex.chapters?.[cIdx];
      if (lc?.league) roomCaps.push(Number(lc.level_cap || 100));
    }
    const minRoomCap = roomCaps.length ? Math.min(...roomCaps) : 100;
    const maxRoomCap = roomCaps.length ? Math.max(...roomCaps) : 100;
    milestones.push({
      key: `league_${region}`,
      isLeague: true,
      isUnlockFinale: unlockCh <= leagueLast,
      chapterIdx: leagueLast,
      chapterRange: [leagueFirst, leagueLast],
      poolChapterIdx: leagueFirst,
      poolLevelCap: minRoomCap,
      roomCaps,
      levelCapMin: minRoomCap,
      levelCapMax: maxRoomCap,
      levelCap: maxRoomCap,
      title: `${regMeta.name_zh || REGION_LABELS_ZH[region] || region}联盟连战`,
      singleDesc: regMeta.unhealed_desc || "四天王与冠军无回血连战",
      gauntlet: true,
      hasLongRoad: false,
      hasPreGym: true,
      roadCount: 0,
      preGymCount: lBattles.length,
      battles: lBattles,
    });

    if (includePostLeague && unlockCh > leagueLast) {
      for (let cIdx = leagueLast + 1; cIdx <= unlockCh; cIdx++) {
        const entry = reachIndex.chapters?.[cIdx];
        if (!entry) continue;
        const { gauntlet, battles } = buildChapterBattleSequence(entry, starterId, gameData);
        milestones.push({
          key: `ch_${cIdx}`,
          isLeague: false,
          isPostLeague: true,
          isUnlockFinale: cIdx === unlockCh,
          chapterIdx: cIdx,
          poolChapterIdx: cIdx,
          levelCap: Number(entry.level_cap || 100),
          title: entry.title || `Ch.${String(cIdx).padStart(2, "0")}`,
          singleDesc: entry.single_desc || "",
          gauntlet,
          hasLongRoad: Boolean(entry.has_long_road),
          hasPreGym: Boolean(entry.has_pre_gym),
          roadCount: entry.road_battles?.length || 0,
          preGymCount: entry.pre_gym_battles?.length || 0,
          battles,
        });
      }
    }
  }

  return { milestones, regMeta };
}

const COSMETIC_BASE_OF = new Map(COSMETIC_DUP_PAIRS);

function isCosmeticDuplicateInPool(id, idSet) {
  if (id >= 20101 && id <= 20127 && idSet.has(201)) return true;
  const base = COSMETIC_BASE_OF.get(id);
  return base !== undefined && idSet.has(base);
}

function buildProgExclusiveGroups(poolList, baseGroups, gameData) {
  const out = [...(baseGroups || [])];
  const byFam = new Map();
  for (const item of poolList) {
    const fh = gameData.familyHead(item.id);
    if (!byFam.has(fh)) byFam.set(fh, []);
    byFam.get(fh).push(Number(item.id));
  }
  for (const ids of byFam.values()) {
    if (ids.length >= 2) out.push(ids);
  }
  return out;
}

function canEvolveFromTo(gameData, fromId, toId) {
  if (fromId === toId) return true;
  const fwd = gameData.evolutions?.forward || {};
  const seen = new Set([fromId]);
  const q = [fromId];
  while (q.length) {
    const cur = q.shift();
    for (const br of fwd[String(cur)] || []) {
      const nxt = Number(br.to);
      if (nxt === toId) return true;
      if (nxt && !seen.has(nxt)) {
        seen.add(nxt);
        q.push(nxt);
      }
    }
  }
  return false;
}

function canEvolveOrMegaFromTo(gameData, fromId, toId) {
  if (canEvolveFromTo(gameData, fromId, toId)) return true;
  const toSp = gameData.pokemonById.get(Number(toId));
  if (toSp?.is_mega && Number.isInteger(toSp.base_id) && toSp.base_id > 0) {
    const fromSp = gameData.pokemonById.get(Number(fromId));
    // 已完成超级进化的个体不可逆退为普通形态或切换另一分支超级石
    if (fromSp?.is_mega) return false;
    return canEvolveFromTo(gameData, fromId, toSp.base_id);
  }
  return false;
}

function highestFormInPool(familyHeadId, originMap, gameData, lockedBranchMap, allowMega = true) {
  let best = null;
  for (const orig of originMap.values()) {
    if (gameData.familyHead(orig.id) !== familyHeadId) continue;
    const spOrig = gameData.pokemonById.get(orig.id);
    if (!allowMega && spOrig?.is_mega) continue;
    if (lockedBranchMap.has(familyHeadId)) {
      const prevChosen = lockedBranchMap.get(familyHeadId);
      if (!canEvolveOrMegaFromTo(gameData, prevChosen, orig.id)) continue;
    }
    if (!best) {
      best = orig;
      continue;
    }
    const bstA = spOrig?.bst || 0;
    const bstB = gameData.pokemonById.get(best.id)?.bst || 0;
    if (bstA > bstB || (bstA === bstB && orig.id > best.id)) {
      best = orig;
    }
  }
  return best;
}

function filterValidBans(speciesId, bans, level, gameData) {
  if (!Array.isArray(bans) || !bans.length) return [];
  const sp = gameData.pokemonById.get(speciesId);
  if (!sp) return [];
  const rawMoves = sp.learnAll || sp.learn_all || [];
  const learned = new Set();
  for (const item of rawMoves) {
    const lv = Array.isArray(item) ? Number(item[0]) : Number(item.lv ?? 1);
    const mv = Array.isArray(item) ? item[1] : item.move;
    if (lv <= level && mv) learned.add(mv);
  }
  return learned.size ? bans.filter((m) => learned.has(m)) : bans;
}

function alignSquadColumns(prevSlots, nextTeamSpecs, gameData) {
  if (!prevSlots || !prevSlots.length) {
    return nextTeamSpecs.map((m) => ({ id: Number(m.id), ban: m.ban || [] }));
  }
  const prevFamIndex = new Map();
  prevSlots.forEach((s, idx) => {
    prevFamIndex.set(gameData.familyHead(s.id), idx);
  });

  const aligned = new Array(nextTeamSpecs.length).fill(null);
  const newcomers = [];
  for (const m of nextTeamSpecs) {
    const id = Number(m.id);
    const fh = gameData.familyHead(id);
    const oldCol = prevFamIndex.get(fh);
    if (oldCol !== undefined && oldCol < aligned.length && aligned[oldCol] === null) {
      aligned[oldCol] = { id, ban: m.ban || [] };
    } else {
      newcomers.push({ id, ban: m.ban || [] });
    }
  }
  let ni = 0;
  for (let i = 0; i < aligned.length; i++) {
    if (aligned[i] === null && ni < newcomers.length) {
      aligned[i] = newcomers[ni++];
    }
  }
  return aligned.filter(Boolean);
}

function isSquadLegal(specs, gameData, exclusiveGroups) {
  const ids = new Set();
  const singleGroups = new Set();
  const idList = [];
  let megaCount = 0;
  for (const s of specs) {
    const id = Number(s.id);
    if (ids.has(id)) return false;
    ids.add(id);
    idList.push(id);
    const sp = gameData.pokemonById.get(id);
    if (sp?.is_mega) {
      megaCount++;
      if (megaCount > 1) return false;
    }
    const sg = sp?.single_group || 0;
    if (sg > 0) {
      if (singleGroups.has(sg)) return false;
      singleGroups.add(sg);
    }
  }
  for (let i = 0; i < idList.length; i++) {
    for (let j = i + 1; j < idList.length; j++) {
      if (areMonsTeamApart(idList[i], idList[j], gameData)) return false;
    }
  }
  for (const grp of exclusiveGroups || []) {
    if (grp.filter((gid) => ids.has(Number(gid))).length > 1) return false;
  }
  return true;
}

function sameSquadSlots(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (Number(a[i].id) !== Number(b[i].id)) return false;
    const ba = a[i].ban || [];
    const bb = b[i].ban || [];
    if (ba.length !== bb.length) return false;
    for (let j = 0; j < ba.length; j++) {
      if (ba[j] !== bb[j]) return false;
    }
  }
  return true;
}

function toSimTeam(slots, level) {
  return slots.map((s) => ({
    id: Number(s.id),
    level: Number(level),
    shiny: false,
    rank: 0,
    taste: null,
    ban: s.ban || [],
  }));
}

export function buildMilestoneSearchSpec(battleCount, evalRuns = 36, finalRuns = 96, searchDepth = "standard") {
  const bCount = Math.max(1, Number(battleCount) || 1);
  const deep = searchDepth === "deep";
  if (deep) {
    // 若调用方显式传入低于默认值的紧凑场次（如单测 16/32 场），保留紧凑上限以兼顾单测速度
    const pickDeepEval = (baseDeep) => (evalRuns < 36 ? evalRuns : Math.max(evalRuns, baseDeep));
    const pickDeepFinal = (baseDeep) => (finalRuns < 96 ? finalRuns : Math.max(finalRuns, baseDeep));
    if (bCount >= 24) {
      return {
        shortlistSize: 50,
        evalRuns: pickDeepEval(36),
        finalRuns: pickDeepFinal(120),
        swapRounds: 2,
        beamWidth: 4,
        twoSwap: true,
        twoSwapRounds: 1,
        prescoreBanAware: true,
        searchDepth: "deep",
      };
    }
    if (bCount >= 15) {
      return {
        shortlistSize: 54,
        evalRuns: pickDeepEval(42),
        finalRuns: pickDeepFinal(132),
        swapRounds: 3,
        beamWidth: 4,
        twoSwap: true,
        twoSwapRounds: 2,
        prescoreBanAware: true,
        searchDepth: "deep",
      };
    }
    if (bCount >= 6) {
      return {
        shortlistSize: 56,
        evalRuns: pickDeepEval(48),
        finalRuns: pickDeepFinal(144),
        swapRounds: 3,
        beamWidth: 5,
        twoSwap: true,
        twoSwapRounds: 2,
        prescoreBanAware: true,
        searchDepth: "deep",
      };
    }
    return {
      shortlistSize: 58,
      evalRuns: pickDeepEval(56),
      finalRuns: pickDeepFinal(160),
      swapRounds: 3,
      beamWidth: 5,
      twoSwap: true,
      twoSwapRounds: 2,
      prescoreBanAware: true,
      searchDepth: "deep",
    };
  }
  if (bCount >= 24) {
    return {
      shortlistSize: 38,
      evalRuns: Math.min(evalRuns, 24),
      finalRuns: Math.min(finalRuns, 80),
      swapRounds: 1,
      beamWidth: 1,
      twoSwap: false,
      twoSwapRounds: 0,
      prescoreBanAware: false,
      searchDepth: "standard",
    };
  }
  if (bCount >= 15) {
    return {
      shortlistSize: 45,
      evalRuns: Math.min(evalRuns, 28),
      finalRuns: Math.min(finalRuns, 84),
      swapRounds: 2,
      beamWidth: 1,
      twoSwap: false,
      twoSwapRounds: 0,
      prescoreBanAware: false,
      searchDepth: "standard",
    };
  }
  if (bCount >= 6) {
    return {
      shortlistSize: 45,
      evalRuns: Math.min(evalRuns, 32),
      finalRuns: Math.min(finalRuns, 96),
      swapRounds: 2,
      beamWidth: 1,
      twoSwap: false,
      twoSwapRounds: 0,
      prescoreBanAware: false,
      searchDepth: "standard",
    };
  }
  return {
    shortlistSize: 45,
    evalRuns: Math.min(evalRuns, bCount >= 3 ? 32 : 36),
    finalRuns,
    swapRounds: 2,
    beamWidth: 1,
    twoSwap: false,
    twoSwapRounds: 0,
    prescoreBanAware: false,
    searchDepth: "standard",
  };
}

export async function runRegionProgression({
  region,
  starterId,
  style = "f2p",
  searchDepth = "standard",
  includePostLeague = true,
  userFilters = {},
  gameData,
  reachIndex,
  workerPool,
  evalRuns = 36,
  finalRuns = 96,
  onProgress,
}) {
  hydrateReachabilityIndex(reachIndex);
  const normSearchDepth = searchDepth === "deep" ? "deep" : "standard";
  const tStart = typeof performance !== "undefined" ? performance.now() : Date.now();
  const callEngine = typeof workerPool === "function" ? workerPool : (p) => workerPool.call(p);
  const ensureSimReplays = async (simObj, slots, level, battles, gauntlet, seed) => {
    if (!simObj || simObj.win_replay || simObj.loss_replay) return simObj;
    const winRun = Number.isInteger(simObj.win_replay_run) ? simObj.win_replay_run : -1;
    const lossRun = Number.isInteger(simObj.loss_replay_run) ? simObj.loss_replay_run : -1;
    if (winRun < 0 && lossRun < 0) return simObj;
    const rep = await callEngine({
      mode: "simulate",
      team: toSimTeam(slots, level),
      battles,
      gauntlet,
      seed,
      replay_runs_only: { win_run: winRun, loss_run: lossRun },
    });
    return {
      ...simObj,
      win_replay_run: rep.win_replay_run ?? simObj.win_replay_run,
      win_replay: rep.win_replay ?? null,
      loss_replay_run: rep.loss_replay_run ?? simObj.loss_replay_run,
      loss_replay: rep.loss_replay ?? null,
    };
  };
  const starterHead = starterId ? gameData.familyHead(Number(starterId)) : 0;
  const effFilters = buildEffectiveFilters(style, userFilters, starterHead);
  const { milestones, regMeta } = buildRegionMilestones(region, starterHead, includePostLeague, reachIndex, gameData);

  let currentSlots = null;
  const droppedFamilies = new Set();
  const lockedMultiGroupHeads = new Set();
  const lockedBranchMap = new Map();
  const firstSeenOrigin = new Map();
  const chapterResults = [];

  for (let mIdx = 0; mIdx < milestones.length; mIdx++) {
    const m = milestones[mIdx];
    onProgress?.(`[${mIdx + 1}/${milestones.length}] 正在计算 ${m.title}...`);

    const std = resolveStandardOrigins(
      gameData,
      reachIndex,
      { isStoryChapter: true, chapterIdx: m.poolChapterIdx, levelCap: m.poolLevelCap ?? m.levelCap },
      effFilters
    );

    const originMap = new Map();
    for (const o of std.origins) {
      const sp = gameData.pokemonById.get(o.id);
      if (!sp || sp.legendary || sp.mythical) continue;
      originMap.set(o.id, o);
      if (!firstSeenOrigin.has(o.id)) {
        firstSeenOrigin.set(o.id, { chapterIdx: m.poolChapterIdx, origin: o });
      }
    }

    // 保持跨章多选一互斥组选择一致（如化石二选一、格斗道场二选一）
    const blockedIds = new Set();
    for (const grp of std.exclusiveGroups || []) {
      const gHeads = new Set(grp.map((id) => gameData.familyHead(Number(id))));
      if (gHeads.size >= 2) {
        const chosenInGrp = [...gHeads].filter((h) => lockedMultiGroupHeads.has(h));
        if (chosenInGrp.length > 0) {
          const allowedSet = new Set(chosenInGrp);
          for (const id of grp) {
            if (!allowedSet.has(gameData.familyHead(Number(id)))) blockedIds.add(Number(id));
          }
        }
      }
    }

    const starterBest = starterHead ? highestFormInPool(starterHead, originMap, gameData, lockedBranchMap) : null;
    const starterCurId = starterBest ? starterBest.id : starterHead;

    const passThreshold = m.isLeague ? 0.89 : m.gauntlet ? 0.84 : 0.88;
    const stepSearch = buildMilestoneSearchSpec(m.battles.length, evalRuns, finalRuns, normSearchDepth);
    let chosenSlots = null;
    let chosenSim = null;

    // 1. 先尝试沿用并进化上一阶段主力
    let evolvedCarry = null;
    if (currentSlots && currentSlots.length > 0) {
      const nextCarry = [];
      const seenFam = new Set();
      let megaUsed = currentSlots.some((s) => gameData.pokemonById.get(s.id)?.is_mega);
      for (const s of currentSlots) {
        const fh = gameData.familyHead(s.id);
        const alreadyMega = Boolean(gameData.pokemonById.get(s.id)?.is_mega);
        const allowMegaSlot = alreadyMega || !megaUsed;
        const upg =
          highestFormInPool(fh, originMap, gameData, lockedBranchMap, allowMegaSlot) ||
          highestFormInPool(fh, originMap, gameData, lockedBranchMap, false);
        const nextId = upg ? upg.id : s.id;
        if (!alreadyMega && gameData.pokemonById.get(nextId)?.is_mega) {
          megaUsed = true;
        }
        if (!seenFam.has(fh) && (originMap.has(nextId) || firstSeenOrigin.has(nextId))) {
          seenFam.add(fh);
          nextCarry.push({
            id: nextId,
            ban: filterValidBans(nextId, s.ban, m.levelCap, gameData),
          });
        }
      }
      if (starterHead && !seenFam.has(starterHead) && starterCurId) {
        const prevSlot0 = nextCarry[0];
        if (prevSlot0) {
          seenFam.delete(gameData.familyHead(prevSlot0.id));
        }
        const otherHasMega = nextCarry.slice(1).some((s) => gameData.pokemonById.get(s.id)?.is_mega);
        let safeStarterId = starterCurId;
        if (otherHasMega && gameData.pokemonById.get(safeStarterId)?.is_mega) {
          const nonMega = highestFormInPool(starterHead, originMap, gameData, lockedBranchMap, false);
          if (nonMega) safeStarterId = nonMega.id;
        }
        nextCarry[0] = { id: safeStarterId, ban: [] };
        seenFam.add(starterHead);
        megaUsed = nextCarry.some((s) => gameData.pokemonById.get(s.id)?.is_mega);
      }
      const availFamCount = new Set([...originMap.keys()].map((id) => gameData.familyHead(id))).size;
      const expectedTeamSize = Math.min(6, Math.max(nextCarry.length, availFamCount));

      if (nextCarry.length === currentSlots.length && isSquadLegal(nextCarry, gameData, std.exclusiveGroups)) {
        evolvedCarry = nextCarry;
        if (nextCarry.length >= expectedTeamSize) {
          const carryRes = await callEngine({
            mode: "simulate",
            team: toSimTeam(evolvedCarry, m.levelCap),
            battles: m.battles,
            gauntlet: m.gauntlet,
            runs: stepSearch.finalRuns,
            seed: 42 + mIdx,
            capture_replay: false,
          });
          chosenSim = carryRes;
          if (Number(carryRes.win_rate || 0) >= passThreshold) {
            chosenSlots = evolvedCarry;
            chosenSim = await ensureSimReplays(
              carryRes,
              evolvedCarry,
              m.levelCap,
              m.battles,
              m.gauntlet,
              42 + mIdx
            );
          }
        }
      }
    }

    // 2. 首章建队、扩编或沿用阵容低于目标胜率时，执行局部替换搜索
    if (!chosenSlots) {
      const carryHeads = new Set((evolvedCarry || []).map((s) => gameData.familyHead(s.id)));
      const buildRecPool = (ignoreDropped) => {
        const candMap = new Map();
        for (const [id] of originMap) {
          if (blockedIds.has(id)) continue;
          const fh = gameData.familyHead(id);
          if (!ignoreDropped && fh !== starterHead && !carryHeads.has(fh) && droppedFamilies.has(fh)) {
            continue;
          }
          candMap.set(id, { id, level: m.levelCap, shiny: false, rank: 0, taste: null, ban: [] });
        }
        if (candMap.size < 6) {
          for (const [id] of originMap) {
            if (!blockedIds.has(id) && !candMap.has(id)) {
              candMap.set(id, { id, level: m.levelCap, shiny: false, rank: 0, taste: null, ban: [] });
            }
          }
        }
        for (const s of evolvedCarry || []) {
          if (!candMap.has(s.id)) {
            candMap.set(s.id, { id: s.id, level: m.levelCap, shiny: false, rank: 0, taste: null, ban: [] });
          }
        }
        if (starterCurId && !candMap.has(starterCurId)) {
          candMap.set(starterCurId, { id: starterCurId, level: m.levelCap, shiny: false, rank: 0, taste: null, ban: [] });
        }

        const rawCands = [...candMap.values()].filter((item) => {
          if (isCosmeticDuplicateInPool(item.id, candMap)) return false;
          const fh = gameData.familyHead(item.id);
          if (lockedBranchMap.has(fh)) {
            return canEvolveOrMegaFromTo(gameData, lockedBranchMap.get(fh), item.id);
          }
          return true;
        });
        const activeIds = new Set(rawCands.map((x) => x.id));
        return rawCands.filter((item) => {
          const bstCur = gameData.pokemonById.get(item.id)?.bst || 0;
          for (const otherId of activeIds) {
            if (otherId === item.id) continue;
            // 不因更高 BST 的超级形态淘汰普通最终进化型，避免抢占全局 1 只超级位或与未选超级分支互斥
            if (gameData.pokemonById.get(otherId)?.is_mega) continue;
            if (!canEvolveFromTo(gameData, item.id, otherId)) continue;
            const bstOther = gameData.pokemonById.get(otherId)?.bst || 0;
            if (bstOther >= bstCur) return false;
          }
          return true;
        });
      };

      let recPool = buildRecPool(false);
      if (!recPool.length) {
        throw new Error(`当前筛选条件排除了 ${m.title} 全部可用宝可梦，请放宽筛选条件后重试`);
      }
      let targetTeamSize = Math.min(6, recPool.length);

      const runRecWithPool = (poolToUse, seedOff = 0) => {
        const searchObj = {
          shortlist_size: stepSearch.shortlistSize,
          top_k: 1,
          eval_runs: stepSearch.evalRuns,
          final_runs: stepSearch.finalRuns,
          swap_rounds: stepSearch.swapRounds,
          two_swap: stepSearch.twoSwap,
          optimize_bans: true,
          seed: 42 + mIdx + seedOff,
        };
        if (stepSearch.searchDepth === "deep") {
          searchObj.two_swap_rounds = stepSearch.twoSwapRounds;
          searchObj.beam_width = stepSearch.beamWidth;
          searchObj.prescore_ban_aware = stepSearch.prescoreBanAware;
          searchObj.search_depth = "deep";
        }
        return callEngine({
          mode: "recommend",
          battles: m.battles,
          gauntlet: m.gauntlet,
          default_level: m.levelCap,
          candidate_pool: poolToUse,
          constraints: {
            team_size: Math.min(6, poolToUse.length),
            max_legends: 0,
            max_megas: 1,
            respect_team_apart: true,
            base_only: true,
            required_ids: starterCurId && poolToUse.some((x) => x.id === starterCurId) ? [starterCurId] : [],
            exclusive_groups: buildProgExclusiveGroups(poolToUse, std.exclusiveGroups, gameData),
          },
          search: searchObj,
          capture_replay: false,
        });
      };

      let bestSeedOff = 0;
      let recRes = await runRecWithPool(recPool, 0);
      // 候选池过窄且胜率偏低时，允许重新纳入早期暂存家族的进化形态
      if (
        droppedFamilies.size > 0 &&
        Number(recRes?.recommendations?.[0]?.win_rate || 0) < passThreshold * 0.82
      ) {
        const fullRecPool = buildRecPool(true);
        if (fullRecPool.length > recPool.length) {
          const rescueRes = await runRecWithPool(fullRecPool, 100);
          if (
            Number(rescueRes?.recommendations?.[0]?.win_rate || 0) >
            Number(recRes?.recommendations?.[0]?.win_rate || 0) + 0.08
          ) {
            recPool = fullRecPool;
            targetTeamSize = Math.min(6, recPool.length);
            recRes = rescueRes;
            bestSeedOff = 100;
          }
        }
      }

      const recs = recRes?.recommendations || [];
      if (recs.length > 0) {
        const bestRec = recs[0];
        const bestSpecs = (bestRec.team || []).map((t) => ({
          id: Number(t.id),
          ban: t.ban || [],
        }));

        // 优先尝试扩编或替换 1-2 只低贡献非御三家成员
        let pickedSpecs = bestSpecs;
        let pickedSim = null;
        const stageExclGroups = buildProgExclusiveGroups(recPool, std.exclusiveGroups, gameData);
        if (evolvedCarry && evolvedCarry.length > 0 && evolvedCarry.length < targetTeamSize) {
          const carryFams = new Set(evolvedCarry.map((s) => gameData.familyHead(s.id)));
          const novelMembers = bestSpecs.filter((x) => !carryFams.has(gameData.familyHead(x.id)));
          const expanded = evolvedCarry.map((s) => ({ id: s.id, ban: [...(s.ban || [])] }));
          for (const nm of novelMembers) {
            if (expanded.length >= targetTeamSize) break;
            const cand = [...expanded, { id: nm.id, ban: [...(nm.ban || [])] }];
            if (isSquadLegal(cand, gameData, stageExclGroups)) {
              expanded.push({ id: nm.id, ban: [...(nm.ban || [])] });
            }
          }
          if (expanded.length === targetTeamSize && Number(bestRec.win_rate || 0) > 0) {
            const alignedExpanded = alignSquadColumns(evolvedCarry, expanded, gameData);
            const targetGoal = Math.max(0.01, Math.min(passThreshold, Number(bestRec.win_rate || 0) - 0.02));
            const expSim = await callEngine({
              mode: "simulate",
              team: toSimTeam(alignedExpanded, m.levelCap),
              battles: m.battles,
              gauntlet: m.gauntlet,
              runs: stepSearch.finalRuns,
              seed: 42 + mIdx,
              min_win_rate: targetGoal,
              capture_replay: false,
            });
            if (Number(expSim.win_rate || 0) >= targetGoal) {
              pickedSpecs = alignedExpanded;
              pickedSim = expSim;
            }
          }
        } else if (evolvedCarry && evolvedCarry.length === targetTeamSize) {
          const carryFams = new Set(evolvedCarry.map((s) => gameData.familyHead(s.id)));
          const novelMembers = bestSpecs.filter((x) => !carryFams.has(gameData.familyHead(x.id)));
          const pmList = chosenSim?.per_mon_stats || [];
          const replaceableIndices = evolvedCarry
            .map((s, idx) => ({
              idx,
              isStarter: starterHead > 0 && gameData.familyHead(s.id) === starterHead,
              dmg: Number(pmList[idx]?.avg_damage || 0),
            }))
            .filter((x) => !x.isStarter)
            .sort((a, b) => a.dmg - b.dmg)
            .map((x) => x.idx);

          const targetGoal = Math.max(0.01, Math.min(passThreshold, Number(bestRec.win_rate || 0) - 0.02));
          for (const kSwap of [1, 2]) {
            if (Number(bestRec.win_rate || 0) <= 0) break;
            if (novelMembers.length < kSwap || replaceableIndices.length < kSwap) continue;
            const trial = evolvedCarry.map((s) => ({ id: s.id, ban: [...(s.ban || [])] }));
            for (let j = 0; j < kSwap; j++) {
              trial[replaceableIndices[j]] = {
                id: novelMembers[j].id,
                ban: [...(novelMembers[j].ban || [])],
              };
            }
            if (!isSquadLegal(trial, gameData, stageExclGroups)) continue;

            const alignedTrial = alignSquadColumns(evolvedCarry, trial, gameData);
            const trialSim = await callEngine({
              mode: "simulate",
              team: toSimTeam(alignedTrial, m.levelCap),
              battles: m.battles,
              gauntlet: m.gauntlet,
              runs: stepSearch.finalRuns,
              seed: 42 + mIdx,
              min_win_rate: targetGoal,
              capture_replay: false,
            });
            if (Number(trialSim.win_rate || 0) >= targetGoal) {
              pickedSpecs = alignedTrial;
              pickedSim = trialSim;
              break;
            }
          }
        }

        const aligned = alignSquadColumns(evolvedCarry || currentSlots, pickedSpecs, gameData);
        if (pickedSim && sameSquadSlots(aligned, pickedSpecs)) {
          chosenSlots = aligned;
          chosenSim = await ensureSimReplays(
            pickedSim,
            aligned,
            m.levelCap,
            m.battles,
            m.gauntlet,
            42 + mIdx
          );
        } else if (!pickedSim && bestSeedOff === 0 && bestRec.sim && sameSquadSlots(aligned, bestSpecs)) {
          chosenSlots = aligned;
          chosenSim = await ensureSimReplays(
            bestRec.sim,
            aligned,
            m.levelCap,
            m.battles,
            m.gauntlet,
            42 + mIdx
          );
        } else {
          const alignedSim = await callEngine({
            mode: "simulate",
            team: toSimTeam(aligned, m.levelCap),
            battles: m.battles,
            gauntlet: m.gauntlet,
            runs: stepSearch.finalRuns,
            seed: 42 + mIdx,
            capture_replay: true,
          });
          chosenSlots = aligned;
          chosenSim = alignedSim;
        }
      } else if (evolvedCarry) {
        chosenSlots = evolvedCarry;
        if (chosenSim) {
          chosenSim = await ensureSimReplays(
            chosenSim,
            evolvedCarry,
            m.levelCap,
            m.battles,
            m.gauntlet,
            42 + mIdx
          );
        } else {
          chosenSim = await callEngine({
            mode: "simulate",
            team: toSimTeam(evolvedCarry, m.levelCap),
            battles: m.battles,
            gauntlet: m.gauntlet,
            runs: stepSearch.finalRuns,
            seed: 42 + mIdx,
            capture_replay: true,
          });
        }
      }
    }

    if (!chosenSlots || !chosenSlots.length) {
      throw new Error(`${m.title} 未能构建合法阵容`);
    }

    if (currentSlots) {
      const prevFams = new Set(currentSlots.map((s) => gameData.familyHead(s.id)));
      const curFams = new Set(chosenSlots.map((s) => gameData.familyHead(s.id)));
      for (const pf of prevFams) {
        if (!curFams.has(pf)) droppedFamilies.add(pf);
      }
    }
    for (const s of chosenSlots) {
      const fh = gameData.familyHead(s.id);
      lockedMultiGroupHeads.add(fh);
      lockedBranchMap.set(fh, s.id);
      if (!firstSeenOrigin.has(s.id) && originMap.has(s.id)) {
        firstSeenOrigin.set(s.id, { chapterIdx: m.poolChapterIdx, origin: originMap.get(s.id) });
      }
    }

    // 多房分段上限（如 Lv.83->88->93->95->100）全档逐点验证，避免非单调升级导致二分误判
    let leagueRushInfo = null;
    if (m.isLeague) {
      const minRoomCap = Number(m.levelCapMin ?? m.levelCap ?? 100);
      const maxRoomCap = Number(m.levelCapMax ?? m.levelCap ?? 100);
      const prevCap = mIdx > 0 ? milestones[mIdx - 1].levelCap : 75;
      let safeLevel = maxRoomCap;
      if (Number(chosenSim?.win_rate || 0) >= 0.875) {
        const probeLevels = [
          minRoomCap,
          ...(m.roomCaps || []),
          82, 85, 88, 90, 92, 93, 94, 95, 96, 97, 98, 99,
        ]
          .filter((lv, idx, arr) => lv >= minRoomCap && lv < maxRoomCap && arr.indexOf(lv) === idx)
          .sort((a, b) => a - b);
        const probeRuns = Math.min(64, stepSearch.finalRuns);
        const maxParallel = Math.max(1, Math.min(3, Number(workerPool?.maxWorkers) || 1));
        const probeAt = (probeLv) =>
          callEngine({
            mode: "simulate",
            team: toSimTeam(chosenSlots, probeLv),
            battles: m.battles,
            gauntlet: true,
            runs: probeRuns,
            seed: 99,
            min_win_rate: 0.875,
            track_mon_stats: false,
            capture_replay: false,
          });

        const passFlags = new Array(probeLevels.length).fill(false);
        for (let start = 0; start < probeLevels.length; start += maxParallel) {
          const batch = probeLevels.slice(start, start + maxParallel);
          const sims = await Promise.all(batch.map((lv) => probeAt(lv)));
          for (let j = 0; j < sims.length; j++) {
            passFlags[start + j] = Number(sims[j].win_rate || 0) >= 0.875;
          }
        }
        for (let idx = probeLevels.length - 1; idx >= 0; idx--) {
          if (passFlags[idx]) {
            safeLevel = probeLevels[idx];
          } else {
            break;
          }
        }
      }
      leagueRushInfo = {
        safeLevel,
        prevCap,
        minRoomCap,
        maxRoomCap,
        roomCaps: m.roomCaps || [],
        xpSavedPct: computeLeagueXpSavedPct(prevCap, safeLevel),
      };
    }

    chapterResults.push({
      ...m,
      slots: chosenSlots.map((s) => ({ id: s.id, ban: [...(s.ban || [])] })),
      sim: chosenSim,
      leagueRushInfo,
    });
    currentSlots = chosenSlots;
  }

  // 将连续使用同一阵容的章节合并为阶段卡片，同时保留各章独立战报回放
  const stages = [];
  let prevStageSlots = null;
  for (const cr of chapterResults) {
    const sig = cr.slots.map((s) => `${s.id}:${(s.ban || []).join("+")}`).join(",");
    const prevStage = stages[stages.length - 1];
    if (
      prevStage &&
      !prevStage.isLeague &&
      !cr.isLeague &&
      Boolean(prevStage.isPostLeague) === Boolean(cr.isPostLeague) &&
      prevStage.sig === sig
    ) {
      prevStage.chapters.push(cr);
      prevStage.endChapter = cr.chapterIdx;
      prevStage.endTitle = cr.title;
      prevStage.levelCapMax = Math.max(prevStage.levelCapMax, cr.levelCap);
      prevStage.minWinRate = Math.min(prevStage.minWinRate, Number(cr.sim?.win_rate || 0));
      if (cr.isUnlockFinale) prevStage.isUnlockFinale = true;
      continue;
    }

    const prevFamMap = new Map();
    if (prevStageSlots) {
      prevStageSlots.forEach((ps) => prevFamMap.set(gameData.familyHead(ps.id), ps.id));
    }
    const annotatedSlots = cr.slots.map((s, colIdx) => {
      const fh = gameData.familyHead(s.id);
      let changeKind = "init";
      let prevId = null;
      if (prevStageSlots) {
        if (prevFamMap.has(fh)) {
          prevId = prevFamMap.get(fh);
          changeKind = prevId === s.id ? "keep" : "evolve";
        } else {
          changeKind = "new";
        }
      }
      const seenInfo = firstSeenOrigin.get(s.id) || firstSeenOrigin.get(fh);
      const orig = seenInfo?.origin || null;
      const acquisition = orig?.acquisition || "";
      const originText = orig
        ? [orig.acquisition, orig.rate_summary].filter(Boolean).join(" · ")
        : "";
      const transition = prevStageSlots
        ? changeKind === "new"
          ? "replace"
          : changeKind
        : "new";
      return {
        colIdx,
        id: s.id,
        ban: s.ban || [],
        isStarter: starterHead > 0 && fh === starterHead,
        changeKind,
        transition,
        prevId,
        acquisition,
        originText,
      };
    });

    const swappedCount = prevStageSlots
      ? annotatedSlots.filter((x) => x.changeKind === "new").length
      : 0;
    const evolvedCount = prevStageSlots
      ? annotatedSlots.filter((x) => x.changeKind === "evolve").length
      : 0;

    stages.push({
      sig,
      stageIndex: stages.length + 1,
      isLeague: cr.isLeague,
      isPostLeague: Boolean(cr.isPostLeague),
      isUnlockFinale: Boolean(cr.isUnlockFinale),
      startChapter: cr.chapterIdx,
      endChapter: cr.chapterIdx,
      chapterRange: cr.chapterRange || null,
      startTitle: cr.title,
      endTitle: cr.title,
      levelCapMin: cr.levelCapMin ?? cr.levelCap,
      levelCapMax: cr.levelCapMax ?? cr.levelCap,
      minWinRate: Number(cr.sim?.win_rate || 0),
      swappedCount,
      evolvedCount,
      leagueRushInfo: cr.leagueRushInfo || null,
      slots: annotatedSlots,
      chapters: [cr],
    });
    prevStageSlots = cr.slots;
  }

  const uniqueFamilies = new Set();
  for (const st of stages) {
    for (const s of st.slots) uniqueFamilies.add(gameData.familyHead(s.id));
  }

  const tEnd = typeof performance !== "undefined" ? performance.now() : Date.now();
  return {
    region,
    regionZh: regMeta.name_zh || REGION_LABELS_ZH[region] || region,
    starterId: starterHead,
    style,
    searchDepth: normSearchDepth,
    elapsedMs: Math.max(0, Math.round(tEnd - tStart)),
    nextRegion: regMeta.next_region || null,
    nextRegionZh: regMeta.next_region
      ? reachIndex.regions?.[regMeta.next_region]?.name_zh ||
        REGION_LABELS_ZH[regMeta.next_region] ||
        regMeta.next_region
      : null,
    unlockChapter: regMeta.unlock_chapter,
    totalChapters: chapterResults.length,
    totalStages: stages.length,
    uniqueFamilyCount: uniqueFamilies.size,
    leagueStage: stages.find((s) => s.isLeague) || null,
    stages,
  };
}
