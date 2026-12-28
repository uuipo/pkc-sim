/**
 * Poke'Catch 全图鉴与全地区获取速查前端逻辑。
 */

import { fetchVersionedAsset } from "./asset_cache.js?v=017d4c3c17";
import { getSpriteChain, installSpriteFallbackHandler, monImgHtml } from "./sprites.js?v=017d4c3c17";
import { applyVersionBadge, initTypeChartPopover } from "./type_chart_popover.js?v=017d4c3c17";
import {
  esc,
  formatDexBadgeCode,
  initSiteAnnouncement,
  installSelectTitleSync,
  installThemeTransitionGuard,
  installWheelScrollPassthrough,
  loadOptionalCustomNav,
  syncSelectTitles,
} from "./utils.js?v=017d4c3c17";
import {
  MAX_MOVE_RULES,
  MAX_STAT_RULES,
  MOVE_CAT_LABELS_ZH,
  MOVE_STATUS_SHORT_ZH,
  VALID_RARITY_FILTER_KEYS,
  buildDexFormAliases,
  countActiveMoveRules,
  countActiveStatRules,
  createEmptyMoveRule,
  createEmptyStatRule,
  describeMoveRule,
  describeRarityFilter,
  describeStatRule,
  describeTypePairFilter,
  ensureActiveMovesDatalist,
  evaluateEntryAgainstStatRules,
  evaluateLearnsetAgainstMoveRules,
  formatMoveChipHtml,
  getActiveMoveIndex,
  installMoveFilterAutocomplete,
  isMoveRuleActive,
  isStatRuleActive,
  matchesRarityFilter,
  matchesSearchTokens,
  matchesTypePairFilter,
  normalizeTypePair,
  parseMoveRulesParam,
  parseStatRulesParam,
  renderMoveFilterControlsHtml,
  renderRaritySelectOptionsHtml,
  renderStatFilterControlsHtml,
  renderType2OptionsHtml,
  serializeMoveRulesParam,
  serializeStatRulesParam,
  syncMoveFilterHeaderDom,
  syncStatFilterHeaderDom,
  tokenizeSearchQuery,
} from "./mon_filter.js?v=017d4c3c17";

const DEFAULT_STATE = {
  q: "",
  reg: "all",
  type1: "",
  type2: "",
  rarity: "",
  star: "all",
  way: "all",
  sort: "id",
  dir: "asc",
  shiny: false,
  size: 100,
  page: 1,
};

const VALID_SORTS = new Set(["id", "story", "all", "unlock", "bst", "hp", "atk", "def", "spa", "spd", "spe"]);
const VALID_DIR_ASC_DEFAULT = new Set(["id", "unlock"]);
const VALID_SIZES = new Set([50, 100, 200]);

const state = {
  dataset: null,
  entries: [],
  families: [],
  filteredEntries: [],
  filteredGroups: [],
  matchedEntryTotal: 0,
  expandedFamilies: new Set(),
  activeRegTabByMon: new Map(),
  moveIndex: null,
  statRules: [createEmptyStatRule()],
  moveRules: [createEmptyMoveRule()],
  matchedMovesByMonId: new Map(),
  ...DEFAULT_STATE,
};

let searchDebounceTimer = null;
let moveSearchDebounceTimer = null;
let statSearchDebounceTimer = null;
let lastSortBtn = null;
let validTypeKeys = new Set();

function isGroupedMode() {
  return state.sort !== "id";
}

function getEffectiveRegionObj(entry) {
  if (state.reg !== "all") {
    return entry._regionMap ? entry._regionMap.get(state.reg) || null : entry.regions.find((r) => r.region === state.reg) || null;
  }
  return null;
}

function getEffectiveRating(entry) {
  const regObj = getEffectiveRegionObj(entry);
  if (regObj) {
    return {
      storyScore: regObj.story_score === null || regObj.story_score === undefined ? null : Number(regObj.story_score),
      allScore: Number(entry.all_score) || 0,
      star: regObj.star || "",
      starNum: Number(regObj.star_num) || 0,
      isSingleGen: true,
      regionZh: regObj.region_zh,
    };
  }
  return {
    storyScore: entry.story_score === null || entry.story_score === undefined ? null : Number(entry.story_score),
    allScore: Number(entry.all_score) || 0,
    star: entry.overall_star || "",
    starNum: Number(entry.overall_star_num) || 0,
    isSingleGen: false,
    regionZh: "",
  };
}

function matchesStarFilter(entry, starFilter) {
  if (starFilter === "all") return true;
  const rating = getEffectiveRating(entry);
  if (starFilter === "post") {
    return rating.storyScore === null && rating.star.includes("通关后");
  }
  if (starFilter === "event") {
    return rating.storyScore === null && rating.star.includes("限定");
  }
  const want = Number(starFilter);
  return rating.starNum === want;
}

function matchesWayTags(tags, wayFilter) {
  if (wayFilter === "all") return true;
  if (wayFilter === "fossil") {
    return tags.includes("fossil") || tags.includes("underground");
  }
  return tags.includes(wayFilter);
}

function matchesWayFilter(entry, wayFilter) {
  if (wayFilter === "all") return true;
  const regObj = getEffectiveRegionObj(entry);
  const tags = regObj ? regObj.way_tags || [] : entry.way_tags || [];
  return matchesWayTags(tags, wayFilter);
}

function regionMatchesFilters(regObj, entry, starFilter, wayFilter) {
  if (starFilter !== "all") {
    const sc = regObj.story_score === null || regObj.story_score === undefined ? null : Number(regObj.story_score);
    const st = regObj.star || "";
    if (starFilter === "post") {
      if (!(sc === null && st.includes("通关后"))) return false;
    } else if (starFilter === "event") {
      if (!(sc === null && st.includes("限定"))) return false;
    } else if (Number(regObj.star_num) !== Number(starFilter)) {
      return false;
    }
  }
  if (wayFilter !== "all") {
    if (!matchesWayTags(regObj.way_tags || [], wayFilter)) return false;
  }
  return true;
}

function tokenMatchesEntry(entry, tk) {
  return matchesSearchTokens(
    entry._searchMeta || {
      dexCode: entry._dexCode || "",
      num: entry.num,
      id: entry.id,
      haystack: entry._searchText || (entry.search_text || "").toLowerCase(),
    },
    [tk]
  );
}

function entryMatchesSubFilters(entry, tokens, activeMoveCount = 0, activeStatCount = 0) {
  if (!matchesTypePairFilter(entry.types, state.type1, state.type2)) {
    return false;
  }
  if (!matchesRarityFilter(entry, state.rarity)) {
    return false;
  }
  if (!matchesStarFilter(entry, state.star)) {
    return false;
  }
  if (!matchesWayFilter(entry, state.way)) {
    return false;
  }
  if (activeStatCount > 0 && !evaluateEntryAgainstStatRules(entry, state.statRules)) {
    return false;
  }
  if (tokens.length && !tokens.every((tk) => tokenMatchesEntry(entry, tk))) {
    return false;
  }
  if (activeMoveCount > 0 && state.moveIndex) {
    const evalRes = evaluateLearnsetAgainstMoveRules(
      state.moveIndex.getLearnset(entry),
      state.moveRules,
      state.moveIndex
    );
    if (!evalRes.matched) return false;
    state.matchedMovesByMonId.set(entry.id, evalRes.matchedItems);
  }
  return true;
}

function buildFamilies(entries) {
  const byFamily = new Map();
  for (const entry of entries) {
    const fid = Number(entry.family_id ?? entry.id);
    if (!byFamily.has(fid)) {
      byFamily.set(fid, []);
    }
    byFamily.get(fid).push(entry);
  }

  const families = [];
  for (const [familyId, rawMembers] of byFamily.entries()) {
    const members = [...rawMembers].sort(
      (a, b) => (Number(a.family_order) || 0) - (Number(b.family_order) || 0) || a.id - b.id
    );
    const dexPrimary = Math.min(...members.map((m) => (m.id >= 90000 ? m.id : m.base_id || m.id)));
    const dexSecondary = Math.min(...members.map((m) => m.id));
    families.push({
      familyId,
      members,
      dexPrimary,
      dexSecondary,
    });
  }
  return families;
}

function resolveSelectValue(id, rawVal) {
  const val = rawVal || "all";
  const el = document.getElementById(id);
  if (!el) return val;
  return [...el.options].some((o) => o.value === val) ? val : el.options[0]?.value || "all";
}

function applyUrlParamsToState() {
  const sp = new URLSearchParams(location.search);
  state.q = (sp.get("q") || "").trim();
  state.reg = resolveSelectValue("filter-region", sp.get("reg"));

  const rawTypes = sp.get("types") || sp.get("type") || "";
  if (rawTypes && rawTypes !== "all") {
    const parts = rawTypes
      .split(",")
      .map((s) => s.trim())
      .filter((t) => t === "mono" || validTypeKeys.has(t));
    const pair = normalizeTypePair(parts[0] === "mono" ? "" : parts[0], parts[1] || "");
    state.type1 = pair.type;
    state.type2 = pair.type2;
  } else {
    state.type1 = "";
    state.type2 = "";
  }

  const rawRarity = (sp.get("rarity") || "").trim();
  state.rarity = VALID_RARITY_FILTER_KEYS.has(rawRarity) ? rawRarity : "";

  state.star = resolveSelectValue("filter-star", sp.get("star"));
  state.way = resolveSelectValue("filter-way", sp.get("way"));
  state.statRules = parseStatRulesParam(sp.get("sr") || "");
  state.moveRules = parseMoveRulesParam(sp.get("mr") || "");
  const advFold = document.getElementById("pokedex-adv-fold");
  if (advFold && (countActiveStatRules(state.statRules) > 0 || countActiveMoveRules(state.moveRules) > 0)) {
    advFold.open = true;
  }
  const sortRaw = sp.get("sort") || "id";
  state.sort = VALID_SORTS.has(sortRaw) ? sortRaw : "id";
  const dirRaw = sp.get("dir");
  state.dir = dirRaw === "desc" || dirRaw === "asc"
    ? dirRaw
    : VALID_DIR_ASC_DEFAULT.has(state.sort)
      ? "asc"
      : "desc";
  state.shiny = sp.get("shiny") === "1";
  const sz = Number(sp.get("size"));
  state.size = VALID_SIZES.has(sz) ? sz : 100;
  const pg = Number(sp.get("page"));
  state.page = Number.isInteger(pg) && pg >= 1 ? pg : 1;
}

function syncStateToUrl() {
  const sp = new URLSearchParams();
  if (state.q) sp.set("q", state.q);
  if (state.reg !== DEFAULT_STATE.reg) sp.set("reg", state.reg);
  if (state.type1) sp.set("types", state.type2 ? `${state.type1},${state.type2}` : state.type1);
  if (state.rarity) sp.set("rarity", state.rarity);
  if (state.star !== DEFAULT_STATE.star) sp.set("star", state.star);
  if (state.way !== DEFAULT_STATE.way) sp.set("way", state.way);
  const srParam = serializeStatRulesParam(state.statRules);
  if (srParam) sp.set("sr", srParam);
  const mrParam = serializeMoveRulesParam(state.moveRules);
  if (mrParam) sp.set("mr", mrParam);
  if (state.sort !== DEFAULT_STATE.sort) sp.set("sort", state.sort);
  const defaultDir = VALID_DIR_ASC_DEFAULT.has(state.sort) ? "asc" : "desc";
  if (state.dir !== defaultDir || state.sort !== DEFAULT_STATE.sort) sp.set("dir", state.dir);
  if (state.shiny) sp.set("shiny", "1");
  if (state.size !== DEFAULT_STATE.size) sp.set("size", String(state.size));
  if (state.page !== DEFAULT_STATE.page) sp.set("page", String(state.page));

  const qs = sp.toString();
  const nextUrl = qs ? `${location.pathname}?${qs}` : location.pathname;
  if (`${location.pathname}${location.search}` !== nextUrl) {
    history.replaceState(null, "", nextUrl);
  }
}

function syncAdvBadgeAndPills() {
  const activeStatCount = countActiveStatRules(state.statRules);
  const activeMoveCount = countActiveMoveRules(state.moveRules);
  const advTotal = activeStatCount + activeMoveCount;
  const advBadge = document.getElementById("pokedex-adv-badge");
  if (advBadge) {
    advBadge.hidden = advTotal === 0;
    advBadge.textContent = `已启用 ${advTotal} 项`;
  }

  const pillsWrap = document.getElementById("pokedex-active-pills");
  if (!pillsWrap) return;
  const pills = [];
  if (state.q) pills.push({ key: "q", label: `搜索: ${state.q}` });
  if (state.reg !== "all") {
    const regOpt = (state.dataset?.regions || []).find((r) => r.key === state.reg);
    pills.push({ key: "reg", label: `地区: ${regOpt?.label || state.reg}` });
  }
  if (state.type1) pills.push({ key: "type", label: `属性: ${describeTypePairFilter(state.type1, state.type2)}` });
  if (state.rarity) pills.push({ key: "rarity", label: `分类: ${describeRarityFilter(state.rarity)}` });
  if (state.star !== "all") {
    const starEl = document.getElementById("filter-star");
    const starLbl = starEl ? [...starEl.options].find((o) => o.value === state.star)?.textContent || state.star : state.star;
    pills.push({ key: "star", label: `评级: ${starLbl}` });
  }
  if (state.way !== "all") {
    const wayEl = document.getElementById("filter-way");
    const wayLbl = wayEl ? [...wayEl.options].find((o) => o.value === state.way)?.textContent || state.way : state.way;
    pills.push({ key: "way", label: `途径: ${wayLbl}` });
  }
  for (let i = 0; i < state.statRules.length; i++) {
    if (isStatRuleActive(state.statRules[i])) {
      pills.push({ key: `statRule:${i}`, label: `种族: ${describeStatRule(state.statRules[i])}` });
    }
  }
  for (let i = 0; i < state.moveRules.length; i++) {
    if (isMoveRuleActive(state.moveRules[i])) {
      pills.push({ key: `moveRule:${i}`, label: `招式${i + 1}: ${describeMoveRule(state.moveRules[i])}` });
    }
  }
  if (!pills.length) {
    pillsWrap.hidden = true;
    pillsWrap.innerHTML = "";
    return;
  }
  pillsWrap.hidden = false;
  pillsWrap.innerHTML = `${pills
    .map(
      (p) =>
        `<button type="button" class="btn btn-xs btn-outline pc-pill-btn" data-pkx-clear-pill="${esc(p.key)}">${esc(p.label)} ×</button>`
    )
    .join("")}<button type="button" class="btn btn-xs btn-outline" data-pkx-reset-all="1">重置筛选</button>`;
}

function syncControlsFromState() {
  const qEl = document.getElementById("q-input");
  const clearBtn = document.getElementById("clear-q-btn");
  if (qEl && qEl.value !== state.q) qEl.value = state.q;
  if (clearBtn) clearBtn.hidden = !state.q;

  const setSelect = (id, val) => {
    const el = document.getElementById(id);
    if (!el) return;
    const hasOpt = [...el.options].some((o) => o.value === val);
    el.value = hasOpt ? val : el.options[0]?.value || "all";
  };
  setSelect("filter-region", state.reg);
  setSelect("filter-region-top", state.reg);
  setSelect("mobile-region-select", state.reg);
  setSelect("filter-type1", state.type1);
  const type2Field = document.getElementById("filter-type2-field");
  const type2El = document.getElementById("filter-type2");
  if (type2Field) type2Field.hidden = !state.type1;
  if (type2El) {
    if (state.type1) {
      if (type2El.dataset.primary !== state.type1) {
        type2El.innerHTML = renderType2OptionsHtml(state.type1, state.type2);
        type2El.dataset.primary = state.type1;
      }
      setSelect("filter-type2", state.type2);
    } else {
      type2El.dataset.primary = "";
      type2El.value = "";
    }
  }
  setSelect("filter-rarity", state.rarity);
  setSelect("filter-star", state.star);
  setSelect("filter-way", state.way);
  setSelect("mobile-sort-select", state.sort);

  const mobileDirBtn = document.getElementById("mobile-sort-dir-btn");
  if (mobileDirBtn) {
    mobileDirBtn.textContent = state.dir === "asc" ? "↑" : "↓";
    mobileDirBtn.setAttribute("aria-label", state.dir === "asc" ? "当前升序，点击切换为降序" : "当前降序，点击切换为升序");
  }

  const filterBadge = document.getElementById("pokedex-filter-badge");
  if (filterBadge) {
    const activeSecondaryCount =
      (state.type1 ? 1 : 0) +
      (state.rarity ? 1 : 0) +
      (state.star !== "all" ? 1 : 0) +
      (state.way !== "all" ? 1 : 0) +
      countActiveStatRules(state.statRules) +
      countActiveMoveRules(state.moveRules) +
      (state.shiny ? 1 : 0);
    filterBadge.hidden = activeSecondaryCount === 0;
    filterBadge.textContent = String(activeSecondaryCount);
  }

  const shinyEl = document.getElementById("toggle-shiny");
  if (shinyEl) shinyEl.checked = state.shiny;

  syncAdvBadgeAndPills();

  // 同步表头 aria-sort（仅保留当前排序列）
  const table = document.getElementById("pokedex-table");
  if (table?.tHead?.rows[0]) {
    for (const th of table.tHead.rows[0].cells) {
      const k = th.getAttribute("data-sort-key");
      if (k && k === state.sort) {
        th.setAttribute("aria-sort", state.dir === "asc" ? "ascending" : "descending");
      } else {
        th.removeAttribute("aria-sort");
      }
    }
  }
}

function getUnlockOrder(entry) {
  const regObj = getEffectiveRegionObj(entry);
  const raw = regObj ? regObj.unlock_order : entry.global_unlock_order;
  const num = Number(raw);
  return Number.isFinite(num) ? num : 99999;
}

function getStatSortValue(entry, key) {
  if (key === "id") return entry.id;
  if (key === "bst") return Number(entry.bst) || 0;
  return Number(entry.stats?.[key]) || 0;
}

function compareFamilyDexOrder(a, b, mult = 1) {
  if (a.dexPrimary !== b.dexPrimary) return (a.dexPrimary - b.dexPrimary) * mult;
  return (a.dexSecondary - b.dexSecondary) * mult;
}

function compareMembersForDisplay(a, b, visibleIdSet, sortKey) {
  const ma = a.is_mega ? 1 : 0;
  const mb = b.is_mega ? 1 : 0;
  if (ma !== mb) return mb - ma;

  const aPre = (a.evo_to_ids || []).some((tid) => visibleIdSet.has(tid));
  const bPre = (b.evo_to_ids || []).some((tid) => visibleIdSet.has(tid));
  if (aPre !== bPre) return aPre ? 1 : -1;

  const sa = Number(a.evo_stage) || 0;
  const sb = Number(b.evo_stage) || 0;
  if (sa !== sb) return sb - sa;

  if (sortKey === "story") {
    const rDiff = (getEffectiveRating(b).storyScore ?? 0) - (getEffectiveRating(a).storyScore ?? 0);
    if (rDiff !== 0) return rDiff;
  } else if (sortKey === "all") {
    const aDiff = (Number(b.all_score) || 0) - (Number(a.all_score) || 0);
    if (aDiff !== 0) return aDiff;
  } else if (sortKey === "unlock") {
    const uDiff = getUnlockOrder(a) - getUnlockOrder(b);
    if (uDiff !== 0) return uDiff;
  } else if (sortKey !== "id") {
    const vDiff = getStatSortValue(b, sortKey) - getStatSortValue(a, sortKey);
    if (vDiff !== 0) return vDiff;
  }

  const foDiff = (Number(a.family_order) || 0) - (Number(b.family_order) || 0);
  if (foDiff !== 0) return foDiff;
  return a.id - b.id;
}

function runFilterAndSort() {
  const tokens = tokenizeSearchQuery(state.q);
  const activeMoveCount = countActiveMoveRules(state.moveRules);
  const activeStatCount = countActiveStatRules(state.statRules);
  state.matchedMovesByMonId = new Map();

  const mult = state.dir === "asc" ? 1 : -1;
  const sortKey = state.sort;

  // 按图鉴编号排序时不按家族合并，直接按平铺条目展示与排序
  if (!isGroupedMode()) {
    const matched = [];
    for (const entry of state.entries) {
      if (state.reg !== "all" && !(entry._regionMap ? entry._regionMap.has(state.reg) : entry.regions.some((r) => r.region === state.reg))) {
        continue;
      }
      if (!entryMatchesSubFilters(entry, tokens, activeMoveCount, activeStatCount)) {
        continue;
      }
      matched.push(entry);
    }
    matched.sort((a, b) => (
      (a.num - b.num) ||
      ((a.id === a.num ? 0 : 1) - (b.id === b.num ? 0 : 1)) ||
      (a.id - b.id)
    ) * mult);

    state.filteredEntries = matched;
    state.filteredGroups = [];
    state.matchedEntryTotal = matched.length;

    const totalPages = Math.max(1, Math.ceil(matched.length / state.size));
    if (state.page > totalPages) state.page = totalPages;
    if (state.page < 1) state.page = 1;
    return;
  }

  // 非图鉴编号排序：按游戏内家族聚合，N/A 推图分视作 0 分参与排序
  const hasActiveSubFilter =
    Boolean(state.type1) ||
    Boolean(state.rarity) ||
    state.star !== "all" ||
    state.way !== "all" ||
    tokens.length > 0 ||
    activeMoveCount > 0 ||
    activeStatCount > 0;

  const groups = [];
  let matchedEntryTotal = 0;

  for (const family of state.families) {
    const rawVisible =
      state.reg === "all"
        ? family.members
        : family.members.filter((m) => (m._regionMap ? m._regionMap.has(state.reg) : m.regions.some((r) => r.region === state.reg)));
    if (rawVisible.length === 0) continue;

    const matchedIds = new Set();
    for (const entry of rawVisible) {
      if (entryMatchesSubFilters(entry, tokens, activeMoveCount, activeStatCount)) {
        matchedIds.add(entry.id);
      }
    }
    if (hasActiveSubFilter && matchedIds.size === 0) continue;

    const visibleIdSet = new Set(rawVisible.map((m) => m.id));
    const visibleMembers = [...rawVisible].sort((a, b) =>
      compareMembersForDisplay(a, b, visibleIdSet, sortKey)
    );
    const unevolvedIds = new Set(
      visibleMembers
        .filter((m) => (m.evo_to_ids || []).some((tid) => visibleIdSet.has(tid)))
        .map((m) => m.id)
    );

    let storyPeak = 0;
    let allPeak = 0;
    let bstPeak = 0;
    let statPeak = 0;
    let unlockMin = Infinity;

    const uncollapsedMembers =
      hasActiveSubFilter || state.expandedFamilies.has(family.familyId)
        ? visibleMembers
        : visibleMembers.filter((m) => !unevolvedIds.has(m.id));
    const displayPeakPool = uncollapsedMembers.length > 0 ? uncollapsedMembers : visibleMembers;
    const matchedMembers = hasActiveSubFilter
      ? displayPeakPool.filter((m) => matchedIds.has(m.id))
      : displayPeakPool;
    const peakMembers = matchedMembers.length > 0 ? matchedMembers : displayPeakPool;

    for (const m of peakMembers) {
      const rating = getEffectiveRating(m);
      const effStory = rating.storyScore ?? 0;
      if (effStory > storyPeak) storyPeak = effStory;
      if (rating.allScore > allPeak) allPeak = rating.allScore;
      const bstVal = getStatSortValue(m, "bst");
      if (bstVal > bstPeak) bstPeak = bstVal;
      if (sortKey !== "story" && sortKey !== "all" && sortKey !== "unlock") {
        const sv = getStatSortValue(m, sortKey);
        if (sv > statPeak) statPeak = sv;
      }
      const uo = getUnlockOrder(m);
      if (uo < unlockMin) unlockMin = uo;
    }

    groups.push({
      familyId: family.familyId,
      visibleMembers,
      unevolvedIds,
      matchedIds,
      hasActiveSubFilter,
      dexPrimary: family.dexPrimary,
      dexSecondary: family.dexSecondary,
      storyPeak,
      allPeak,
      bstPeak,
      statPeak,
      unlockMin,
    });
    matchedEntryTotal += hasActiveSubFilter ? matchedIds.size : visibleMembers.length;
  }

  groups.sort((a, b) => {
    if (sortKey === "story") {
      if (a.storyPeak !== b.storyPeak) return (a.storyPeak - b.storyPeak) * mult;
      if (b.allPeak !== a.allPeak) return b.allPeak - a.allPeak;
      return compareFamilyDexOrder(a, b, 1);
    }
    if (sortKey === "all") {
      if (a.allPeak !== b.allPeak) return (a.allPeak - b.allPeak) * mult;
      if (b.bstPeak !== a.bstPeak) return b.bstPeak - a.bstPeak;
      return compareFamilyDexOrder(a, b, 1);
    }
    if (sortKey === "unlock") {
      if (a.unlockMin !== b.unlockMin) return (a.unlockMin - b.unlockMin) * mult;
      return compareFamilyDexOrder(a, b, 1);
    }
    if (a.statPeak !== b.statPeak) return (a.statPeak - b.statPeak) * mult;
    return compareFamilyDexOrder(a, b, 1);
  });

  state.filteredEntries = [];
  state.filteredGroups = groups;
  state.matchedEntryTotal = matchedEntryTotal;

  const totalPages = Math.max(1, Math.ceil(groups.length / state.size));
  if (state.page > totalPages) state.page = totalPages;
  if (state.page < 1) state.page = 1;
}

function getTotalPageItems() {
  return isGroupedMode() ? state.filteredGroups.length : state.filteredEntries.length;
}

function renderPaginationBar(container, totalItems, totalPages, posId, unitLabel) {
  if (!container) return;
  if (totalItems === 0) {
    container.innerHTML = "";
    return;
  }
  const cur = state.page;
  container.innerHTML = `
    <label for="page-size-${posId}" class="sr-only">每页显示数量</label>
    <select id="page-size-${posId}" data-page-size aria-label="每页显示数量">
      ${[50, 100, 200]
        .map((n) => `<option value="${n}"${n === state.size ? " selected" : ""}>${n} ${unitLabel}/页</option>`)
        .join("")}
    </select>
    <div class="page-nav-group" role="group" aria-label="页码导航">
      <button type="button" class="page-nav-btn" data-page-go="1" ${cur <= 1 ? "disabled" : ""}>« 首页</button>
      <button type="button" class="page-nav-btn" data-page-go="${cur - 1}" ${cur <= 1 ? "disabled" : ""}>‹ 上一页</button>
      <span class="page-info">第 ${cur} / ${totalPages} 页</span>
      <button type="button" class="page-nav-btn" data-page-go="${cur + 1}" ${cur >= totalPages ? "disabled" : ""}>下一页 ›</button>
      <button type="button" class="page-nav-btn" data-page-go="${totalPages}" ${cur >= totalPages ? "disabled" : ""}>末页 »</button>
    </div>
    <form class="page-jump-form" data-page-jump>
      <label for="page-jump-input-${posId}" class="sr-only">跳转页码</label>
      <input type="number" id="page-jump-input-${posId}" min="1" max="${totalPages}" value="${cur}" inputmode="numeric">
      <button type="submit" class="btn btn-outline btn-sm">跳转</button>
    </form>
  `;
}

function renderRegionInnerHtml(r, { showHeader = true } = {}) {
  const bulletsHtml = (r.bullets || []).map((b) => `<li>${esc(b)}</li>`).join("");
  const moreWildHtml = r.wild_more?.length
    ? `<details class="sub-disclosure">
         <summary>其余 ${r.wild_more.length} 处地点</summary>
         <ul>${r.wild_more.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>
       </details>`
    : "";
  const detailsHtml = r.details?.length
    ? `<details class="sub-disclosure">
         <summary>解锁条件与详情</summary>
         <ul>${r.details.map((d) => `<li>${esc(d)}</li>`).join("")}</ul>
       </details>`
    : "";
  const headerHtml = showHeader
    ? `<div class="gen-block-hdr">
         <span class="gen-pill">${esc(r.region_zh)}</span>
         ${r.post_league && r.region !== "event" && r.region !== "world_boss" ? `<span class="gen-post-tag">通关后</span>` : ""}
       </div>`
    : "";
  return `
    ${headerHtml}
    <ul class="acq-bullets">${bulletsHtml}</ul>
    ${moreWildHtml}
    ${detailsHtml}
  `;
}

function resolveInitialRegTabIndex(entry, displayRegions) {
  const savedKey = state.activeRegTabByMon.get(entry.id);
  if (savedKey) {
    const idx = displayRegions.findIndex((r) => r.region === savedKey);
    if (idx >= 0) return idx;
  }
  if (state.star !== "all" || state.way !== "all") {
    const idx = displayRegions.findIndex((r) => regionMatchesFilters(r, entry, state.star, state.way));
    if (idx >= 0) return idx;
  }
  return 0;
}

function renderAcqRegionsHtml(entry) {
  const displayRegions =
    state.reg === "all"
      ? entry.regions
      : entry.regions.filter((r) => r.region === state.reg);

  if (displayRegions.length === 0) return "";
  if (displayRegions.length === 1) {
    return `<div class="gen-block-list"><div class="gen-block">${renderRegionInnerHtml(displayRegions[0], { showHeader: true })}</div></div>`;
  }

  const activeIdx = resolveInitialRegTabIndex(entry, displayRegions);
  const tabsHtml = displayRegions
    .map((r, i) => {
      const selected = i === activeIdx;
      const postBadge =
        r.post_league && r.region !== "event" && r.region !== "world_boss"
          ? `<span class="acq-tab-badge">通关后</span>`
          : "";
      return `<button type="button" class="acq-tab" role="tab" id="acq-${entry.id}-tab-${i}" data-mon-id="${entry.id}" data-region-key="${esc(r.region)}" aria-selected="${selected ? "true" : "false"}" tabindex="${selected ? "0" : "-1"}"><span>${esc(r.region_zh)}</span>${postBadge}</button>`;
    })
    .join("");

  const panelsHtml = displayRegions
    .map((r, i) => {
      const selected = i === activeIdx;
      return `<div class="acq-tabpanel" role="tabpanel" id="acq-${entry.id}-panel-${i}" aria-labelledby="acq-${entry.id}-tab-${i}" data-tab-id="acq-${entry.id}-tab-${i}"${selected ? ' tabindex="0"' : ' hidden="until-found"'}><div class="acq-tabpanel-inner">${renderRegionInnerHtml(r, { showHeader: false })}</div></div>`;
    })
    .join("");

  return `
    <div class="acq-tabs">
      <div class="acq-tablist" role="tablist" aria-label="${esc(entry.name_zh)} 各地区获取方式">
        ${tabsHtml}
      </div>
      ${panelsHtml}
    </div>
  `;
}

function renderRowHtml(
  entry,
  {
    isSibling = false,
    isPrevo = false,
    hidden = false,
    isGroupFirst = false,
    isGroupLast = false,
  } = {}
) {
  const dexStr = entry._dexCode || formatDexBadgeCode(entry);
  const flags = [];
  if (entry.is_cosmetic) flags.push(`<span class="mini-tag">纯外观形态</span>`);
  else if (entry.is_mega) flags.push(`<span class="mini-tag mini-tag-mega">${entry.id === 73821 || entry.id === 73831 ? "原始回归" : "超级进化"}</span>`);
  else if (entry.is_form) flags.push(`<span class="mini-tag">特殊形态</span>`);
  if (entry.is_special) flags.push(`<span class="mini-tag mini-tag-warn">限定活动</span>`);
  if (entry.mythical) flags.push(`<span class="mini-tag mini-tag-legend">幻之宝可梦</span>`);
  else if (entry.legendary) flags.push(`<span class="mini-tag mini-tag-legend">传说宝可梦</span>`);

  const showShiny = state.shiny && !entry.shiny_locked;
  const spriteHtml = monImgHtml(
    entry.id,
    showShiny,
    `${entry.name_zh}${showShiny ? "（异色）" : ""}`,
    72,
    "pokedex-sprite",
    entry.sprite_key || entry.name_en
  );
  const shinyLockTag = entry.shiny_locked ? `<span class="mini-tag mini-tag-warn">暂无闪光形态</span>` : "";

  const typeBadges = (entry.types || [])
    .map((tk, i) => `<span class="type-badge type-${esc(tk)}">${esc(entry.types_zh?.[i] || tk)}</span>`)
    .join("");

  const st = entry.stats;
  const effRating = getEffectiveRating(entry);
  const starClass = `star-${effRating.starNum}`;

  // 常规推图分单元格
  let storyCellHtml = "";
  if (effRating.storyScore === null) {
    const reasonText = effRating.star.includes("限定") ? "限定活动" : "通关后解锁";
    storyCellHtml = `
      <div class="rating-box">
        <div class="rating-score-line">
          <span class="rating-na">不评分<span class="rating-na-sub">（${esc(reasonText)}）</span></span>
        </div>
      </div>
    `;
  } else {
    const scoredRegions = (entry.regions || []).filter(
      (r) => r.story_score !== null && r.story_score !== undefined
    );
    const singleRegionLabel = effRating.isSingleGen
      ? effRating.regionZh
      : (entry.regions || []).length > 1 && scoredRegions.length === 1
        ? scoredRegions[0].region_zh
        : "";
    const regChipsHtml =
      !effRating.isSingleGen && scoredRegions.length > 1
        ? `<div class="rating-gen-chips">${scoredRegions
            .map((r) => `<span class="rating-chip">${esc(r.region_zh)} ${Number(r.story_score).toFixed(1)}</span>`)
            .join("")}</div>`
        : "";
    storyCellHtml = `
      <div class="rating-box">
        <div class="rating-score-line">
          <span class="rating-score">${effRating.storyScore.toFixed(1)}</span>
          ${singleRegionLabel ? `<span class="gen-post-tag">${esc(singleRegionLabel)}</span>` : ""}
        </div>
        <span class="rating-star ${starClass}">${esc(effRating.star)}</span>
        ${regChipsHtml}
      </div>
    `;
  }

  // 全模式综合分单元格
  const allScoreHtml = `
    <div class="rating-box">
      <div class="rating-score-line">
        <span class="rating-score">${Number(entry.all_score).toFixed(1)}</span>
      </div>
    </div>
  `;

  // 统一进化方式与进化道具说明（置于各地区获取最上方，不按地区重复）
  const evoTopHtml = entry.evolutions?.length
    ? `<div class="evo-top-box">
         <ul class="acq-bullets">${entry.evolutions.map((ev) => `<li>${esc(ev)}</li>`).join("")}</ul>
         ${entry.evo_details?.length ? `<div class="evo-item-hint">${entry.evo_details.map((d) => esc(String(d).replace(/[。；]+$/, ""))).join("；")}。</div>` : ""}
       </div>`
    : "";

  const acqTabsHtml = renderAcqRegionsHtml(entry);

  const commentTextHtml = entry.comment ? `<p class="combat-comment">${esc(entry.comment)}</p>` : "";
  const warningsHtml = entry.warnings?.length
    ? `<ul class="combat-warnings">${entry.warnings.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>`
    : "";
  const learnItems = state.moveIndex ? state.moveIndex.getLearnset(entry) : [];
  const matchedMoves = state.matchedMovesByMonId.get(entry.id) || [];
  const matchedMovesHtml = matchedMoves.length
    ? `<div class="matched-moves-strip" aria-label="命中招式">${matchedMoves.map((it) => formatMoveChipHtml(it)).join("")}</div>`
    : "";
  const learnsetDisclosureHtml = learnItems.length
    ? `<details class="sub-disclosure learnset-disclosure" data-learnset-mon="${entry.id}"><summary>可学招式（共 ${learnItems.length} 招）</summary><div class="learnset-list-wrap"></div></details>`
    : "";
  const commentCellHtml =
    commentTextHtml || warningsHtml || matchedMovesHtml || learnsetDisclosureHtml
      ? `${commentTextHtml}${warningsHtml}${matchedMovesHtml}${learnsetDisclosureHtml}`
      : `<span class="gen-post-tag">—</span>`;

  const rowClasses = [
    "tier-row",
    `tier-${entry.tier_key || "common"}`,
    isSibling ? "is-family-sibling" : "",
    isPrevo ? "is-prevo-row" : "",
    isGroupFirst ? "is-group-first" : "",
    isGroupLast ? "is-group-last" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return `
    <tr class="${esc(rowClasses)}" data-mon-id="${entry.id}"${hidden ? " hidden" : ""}>
      <td class="col-id">
        <div class="dex-id-num">${esc(dexStr)}</div>
        ${flags.length ? `<div class="mon-flags">${flags.join("")}</div>` : ""}
      </td>
      <td class="col-sprite">
        <div class="sprite-cell-wrap">${spriteHtml}${shinyLockTag}</div>
      </td>
      <td class="col-name">
        <div class="mon-zh-name">${esc(entry.name_zh)}</div>
        ${entry.name_en && entry.name_en !== entry.name_zh ? `<div class="mon-en-name">${esc(entry.name_en)}</div>` : ""}
        <div class="type-badge-row">${typeBadges}</div>
      </td>
      <td class="stat-cell" data-stat-label="HP">${st.hp}</td>
      <td class="stat-cell" data-stat-label="物攻">${st.atk}</td>
      <td class="stat-cell" data-stat-label="物防">${st.def}</td>
      <td class="stat-cell" data-stat-label="特攻">${st.spa}</td>
      <td class="stat-cell" data-stat-label="特防">${st.spd}</td>
      <td class="stat-cell" data-stat-label="速度">${st.spe}</td>
      <td class="stat-cell stat-bst" data-stat-label="总和">${entry.bst}</td>
      <td class="col-rating" data-label="常规推图分">${storyCellHtml}</td>
      <td class="col-rating-all" data-label="全模式综合分">${allScoreHtml}</td>
      <td class="col-acq" data-label="获取方式">
        ${evoTopHtml}
        ${acqTabsHtml}
      </td>
      <td class="col-comment" data-label="备注">${commentCellHtml}</td>
    </tr>
  `;
}

function buildPrevoPreviewText(prevoMembers) {
  const names = prevoMembers.slice(0, 3).map((m) => m.name_zh);
  const tail = prevoMembers.length > 3 ? "等" : "";
  return `${names.join("、")}${tail}`;
}

function renderCollapseButtonInnerHtml(prevoCount, previewText, expanded) {
  const chevronSvg = `<svg class="collapse-chevron" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4 6l4 4 4-4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const label = expanded ? "收起未进化形态" : "展开未进化形态";
  const meta = expanded ? String(prevoCount) : esc(previewText);
  return `${chevronSvg}<span>${label}</span><span class="collapse-preview-names">${meta}</span>`;
}

function renderFamilyTbodyHtml(group) {
  const multiCls = group.visibleMembers.length > 1 ? " is-multi-family" : "";
  const prevoMembers = group.visibleMembers.filter((m) => group.unevolvedIds.has(m.id));
  const hasPrevo = prevoMembers.length > 0;
  const isExpanded = group.hasActiveSubFilter || state.expandedFamilies.has(group.familyId);
  const showToggleRow = !group.hasActiveSubFilter && hasPrevo;
  const previewText = hasPrevo ? buildPrevoPreviewText(prevoMembers) : "";

  const visibleFlags = group.visibleMembers.map((m) => isExpanded || !group.unevolvedIds.has(m.id));
  const firstVisIdx = visibleFlags.indexOf(true);
  const lastVisIdx = showToggleRow ? -1 : visibleFlags.lastIndexOf(true);

  const rowsHtml = group.visibleMembers
    .map((entry, idx) => {
      const isPrevo = group.unevolvedIds.has(entry.id);
      const hidden = isPrevo && !isExpanded;
      return renderRowHtml(entry, {
        isSibling: group.hasActiveSubFilter && !group.matchedIds.has(entry.id),
        isPrevo,
        hidden,
        isGroupFirst: idx === firstVisIdx,
        isGroupLast: idx === lastVisIdx,
      });
    })
    .join("");

  const toggleRowHtml = showToggleRow
    ? `<tr class="family-toggle-row is-group-last">
         <td colspan="14" class="family-toggle-cell">
           <button type="button" class="btn btn-outline btn-sm family-collapse-btn" data-toggle-family="${esc(group.familyId)}" data-prevo-count="${prevoMembers.length}" data-prevo-preview="${esc(previewText)}" aria-expanded="${isExpanded ? "true" : "false"}">${renderCollapseButtonInnerHtml(prevoMembers.length, previewText, isExpanded)}</button>
         </td>
       </tr>`
    : "";

  return `<tbody class="family-group${multiCls}" data-family-id="${esc(group.familyId)}">${rowsHtml}${toggleRowHtml}</tbody>`;
}

function syncTbodyGroupEdges(tbody) {
  const allRows = [...tbody.querySelectorAll(":scope > tr")];
  for (const tr of allRows) {
    tr.classList.remove("is-group-first", "is-group-last");
  }
  const visibleRows = allRows.filter((tr) => !tr.hidden);
  if (visibleRows.length > 0) {
    visibleRows[0].classList.add("is-group-first");
    visibleRows[visibleRows.length - 1].classList.add("is-group-last");
  }
}

function activateAcqTab(tabBtn, { focusTab = false, scrollIntoView = true } = {}) {
  const tabsContainer = tabBtn?.closest(".acq-tabs");
  if (!tabsContainer) return;
  const tabs = [...tabsContainer.querySelectorAll('.acq-tab[role="tab"]')];
  const panels = [...tabsContainer.querySelectorAll('.acq-tabpanel[role="tabpanel"]')];

  const monId = Number(tabBtn.getAttribute("data-mon-id"));
  const regKey = tabBtn.getAttribute("data-region-key");
  if (monId && regKey) {
    state.activeRegTabByMon.set(monId, regKey);
  }

  for (const tab of tabs) {
    const selected = tab === tabBtn;
    tab.setAttribute("aria-selected", selected ? "true" : "false");
    tab.setAttribute("tabindex", selected ? "0" : "-1");
  }

  for (const panel of panels) {
    const isTarget = panel.getAttribute("data-tab-id") === tabBtn.id;
    if (isTarget) {
      panel.removeAttribute("hidden");
      panel.setAttribute("tabindex", "0");
    } else {
      panel.setAttribute("hidden", "until-found");
      panel.removeAttribute("tabindex");
    }
  }

  if (focusTab) {
    tabBtn.focus({ preventScroll: true });
  }
  if (scrollIntoView) {
    tabBtn.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
}

function renderAll() {
  syncControlsFromState();
  const grouped = isGroupedMode();
  const totalItems = getTotalPageItems();
  const totalPool = state.dataset?.meta?.total_count || state.entries.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / state.size));
  const startIdx = (state.page - 1) * state.size;

  const statusEl = document.getElementById("pokedex-status");
  const table = document.getElementById("pokedex-table");
  const tableWrap = document.getElementById("pokedex-table-wrap");
  const emptyEl = document.getElementById("pokedex-empty");
  const emptyMsg = document.getElementById("pokedex-empty-msg");

  if (table) {
    table.classList.toggle("is-grouped-table", grouped);
    table.dataset.sortCol = state.sort || "id";
    while (table.tBodies.length > 0) {
      table.tBodies[0].remove();
    }
  }

  if (grouped) {
    const pageSlice = state.filteredGroups.slice(startIdx, startIdx + state.size);
    if (statusEl) {
      const startShow = totalItems === 0 ? 0 : startIdx + 1;
      const endShow = startIdx + pageSlice.length;
      const prefix =
        state.matchedEntryTotal === totalPool
          ? `共 ${state.matchedEntryTotal} 条（${totalItems} 组）`
          : `筛选 ${state.matchedEntryTotal} / ${totalPool} 条（${totalItems} 组）`;
      statusEl.textContent =
        totalItems === 0 ? prefix : `${prefix} · 第 ${startShow}–${endShow} 组`;
    }
    if (totalItems === 0) {
      if (tableWrap) tableWrap.hidden = true;
      if (emptyEl) emptyEl.hidden = false;
      if (emptyMsg) emptyMsg.textContent = "未找到匹配的宝可梦。";
    } else {
      if (tableWrap) tableWrap.hidden = false;
      if (emptyEl) emptyEl.hidden = true;
      table?.insertAdjacentHTML("beforeend", pageSlice.map(renderFamilyTbodyHtml).join(""));
    }
    renderPaginationBar(document.getElementById("pagination-top"), totalItems, totalPages, "top", "组");
    renderPaginationBar(document.getElementById("pagination-bottom"), totalItems, totalPages, "bottom", "组");
  } else {
    const pageSlice = state.filteredEntries.slice(startIdx, startIdx + state.size);
    if (statusEl) {
      const startShow = totalItems === 0 ? 0 : startIdx + 1;
      const endShow = startIdx + pageSlice.length;
      const prefix =
        totalItems === totalPool
          ? `共 ${totalItems} 条`
          : `筛选 ${totalItems} / ${totalPool} 条`;
      statusEl.textContent =
        totalItems === 0 ? prefix : `${prefix} · 第 ${startShow}–${endShow} 条`;
    }
    if (totalItems === 0) {
      if (tableWrap) tableWrap.hidden = true;
      if (emptyEl) emptyEl.hidden = false;
      if (emptyMsg) emptyMsg.textContent = "未找到匹配的宝可梦。";
    } else {
      if (tableWrap) tableWrap.hidden = false;
      if (emptyEl) emptyEl.hidden = true;
      const rowsHtml = pageSlice.map((entry) => renderRowHtml(entry)).join("");
      table?.insertAdjacentHTML("beforeend", `<tbody class="flat-tbody">${rowsHtml}</tbody>`);
    }
    renderPaginationBar(document.getElementById("pagination-top"), totalItems, totalPages, "top", "条");
    renderPaginationBar(document.getElementById("pagination-bottom"), totalItems, totalPages, "bottom", "条");
  }

  if (lastSortBtn && document.activeElement !== lastSortBtn) {
    lastSortBtn = null;
  }
  syncWrapFocusability();
}

function syncWrapFocusability() {
  const wrap = document.getElementById("pokedex-table-wrap");
  if (!wrap) return;
  if (wrap.scrollWidth > wrap.clientWidth + 1) wrap.setAttribute("tabindex", "0");
  else wrap.removeAttribute("tabindex");
}

function syncStickyHeaderOffset() {
  const topBar = document.querySelector(".top-bar");
  if (!topBar) return;
  const h = window.innerWidth < 768 ? 0 : Math.ceil(topBar.getBoundingClientRect().height);
  document.documentElement.style.setProperty("--pokedex-sticky-top", `${h}px`);
}

function scrollPokedexTopIntoView() {
  const anchor = document.querySelector(".toolbar-strip") || document.getElementById("pokedex-table-wrap");
  if (!anchor) return;
  const topBarH = window.innerWidth < 768 ? 0 : document.querySelector(".top-bar")?.getBoundingClientRect().height || 0;
  const rect = anchor.getBoundingClientRect();
  if (rect.top < topBarH + 8) {
    window.scrollTo({ top: Math.max(0, window.scrollY + rect.top - topBarH - 8) });
  }
}

function updateAndRender({ resetPage = false } = {}) {
  if (resetPage) state.page = 1;
  runFilterAndSort();
  syncStateToUrl();
  renderAll();
}

function toggleSortColumn(nextKey, sourceBtn = null) {
  if (!VALID_SORTS.has(nextKey)) return;
  if (state.sort === nextKey) {
    state.dir = state.dir === "asc" ? "desc" : "asc";
  } else {
    state.sort = nextKey;
    state.dir = VALID_DIR_ASC_DEFAULT.has(nextKey) ? "asc" : "desc";
  }
  lastSortBtn = sourceBtn;
  updateAndRender({ resetPage: true });
  if (sourceBtn && sourceBtn.isConnected) {
    sourceBtn.focus({ preventScroll: true });
  }
}

function renderPokedexStatFilter() {
  const root = document.getElementById("pokedex-stat-filter-root");
  if (!root) return;
  root.innerHTML = renderStatFilterControlsHtml(state.statRules, {
    scope: "pokedex",
  });
}

function renderPokedexMoveFilter() {
  const root = document.getElementById("pokedex-move-filter-root");
  if (!root) return;
  root.innerHTML = renderMoveFilterControlsHtml(state.moveRules, {
    scope: "pokedex",
    showCurLevelToggle: false,
  });
}

function populateLearnsetDetails(detailsEl) {
  const wrap = detailsEl?.querySelector(".learnset-list-wrap");
  if (!wrap || wrap.dataset.populated === "1") return;
  const monId = Number(detailsEl.getAttribute("data-learnset-mon"));
  const entry = state.entryById?.get(monId);
  const learnItems = entry && state.moveIndex ? state.moveIndex.getLearnset(entry) : [];
  if (!learnItems.length) {
    wrap.innerHTML = `<div class="learnset-empty">无实战有效招式</div>`;
    wrap.dataset.populated = "1";
    return;
  }
  const hitKeys = new Set((state.matchedMovesByMonId.get(monId) || []).map((it) => it.key));
  const typeLabelMap = new Map((state.dataset?.types || []).map((t) => [t.key, t.label]));
  wrap.innerHTML = `<ul class="learnset-list">${learnItems
    .map(({ level, key, move }) => {
      const isHit = hitKeys.has(key);
      const catZh = MOVE_CAT_LABELS_ZH[move.cat] || move.cat;
      const catCls = move.cat === "phys" ? "mv-phys" : move.cat === "spec" ? "mv-spec" : "";
      const catHtml = catCls ? `<b class="${catCls}">${esc(catZh)}</b>` : esc(catZh);
      const pwrTxt = move.power > 0 ? `威${move.power}` : "变化";
      const accTxt = move.acc > 0 ? `${move.acc}%` : "—";
      const stTxt = move.status
        ? ` · ${MOVE_STATUS_SHORT_ZH[move.status] || move.status}${move.status_chance > 0 ? ` ${move.status_chance}%` : ""}`
        : "";
      return `<li class="learnset-item${isHit ? " is-hit" : ""}"><span class="ls-lv">Lv.${level}</span><span class="type-badge type-${esc(move.type)} ls-type">${esc(typeLabelMap.get(move.type) || move.type)}</span><span class="ls-name">${esc(move.name_zh)}</span><span class="ls-meta">${catHtml} · ${esc(pwrTxt)} · 命${esc(accTxt)}${esc(stTxt)}</span></li>`;
    })
    .join("")}</ul>`;
  wrap.dataset.populated = "1";
}

function populateControls(dataset) {
  for (const selId of ["filter-region", "filter-region-top", "mobile-region-select"]) {
    const regSel = document.getElementById(selId);
    if (regSel && dataset.regions) {
      for (const r of dataset.regions) {
        const opt = document.createElement("option");
        opt.value = r.key;
        opt.textContent = r.label;
        regSel.appendChild(opt);
      }
    }
  }

  validTypeKeys = new Set();
  const type1Sel = document.getElementById("filter-type1");
  if (type1Sel && dataset.types) {
    type1Sel.innerHTML = `<option value="">全部属性</option>${dataset.types
      .map((t) => {
        validTypeKeys.add(t.key);
        return `<option value="${esc(t.key)}">${esc(t.label)}</option>`;
      })
      .join("")}`;
  }

  const raritySel = document.getElementById("filter-rarity");
  if (raritySel) {
    raritySel.innerHTML = renderRaritySelectOptionsHtml(state.rarity, "全部罕见度 / 分类");
  }

  ensureActiveMovesDatalist(document, state.moveIndex);
  renderPokedexStatFilter();
  renderPokedexMoveFilter();
}

function bindEvents() {
  const form = document.getElementById("pokedex-filter-form");
  const qInput = document.getElementById("q-input");
  const clearBtn = document.getElementById("clear-q-btn");

  form?.addEventListener("submit", (ev) => {
    ev.preventDefault();
    state.q = qInput.value.trim();
    updateAndRender({ resetPage: true });
  });

  qInput?.addEventListener("input", (ev) => {
    if (ev.isComposing) return;
    if (clearBtn) clearBtn.hidden = !qInput.value.trim();
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = setTimeout(() => {
      state.q = qInput.value.trim();
      updateAndRender({ resetPage: true });
    }, 100);
  });

  qInput?.addEventListener("compositionend", () => {
    if (clearBtn) clearBtn.hidden = !qInput.value.trim();
    clearTimeout(searchDebounceTimer);
    state.q = qInput.value.trim();
    updateAndRender({ resetPage: true });
  });

  clearBtn?.addEventListener("click", () => {
    qInput.value = "";
    state.q = "";
    updateAndRender({ resetPage: true });
    qInput.focus();
  });

  // 主属性 + 条件副属性联动下拉
  document.getElementById("filter-type1")?.addEventListener("change", (ev) => {
    const nextT1 = ev.target.value;
    const pair = normalizeTypePair(nextT1, nextT1 === state.type1 ? state.type2 : "");
    state.type1 = pair.type;
    state.type2 = pair.type2;
    updateAndRender({ resetPage: true });
  });
  document.getElementById("filter-type2")?.addEventListener("change", (ev) => {
    const pair = normalizeTypePair(state.type1, ev.target.value);
    state.type2 = pair.type2;
    updateAndRender({ resetPage: true });
  });

  // 按种族值筛选（最多 3 条叠加条件，输入时不重建输入框防止失焦）
  const sfRoot = document.getElementById("pokedex-stat-filter-root");
  sfRoot?.addEventListener("input", (ev) => {
    const target = ev.target;
    const field = target?.getAttribute?.("data-sf-field");
    if (!field || (field !== "minVal" && field !== "maxVal")) return;
    if (ev.isComposing) return;
    const idx = Number(target.getAttribute("data-sf-idx"));
    const rule = state.statRules[idx];
    if (!rule) return;
    rule[field] = target.value;
    syncStatFilterHeaderDom(sfRoot, state.statRules, { scope: "pokedex" });
    syncAdvBadgeAndPills();
    clearTimeout(statSearchDebounceTimer);
    statSearchDebounceTimer = setTimeout(() => {
      updateAndRender({ resetPage: true });
    }, 120);
  });
  sfRoot?.addEventListener("compositionend", (ev) => {
    const target = ev.target;
    const field = target?.getAttribute?.("data-sf-field");
    if (!field) return;
    const idx = Number(target.getAttribute("data-sf-idx"));
    const rule = state.statRules[idx];
    if (!rule) return;
    rule[field] = target.value;
    syncStatFilterHeaderDom(sfRoot, state.statRules, { scope: "pokedex" });
    clearTimeout(statSearchDebounceTimer);
    updateAndRender({ resetPage: true });
  });
  sfRoot?.addEventListener("change", (ev) => {
    const target = ev.target;
    const field = target?.getAttribute?.("data-sf-field");
    if (!field) return;
    const idx = Number(target.getAttribute("data-sf-idx"));
    const rule = state.statRules[idx];
    if (!rule) return;
    rule[field] = target.value;
    syncStatFilterHeaderDom(sfRoot, state.statRules, { scope: "pokedex" });
    updateAndRender({ resetPage: true });
  });
  sfRoot?.addEventListener("click", (ev) => {
    if (ev.target.closest("[data-sf-add]")) {
      if (state.statRules.length < MAX_STAT_RULES) {
        state.statRules.push(createEmptyStatRule());
        renderPokedexStatFilter();
      }
      return;
    }
    const delBtn = ev.target.closest("[data-sf-del]");
    if (delBtn) {
      clearTimeout(statSearchDebounceTimer);
      statSearchDebounceTimer = null;
      const idx = Number(delBtn.getAttribute("data-sf-del"));
      if (idx >= 0 && idx < state.statRules.length) {
        state.statRules.splice(idx, 1);
        if (!state.statRules.length) state.statRules.push(createEmptyStatRule());
        renderPokedexStatFilter();
        updateAndRender({ resetPage: true });
      }
      return;
    }
    if (ev.target.closest("[data-sf-clear]")) {
      clearTimeout(statSearchDebounceTimer);
      statSearchDebounceTimer = null;
      state.statRules = [createEmptyStatRule()];
      renderPokedexStatFilter();
      updateAndRender({ resetPage: true });
    }
  });

  // 按技能搜索（最多 3 条叠加条件，输入时不重建表单防止失焦）
  const mfRoot = document.getElementById("pokedex-move-filter-root");
  if (mfRoot) {
    installMoveFilterAutocomplete(mfRoot, {
      getMoveIndex: () => state.moveIndex,
      getRulesForScope: () => state.moveRules,
      onPickMove: (idx, moveName) => {
        clearTimeout(moveSearchDebounceTimer);
        moveSearchDebounceTimer = null;
        if (state.moveRules[idx]) {
          state.moveRules[idx].moveQuery = moveName;
          syncMoveFilterHeaderDom(mfRoot, state.moveRules, { scope: "pokedex", showCurLevelToggle: false });
          updateAndRender({ resetPage: true });
        }
      },
    });
  }
  mfRoot?.addEventListener("input", (ev) => {
    const target = ev.target;
    const field = target?.getAttribute?.("data-mf-field");
    if (!field || (field !== "moveQuery" && field !== "minPower" && field !== "maxPower")) return;
    if (ev.isComposing) return;
    const idx = Number(target.getAttribute("data-mf-idx"));
    const rule = state.moveRules[idx];
    if (!rule) return;
    rule[field] = target.value;
    syncMoveFilterHeaderDom(mfRoot, state.moveRules, { scope: "pokedex", showCurLevelToggle: false });
    syncAdvBadgeAndPills();
    clearTimeout(moveSearchDebounceTimer);
    moveSearchDebounceTimer = setTimeout(() => {
      updateAndRender({ resetPage: true });
    }, 120);
  });
  mfRoot?.addEventListener("compositionend", (ev) => {
    const target = ev.target;
    const field = target?.getAttribute?.("data-mf-field");
    if (!field) return;
    const idx = Number(target.getAttribute("data-mf-idx"));
    const rule = state.moveRules[idx];
    if (!rule) return;
    rule[field] = target.value;
    syncMoveFilterHeaderDom(mfRoot, state.moveRules, { scope: "pokedex", showCurLevelToggle: false });
    clearTimeout(moveSearchDebounceTimer);
    updateAndRender({ resetPage: true });
  });
  mfRoot?.addEventListener("change", (ev) => {
    const target = ev.target;
    const field = target?.getAttribute?.("data-mf-field");
    if (!field) return;
    const idx = Number(target.getAttribute("data-mf-idx"));
    const rule = state.moveRules[idx];
    if (!rule) return;
    rule[field] = target.value;
    syncMoveFilterHeaderDom(mfRoot, state.moveRules, { scope: "pokedex", showCurLevelToggle: false });
    updateAndRender({ resetPage: true });
  });
  mfRoot?.addEventListener("click", (ev) => {
    if (ev.target.closest("[data-mf-add]")) {
      if (state.moveRules.length < MAX_MOVE_RULES) {
        state.moveRules.push(createEmptyMoveRule());
        renderPokedexMoveFilter();
      }
      return;
    }
    const delBtn = ev.target.closest("[data-mf-del]");
    if (delBtn) {
      clearTimeout(moveSearchDebounceTimer);
      moveSearchDebounceTimer = null;
      const idx = Number(delBtn.getAttribute("data-mf-del"));
      if (idx >= 0 && idx < state.moveRules.length) {
        state.moveRules.splice(idx, 1);
        if (!state.moveRules.length) state.moveRules.push(createEmptyMoveRule());
        renderPokedexMoveFilter();
        updateAndRender({ resetPage: true });
      }
      return;
    }
    if (ev.target.closest("[data-mf-clear]")) {
      clearTimeout(moveSearchDebounceTimer);
      moveSearchDebounceTimer = null;
      state.moveRules = [createEmptyMoveRule()];
      renderPokedexMoveFilter();
      updateAndRender({ resetPage: true });
    }
  });

  const bindSelect = (id, field) => {
    document.getElementById(id)?.addEventListener("change", (ev) => {
      state[field] = ev.target.value;
      if (field === "reg") {
        state.activeRegTabByMon.clear();
      }
      updateAndRender({ resetPage: true });
    });
  };
  bindSelect("filter-region", "reg");
  bindSelect("filter-region-top", "reg");
  bindSelect("mobile-region-select", "reg");
  bindSelect("filter-rarity", "rarity");
  bindSelect("filter-star", "star");
  bindSelect("filter-way", "way");

  const resetAll = () => {
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = null;
    clearTimeout(moveSearchDebounceTimer);
    moveSearchDebounceTimer = null;
    clearTimeout(statSearchDebounceTimer);
    statSearchDebounceTimer = null;
    Object.assign(state, DEFAULT_STATE, { statRules: [createEmptyStatRule()], moveRules: [createEmptyMoveRule()] });
    state.expandedFamilies.clear();
    state.activeRegTabByMon.clear();
    renderPokedexStatFilter();
    renderPokedexMoveFilter();
    updateAndRender({ resetPage: true });
  };

  document.getElementById("pokedex-active-pills")?.addEventListener("click", (ev) => {
    const clearBtn = ev.target.closest("[data-pkx-clear-pill]");
    if (clearBtn) {
      const key = clearBtn.getAttribute("data-pkx-clear-pill");
      if (key === "q") {
        clearTimeout(searchDebounceTimer);
        searchDebounceTimer = null;
        state.q = "";
      } else if (key === "reg") {
        state.reg = "all";
        state.activeRegTabByMon.clear();
      } else if (key === "type") {
        state.type1 = "";
        state.type2 = "";
      } else if (key === "rarity") {
        state.rarity = "";
      } else if (key === "star") {
        state.star = "all";
      } else if (key === "way") {
        state.way = "all";
      } else if (key && key.startsWith("statRule:")) {
        clearTimeout(statSearchDebounceTimer);
        statSearchDebounceTimer = null;
        const idx = Number(key.slice("statRule:".length));
        if (idx >= 0 && idx < state.statRules.length) state.statRules.splice(idx, 1);
        if (!state.statRules.length) state.statRules.push(createEmptyStatRule());
        renderPokedexStatFilter();
      } else if (key && key.startsWith("moveRule:")) {
        clearTimeout(moveSearchDebounceTimer);
        moveSearchDebounceTimer = null;
        const idx = Number(key.slice("moveRule:".length));
        if (idx >= 0 && idx < state.moveRules.length) state.moveRules.splice(idx, 1);
        if (!state.moveRules.length) state.moveRules.push(createEmptyMoveRule());
        renderPokedexMoveFilter();
      }
      updateAndRender({ resetPage: true });
      return;
    }
    if (ev.target.closest("[data-pkx-reset-all]")) {
      resetAll();
    }
  });

  document.getElementById("mobile-sort-select")?.addEventListener("change", (ev) => {
    const nextKey = ev.target.value;
    if (!VALID_SORTS.has(nextKey)) return;
    state.sort = nextKey;
    state.dir = VALID_DIR_ASC_DEFAULT.has(nextKey) ? "asc" : "desc";
    updateAndRender({ resetPage: true });
  });

  document.getElementById("mobile-sort-dir-btn")?.addEventListener("click", () => {
    state.dir = state.dir === "asc" ? "desc" : "asc";
    updateAndRender({ resetPage: true });
  });

  const filterToggleBtn = document.getElementById("pokedex-filter-toggle-btn");
  filterToggleBtn?.addEventListener("click", () => {
    const isOpen = form?.classList.toggle("is-mobile-drawer-open");
    filterToggleBtn.setAttribute("aria-expanded", isOpen ? "true" : "false");
  });

  document.getElementById("toggle-shiny")?.addEventListener("change", (ev) => {
    state.shiny = Boolean(ev.target.checked);
    syncControlsFromState();
    syncStateToUrl();
    const table = document.getElementById("pokedex-table");
    if (table && state.entryById) {
      for (const tr of table.querySelectorAll("tr[data-mon-id]")) {
        const id = Number(tr.getAttribute("data-mon-id"));
        const entry = state.entryById.get(id);
        const img = tr.querySelector("img.pokedex-sprite");
        if (!entry || !img) continue;
        const showShiny = state.shiny && !entry.shiny_locked;
        const chain = getSpriteChain(entry.id, showShiny, entry.sprite_key || entry.name_en);
        img.src = chain[0];
        img.setAttribute("data-fallbacks", chain.slice(1).join("|"));
        img.alt = `${entry.name_zh}${showShiny ? "（异色）" : ""}`;
      }
      return;
    }
    renderAll();
  });

  document.getElementById("reset-filters-btn")?.addEventListener("click", resetAll);
  document.getElementById("empty-reset-btn")?.addEventListener("click", resetAll);

  // 表头排序：遵循 Invoker Commands 与特性检测回退规则
  const table = document.getElementById("pokedex-table");
  const handleSortSource = (btn) => {
    const th = btn?.closest("th[data-sort-key]");
    if (!th) return;
    toggleSortColumn(th.getAttribute("data-sort-key"), btn);
  };
  table?.addEventListener("command", (ev) => {
    if (ev.command === "--sort") {
      handleSortSource(ev.source);
    }
  });
  if (table && !("commandForElement" in HTMLButtonElement.prototype)) {
    for (const btn of table.tHead.querySelectorAll('button[command="--sort"]')) {
      btn.addEventListener("click", () => handleSortSource(btn));
    }
  }

  // 表格内事件委托：未进化形态展开/收起、多地区水平 Tab 切换与页内查找同步
  table?.addEventListener("click", (ev) => {
    const toggleBtn = ev.target.closest("[data-toggle-family]");
    if (toggleBtn) {
      const fid = Number(toggleBtn.getAttribute("data-toggle-family"));
      const tbody = toggleBtn.closest("tbody.family-group");
      if (!tbody || !Number.isFinite(fid)) return;
      const nextExpanded = !state.expandedFamilies.has(fid);
      if (nextExpanded) {
        state.expandedFamilies.add(fid);
      } else {
        state.expandedFamilies.delete(fid);
      }
      for (const tr of tbody.querySelectorAll("tr.is-prevo-row")) {
        tr.hidden = !nextExpanded;
      }
      const prevoCount = Number(toggleBtn.getAttribute("data-prevo-count")) || 0;
      const preview = toggleBtn.getAttribute("data-prevo-preview") || "";
      toggleBtn.setAttribute("aria-expanded", nextExpanded ? "true" : "false");
      toggleBtn.innerHTML = renderCollapseButtonInnerHtml(prevoCount, preview, nextExpanded);
      syncTbodyGroupEdges(tbody);
      return;
    }

    const tabBtn = ev.target.closest('.acq-tab[role="tab"]');
    if (tabBtn) {
      activateAcqTab(tabBtn, { focusTab: false, scrollIntoView: true });
    }
  });

  table?.addEventListener("keydown", (ev) => {
    const tabBtn = ev.target.closest('.acq-tab[role="tab"]');
    if (!tabBtn) return;
    const tablist = tabBtn.closest(".acq-tablist");
    if (!tablist) return;
    const tabs = [...tablist.querySelectorAll('.acq-tab[role="tab"]')];
    const curIdx = tabs.indexOf(tabBtn);
    if (curIdx < 0) return;

    let nextIdx = -1;
    if (ev.key === "ArrowRight") nextIdx = (curIdx + 1) % tabs.length;
    else if (ev.key === "ArrowLeft") nextIdx = (curIdx - 1 + tabs.length) % tabs.length;
    else if (ev.key === "Home") nextIdx = 0;
    else if (ev.key === "End") nextIdx = tabs.length - 1;

    if (nextIdx >= 0) {
      ev.preventDefault();
      activateAcqTab(tabs[nextIdx], { focusTab: true, scrollIntoView: true });
    }
  });

  table?.addEventListener("beforematch", (ev) => {
    const panel = ev.target?.closest?.(".acq-tabpanel");
    if (!panel) return;
    const tabId = panel.getAttribute("data-tab-id");
    const tabBtn = tabId ? document.getElementById(tabId) : null;
    if (tabBtn) {
      activateAcqTab(tabBtn, { focusTab: false, scrollIntoView: false });
    }
  });

  table?.addEventListener(
    "toggle",
    (ev) => {
      const det = ev.target;
      if (det?.matches?.("details.learnset-disclosure") && det.open) {
        populateLearnsetDetails(det);
      }
    },
    true
  );

  if (typeof ResizeObserver !== "undefined") {
    let roRafId = 0;
    const ro = new ResizeObserver(() => {
      if (roRafId) return;
      roRafId = requestAnimationFrame(() => {
        roRafId = 0;
        syncStickyHeaderOffset();
        syncWrapFocusability();
      });
    });
    const topBar = document.querySelector(".top-bar");
    const wrap = document.getElementById("pokedex-table-wrap");
    if (topBar) ro.observe(topBar);
    if (wrap) ro.observe(wrap);
  }
  syncStickyHeaderOffset();
  syncWrapFocusability();

  // 分页事件委托（顶栏与底栏共用）
  for (const barId of ["pagination-top", "pagination-bottom"]) {
    const bar = document.getElementById(barId);
    if (!bar) continue;
    bar.addEventListener("click", (ev) => {
      const goBtn = ev.target.closest("[data-page-go]");
      if (!goBtn || goBtn.disabled) return;
      const targetPg = Number(goBtn.getAttribute("data-page-go"));
      if (Number.isInteger(targetPg) && targetPg >= 1) {
        state.page = targetPg;
        syncStateToUrl();
        renderAll();
        scrollPokedexTopIntoView();
      }
    });
    bar.addEventListener("change", (ev) => {
      if (ev.target.matches("[data-page-size]")) {
        const nextSz = Number(ev.target.value);
        if (VALID_SIZES.has(nextSz)) {
          state.size = nextSz;
          state.page = 1;
          syncStateToUrl();
          renderAll();
        }
      }
    });
    bar.addEventListener("submit", (ev) => {
      if (!ev.target.matches("[data-page-jump]")) return;
      ev.preventDefault();
      const inp = ev.target.querySelector('input[type="number"]');
      const pg = Number(inp?.value);
      const totalPages = Math.max(1, Math.ceil(getTotalPageItems() / state.size));
      if (Number.isFinite(pg)) {
        state.page = Math.max(1, Math.min(totalPages, Math.trunc(pg)));
        syncStateToUrl();
        renderAll();
        scrollPokedexTopIntoView();
      }
    });
  }
}

/**
 * 就地还原由 build_pokedex_data.py 生成的紧凑版 pokedex_data_web.json（幂等）。
 */
export function hydratePokedexDataset(dataset) {
  if (!dataset || typeof dataset !== "object" || dataset._hydrated) return dataset;
  const typeZhByKey = new Map((dataset.types || []).map((t) => [t.key, t.label || t.name_zh || t.key]));
  const regionZhByKey = new Map((dataset.regions || []).map((r) => [r.key, r.label || r.name_zh || r.key]));
  const strs = Array.isArray(dataset.strings) ? dataset.strings : null;
  const mapStrs = (arr) => {
    if (!Array.isArray(arr)) return [];
    if (!strs || arr.length === 0 || typeof arr[0] !== "number") return arr;
    return arr.map((i) => strs[i] ?? "");
  };

  let moveKeysByIdx = null;
  if (!dataset.moves && Array.isArray(dataset.move_table)) {
    const movesObj = {};
    moveKeysByIdx = [];
    for (const row of dataset.move_table) {
      if (!Array.isArray(row) || row.length < 8) {
        moveKeysByIdx.push("");
        continue;
      }
      const key = String(row[0] || "");
      moveKeysByIdx.push(key);
      if (!key) continue;
      const rec = {
        key,
        name_zh: String(row[1] || key),
        type: String(row[2] || "normal"),
        cat: String(row[3] || "phys"),
        power: row[4],
        acc: row[5],
        status: String(row[6] || ""),
        status_chance: Number(row[7] || 0),
      };
      if (row.length >= 9 && row[8] != null) rec.multi_hit = row[8];
      movesObj[key] = rec;
    }
    dataset.moves = movesObj;
    delete dataset.move_table;
  }

  for (const entry of dataset.entries || []) {
    if (!entry || typeof entry !== "object") continue;
    if (!Array.isArray(entry.learnset)) {
      if (Array.isArray(entry.learn) && moveKeysByIdx) {
        const ls = [];
        for (let i = 0; i + 1 < entry.learn.length; i += 2) {
          const lv = Number(entry.learn[i]) || 1;
          const mk = moveKeysByIdx[Number(entry.learn[i + 1])];
          if (mk) ls.push([lv, mk]);
        }
        entry.learnset = ls;
        delete entry.learn;
      } else {
        entry.learnset = [];
      }
    }
    entry.is_cosmetic = Boolean(entry.is_cosmetic);
    entry.is_form = Boolean(entry.is_form);
    entry.is_special = Boolean(entry.is_special);
    entry.is_mega = Boolean(entry.is_mega);
    entry.legendary = Boolean(entry.legendary);
    entry.mythical = Boolean(entry.mythical);
    entry.shiny_locked = Boolean(entry.shiny_locked);
    entry.evo_to_ids = Array.isArray(entry.evo_to_ids) ? entry.evo_to_ids : [];
    entry.way_tags = Array.isArray(entry.way_tags) ? entry.way_tags : [];
    entry.evolutions = Array.isArray(entry.evolutions) ? entry.evolutions : [];
    entry.evo_details = mapStrs(entry.evo_details);
    entry.warnings = mapStrs(entry.warnings);
    entry.comment = entry.comment || "";
    if (!Array.isArray(entry.types_zh)) {
      entry.types_zh = (entry.types || []).map((tk) => typeZhByKey.get(tk) || tk);
    }

    for (const reg of entry.regions || []) {
      if (!reg || typeof reg !== "object") continue;
      if (!reg.region_zh) {
        reg.region_zh = regionZhByKey.get(reg.region) || reg.region;
      }
      reg.post_league = Boolean(reg.post_league);
      reg.way_tags = Array.isArray(reg.way_tags) ? reg.way_tags : [];
      reg.bullets = mapStrs(reg.bullets);
      reg.wild_more = mapStrs(reg.wild_more);
      reg.details = mapStrs(reg.details);
    }

    if (!entry.search_text) {
      const pid = Number(entry.id);
      const idStr = pid < 10000 ? `#${String(pid).padStart(3, "0")}` : `#${pid}`;
      const extraTokens =
        typeof entry.search_extra === "string" && entry.search_extra
          ? entry.search_extra.split(" | ").filter(Boolean)
          : [];
      const seen = new Set();
      const chunks = [];
      for (const raw of [idStr, String(pid), entry.name_zh, entry.name_en, entry.sprite_key, ...extraTokens]) {
        if (!raw) continue;
        const low = String(raw).toLowerCase();
        if (!seen.has(low)) {
          seen.add(low);
          chunks.push(low);
        }
      }
      entry.search_text = chunks.join(" | ");
      if ("search_extra" in entry) {
        delete entry.search_extra;
      }
    }
  }

  Object.defineProperty(dataset, "_hydrated", { value: true, configurable: true });
  return dataset;
}

async function initPokedex() {
  installThemeTransitionGuard();
  initSiteAnnouncement(document);
  installSelectTitleSync(document);
  installWheelScrollPassthrough(document);
  installSpriteFallbackHandler(document);
  loadOptionalCustomNav();
  const typeChartCtl = initTypeChartPopover();

  try {
    const res = await fetchVersionedAsset("./data/pokedex_data_web.json?v=017d4c3c17");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const dataset = hydratePokedexDataset(await res.json());
    state.dataset = dataset;
    state.moveIndex = getActiveMoveIndex(dataset);
    state.entries = dataset.entries || [];
    state.entryById = new Map();
    for (const entry of state.entries) {
      entry._dexCode = formatDexBadgeCode(entry);
      entry._regionMap = new Map((entry.regions || []).map((r) => [r.region, r]));
      const formAliases = buildDexFormAliases(entry._dexCode);
      entry._searchText = `${entry._dexCode} ${formAliases} ${entry.search_text || ""}`.toLowerCase();
      entry._searchMeta = {
        dexCode: entry._dexCode,
        num: entry.num,
        id: entry.id,
        haystack: entry._searchText,
        haystackCompact: entry._searchText.replace(/\s+/g, ""),
      };
      state.entryById.set(entry.id, entry);
    }
    state.families = buildFamilies(state.entries);

    applyVersionBadge(document.getElementById("version-badge"), dataset.meta);
    typeChartCtl.update({
      typeChart: dataset.type_chart,
      typesMeta: dataset.types,
      version: dataset.meta?.version || "",
    });

    populateControls(dataset);
    applyUrlParamsToState();
    bindEvents();
    runFilterAndSort();
    syncStateToUrl();
    renderAll();
    syncSelectTitles(document);
  } catch (err) {
    console.error(err);
    document.getElementById("version-badge").textContent = "图鉴加载失败";
    document.getElementById("pokedex-status").textContent = `图鉴数据加载失败：${err?.message || String(err)}`;
  }
}

if (typeof document !== "undefined") {
  initPokedex();
}
