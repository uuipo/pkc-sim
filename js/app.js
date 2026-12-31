/**
 * Poke'Catch 配队推荐与地区演进前端主控制模块。
 */

import { compileWasmResponse, fetchVersionedAsset } from "./asset_cache.js?v=017d4c3c17";
import { EngineWorkerPool, resolveDaemonWorkerCount } from "./worker_pool.js?v=017d4c3c17";
import { DEFAULT_SHARE_FILTERS, encodeShareState, decodeShareState } from "./url_state.js?v=017d4c3c17";
import { installSpriteFallbackHandler } from "./sprites.js?v=017d4c3c17";
import { applyVersionBadge, initTypeChartPopover } from "./type_chart_popover.js?v=017d4c3c17";
import {
  PUBLIC_TIER_KEYS,
  buildTierCandidatePool,
  getRegionStarterLines,
  hydrateReachabilityIndex,
  normalizePublicTierKey,
} from "./reachability.js?v=017d4c3c17";
import {
  CANDY_SAFE_MAX_FLOOR,
  CUSTOM_BOX_MODE_KEY,
  MODE_TABS,
  RECOMMEND_SUB_MODES,
  STAGE_SUB_MODES,
  TOP_TABS,
  buildStageSearchParams,
  evaluateSpeedStrategyState,
  getDefaultModeConfig,
  modeSupportsPublicTiers,
  optimizeWorldBoss18,
  resolveCustomResultModeKey,
  resolveModeContext,
  resolveModeSupportsSpeedFarm,
  sanitizeModeConfig,
} from "./modes.js?v=017d4c3c17";
import {
  currentBlocBossId,
  fetchTodayCandyDayFile,
  parisDateKey,
  readCachedCandyDayFile,
} from "./time_env.js?v=017d4c3c17";
import {
  closeOpenMoveAutocompletes,
  compareBanOptimizationGain,
  flushSaveCustomSimState,
  loadCustomSimState,
  normalizeUgPlannerState,
  renderCustomSidebarHtml,
  renderStageWorkspaceHeaderHtml,
  runCustomSimulation,
  saveCustomSimState,
  validateCustomRoster,
} from "./custom_sim.js?v=017d4c3c17";
import { createCustomController } from "./custom_controller.js?v=017d4c3c17";
import {
  CUSTOM_MODE_DESCRIPTIONS,
  MODE_DESCRIPTIONS,
  renderDynamicModeControls,
  renderStrategyControlHtml,
} from "./controls_renderer.js?v=017d4c3c17";
import { runRegionProgression } from "./progression.js?v=017d4c3c17";
import {
  renderActiveTierDetailHtml,
  renderTierCompactSwitcherHtml,
  renderTierDeckHtml,
  renderTierReplayBoxHtml,
  resolvePreferredReplayKind,
} from "./tier_renderer.js?v=017d4c3c17";
import {
  renderProgressionPlanHtml,
  renderStageInlineReplayHtml,
} from "./progression_renderer.js?v=017d4c3c17";
import {
  formatProgressionFullText,
  formatProgressionStageText,
  formatTierTeamText,
} from "./text_export.js?v=017d4c3c17";
import {
  bindTabKeyboardNav,
  copyTextToClipboard,
  esc,
  flashCopyButtonFeedback,
  indexGameData,
  initSiteAnnouncement,
  installSelectTitleSync,
  installThemeTransitionGuard,
  installWheelScrollPassthrough,
  loadOptionalCustomNav,
  scrollElementNearest,
  syncSelectTitles,
} from "./utils.js?v=017d4c3c17";

const PROG_SEARCH_DEPTH_STORAGE_KEY = "pokecatch_prog_search_depth_v1";

function loadSavedProgSearchDepth() {
  try {
    if (typeof localStorage === "undefined") return "standard";
    return localStorage.getItem(PROG_SEARCH_DEPTH_STORAGE_KEY) === "deep" ? "deep" : "standard";
  } catch {
    return "standard";
  }
}

function saveProgSearchDepth(depth) {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(PROG_SEARCH_DEPTH_STORAGE_KEY, depth === "deep" ? "deep" : "standard");
  } catch {
    // 忽略本地存储权限或配额异常
  }
}

const SPEEDRUN_LOCKED_FILTER_NAMES = [
  "excludeCasino",
  "excludeExpensive",
  "excludeDaily",
  "noWeather",
  "noSeason",
  "noTide",
  "excludeUnderground",
  "excludePhenom",
  "excludeQuestStatic",
];

const REBUILD_CONTROLS_KEYS = new Set([
  "progRegion",
  "progStyle",
  "chapterIdx",
  "storyKind",
  "storyRegion",
  "gauntletKind",
  "legendEliteKey",
  "megaSubMode",
  "megaZoneKey",
  "raidType",
  "candyProgress",
  "towerWeekMode",
  "rtSubMode",
]);

const state = {
  gameData: null,
  reachIndex: null,
  workerPool: null,
  engineReady: false,
  engineWarmupPromise: null,
  lastSyncedHash: "",
  busy: true,
  autoTeamRunning: false,
  progRunning: false,
  tierRunning: false,
  calcSeq: 0,
  topTab: "progression",
  stageSubMode: "league_elite",
  stageView: "public",
  preferredStageView: "public",
  rosterManuallyEdited: false,
  pendingOpenBoxModal: false,
  customSubMode: "league_elite",
  lastCustomBattleMode: "league_elite",
  recommendSubMode: "league_elite",
  mode: "progression",
  modeConfig: null,
  starterFilterId: 0,
  resultMode: null,
  tierModeKey: null,
  tierStageTitle: "",
  tierBundles: null,
  tierResultStale: false,
  activeTierKey: "mid",
  replayViewKind: "win",
  progPlan: null,
  selectedProgChapterKey: null,
  progReplayKind: "win",
  customState: null,
  customStrategy: "stable",
  recommendStrategy: "stable",
  customBundle: null,
  customModeKey: null,
  customResultStale: false,
  customReplayKind: "win",
  customImportFeedback: "",
  customImportOpen: false,
  savedNonF2pFilters: null,
  boxSearchTimer: null,
  mobileConfigCollapsed: false,
  expandedCustomMonUids: new Set(),
  liveCandyDay: null,
  userTouchedCandyType: false,
  userTouchedBlocBoss: false,
  userTouchedBlocTaste: false,
};

function getEffectiveStageView(modeKey = state.mode) {
  if (!modeSupportsPublicTiers(modeKey)) return "box";
  return state.stageView === "box" ? "box" : "public";
}

function isStageBoxViewActive() {
  return state.topTab === "stage" && getEffectiveStageView(state.mode) === "box";
}

function isStagePublicViewActive() {
  return state.topTab === "stage" && getEffectiveStageView(state.mode) === "public";
}

function installStickyHeaderObserver() {
  const headerEl = document.getElementById("site-header-sticky");
  if (!headerEl) return;
  const sync = () => {
    const isMobile = window.innerWidth < 768;
    const h = isMobile
      ? document.querySelector(".tabs-bar")?.getBoundingClientRect().height || 0
      : headerEl.getBoundingClientRect().height || 0;
    if (h > 0) {
      document.documentElement.style.setProperty("--sticky-top-h", `${Math.ceil(h)}px`);
    }
  };
  sync();
  if (typeof ResizeObserver === "function") {
    const ro = new ResizeObserver(sync);
    ro.observe(headerEl);
    const tabsEl = document.querySelector(".tabs-bar");
    if (tabsEl) ro.observe(tabsEl);
  }
  window.addEventListener("resize", sync, { passive: true });
}

function buildMobileConfigSummaryText() {
  if (!state.gameData || !state.reachIndex || !state.modeConfig) return "";
  const cfg = state.modeConfig;
  if (state.topTab === "progression") {
    const regInfo = state.reachIndex.regions?.[cfg.progRegion];
    const regName = regInfo?.name_zh || cfg.progRegion;
    const stSp = cfg.progStarterId ? state.gameData.pokemonById?.get(Number(cfg.progStarterId)) : null;
    const stName = stSp ? stSp.name_zh || stSp.name : "无御三家";
    const styleName = cfg.progStyle === "f2p" ? "稳定速通" : "自定义开荒";
    const depthName = cfg.progSearchDepth === "deep" ? "深度搜索" : "标准搜索";
    return `地区开荒 · ${regName} · ${stName} · ${styleName} · ${depthName}`;
  }
  if (state.topTab === "stage") {
    const effView = getEffectiveStageView();
    const modeCtx = effView === "box"
      ? getCustomModeCtx()
      : resolveModeContext(
          state.mode,
          { ...cfg, ugSubMode: "single" },
          state.gameData,
          state.reachIndex,
          state.starterFilterId
        );
    const viewLabel = effView === "box" ? "我的 BOX" : "三档作业";
    return `${viewLabel} · ${modeCtx?.title || "关卡配队"}`;
  }
  return "";
}

function hasActiveCollapsibleResult() {
  if (state.topTab === "progression") {
    return Boolean(state.resultMode === "progression" && state.progPlan);
  }
  if (state.topTab === "stage") {
    if (getEffectiveStageView() === "public") {
      return Boolean(state.tierBundles && state.tierModeKey === state.mode);
    }
    if (!state.gameData || !state.reachIndex) return false;
    const resKey = resolveCustomResultModeKey(getCustomModeCtx());
    return Boolean(state.customBundle && state.customModeKey === resKey);
  }
  return false;
}

function isCustomBoxManager() {
  return false;
}

function getCustomBattleModeKey() {
  if (STAGE_SUB_MODES.some((m) => m.key === state.mode)) {
    return state.mode;
  }
  return STAGE_SUB_MODES.some((m) => m.key === state.stageSubMode)
    ? state.stageSubMode
    : "league_elite";
}

function syncBoxTabBadge() {
  const cnt = Array.isArray(state.customState?.importedBox) ? state.customState.importedBox.length : 0;
  const globalBtn = document.getElementById("global-box-btn");
  const globalLabel = document.getElementById("global-box-btn-label");
  if (globalLabel) {
    globalLabel.textContent = cnt > 0 ? `我的 BOX（已导入 ${cnt} 只）` : "导入 BOX";
  }
  if (globalBtn) {
    globalBtn.classList.toggle("has-items", cnt > 0);
  }
}

function syncMobileChrome() {
  const controlPane = document.getElementById("control-pane");
  const summaryBtn = document.getElementById("mobile-config-summary");
  const summaryTxt = document.getElementById("mobile-config-summary-text");
  const canCollapse = hasActiveCollapsibleResult();
  const collapsed = Boolean(canCollapse && state.mobileConfigCollapsed);
  if (controlPane) {
    controlPane.classList.toggle("is-mobile-collapsed", collapsed);
  }
  if (summaryBtn) {
    summaryBtn.hidden = !collapsed;
    summaryBtn.setAttribute("aria-expanded", collapsed ? "false" : "true");
    if (summaryTxt && collapsed) {
      summaryTxt.textContent = buildMobileConfigSummaryText();
    }
  }
}

function copyWithFeedback(btn, text, successMsg = "已复制阵容到剪贴板") {
  if (!text) return;
  copyTextToClipboard(text).then((ok) => {
    if (ok) {
      flashCopyButtonFeedback(btn);
      setStatus(successMsg);
    } else {
      setStatus("复制失败，请检查浏览器剪贴板权限");
    }
  });
}

function isCustomUndergroundPlannerActive() {
  return (
    isStageBoxViewActive() &&
    state.mode === "underground" &&
    (state.modeConfig?.ugSubMode === "planner" || state.customState?.ugPlanner?.subView === "planner")
  );
}

function isCustomUndergroundPlannerBlocked() {
  if (!isCustomUndergroundPlannerActive()) return false;
  if (!(state.customState?.importedBox?.length > 0)) return true;
  const normUgp = normalizeUgPlannerState(state.customState?.ugPlanner, state.gameData);
  return !normUgp.bays.some((b) => !b.ignored);
}

function syncActionButtonsHierarchy() {
  const autoTeamBtn = typeof document !== "undefined" ? document.getElementById("custom-auto-team-btn") : null;
  if (!autoTeamBtn) return;
  if (!isStageBoxViewActive() || isCustomUndergroundPlannerActive()) {
    autoTeamBtn.hidden = true;
    return;
  }
  const hasBox = (state.customState?.importedBox?.length || 0) > 0;
  if (!hasBox || !state.rosterManuallyEdited) {
    autoTeamBtn.hidden = true;
    return;
  }
  autoTeamBtn.hidden = false;
  autoTeamBtn.disabled = state.busy;
  autoTeamBtn.textContent = state.mode === "tower" ? "自动优化前排变化技" : "基于 BOX 重新配队";
}

function syncPrimaryRunButtonState(btnText = "") {
  const runBtn = typeof document !== "undefined" ? document.getElementById("run-btn") : null;
  syncActionButtonsHierarchy();
  if (!runBtn) return;
  runBtn.disabled = state.busy || isCustomUndergroundPlannerBlocked();
  if (btnText) runBtn.textContent = btnText;
  else if (!state.busy) runBtn.textContent = defaultRunButtonText(state.topTab);
}

function defaultRunButtonText(topTab = state.topTab) {
  if (topTab === "progression") return "计算演进路线";
  if (getEffectiveStageView() === "public") {
    return state.tierBundles && state.tierModeKey === state.mode && state.tierResultStale
      ? "重新计算三档作业"
      : "计算三档参考作业";
  }
  if (isCustomUndergroundPlannerActive()) return "开始多槽统筹规划";
  const hasBox = (state.customState?.importedBox?.length || 0) > 0;
  if (state.mode === "tower") {
    if (!hasBox) return "导入个人 BOX";
    return state.rosterManuallyEdited ? "重新模拟全盒冲层" : "基于 BOX 自动优化并模拟";
  }
  if (hasBox && !state.rosterManuallyEdited) {
    return "基于 BOX 自动配队";
  }
  const hasCustomRes = Boolean(
    state.gameData &&
      state.reachIndex &&
      state.customBundle &&
      state.customModeKey === resolveCustomResultModeKey(getCustomModeCtx())
  );
  return hasCustomRes ? "重新模拟" : "模拟当前阵容";
}

function normalizeStarterFilterForMode(mode, cfg, starterFilterId, gameData, reachIndex) {
  const num = Number(starterFilterId) || 0;
  if (!num || !gameData || !reachIndex || !cfg) return 0;

  let activeReg = null;
  if (mode === "story" || mode === "story_single" || mode === "story_gauntlet") {
    const sk =
      mode === "story_single"
        ? "single"
        : mode === "story_gauntlet"
          ? cfg.gauntletKind || "pre_gym"
          : cfg.storyKind || "single";
    if (sk === "league_healed" || sk === "league_unhealed") {
      activeReg = cfg.storyRegion || "sinnoh";
    } else {
      const ch = reachIndex.chapters?.[cfg.chapterIdx] || reachIndex.chapters?.[0];
      activeReg = ch?.region || "kanto";
    }
  } else {
    const head = gameData.familyHead ? gameData.familyHead(num) : num;
    const allRegs = reachIndex.region_order || Object.keys(reachIndex.regions || {});
    for (const rk of allRegs) {
      const lines = getRegionStarterLines(gameData, reachIndex, rk);
      if (lines.some((l) => l.base_id === head)) return head;
    }
    return 0;
  }

  const head = gameData.familyHead ? gameData.familyHead(num) : num;
  const starters = getRegionStarterLines(gameData, reachIndex, activeReg);
  return starters.some((s) => s.base_id === head) ? head : 0;
}

function readUserFiltersFromForm() {
  const form = document.getElementById("config-form");
  const get = (name) => Boolean(form.elements[name]?.checked);
  return {
    starter_id: Number(state.starterFilterId) || 0,
    exclude_casino: get("excludeCasino"),
    exclude_expensive: get("excludeExpensive"),
    exclude_daily: get("excludeDaily"),
    no_weather: get("noWeather"),
    no_season_locked: get("noSeason"),
    no_tide_locked: get("noTide"),
    exclude_underground: get("excludeUnderground"),
    exclude_phenom: get("excludePhenom"),
    exclude_quest_static: get("excludeQuestStatic"),
    no_night: get("noNight"),
    no_day: get("noDay"),
  };
}

function getBaseDefaultModeConfig() {
  return sanitizeModeConfig(getDefaultModeConfig(state.gameData), state.gameData, state.reachIndex);
}

let progElapsedTimer = null;
function clearProgElapsedTimer() {
  if (progElapsedTimer !== null) {
    clearInterval(progElapsedTimer);
    progElapsedTimer = null;
  }
}

// —— PokeBoom 油猴脚本「一键同步」：URL hash #pbkbox=<ver>.<base64url(payload)> —
//   ver=1 → payload = deflate-raw(utf8 练度信息 Markdown)；ver=0 → payload = 原文 utf8（老浏览器无 CompressionStream 时的兜底）。
//   hash 不会发给服务器；解析完由 initApp 用 history.replaceState 清掉。
function parsePbkBoxHash(hash) {
  const m = /(?:^#|&)pbkbox=([A-Za-z0-9_.-]+)/.exec(String(hash || ""));
  return m ? m[1] : "";
}
function base64UrlToBytes(b64url) {
  const norm = String(b64url).replace(/-/g, "+").replace(/_/g, "/");
  const pad = norm.length % 4 ? "=".repeat(4 - (norm.length % 4)) : "";
  const bin = atob(norm + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function inflateRawBytes(bytes) {
  if (typeof DecompressionStream === "function") {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  throw new Error("当前浏览器不支持 DecompressionStream（deflate-raw）");
}
async function decodePbkBoxPayload(raw) {
  let payload = String(raw || "");
  let ver = "1";
  const dot = payload.indexOf(".");
  if (dot > 0 && dot <= 2) {
    ver = payload.slice(0, dot);
    payload = payload.slice(dot + 1);
  }
  const bytes = base64UrlToBytes(payload);
  let out;
  if (ver === "1") out = await inflateRawBytes(bytes);
  else if (ver === "0") out = bytes;
  else throw new Error("未知的同步数据版本：v" + ver);
  return new TextDecoder().decode(out);
}

function applyDecodedHash(hash = location.hash) {
  const baseDefaults = getBaseDefaultModeConfig();
  const decoded = decodeShareState(hash, {
    modeConfig: baseDefaults,
    filters: DEFAULT_SHARE_FILTERS,
  });
  if (!decoded) return false;

  state.lastSyncedHash = hash;
  const rawMode = decoded.mode;
  const normMode =
    rawMode && MODE_TABS.some((t) => t.key === rawMode)
      ? rawMode
      : "progression";
  state.modeConfig = sanitizeModeConfig(decoded.modeConfig, state.gameData, state.reachIndex);

  const nextTop =
    decoded.tab === "progression" || normMode === "progression" ? "progression" : "stage";
  state.topTab = nextTop;

  if (nextTop === "progression") {
    state.mode = "progression";
  } else {
    const validStage = STAGE_SUB_MODES.some((m) => m.key === normMode);
    state.stageSubMode = validStage ? normMode : state.stageSubMode || "league_elite";
    state.customSubMode = state.stageSubMode;
    state.lastCustomBattleMode = state.stageSubMode;
    if (modeSupportsPublicTiers(state.stageSubMode)) {
      state.recommendSubMode = state.stageSubMode;
    }
    state.mode = state.stageSubMode;
    if (decoded.view === "box" || decoded.view === "public") {
      state.preferredStageView = decoded.view;
    }
    state.stageView = modeSupportsPublicTiers(state.mode)
      ? decoded.view || (!decoded.tab ? "public" : state.preferredStageView)
      : "box";
  }
  if (decoded.tier) {
    state.activeTierKey = normalizePublicTierKey(decoded.tier);
  }
  if (decoded.openBoxModal) {
    state.pendingOpenBoxModal = true;
  }

  const rawDecodedCfg = decodeShareState(hash, { modeConfig: {} })?.modeConfig || {};
  const rawHasCandyType = Boolean(rawDecodedCfg.candyType);
  const rawHasBlocBoss = rawDecodedCfg.blocBossId !== undefined && rawDecodedCfg.blocBossId !== null;
  const rawHasBlocTaste = Boolean(rawDecodedCfg.blocTaste);
  if (nextTop === "stage" && state.stageView === "box" && rawDecodedCfg.ugSubMode && state.customState) {
    const normUgp = normalizeUgPlannerState(state.customState.ugPlanner, state.gameData);
    normUgp.subView = state.modeConfig.ugSubMode === "planner" ? "planner" : "single";
    state.customState.ugPlanner = normUgp;
    saveCustomSimState(state.customState);
  } else if (nextTop === "stage" && state.mode === "underground" && state.customState && rawDecodedCfg.ugSubMode === undefined) {
    const normUgp = normalizeUgPlannerState(state.customState.ugPlanner, state.gameData);
    normUgp.subView = "single";
    state.customState.ugPlanner = normUgp;
    saveCustomSimState(state.customState);
  } else if (state.customState?.ugPlanner?.subView === "planner") {
    state.modeConfig = sanitizeModeConfig(
      { ...state.modeConfig, ugSubMode: "planner" },
      state.gameData,
      state.reachIndex
    );
  }
  state.userTouchedCandyType = rawHasCandyType;
  state.userTouchedBlocBoss = rawHasBlocBoss;
  state.userTouchedBlocTaste = rawHasBlocTaste;
  const livePatch = {};
  if (!rawHasCandyType && state.liveCandyDay?.candyType) {
    livePatch.candyType = state.liveCandyDay.candyType;
  }
  if (!rawHasBlocBoss && state.liveCandyDay?.blocBossId) {
    livePatch.blocBossId = state.liveCandyDay.blocBossId;
  }
  if (!rawHasBlocTaste && state.liveCandyDay?.blocTaste) {
    livePatch.blocTaste = state.liveCandyDay.blocTaste;
  }
  if (Object.keys(livePatch).length > 0) {
    state.modeConfig = sanitizeModeConfig(
      { ...state.modeConfig, ...livePatch },
      state.gameData,
      state.reachIndex
    );
  }
  const f = decoded.filters || DEFAULT_SHARE_FILTERS;
  state.starterFilterId = normalizeStarterFilterForMode(
    state.mode,
    state.modeConfig,
    f.starter_id,
    state.gameData,
    state.reachIndex
  );
  const form = document.getElementById("config-form");
  if (form) {
    const map = {
      excludeCasino: f.exclude_casino,
      excludeExpensive: f.exclude_expensive,
      excludeDaily: f.exclude_daily,
      noWeather: f.no_weather,
      noSeason: f.no_season_locked,
      noTide: f.no_tide_locked,
      excludeUnderground: f.exclude_underground,
      excludePhenom: f.exclude_phenom,
      excludeQuestStatic: f.exclude_quest_static,
      noNight: f.no_night,
      noDay: f.no_day,
    };
    for (const [elName, val] of Object.entries(map)) {
      if (val !== undefined && form.elements[elName]) {
        form.elements[elName].checked = Boolean(val);
      }
    }
  }
  return true;
}

function syncUrlHash() {
  const effView = getEffectiveStageView();
  const hashModeConfig =
    isStageBoxViewActive()
      ? state.modeConfig
      : { ...state.modeConfig, ugSubMode: "single" };
  const nextHash = encodeShareState(
    {
      tab: state.topTab,
      view: state.topTab === "stage" ? effView : undefined,
      mode: state.mode,
      modeConfig: hashModeConfig,
      filters:
        state.topTab === "progression"
          ? readUserFiltersFromForm()
          : { ...DEFAULT_SHARE_FILTERS, starter_id: Number(state.starterFilterId) || 0 },
    },
    {
      modeConfig: getBaseDefaultModeConfig(),
      filters: DEFAULT_SHARE_FILTERS,
    }
  );
  state.lastSyncedHash = nextHash;
  if (location.hash !== nextHash) {
    history.replaceState(null, "", nextHash);
  }
}

function syncFilterFieldsetState({ syncFold = false } = {}) {
  const fieldset = document.getElementById("pool-filter-fieldset");
  const form = document.getElementById("config-form");
  if (!fieldset || !form) return;
  const isProg = state.topTab === "progression";
  fieldset.hidden = !isProg;

  const lockSpeedrun = isProg && state.modeConfig?.progStyle === "f2p";
  if (lockSpeedrun) {
    if (!state.savedNonF2pFilters) {
      const snap = {};
      for (const name of SPEEDRUN_LOCKED_FILTER_NAMES) {
        const el = form.elements[name];
        if (el) snap[name] = Boolean(el.checked);
      }
      state.savedNonF2pFilters = snap;
    }
    for (const name of SPEEDRUN_LOCKED_FILTER_NAMES) {
      const el = form.elements[name];
      if (el) el.checked = true;
    }
  } else if (state.savedNonF2pFilters) {
    for (const name of SPEEDRUN_LOCKED_FILTER_NAMES) {
      const el = form.elements[name];
      if (el && name in state.savedNonF2pFilters) {
        el.checked = Boolean(state.savedNonF2pFilters[name]);
      }
    }
    state.savedNonF2pFilters = null;
  }

  let checkedCount = 0;
  for (const name of SPEEDRUN_LOCKED_FILTER_NAMES) {
    const el = form.elements[name];
    if (el) {
      el.disabled = state.busy || lockSpeedrun;
      if (el.checked) checkedCount++;
    }
  }
  for (const name of ["noNight", "noDay"]) {
    const el = form.elements[name];
    if (el) el.disabled = state.busy;
  }

  const badgeEl = document.getElementById("speedrun-fold-badge");
  if (badgeEl) {
    badgeEl.textContent = lockSpeedrun ? "固定启用 9 项" : `已排除 ${checkedCount}/9 项`;
  }
  const rulesFold = document.getElementById("speedrun-rules-fold");
  if (rulesFold && syncFold) {
    rulesFold.open = !lockSpeedrun;
  }
}

function renderTabs() {
  const listEl = document.getElementById("mode-tablist");
  listEl.innerHTML = TOP_TABS.map((m) => {
    const sel = m.key === state.topTab;
    return `
      <button
        type="button"
        role="tab"
        id="tab-${esc(m.key)}"
        data-top-tab="${esc(m.key)}"
        aria-controls="main-tabpanel"
        aria-selected="${sel ? "true" : "false"}"
        tabindex="${sel ? "0" : "-1"}"
        ${sel ? "focusgroupstart" : ""}
      >${esc(m.label)}</button>
    `;
  }).join("");

  const subListEl = document.getElementById("sub-mode-tablist");
  if (subListEl) {
    if (state.topTab === "progression") {
      subListEl.hidden = true;
      subListEl.innerHTML = "";
    } else {
      subListEl.hidden = false;
      subListEl.innerHTML = STAGE_SUB_MODES
        .map((m) => {
          const sel = m.key === state.mode;
          return `
            <button
              type="button"
              role="tab"
              id="subtab-${esc(m.key)}"
              data-sub-tab="${esc(m.key)}"
              aria-controls="main-tabpanel"
              aria-selected="${sel ? "true" : "false"}"
              tabindex="${sel ? "0" : "-1"}"
            >${esc(m.label)}</button>
          `;
        })
        .join("");
    }
  }

  document.getElementById("main-tabpanel").setAttribute("aria-labelledby", `tab-${state.topTab}`);
  syncBoxTabBadge();
  syncMobileChrome();

  requestAnimationFrame(() => {
    for (const el of [listEl, subListEl]) {
      const activeBtn = el && !el.hidden ? el.querySelector('[aria-selected="true"]') : null;
      if (activeBtn) scrollElementNearest(activeBtn);
    }
  });
}

function renderDynamicControls() {
  const headingEl = document.getElementById("control-pane-heading");
  const actionRow = document.getElementById("control-action-row");
  const isCustomBattle = isStageBoxViewActive();
  const isPublicStage = isStagePublicViewActive();
  const isCustomUgPlanner = isCustomBattle && isCustomUndergroundPlannerActive();
  const recMeta = isPublicStage ? getRecommendStrategyUiMeta() : null;

  if (headingEl) {
    headingEl.textContent =
      state.topTab === "progression"
        ? "开荒地区与筛选设置"
        : isCustomBattle
          ? "关卡与个人配队设置"
          : "关卡与参考作业设置";
  }
  if (actionRow) {
    actionRow.classList.toggle("custom-action-row", isCustomBattle && !isCustomUgPlanner);
  }
  syncActionButtonsHierarchy();

  state.starterFilterId = normalizeStarterFilterForMode(
    state.mode,
    state.modeConfig,
    state.starterFilterId,
    state.gameData,
    state.reachIndex
  );
  document.getElementById("mode-desc").textContent =
    (isCustomBattle ? CUSTOM_MODE_DESCRIPTIONS[state.mode] : MODE_DESCRIPTIONS[state.mode]) ||
    MODE_DESCRIPTIONS[state.mode] ||
    "";
  document.getElementById("dynamic-mode-controls").innerHTML =
    renderDynamicModeControls({
      mode: state.mode,
      modeConfig: state.modeConfig,
      starterFilterId: state.starterFilterId,
      gameData: state.gameData,
      reachIndex: state.reachIndex,
      liveCandyDay: state.liveCandyDay,
      isCustomBattle,
      ugPlanner: isCustomBattle ? state.customState?.ugPlanner : null,
    }) +
    (isCustomBattle
      ? renderCustomSidebarHtml(state.customState, state.gameData, getCustomStrategyUiMeta(), {
          isUgPlanner: isCustomUgPlanner,
          modeKey: state.mode,
        })
      : "") +
    (recMeta
      ? renderStrategyControlHtml({
          name: "ctrl-recommend-strategy",
          attrName: "data-recommend-strategy",
          currentStrategy: recMeta.strategy,
          strategyState: recMeta,
        })
      : "");

  const form = document.getElementById("config-form");
  syncFilterFieldsetState({ syncFold: true });
  const cancelAutoTeamBtn = document.getElementById("custom-cancel-autoteam-btn");
  if (cancelAutoTeamBtn) {
    const canCancel = Boolean(state.busy && state.autoTeamRunning);
    cancelAutoTeamBtn.hidden = !canCancel;
    cancelAutoTeamBtn.disabled = !canCancel;
  }
  const cancelTierBtn = document.getElementById("tier-cancel-btn");
  if (cancelTierBtn) {
    const canCancelTier = Boolean(state.busy && state.tierRunning);
    cancelTierBtn.hidden = !canCancelTier;
    cancelTierBtn.disabled = !canCancelTier;
  }
  const cancelProgBtn = document.getElementById("prog-cancel-btn");
  if (cancelProgBtn) {
    const canCancelProg = Boolean(state.busy && state.progRunning);
    cancelProgBtn.hidden = !canCancelProg;
    cancelProgBtn.disabled = !canCancelProg;
  }
  if (state.busy && form) {
    for (const el of form.elements) {
      if (
        el.id !== "custom-cancel-autoteam-btn" &&
        el.id !== "tier-cancel-btn" &&
        el.id !== "prog-cancel-btn"
      ) {
        el.disabled = true;
      }
    }
  } else if (!state.busy) {
    syncPrimaryRunButtonState();
  }
  syncStrategyControlState();
  syncSelectTitles(document.getElementById("config-form") || document);
}

function setStatus(msg) {
  const txt = msg || "";
  document.getElementById("status-line").textContent = txt;
  const wsBusyText = document.getElementById("workspace-busy-text");
  if (wsBusyText && txt) {
    wsBusyText.textContent = txt;
  }
}

function revealCustomResultPanel() {
  if (typeof document === "undefined" || typeof window === "undefined") return;
  const resContainer = document.getElementById("custom-sim-result-container");
  if (!resContainer) return;
  const panel = resContainer.querySelector(".detail-panel, .ugp-result-panel");
  if (panel) {
    panel.classList.remove("is-fresh-result");
    void panel.offsetWidth;
    panel.classList.add("is-fresh-result");
  }
  const rect = resContainer.getBoundingClientRect();
  if (rect.height <= 0) return;
  const stickyH =
    parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--sticky-top-h")) || 88;
  if (rect.top > window.innerHeight * 0.7 || rect.top < stickyH - 24) {
    const targetY = Math.max(0, window.scrollY + rect.top - stickyH - 12);
    window.scrollTo({ top: targetY, behavior: "smooth" });
  }
}

function setBusy(flag, btnText) {
  state.busy = flag;
  const wsBusyBanner = document.getElementById("workspace-busy-banner");
  if (wsBusyBanner) {
    const showWorkspaceBusy = Boolean(flag && state.gameData);
    wsBusyBanner.hidden = !showWorkspaceBusy;
    if (showWorkspaceBusy && btnText) {
      const wsBusyText = document.getElementById("workspace-busy-text");
      if (wsBusyText) wsBusyText.textContent = btnText;
    }
  }
  const form = document.getElementById("config-form");
  if (form) {
    for (const el of form.elements) {
      if (
        el.id !== "custom-cancel-autoteam-btn" &&
        el.id !== "tier-cancel-btn" &&
        el.id !== "prog-cancel-btn"
      ) {
        el.disabled = flag;
      }
    }
  }
  syncPrimaryRunButtonState(btnText);
  const cancelAutoTeamBtn = document.getElementById("custom-cancel-autoteam-btn");
  if (cancelAutoTeamBtn) {
    const canCancel = Boolean(flag && state.autoTeamRunning);
    cancelAutoTeamBtn.hidden = !canCancel;
    cancelAutoTeamBtn.disabled = !canCancel;
  }
  const cancelTierBtn = document.getElementById("tier-cancel-btn");
  if (cancelTierBtn) {
    const canCancelTier = Boolean(flag && state.tierRunning);
    cancelTierBtn.hidden = !canCancelTier;
    cancelTierBtn.disabled = !canCancelTier;
  }
  const cancelProgBtn = document.getElementById("prog-cancel-btn");
  if (cancelProgBtn) {
    const canCancelProg = Boolean(flag && state.progRunning);
    cancelProgBtn.hidden = !canCancelProg;
    cancelProgBtn.disabled = !canCancelProg;
  }
  const resultRoot = document.getElementById("result-root");
  if (resultRoot) {
    resultRoot.classList.toggle("is-busy", flag);
    resultRoot.setAttribute("aria-busy", flag ? "true" : "false");
  }
  if (!flag) syncFilterFieldsetState();
  syncStrategyControlState();
  syncMobileChrome();
}

function getCustomStageKey(
  mode = getCustomBattleModeKey(),
  cfg = state.modeConfig,
  starterId = state.starterFilterId,
  cs = state.customState
) {
  const box = Array.isArray(cs?.importedBox) ? cs.importedBox : [];
  const boxSig = box
    .map((m) => `${m.uid}:${m.id}:${m.level}:${m.rank}:${m.shiny ? 1 : 0}:${(m.ban || []).join(",")}`)
    .join("|");
  return JSON.stringify({
    mode,
    cfg,
    starter: Number(starterId) || 0,
    boxLen: box.length,
    boxSig,
    lv100: Boolean(cs?.autoTeamLv100 || cs?.autoTeamAllowLevelUp),
    rankUp: Boolean(cs?.autoTeamAllowRankUp),
    unequip: Boolean(cs?.autoTeamAllowUnequipMega),
    shiny: cs?.allyShinyBonusByRegion || cs?.allyShinyBonus || 0,
    ugExcluded: cs?.ugExcludedUids || [],
    ugPlanner: cs?.ugPlanner || null,
  });
}

function getCustomStrategyUiMeta() {
  const battleMode = getCustomBattleModeKey();
  const supports = resolveModeSupportsSpeedFarm(battleMode, state.modeConfig);
  const evalRes = evaluateSpeedStrategyState({
    supportsSpeedFarm: supports,
  });
  const effStrategy = evalRes.allowed && state.customStrategy === "speed" ? "speed" : "stable";
  if (!evalRes.allowed) state.customStrategy = "stable";
  return {
    strategy: effStrategy,
    allowed: evalRes.allowed,
    reason: evalRes.reason,
    supportsSpeedFarm: supports,
  };
}

function getRecommendStrategyUiMeta() {
  const supports = resolveModeSupportsSpeedFarm(state.mode, state.modeConfig);
  const evalRes = evaluateSpeedStrategyState({
    supportsSpeedFarm: supports,
  });
  const effStrategy = evalRes.allowed && state.recommendStrategy === "speed" ? "speed" : "stable";
  if (!evalRes.allowed) state.recommendStrategy = "stable";
  return {
    strategy: effStrategy,
    allowed: evalRes.allowed,
    reason: evalRes.reason,
    supportsSpeedFarm: supports,
  };
}

function resetCustomStrategy() {
  state.customStrategy = "stable";
}

function resetRecommendStrategy() {
  state.recommendStrategy = "stable";
}

function syncStrategyControlState() {
  if (typeof document === "undefined") return;
  const pairs = [
    {
      attr: "data-custom-strategy",
      name: "ctrl-custom-strategy",
      active: isStageBoxViewActive(),
      meta: getCustomStrategyUiMeta(),
    },
    {
      attr: "data-recommend-strategy",
      name: "ctrl-recommend-strategy",
      active: isStagePublicViewActive(),
      meta: getRecommendStrategyUiMeta(),
    },
  ];
  for (const p of pairs) {
    if (!p.active) continue;
    const stableEl = document.querySelector(`input[${p.attr}="stable"]`);
    const speedEl = document.querySelector(`input[${p.attr}="speed"]`);
    const speedLbl = document.querySelector(`[data-strategy-speed-label="${p.name}"]`);
    if (stableEl) {
      stableEl.checked = p.meta.strategy === "stable";
      stableEl.disabled = state.busy;
    }
    if (speedEl) {
      speedEl.checked = p.meta.strategy === "speed";
      speedEl.disabled = state.busy || !p.meta.allowed;
    }
    if (speedLbl) {
      speedLbl.title = p.meta.reason;
    }
  }
}

function getCustomModeCtx() {
  const activeMode = getCustomBattleModeKey();
  const desiredUgSub =
    state.customState?.ugPlanner?.subView === "planner" ? "planner" : "single";
  state.modeConfig = sanitizeModeConfig(
    activeMode === "underground" ? { ...state.modeConfig, ugSubMode: desiredUgSub } : state.modeConfig,
    state.gameData,
    state.reachIndex
  );
  const ctx = resolveModeContext(
    activeMode,
    state.modeConfig,
    state.gameData,
    state.reachIndex,
    state.starterFilterId
  );
  const meta = getCustomStrategyUiMeta();
  return {
    ...ctx,
    speedFarm: Boolean(ctx.supportsSpeedFarm && meta.strategy === "speed"),
  };
}

async function stripNonImprovingTierStatusBans({
  team,
  sim,
  modeCtx,
  cfgSnapshot,
  gd,
  workerPool,
  runs,
  allyShinyBonus = 0.1,
}) {
  if (!Array.isArray(team) || !team.length || !sim || !workerPool || modeCtx?.mode === "world_boss") {
    return { team, sim };
  }
  const hasStatusBan = team.some((m) =>
    (m?.ban || []).some((k) => !(gd.moves?.[k] && Number(gd.moves[k].power || 0) > 0))
  );
  if (!hasStatusBan) return { team, sim };
  const noStatusTeam = team.map((m) => ({
    ...m,
    ban: (m?.ban || []).filter((k) => Boolean(gd.moves?.[k] && Number(gd.moves[k].power || 0) > 0)),
  }));
  const maxDex = gd.maxImplementedDex || 721;
  const effRuns = Math.max(1, Math.trunc(Number(sim?.runs || runs || 60)));
  let noStatusSim = null;
  if (modeCtx.mode === "bloc") {
    noStatusSim = await workerPool.call({
      mode: "simulate_bloc",
      boss_id: modeCtx.blocBossId,
      taste: modeCtx.blocTaste,
      team: noStatusTeam,
      ally_shiny_bonus: allyShinyBonus,
      runs: effRuns,
      seed: 42,
    });
  } else if (modeCtx.mode === "raid" && modeCtx.teamSize === 2) {
    noStatusSim = await workerPool.call({
      mode: "simulate_raid",
      mine: noStatusTeam,
      battle: { ...modeCtx.battles[0], ally_shiny_bonus: allyShinyBonus },
      bot_dex_max: cfgSnapshot.raidBotDexMax || maxDex,
      runs: effRuns,
      seed: 42,
      capture_replay: false,
    });
  } else if (modeCtx.mode === "candy") {
    const candyMixedProgress = Boolean(modeCtx?.candyMixedProgress);
    const candyDayKey =
      modeCtx?.candyDayKey !== undefined
        ? modeCtx.candyDayKey
        : cfgSnapshot?.candyDayMode === "random"
          ? ""
          : parisDateKey();
    noStatusSim = await workerPool.call({
      mode: "simulate_candy",
      team: noStatusTeam,
      type: cfgSnapshot.candyType || "dragon",
      max_floor: Number(modeCtx?.candySafeMaxFloor) || CANDY_SAFE_MAX_FLOOR,
      max_dex: Number(modeCtx?.candyMaxDex ?? cfgSnapshot.candyMaxDex) || maxDex,
      is_night: false,
      mixed_progress: candyMixedProgress,
      ...(candyDayKey ? { day_key: candyDayKey } : {}),
      ally_shiny_bonus: allyShinyBonus,
      runs: effRuns,
      seed: 42,
    });
  } else if (modeCtx.mode === "underground") {
    noStatusSim = await workerPool.call({
      mode: "simulate_underground",
      team: noStatusTeam,
      theme_types: modeCtx.ugThemeObj?.types || ["normal", "bug", "flying"],
      start_floor: Number(cfgSnapshot.ugStartFloor) || 1,
      max_floor: modeCtx.ugMaxFloorResolved || 1000,
      max_dex: Number(cfgSnapshot.ugMaxDex) || maxDex,
      is_night: false,
      arceus_unlocked: Boolean(cfgSnapshot.ugArceusOut),
      official_duration: true,
      ally_shiny_bonus: allyShinyBonus,
      runs: effRuns,
      seed: 42,
    });
  } else {
    noStatusSim = await workerPool.call({
      mode: "simulate",
      team: noStatusTeam,
      battles: (modeCtx.battles || []).map((b) => ({ ...b, ally_shiny_bonus: allyShinyBonus })),
      gauntlet: Boolean(modeCtx.gauntlet),
      runs: effRuns,
      seed: 42,
      capture_replay: false,
    });
  }
  const gain = compareBanOptimizationGain(modeCtx.mode, noStatusSim, sim, {
    speedFarm: Boolean(modeCtx.speedFarm),
    teamSize: modeCtx.mode === "raid" ? 6 : team.length || 6,
    multiNonGauntlet: !modeCtx.gauntlet && (modeCtx.battles?.length || 0) > 1,
  });
  if (!gain.improved) {
    return { team: noStatusTeam, sim: noStatusSim };
  }
  return { team, sim };
}

async function computeSingleTierBundle(tierKey, modeCtx, cfgSnapshot, userFilters) {
  const gd = state.gameData;
  const ri = state.reachIndex;
  const tierSpec = buildTierCandidatePool({
    tier: tierKey,
    gameData: gd,
    reachIndex: ri,
    modeContext: modeCtx,
    userFilters,
  });
  const allyShinyBonus = Number(tierSpec.allyShinyBonus ?? 0.1);
  const tc = tierSpec.constraints || {};

  const baseBundle = {
    tier: tierSpec.tier,
    label: tierSpec.label,
    subLabel: tierSpec.subLabel,
    title: modeCtx.title,
    modeKey: modeCtx.mode,
    candyTarget: modeCtx.candyTarget,
    poolCount: tierSpec.speciesCount ?? tierSpec.pool.length,
    origins: tierSpec.origins || [],
    ugMaxFloor: modeCtx.ugMaxFloorResolved,
    team: [],
    sim: null,
  };

  if (!tierSpec.pool.length) return baseBundle;

  if (modeCtx.mode === "world_boss") {
    const wb = optimizeWorldBoss18(tierSpec.pool, gd, tc.max_legends, allyShinyBonus, {
      noDuplicateSpecies: true,
      maxHighRankPerWave: tc.max_high_rank_per_wave ?? -1,
      highRankThreshold: tc.high_rank_threshold ?? 3,
    });
    return { ...baseBundle, team: wb.team, sim: wb.sim };
  }

  if (modeCtx.mode === "bloc") {
    const res = await state.workerPool.call({
      mode: "recommend_bloc",
      boss_id: modeCtx.blocBossId,
      taste: modeCtx.blocTaste,
      candidate_pool: tierSpec.pool,
      ally_shiny_bonus: allyShinyBonus,
      max_legends: tc.max_legends,
      max_megas: tc.max_megas ?? 1,
      no_duplicate_species: true,
      allow_shiny_pair: false,
      respect_single_form: true,
      respect_team_apart: true,
      base_only: tc.base_only,
      max_high_rank_slots: tc.max_high_rank_slots ?? -1,
      high_rank_threshold: tc.high_rank_threshold ?? 3,
      forbid_status_role_high_rank: Boolean(tc.forbid_status_role_high_rank),
      final_runs: 50,
      seed: 42,
    });
    const pruned = await stripNonImprovingTierStatusBans({
      team: res.team || [],
      sim: res.sim || null,
      modeCtx,
      cfgSnapshot,
      gd,
      workerPool: state.workerPool,
      runs: 50,
      allyShinyBonus,
    });
    return { ...baseBundle, team: pruned.team, sim: pruned.sim };
  }

  if (modeCtx.mode === "raid" && modeCtx.teamSize === 2) {
    const maxDex = gd.maxImplementedDex || 721;
    const res = await state.workerPool.call({
      mode: "recommend_raid",
      battle: { ...modeCtx.battles[0], ally_shiny_bonus: allyShinyBonus },
      candidate_pool: tierSpec.pool,
      bot_dex_max: cfgSnapshot.raidBotDexMax || maxDex,
      max_legends: tc.max_legends,
      max_megas: tc.max_megas ?? 1,
      no_duplicate_species: true,
      allow_shiny_pair: false,
      respect_single_form: true,
      respect_team_apart: true,
      base_only: tc.base_only,
      max_high_rank_slots: tc.max_high_rank_slots ?? -1,
      high_rank_threshold: tc.high_rank_threshold ?? 3,
      forbid_status_role_high_rank: Boolean(tc.forbid_status_role_high_rank),
      speed_farm: Boolean(modeCtx.speedFarm),
      top_k: 1,
      final_runs: 180,
      seed: 42,
    });
    const top = res.recommendations?.[0];
    const pruned = await stripNonImprovingTierStatusBans({
      team: top?.team || [],
      sim: top?.sim || null,
      modeCtx,
      cfgSnapshot,
      gd,
      workerPool: state.workerPool,
      runs: 180,
      allyShinyBonus,
    });
    return { ...baseBundle, team: pruned.team, sim: pruned.sim };
  }

  if (modeCtx.mode === "candy") {
    const maxDex = gd.maxImplementedDex || 721;
    const candyMixedProgress = Boolean(modeCtx?.candyMixedProgress);
    const candyDayKey =
      modeCtx?.candyDayKey !== undefined
        ? modeCtx.candyDayKey
        : cfgSnapshot?.candyDayMode === "random"
          ? ""
          : parisDateKey();
    const targetMilestone = Number(modeCtx.candyTarget ?? cfgSnapshot.candyTarget) || 100;
    const effTeamSize = Math.min(modeCtx.teamSize || 6, tierSpec.speciesCount || tierSpec.pool.length);
    const res = await state.workerPool.call({
      mode: "recommend_candy",
      candidate_pool: tierSpec.pool,
      type: cfgSnapshot.candyType || "dragon",
      start_floor: 1,
      max_floor: Number(modeCtx.candySafeMaxFloor) || CANDY_SAFE_MAX_FLOOR,
      target_milestone: targetMilestone,
      max_dex: Number(modeCtx?.candyMaxDex ?? cfgSnapshot.candyMaxDex) || maxDex,
      is_night: false,
      mixed_progress: candyMixedProgress,
      ...(candyDayKey ? { day_key: candyDayKey } : {}),
      ally_shiny_bonus: allyShinyBonus,
      max_legends: tc.max_legends,
      max_megas: tc.max_megas ?? 1,
      team_size: effTeamSize,
      no_duplicate_species: true,
      allow_shiny_pair: false,
      respect_single_form: true,
      respect_team_apart: true,
      base_only: tc.base_only,
      max_high_rank_slots: tc.max_high_rank_slots ?? -1,
      high_rank_threshold: tc.high_rank_threshold ?? 3,
      forbid_status_role_high_rank: Boolean(tc.forbid_status_role_high_rank),
      optimize_bans: true,
      final_runs: 60,
      seed: 42,
    });
    if (!res.team?.length) return baseBundle;
    const pruned = await stripNonImprovingTierStatusBans({
      team: res.team,
      sim: res.sim,
      modeCtx,
      cfgSnapshot,
      gd,
      workerPool: state.workerPool,
      runs: 60,
      allyShinyBonus,
    });
    return { ...baseBundle, team: pruned.team, sim: pruned.sim };
  }

  if (modeCtx.mode === "underground") {
    const maxDex = gd.maxImplementedDex || 721;
    const res = await state.workerPool.call({
      mode: "recommend_underground",
      candidate_pool: tierSpec.pool,
      theme_types: modeCtx.ugThemeObj?.types || ["normal", "bug", "flying"],
      start_floor: Number(cfgSnapshot.ugStartFloor) || 1,
      max_floor: modeCtx.ugMaxFloorResolved || 1000,
      max_dex: Number(cfgSnapshot.ugMaxDex) || maxDex,
      is_night: false,
      arceus_unlocked: Boolean(cfgSnapshot.ugArceusOut),
      official_duration: true,
      ally_shiny_bonus: allyShinyBonus,
      max_legends: tc.max_legends,
      max_megas: tc.max_megas ?? 1,
      no_duplicate_species: true,
      allow_shiny_pair: false,
      respect_single_form: true,
      respect_team_apart: true,
      base_only: tc.base_only,
      max_high_rank_slots: tc.max_high_rank_slots ?? -1,
      high_rank_threshold: tc.high_rank_threshold ?? 3,
      forbid_status_role_high_rank: Boolean(tc.forbid_status_role_high_rank),
      optimize_bans: true,
      final_runs: 60,
      seed: 42,
    });
    if (!res.team?.length) return baseBundle;
    const pruned = await stripNonImprovingTierStatusBans({
      team: res.team,
      sim: res.sim,
      modeCtx,
      cfgSnapshot,
      gd,
      workerPool: state.workerPool,
      runs: 60,
      allyShinyBonus,
    });
    return { ...baseBundle, team: pruned.team, sim: pruned.sim };
  }

  const searchSpec = buildStageSearchParams(modeCtx.battles);
  const effTeamSize = Math.min(modeCtx.teamSize || 6, tierSpec.speciesCount || tierSpec.pool.length);
  const reqBattles = (modeCtx.battles || []).map((b) => ({ ...b, ally_shiny_bonus: allyShinyBonus }));

  const rec = await state.workerPool.call({
    mode: "recommend",
    battles: reqBattles,
    gauntlet: Boolean(modeCtx.gauntlet),
    default_level: modeCtx.levelCap || 100,
    candidate_pool: tierSpec.pool,
    speed_farm: Boolean(modeCtx.speedFarm),
    constraints: {
      team_size: effTeamSize,
      no_duplicate_species: true,
      allow_shiny_pair: false,
      max_legends: tc.max_legends,
      max_megas: tc.max_megas ?? 1,
      respect_single_form: true,
      respect_team_apart: true,
      base_only: tc.base_only,
      max_high_rank_slots: tc.max_high_rank_slots ?? -1,
      high_rank_threshold: tc.high_rank_threshold ?? 3,
      forbid_status_role_high_rank: Boolean(tc.forbid_status_role_high_rank),
      exclusive_groups: tc.exclusive_groups || [],
    },
    search: {
      ...searchSpec,
      top_k: 1,
      two_swap: false,
      optimize_bans: true,
      speed_farm: Boolean(modeCtx.speedFarm),
      seed: 42,
    },
    capture_replay: true,
  });

  const top = rec.recommendations?.[0];
  if (!top) return baseBundle;

  const pruned = await stripNonImprovingTierStatusBans({
    team: top.team,
    sim: top.sim,
    modeCtx,
    cfgSnapshot,
    gd,
    workerPool: state.workerPool,
    runs: top.sim?.runs || searchSpec.final_runs || 600,
    allyShinyBonus,
  });
  return { ...baseBundle, team: pruned.team, sim: pruned.sim };
}

function getActiveTierBundle() {
  if (!state.tierBundles?.length) return null;
  return (
    state.tierBundles.find((x) => x.tier === state.activeTierKey && x.team?.length) ||
    state.tierBundles.find((x) => x.team?.length) ||
    state.tierBundles.find((x) => x.tier === state.activeTierKey) ||
    state.tierBundles[0]
  );
}

function renderPublicStageHeaderHtml() {
  if (!state.gameData || !state.reachIndex || !state.modeConfig) return "";
  const modeCtx = resolveModeContext(
    state.mode,
    { ...state.modeConfig, ugSubMode: "single" },
    state.gameData,
    state.reachIndex,
    state.starterFilterId
  );
  const boxCount = state.customState?.importedBox?.length || 0;
  return renderStageWorkspaceHeaderHtml({
    modeCtx,
    gameData: state.gameData,
    activeView: "public",
    hasBox: boxCount > 0,
    boxCount,
    supportsPublicTiers: modeSupportsPublicTiers(state.mode),
  });
}

function renderSingleModeOutput() {
  const root = document.getElementById("result-root");
  const headerHtml = renderPublicStageHeaderHtml();
  if (!state.tierBundles || state.tierModeKey !== state.mode) {
    root.innerHTML = `
      ${headerHtml}
      <div class="empty-state custom-result-empty">
        <p class="custom-result-empty-title">平民档 / 中配档 / 高配档 三档公共参考作业</p>
        <p>确认左侧关卡条件后点击下方按钮，查看三档实用梯度的推荐阵容、属性伤害占比与逐回合战报，也可一键「载入微调」。</p>
        <div class="custom-result-empty-ops">
          <button type="button" class="btn btn-sm btn-primary" data-stage-rerun="1">计算三档参考作业</button>
        </div>
      </div>
    `;
    return;
  }
  const modeKey = state.tierModeKey || state.resultMode || state.mode;
  const activeTb = getActiveTierBundle();
  const staleBar = state.tierResultStale
    ? `
      <div class="custom-result-stale-bar stage-stale-bar" role="status">
        <span>关卡条件已变更 · 下方保留上次三档参考作业供对照</span>
        <button type="button" class="btn btn-xs btn-primary" data-stage-rerun="1">点击重新计算</button>
      </div>
    `
    : "";

  root.innerHTML = `
    ${headerHtml}
    ${staleBar}
    ${renderTierCompactSwitcherHtml({
      modeKey,
      tierBundles: state.tierBundles,
      activeTierKey: activeTb.tier,
      gameData: state.gameData,
    })}
    <div class="tier-deck-grid">
      ${renderTierDeckHtml({
        modeKey,
        tierBundles: state.tierBundles,
        activeTierKey: activeTb.tier,
        gameData: state.gameData,
      })}
    </div>
    <div id="tier-detail-container">
      ${renderActiveTierDetailHtml({
        tierBundle: activeTb,
        replayViewKind: state.replayViewKind,
        gameData: state.gameData,
      })}
    </div>
  `;
}

function renderProgressionOutput() {
  const root = document.getElementById("result-root");
  if (!state.progPlan) return;
  root.innerHTML = renderProgressionPlanHtml({
    plan: state.progPlan,
    selectedChapterKey: state.selectedProgChapterKey,
    replayViewKind: state.progReplayKind,
    gameData: state.gameData,
  });
}

function renderResultArea() {
  const root = document.getElementById("result-root");
  if (state.topTab === "stage") {
    if (getEffectiveStageView() === "box") {
      customCtrl.renderCustomOutput();
    } else {
      renderSingleModeOutput();
    }
    return;
  }
  if (state.resultMode === "progression" && state.progPlan) {
    renderProgressionOutput();
    return;
  }

  const promptText = `确认左侧条件后点击「${defaultRunButtonText(state.topTab)}」。`;
  root.innerHTML = `<div class="empty-state"><p>${esc(promptText)}</p></div>`;
}

function updateProgressionReplayInPlace() {
  const root = document.getElementById("result-root");
  const slots = root.querySelectorAll("[data-stage-replay]");
  if (!state.progPlan || !slots.length) {
    renderProgressionOutput();
    return;
  }

  for (const pill of root.querySelectorAll("[data-prog-chapter]")) {
    const isAct = pill.getAttribute("data-prog-chapter") === state.selectedProgChapterKey;
    pill.classList.toggle("is-active", isAct);
    pill.setAttribute("aria-expanded", isAct ? "true" : "false");
  }

  for (const stage of state.progPlan.stages || []) {
    const slotEl = root.querySelector(`[data-stage-replay="${stage.stageIndex}"]`);
    if (!slotEl) continue;
    const activeCh = stage.chapters.find((c) => c.key === state.selectedProgChapterKey);
    slotEl.innerHTML = activeCh
      ? renderStageInlineReplayHtml(activeCh, state.progReplayKind, state.gameData)
      : "";
  }
}

async function handleRunCalculation(ev) {
  const forceCustomSim = Boolean(ev && ev.forceCustomSim);
  ev?.preventDefault?.();
  if (state.busy || !state.gameData || !state.reachIndex || !state.workerPool) return;

  state.modeConfig = sanitizeModeConfig(state.modeConfig, state.gameData, state.reachIndex);
  state.starterFilterId = normalizeStarterFilterForMode(
    state.mode,
    state.modeConfig,
    state.starterFilterId,
    state.gameData,
    state.reachIndex
  );
  syncUrlHash();

  if (state.topTab === "stage" && getEffectiveStageView() === "box") {
    if (state.mode === "underground" && isCustomUndergroundPlannerActive()) {
      customCtrl.triggerUndergroundPlan();
      return;
    }
    const hasBox = (state.customState?.importedBox?.length || 0) > 0;
    if (state.mode === "tower" && !hasBox) {
      customCtrl.openBoxModal();
      return;
    }
    if (!forceCustomSim && hasBox && !state.rosterManuallyEdited) {
      customCtrl.triggerAutoBuildTeam();
      return;
    }
  }

  const reqSeq = ++state.calcSeq;
  const snap = Object.freeze({
    topTab: state.topTab,
    stageView: getEffectiveStageView(),
    mode: state.mode,
    modeConfig: Object.freeze(structuredClone(state.modeConfig)),
    starterFilterId: Number(state.starterFilterId) || 0,
    userFilters: Object.freeze({ ...readUserFiltersFromForm() }),
  });
  const t0 = performance.now();

  try {
    if (snap.topTab === "stage" && snap.stageView === "box") {
      const rawCtx = resolveModeContext(
        snap.mode,
        snap.modeConfig,
        state.gameData,
        state.reachIndex,
        snap.starterFilterId
      );
      const customMeta = getCustomStrategyUiMeta();
      const modeCtx = {
        ...rawCtx,
        speedFarm: Boolean(rawCtx.supportsSpeedFarm && customMeta.strategy === "speed"),
      };
      const validation = validateCustomRoster(state.customState, modeCtx, state.gameData);
      if (!validation.effectiveLegal) {
        customCtrl.renderCustomOutput();
        syncMobileChrome();
        setStatus(validation.errors[0] || "当前阵容不满足模式限制，可调整阵容或勾选强制模拟");
        return;
      }
      setBusy(true, state.engineReady ? "正在模拟当前阵容..." : "正在准备计算引擎...");
      setStatus(
        state.engineReady
          ? `正在模拟「${modeCtx.title}」当前阵容...`
          : "正在准备计算引擎..."
      );
      await ensureEngineReady();
      if (reqSeq !== state.calcSeq) return;
      setBusy(true, "正在模拟当前阵容...");
      setStatus(`正在模拟「${modeCtx.title}」当前阵容...`);
      const bundle = await runCustomSimulation({
        customState: state.customState,
        modeCtx,
        cfgSnapshot: snap.modeConfig,
        gameData: state.gameData,
        workerPool: state.workerPool,
      });
      if (reqSeq !== state.calcSeq) return;
      state.customBundle = bundle;
      state.customModeKey = resolveCustomResultModeKey(modeCtx);
      state.customResultStale = false;
      state.customReplayKind = resolvePreferredReplayKind(bundle?.sim, "win");
      state.mobileConfigCollapsed = true;
      customCtrl.refreshCustomPanels({ updateRoster: false, updateResult: true });
      revealCustomResultPanel();
      const sec = ((performance.now() - t0) / 1000).toFixed(2);
      setStatus(`当前阵容模拟完成（耗时 ${sec}s）`);
    } else if (snap.topTab === "progression" || snap.mode === "progression") {
      clearProgElapsedTimer();
      const progDepth = snap.modeConfig.progSearchDepth === "deep" ? "deep" : "standard";
      const depthTag = progDepth === "deep" ? "深度搜索" : "标准搜索";
      let latestProgMsg = `正在计算 ${snap.modeConfig.progRegion} 地区演进路线（${depthTag}）...`;
      state.progRunning = true;
      setBusy(true, state.engineReady ? "正在计算地区演进路线..." : "正在准备计算引擎...");
      setStatus(state.engineReady ? latestProgMsg : "正在准备计算引擎...");
      await ensureEngineReady();
      if (reqSeq !== state.calcSeq) return;
      setBusy(true, "正在计算地区演进路线...");
      setStatus(latestProgMsg);
      if (typeof setInterval === "function") {
        progElapsedTimer = setInterval(() => {
          if (reqSeq !== state.calcSeq || !state.progRunning) {
            clearProgElapsedTimer();
            return;
          }
          const elapsedSec = Math.floor((performance.now() - t0) / 1000);
          if (elapsedSec >= 1) {
            setStatus(`${latestProgMsg}（已用 ${elapsedSec}s）`);
          }
        }, 500);
      }
      const plan = await runRegionProgression({
        region: snap.modeConfig.progRegion,
        starterId: Number(snap.modeConfig.progStarterId) || 0,
        style: snap.modeConfig.progStyle,
        searchDepth: progDepth,
        includePostLeague: Boolean(snap.modeConfig.progIncludePostLeague),
        userFilters: snap.userFilters,
        gameData: state.gameData,
        reachIndex: state.reachIndex,
        workerPool: state.workerPool,
        onProgress: (msg) => {
          if (reqSeq !== state.calcSeq) return;
          latestProgMsg = msg;
          const elapsedSec = Math.floor((performance.now() - t0) / 1000);
          setStatus(elapsedSec >= 1 ? `${msg}（已用 ${elapsedSec}s）` : msg);
        },
      });
      if (reqSeq !== state.calcSeq) return;
      clearProgElapsedTimer();
      state.progRunning = false;
      state.progPlan = plan;
      state.resultMode = "progression";
      state.selectedProgChapterKey = null;
      state.progReplayKind = "win";
      state.mobileConfigCollapsed = true;
      renderResultArea();
      syncMobileChrome();
      const sec = ((performance.now() - t0) / 1000).toFixed(2);
      setStatus(`已完成 ${plan.regionZh} 演进路线计算（${depthTag} · 共 ${plan.totalStages} 个阶段，耗时 ${sec}s）`);
    } else {
      state.tierRunning = true;
      setBusy(true, state.engineReady ? "正在计算三档参考作业..." : "正在准备计算引擎...");
      const recMeta = getRecommendStrategyUiMeta();
      const recCfg = { ...snap.modeConfig, ugSubMode: "single" };
      const baseCtx = resolveModeContext(
        snap.mode,
        recCfg,
        state.gameData,
        state.reachIndex,
        snap.starterFilterId
      );
      const modeCtx = {
        ...baseCtx,
        speedFarm: Boolean(baseCtx.supportsSpeedFarm && recMeta.strategy === "speed"),
      };
      setStatus(
        state.engineReady
          ? `正在计算「${modeCtx.title}」的三档公共参考作业（${modeCtx.speedFarm ? "速杀" : "稳定"}）...`
          : "正在准备计算引擎..."
      );
      await ensureEngineReady();
      if (reqSeq !== state.calcSeq) return;
      setBusy(true, "正在计算三档参考作业...");
      setStatus(`正在计算「${modeCtx.title}」的三档公共参考作业（${modeCtx.speedFarm ? "速杀" : "稳定"}）...`);
      const bundles = await Promise.all(
        PUBLIC_TIER_KEYS.map((tKey) =>
          computeSingleTierBundle(tKey, modeCtx, snap.modeConfig, snap.userFilters)
        )
      );
      if (reqSeq !== state.calcSeq) return;
      state.tierRunning = false;
      if (!modeCtx.supportsSpeedFarm) {
        state.recommendStrategy = "stable";
      }
      state.tierBundles = bundles;
      state.tierModeKey = snap.mode;
      state.tierStageTitle = modeCtx.title;
      state.tierResultStale = false;
      state.resultMode = snap.mode;
      if (!bundles.some((b) => b.tier === state.activeTierKey && b.team?.length)) {
        const mid = bundles.find((b) => b.tier === "mid" && b.team?.length);
        const avail = mid || bundles.find((b) => b.team?.length);
        state.activeTierKey = avail ? avail.tier : "mid";
      }
      state.replayViewKind = resolvePreferredReplayKind(getActiveTierBundle()?.sim, "win");
      state.mobileConfigCollapsed = true;
      renderResultArea();
      syncStrategyControlState();
      syncMobileChrome();
      const sec = ((performance.now() - t0) / 1000).toFixed(2);
      setStatus(`三档公共参考作业与对局战报计算完成（${modeCtx.speedFarm ? "速杀 · " : ""}耗时 ${sec}s）`);
    }
  } catch (err) {
    if (reqSeq === state.calcSeq) {
      clearProgElapsedTimer();
      state.progRunning = false;
      state.tierRunning = false;
      if (err?.cancelled) {
        setStatus(snap.topTab === "progression" ? "已取消演进路线计算" : "已取消三档推荐计算");
      } else {
        console.error(err);
        setStatus(`计算出错：${err?.message || String(err)}`);
      }
    }
  } finally {
    if (reqSeq === state.calcSeq) {
      clearProgElapsedTimer();
      state.progRunning = false;
      state.tierRunning = false;
      setBusy(false, defaultRunButtonText(state.topTab));
    }
  }
}

function switchStageSubMode(nextSub, forceView = null) {
  if (!nextSub || state.busy) return;
  if (nextSub === CUSTOM_BOX_MODE_KEY) {
    customCtrl.openBoxModal();
    return;
  }
  customCtrl.closeBoxPicker();
  state.topTab = "stage";
  state.stageSubMode = nextSub;
  state.customSubMode = nextSub;
  state.lastCustomBattleMode = nextSub;
  if (modeSupportsPublicTiers(nextSub)) {
    state.recommendSubMode = nextSub;
  }
  if (forceView === "box" || forceView === "public") {
    state.preferredStageView = forceView;
  }
  state.stageView = modeSupportsPublicTiers(nextSub)
    ? forceView || state.preferredStageView
    : "box";
  resetCustomStrategy();
  resetRecommendStrategy();
  state.mode = nextSub;
  state.mobileConfigCollapsed = false;
  renderTabs();
  renderDynamicControls();
  renderResultArea();
  syncMobileChrome();
  syncUrlHash();
}

const customCtrl = createCustomController({
  state,
  getCustomModeCtx,
  normalizeStarterFilter: (mode, cfg, starterId) =>
    normalizeStarterFilterForMode(mode, cfg, starterId, state.gameData, state.reachIndex),
  isCustomBoxManager,
  getCustomBattleModeKey,
  switchCustomSubMode: (nextSub) => switchStageSubMode(nextSub, "box"),
  syncBoxTabBadge,
  renderTabs,
  renderDynamicControls,
  renderResultArea,
  syncUrlHash,
  setStatus,
  setBusy,
  defaultRunButtonText,
  handleRunCalculation,
  copyWithFeedback,
  onAfterRefresh: () => {
    syncPrimaryRunButtonState();
    syncStrategyControlState();
    syncMobileChrome();
  },
  getCustomStageKey,
  getCustomStrategyUiMeta,
  resetCustomStrategy,
  syncStrategyControlState,
  ensureEngineReady,
  onSimComplete: () => {
    state.mobileConfigCollapsed = true;
    syncMobileChrome();
    revealCustomResultPanel();
  },
});

function switchTopTab(nextTop) {
  if (!nextTop || nextTop === state.topTab || state.busy) return;
  customCtrl.closeBoxPicker();
  resetCustomStrategy();
  resetRecommendStrategy();
  state.topTab = nextTop;
  if (nextTop === "progression") {
    state.mode = "progression";
  } else {
    state.mode = state.stageSubMode || "league_elite";
    state.stageView = modeSupportsPublicTiers(state.mode)
      ? state.preferredStageView
      : "box";
  }
  state.mobileConfigCollapsed = false;
  renderTabs();
  renderDynamicControls();
  renderResultArea();
  syncMobileChrome();
  syncUrlHash();
}

function bindEvents() {
  const isBusy = () => state.busy;
  const globalBoxBtn = document.getElementById("global-box-btn");
  if (globalBoxBtn) {
    globalBoxBtn.addEventListener("click", () => {
      if (state.busy) return;
      customCtrl.closeBoxPicker();
      customCtrl.openBoxModal({ triggerEl: globalBoxBtn });
    });
  }

  const globalBoxDlg = document.getElementById("global-box-dialog");
  if (globalBoxDlg) {
    customCtrl.installMoveAutocompleteOn?.(globalBoxDlg);
    globalBoxDlg.addEventListener("cancel", (ev) => {
      const openPop = globalBoxDlg.querySelector(".mf-ac-popover:not([hidden])");
      const recentEsc = performance.now() - (document._mfAcEscTs || 0) < 150;
      if (openPop || recentEsc) {
        document._mfAcEscTs = 0;
        ev.preventDefault();
        closeOpenMoveAutocompletes(globalBoxDlg);
      }
    });
    globalBoxDlg.addEventListener("close", () => customCtrl.closeBoxModal());
    globalBoxDlg.addEventListener("input", (ev) => customCtrl.handleResultInput(ev.target, ev));
    globalBoxDlg.addEventListener("compositionend", (ev) => customCtrl.handleResultInput(ev.target, ev));
    globalBoxDlg.addEventListener("change", (ev) => customCtrl.handleResultChange(ev.target, globalBoxDlg));
    globalBoxDlg.addEventListener("click", (ev) => {
      if (ev.target === globalBoxDlg) {
        customCtrl.closeBoxModal();
        return;
      }
      customCtrl.handleResultClick(ev.target, globalBoxDlg);
    });
  }

  const tablist = document.getElementById("mode-tablist");
  tablist.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-top-tab]");
    if (!btn || state.busy) return;
    switchTopTab(btn.getAttribute("data-top-tab"));
  });
  bindTabKeyboardNav(tablist, { isDisabled: isBusy });

  const subTablist = document.getElementById("sub-mode-tablist");
  if (subTablist) {
    subTablist.addEventListener("click", (ev) => {
      const btn = ev.target.closest("[data-sub-tab]");
      if (!btn || state.busy) return;
      const nextSub = btn.getAttribute("data-sub-tab");
      if (!nextSub || nextSub === state.mode) return;
      switchStageSubMode(nextSub);
    });
    bindTabKeyboardNav(subTablist, { isDisabled: isBusy });
  }

  const boxPickerDlg = document.getElementById("custom-box-picker-dialog");
  if (boxPickerDlg) {
    customCtrl.installMoveAutocompleteOn?.(boxPickerDlg);
    boxPickerDlg.addEventListener("cancel", (ev) => {
      const openPop = boxPickerDlg.querySelector(".mf-ac-popover:not([hidden])");
      const recentEsc = performance.now() - (document._mfAcEscTs || 0) < 150;
      if (openPop || recentEsc) {
        document._mfAcEscTs = 0;
        ev.preventDefault();
        closeOpenMoveAutocompletes(boxPickerDlg);
      }
    });
    boxPickerDlg.addEventListener("close", () => customCtrl.closeBoxPicker());
    boxPickerDlg.addEventListener("input", (ev) => customCtrl.handleResultInput(ev.target, ev));
    boxPickerDlg.addEventListener("compositionend", (ev) => customCtrl.handleResultInput(ev.target, ev));
    boxPickerDlg.addEventListener("change", (ev) => customCtrl.handleResultChange(ev.target, boxPickerDlg));
    boxPickerDlg.addEventListener("keydown", (ev) => customCtrl.handlePickerKeydown?.(ev, boxPickerDlg));
    boxPickerDlg.addEventListener("click", (ev) => {
      if (ev.target === boxPickerDlg) {
        customCtrl.closeBoxPicker();
        return;
      }
      customCtrl.handleResultClick(ev.target, boxPickerDlg);
    });
  }

  const mobileSummaryBtn = document.getElementById("mobile-config-summary");
  if (mobileSummaryBtn) {
    mobileSummaryBtn.addEventListener("click", () => {
      state.mobileConfigCollapsed = false;
      syncMobileChrome();
    });
  }

  const form = document.getElementById("config-form");
  form.addEventListener("change", (ev) => {
    if (state.busy) return;
    const t = ev.target;
    if (customCtrl.handleFormChange(t)) return;
    if (t.hasAttribute("data-recommend-strategy")) {
      const meta = getRecommendStrategyUiMeta();
      const reqVal = t.value === "speed" ? "speed" : "stable";
      state.recommendStrategy = reqVal === "speed" && meta.allowed ? "speed" : "stable";
      syncStrategyControlState();
      if (!state.busy) handleRunCalculation();
      return;
    }

    const cfgKey = t.getAttribute("data-cfg");
    const boolKey = t.getAttribute("data-cfg-bool");

    if (t.hasAttribute("data-starter-filter")) {
      state.starterFilterId = normalizeStarterFilterForMode(
        state.mode,
        state.modeConfig,
        t.value,
        state.gameData,
        state.reachIndex
      );
    } else if (cfgKey) {
      let nextPatch = { [cfgKey]: t.value };
      let forceRebuild = false;
      if (cfgKey === "candyType") {
        state.userTouchedCandyType = true;
      } else if (cfgKey === "blocBossId") {
        state.userTouchedBlocBoss = true;
      } else if (cfgKey === "blocTaste") {
        state.userTouchedBlocTaste = true;
      } else if (cfgKey === "storyKind" && t.value !== "single") {
        nextPatch.gauntletKind = t.value;
      }
      state.modeConfig = sanitizeModeConfig(
        { ...state.modeConfig, ...nextPatch },
        state.gameData,
        state.reachIndex
      );
      if (t.tagName === "INPUT" && t.type === "number" && state.modeConfig[cfgKey] !== undefined) {
        t.value = String(state.modeConfig[cfgKey]);
      }
      if (cfgKey === "ugStartFloor" || cfgKey === "ugMaxFloor") {
        const ugMaxInp = document.getElementById("ctrl-ug-max");
        if (ugMaxInp && state.modeConfig.ugMaxFloor !== undefined) {
          ugMaxInp.value = String(state.modeConfig.ugMaxFloor);
        }
      }
      if (cfgKey === "progSearchDepth") {
        saveProgSearchDepth(state.modeConfig.progSearchDepth);
      }
      if (forceRebuild || REBUILD_CONTROLS_KEYS.has(cfgKey)) {
        resetCustomStrategy();
        resetRecommendStrategy();
        renderDynamicControls();
      } else {
        syncFilterFieldsetState();
      }
    } else if (boolKey) {
      state.modeConfig = sanitizeModeConfig(
        { ...state.modeConfig, [boolKey]: Boolean(t.checked) },
        state.gameData,
        state.reachIndex
      );
    } else if (t.name && SPEEDRUN_LOCKED_FILTER_NAMES.includes(t.name)) {
      syncFilterFieldsetState();
    }

    if (cfgKey || boolKey || t.hasAttribute("data-starter-filter")) {
      resetCustomStrategy();
      resetRecommendStrategy();
      syncStrategyControlState();
      customCtrl.markCustomResultStale();
      if (state.tierBundles && state.tierModeKey === state.mode) {
        state.tierResultStale = true;
      }
      if (state.resultMode !== "progression") state.resultMode = null;
    }
    if (isStageBoxViewActive()) {
      customCtrl.renderCustomOutput();
    } else if (isStagePublicViewActive()) {
      renderResultArea();
    }
    syncPrimaryRunButtonState();
    syncUrlHash();
  });

  form.addEventListener("click", (ev) => {
    if (ev.target.closest("[data-tier-cancel]")) {
      if (state.tierRunning) {
        state.calcSeq++;
        state.tierRunning = false;
        state.workerPool?.cancelAll("已取消三档推荐计算");
        setBusy(false, defaultRunButtonText(state.topTab));
        setStatus("已取消三档推荐计算");
      }
      return;
    }
    if (ev.target.closest("[data-prog-cancel]")) {
      if (state.progRunning) {
        clearProgElapsedTimer();
        state.calcSeq++;
        state.progRunning = false;
        state.workerPool?.cancelAll("已取消演进路线计算");
        setBusy(false, defaultRunButtonText(state.topTab));
        setStatus("已取消演进路线计算");
      }
      return;
    }
    if (customCtrl.handleFormClick(ev.target, form)) return;
    const stepBtn = ev.target.closest("[data-step-dir]");
    if (!stepBtn || state.busy) return;
    const stepper = stepBtn.closest(".num-stepper");
    const input = stepper?.querySelector('input[type="number"]');
    if (!input || input.disabled) return;
    const dir = Number(stepBtn.getAttribute("data-step-dir")) || 1;
    const step = Number(input.getAttribute("step")) || 1;
    const min = input.hasAttribute("min") ? Number(input.getAttribute("min")) : -Infinity;
    const max = input.hasAttribute("max") ? Number(input.getAttribute("max")) : Infinity;
    const cur = Number(input.value);
    const base = Number.isFinite(cur) ? cur : Number.isFinite(min) ? min : 0;
    const next = Math.max(min, Math.min(max, base + dir * step));
    if (next !== cur) {
      input.value = String(next);
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }
  });

  form.addEventListener("submit", handleRunCalculation);

  const resultRoot = document.getElementById("result-root");
  customCtrl.installMoveAutocompleteOn?.(resultRoot);
  resultRoot.addEventListener("input", (ev) => customCtrl.handleResultInput(ev.target, ev));
  resultRoot.addEventListener("compositionend", (ev) => customCtrl.handleResultInput(ev.target, ev));
  resultRoot.addEventListener("change", (ev) => customCtrl.handleResultChange(ev.target, resultRoot));

  resultRoot.addEventListener("click", (ev) => {
    const stageViewBtn = ev.target.closest("[data-stage-view]");
    if (stageViewBtn && !stageViewBtn.disabled && !state.busy) {
      const nextView = stageViewBtn.getAttribute("data-stage-view") === "public" ? "public" : "box";
      if (nextView === "public" && !modeSupportsPublicTiers(state.mode)) return;
      state.preferredStageView = nextView;
      state.stageView = nextView;
      state.mobileConfigCollapsed = false;
      renderDynamicControls();
      renderResultArea();
      syncMobileChrome();
      syncUrlHash();
      return;
    }

    if (ev.target.closest("[data-goto-progression]") && !state.busy) {
      switchTopTab("progression");
      return;
    }

    if (ev.target.closest("[data-stage-rerun]") && !state.busy) {
      handleRunCalculation();
      return;
    }

    if (customCtrl.handleResultClick(ev.target, resultRoot)) return;

    const importProgBtn = ev.target.closest("[data-import-prog-stage]");
    if (importProgBtn && !state.busy) {
      const stIdx = Number(importProgBtn.getAttribute("data-import-prog-stage"));
      const st = state.progPlan?.stages?.find((s) => s.stageIndex === stIdx);
      if (st?.slots?.length) {
        const lastCh = st.chapters?.[st.chapters.length - 1];
        const lv = st.leagueRushInfo?.safeLevel || st.levelCapMax || 100;
        const storyKind = st.isLeague
          ? "league_unhealed"
          : lastCh?.gauntlet
            ? lastCh?.hasLongRoad
              ? "joint"
              : "pre_gym"
            : "single";
        const modeConfigPatch = st.isLeague
          ? {
              storyKind,
              gauntletKind: "league_unhealed",
              storyRegion: state.progPlan.region || "kanto",
              levelOverride: 0,
            }
          : {
              chapterIdx: st.endChapter ?? lastCh?.chapterIdx ?? 0,
              storyKind,
              gauntletKind: storyKind === "single" ? "pre_gym" : storyKind,
              levelOverride: 0,
            };
        customCtrl.importTeamToCustomSim({
          team: st.slots.map((s) => ({
            id: s.id,
            level: lv,
            rank: 0,
            shiny: false,
            taste: null,
            ban: s.ban || [],
          })),
          targetMode: "story",
          modeConfigPatch,
          starterId: state.progPlan.starterId ?? 0,
          feedbackMsg: `已从「阶段 ${st.stageIndex}」载入 ${st.slots.length} 只宝可梦到微调槽位`,
        });
      }
      return;
    }

    const importTierBtn = ev.target.closest("[data-import-tier]");
    if (importTierBtn && !importTierBtn.disabled && !state.busy) {
      const tKey = importTierBtn.getAttribute("data-import-tier");
      const tb = state.tierBundles?.find((b) => b.tier === tKey);
      if (tb?.team?.length && !tb.isFullBoxClimb && tb.sim?.mode !== "simulate_tower") {
        const targetMode = RECOMMEND_SUB_MODES.some(
          (m) => m.key === (state.tierModeKey || state.mode)
        )
          ? state.tierModeKey || state.mode
          : "league_elite";
        customCtrl.importTeamToCustomSim({
          team: tb.team,
          targetMode,
          feedbackMsg: `已将「${tb.label || tKey}」${tb.team.length} 只宝可梦载入「我的 BOX 配队与微调」`,
        });
      }
      return;
    }

    const copyTierBtn = ev.target.closest("[data-copy-tier]");
    if (copyTierBtn && !copyTierBtn.disabled) {
      const tKey = copyTierBtn.getAttribute("data-copy-tier");
      const tb = state.tierBundles?.find((b) => b.tier === tKey);
      if (tb?.team?.length) {
        const text = formatTierTeamText({
          title: tb.title || state.tierStageTitle || "",
          modeKey: state.tierModeKey || state.resultMode || state.mode,
          tierBundle: tb,
          gameData: state.gameData,
        });
        copyWithFeedback(copyTierBtn, text);
      }
      return;
    }

    const copyProgAllBtn = ev.target.closest("[data-copy-prog-all]");
    if (copyProgAllBtn && !copyProgAllBtn.disabled) {
      if (state.progPlan?.stages?.length) {
        copyWithFeedback(
          copyProgAllBtn,
          formatProgressionFullText({ plan: state.progPlan, gameData: state.gameData })
        );
      }
      return;
    }

    const copyProgStageBtn = ev.target.closest("[data-copy-prog-stage]");
    if (copyProgStageBtn && !copyProgStageBtn.disabled) {
      const stIdx = Number(copyProgStageBtn.getAttribute("data-copy-prog-stage"));
      const st = state.progPlan?.stages?.find((s) => s.stageIndex === stIdx);
      if (st?.slots?.length) {
        copyWithFeedback(
          copyProgStageBtn,
          formatProgressionStageText({ stage: st, gameData: state.gameData })
        );
      }
      return;
    }

    const tierBtn = ev.target.closest("[data-select-tier]");
    if (tierBtn && !tierBtn.disabled && !state.busy) {
      const tKey = tierBtn.getAttribute("data-select-tier");
      const targetTb = state.tierBundles?.find((b) => b.tier === tKey);
      if (tKey && targetTb?.team?.length && tKey !== state.activeTierKey) {
        state.activeTierKey = tKey;
        state.replayViewKind = resolvePreferredReplayKind(targetTb.sim, "win");

        const detailEl = document.getElementById("tier-detail-container");
        if (detailEl) {
          for (const compactTab of resultRoot.querySelectorAll(".tier-compact-tab[data-select-tier]")) {
            const cTier = compactTab.getAttribute("data-select-tier");
            const active = cTier === tKey;
            compactTab.classList.toggle("is-active", active);
            compactTab.setAttribute("aria-selected", active ? "true" : "false");
          }
          for (const card of resultRoot.querySelectorAll("[data-tier-card]")) {
            const cTier = card.getAttribute("data-tier-card");
            const cBundle = state.tierBundles.find((b) => b.tier === cTier);
            const active = Boolean(cBundle?.team?.length && cTier === tKey);
            card.classList.toggle("is-active", active);
            const btn = card.querySelector("[data-select-tier]");
            if (btn && !btn.disabled) {
              btn.classList.toggle("btn-primary", active);
              btn.classList.toggle("btn-outline", !active);
              btn.textContent = active ? "当前战报" : "查看战报";
              btn.setAttribute(
                "aria-label",
                active ? `当前战报（${cBundle.label}）` : `查看战报（${cBundle?.label || ""}）`
              );
            }
          }
          detailEl.innerHTML = renderActiveTierDetailHtml({
            tierBundle: targetTb,
            replayViewKind: state.replayViewKind,
            gameData: state.gameData,
          });
        } else {
          renderSingleModeOutput();
        }
      }
      return;
    }

    const replayBtn = ev.target.closest("[data-replay-kind]");
    if (replayBtn && !replayBtn.disabled) {
      const nextKind = replayBtn.getAttribute("data-replay-kind") || "win";
      const isCustom = isStageBoxViewActive();
      const sim = isCustom ? state.customBundle?.sim : getActiveTierBundle()?.sim;
      const curKind = resolvePreferredReplayKind(
        sim,
        isCustom ? state.customReplayKind : state.replayViewKind
      );
      if (nextKind === curKind) return;
      if (isCustom) state.customReplayKind = nextKind;
      else state.replayViewKind = nextKind;
      const replayBox = document.getElementById("tier-replay-box");
      if (replayBox && sim) {
        replayBox.innerHTML = renderTierReplayBoxHtml(sim, nextKind, state.gameData);
      } else if (isCustom) {
        customCtrl.renderCustomOutput();
      } else {
        renderSingleModeOutput();
      }
      return;
    }

    const progChBtn = ev.target.closest("[data-prog-chapter]");
    if (progChBtn) {
      const chKey = progChBtn.getAttribute("data-prog-chapter");
      if (state.selectedProgChapterKey === chKey) {
        state.selectedProgChapterKey = null;
        state.progReplayKind = "win";
      } else {
        state.selectedProgChapterKey = chKey;
        let targetCh = null;
        for (const st of state.progPlan?.stages || []) {
          targetCh = (st.chapters || []).find((c) => c.key === chKey);
          if (targetCh) break;
        }
        state.progReplayKind = resolvePreferredReplayKind(targetCh?.sim, "win");
      }
      updateProgressionReplayInPlace();
      return;
    }

    const progReplayKindBtn = ev.target.closest("[data-prog-replay-kind]");
    if (progReplayKindBtn && !progReplayKindBtn.disabled) {
      const nextKind = progReplayKindBtn.getAttribute("data-prog-replay-kind") || "win";
      let activeCh = null;
      for (const st of state.progPlan?.stages || []) {
        activeCh = (st.chapters || []).find((c) => c.key === state.selectedProgChapterKey);
        if (activeCh) break;
      }
      const curKind = resolvePreferredReplayKind(activeCh?.sim, state.progReplayKind);
      if (nextKind === curKind) return;
      state.progReplayKind = nextKind;
      updateProgressionReplayInPlace();
      return;
    }

    if (ev.target.closest("[data-prog-close-replay]")) {
      state.selectedProgChapterKey = null;
      updateProgressionReplayInPlace();
    }
  });

  window.addEventListener("pagehide", () => flushSaveCustomSimState(state.customState));
  window.addEventListener("beforeunload", () => flushSaveCustomSimState(state.customState));

  window.addEventListener("hashchange", () => {
    const currentHash = location.hash;
    if (!currentHash || currentHash === state.lastSyncedHash) return;
    if (!decodeShareState(currentHash)) return;
    if (!state.gameData || !state.reachIndex || !state.workerPool) return;

    if (state.busy) {
      state.calcSeq++;
      state.progRunning = false;
      state.tierRunning = false;
      state.autoTeamRunning = false;
      setBusy(false);
    }
    if (!applyDecodedHash(currentHash)) return;
    customCtrl.closeBoxPicker();
    renderTabs();
    renderDynamicControls();
    renderResultArea();
    if (state.pendingOpenBoxModal) {
      state.pendingOpenBoxModal = false;
      customCtrl.openBoxModal();
    } else if (state.customState?.autoRunOnLoad === true && !isCustomUndergroundPlannerBlocked() && !(isStageBoxViewActive() && state.mode === "tower" && !(state.customState?.importedBox?.length > 0))) {
      handleRunCalculation();
    }
  });
}

function startEngineWarmup() {
  if (state.engineReady && state.workerPool) {
    return Promise.resolve();
  }
  if (!state.engineWarmupPromise) {
    const p = (async () => {
      const wasmModule = await compileWasmResponse("./wasm/pokecatch_engine.wasm?v=017d4c3c17", {
        fetchInit: { priority: "low" },
      }).catch(() => null);
      if (wasmModule && state.workerPool) {
        state.workerPool.setWasmModule(wasmModule);
      }
      await state.workerPool.warmup();
      state.engineReady = true;
    })().catch((err) => {
      if (state.engineWarmupPromise === p) {
        state.engineWarmupPromise = null;
      }
      throw err;
    });
    state.engineWarmupPromise = p;
  }
  return state.engineWarmupPromise;
}

async function ensureEngineReady() {
  if (state.engineReady && state.workerPool) return;
  await startEngineWarmup();
}

function registerWebAppPeer(gdRaw, options = {}) {
  const isDaemon = Boolean(options.isDaemon);
  const onStatsUpdate = typeof options.onStatsUpdate === "function" ? options.onStatsUpdate : null;
  let completedCalls = 0;
  let completedSubTasks = 0;

  const notifyStats = () => {
    if (onStatsUpdate) {
      try {
        onStatsUpdate({ completedCalls, completedSubTasks });
      } catch {
        // 忽略状态卡片刷新异常
      }
    }
  };

  globalThis[Symbol.for("pokecatch.webappPeer")] = {
    schema: 2,
    getMeta() {
      return {
        game_build: String(gdRaw?.meta?.build || ""),
        game_version: String(gdRaw?.meta?.version || gdRaw?.meta?.game_version || ""),
        shell: String(gdRaw?.meta?.shell || ""),
        daemon: isDaemon,
        max_workers: Number(state.workerPool?.maxWorkers) || 1,
      };
    },
    async call(payload) {
      await ensureEngineReady();
      if (!state.workerPool) {
        throw new Error("计算连接池尚未就绪");
      }
      const res = await state.workerPool.call(payload);
      completedCalls += 1;
      completedSubTasks += 1;
      notifyStats();
      return res;
    },
    async callBatch(payloads) {
      await ensureEngineReady();
      if (!state.workerPool) {
        throw new Error("计算连接池尚未就绪");
      }
      const list = Array.isArray(payloads) ? payloads : [];
      const res = await state.workerPool.callBatch(list);
      completedCalls += 1;
      completedSubTasks += list.length;
      notifyStats();
      return res;
    },
  };
  if (typeof window !== "undefined" && typeof CustomEvent === "function") {
    window.dispatchEvent(new CustomEvent("pokecatch:webapp-peer-ready"));
  }
}

async function initWorkerDaemonMode() {
  document.title = "Poke'Catch 远程计算节点";
  const workerTarget = resolveDaemonWorkerCount();
  const fullAppHref = (() => {
    try {
      const u = new URL(location.href);
      u.searchParams.delete("worker");
      return u.pathname + u.search + u.hash;
    } catch {
      return "./index.html";
    }
  })();

  document.body.innerHTML = `
    <main style="min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;font-family:'Microsoft YaHei',system-ui,-apple-system,sans-serif;">
      <section style="width:min(520px,100%);padding:24px 26px;border-radius:14px;border:1px solid var(--border,rgba(148,163,184,.25));background:var(--panel,#161b26);color:var(--text,#e2e8f0);box-shadow:0 12px 36px rgba(0,0,0,.32);">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:14px;">
          <h1 style="margin:0;font-size:17px;font-weight:700;">Poke'Catch 远程计算节点</h1>
          <span id="daemon-status-pill" style="display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:700;background:rgba(245,158,11,.15);color:#fbbf24;border:1px solid rgba(245,158,11,.35);">正在预热线程…</span>
        </div>
        <p style="margin:0 0 16px;font-size:13px;line-height:1.65;color:var(--muted,#94a3b8);">
          保持此后台标签页开启，游戏页辅助脚本将自动通过跨标签通道使用多核并行计算（闲置时 0% CPU 占用，完全不占用游戏页主线程）。
        </p>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin-bottom:18px;font-size:12.5px;">
          <div style="padding:10px 12px;border-radius:9px;background:rgba(15,23,42,.38);border:1px solid rgba(148,163,184,.14);">
            <div style="color:var(--muted,#94a3b8);margin-bottom:4px;">数据基线版本</div>
            <div id="daemon-ver" style="font-weight:700;">加载中…</div>
          </div>
          <div style="padding:10px 12px;border-radius:9px;background:rgba(15,23,42,.38);border:1px solid rgba(148,163,184,.14);">
            <div style="color:var(--muted,#94a3b8);margin-bottom:4px;">并行工作线程</div>
            <div id="daemon-workers" style="font-weight:700;">${workerTarget} 线程</div>
          </div>
          <div style="padding:10px 12px;border-radius:9px;background:rgba(15,23,42,.38);border:1px solid rgba(148,163,184,.14);">
            <div style="color:var(--muted,#94a3b8);margin-bottom:4px;">已响应计算</div>
            <div id="daemon-tasks" style="font-weight:700;">0 次</div>
          </div>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;font-size:12px;color:var(--muted,#94a3b8);">
          <span id="daemon-last">等待游戏页发起配队或评估请求</span>
          <a href="${esc(fullAppHref)}" style="color:#60a5fa;text-decoration:none;font-weight:600;">切换到完整配队工具 →</a>
        </div>
      </section>
    </main>
  `;

  const statusPill = document.getElementById("daemon-status-pill");
  const verEl = document.getElementById("daemon-ver");
  const tasksEl = document.getElementById("daemon-tasks");
  const lastEl = document.getElementById("daemon-last");

  try {
    const gdRes = await fetchVersionedAsset("./data/game_data_web.json?v=017d4c3c17");
    if (!gdRes.ok) {
      throw new Error("加载静态游戏数据失败");
    }
    const gameDataBytes = new Uint8Array(await gdRes.arrayBuffer());
    const gdRaw = JSON.parse(new TextDecoder().decode(gameDataBytes));
    const verText = gdRaw.meta?.version || gdRaw.meta?.game_version || "未知";
    const buildText = gdRaw.meta?.build ? ` (${String(gdRaw.meta.build).slice(0, 10)})` : "";
    if (verEl) verEl.textContent = `v${verText}${buildText}`;

    state.workerPool = new EngineWorkerPool(workerTarget, { gameDataBytes });
    state.engineWarmupPromise = (async () => {
      const wasmModule = await compileWasmResponse("./wasm/pokecatch_engine.wasm?v=017d4c3c17").catch(() => null);
      if (wasmModule && state.workerPool) {
        state.workerPool.setWasmModule(wasmModule);
      }
      await state.workerPool.warmupAll(workerTarget);
      state.engineReady = true;
    })();

    registerWebAppPeer(gdRaw, {
      isDaemon: true,
      onStatsUpdate({ completedCalls, completedSubTasks }) {
        if (tasksEl) {
          tasksEl.textContent =
            completedSubTasks > completedCalls
              ? `${completedCalls} 次（并发 ${completedSubTasks} 项）`
              : `${completedCalls} 次`;
        }
        if (lastEl) {
          const now = new Date();
          const hh = String(now.getHours()).padStart(2, "0");
          const mm = String(now.getMinutes()).padStart(2, "0");
          const ss = String(now.getSeconds()).padStart(2, "0");
          lastEl.textContent = `最近响应：${hh}:${mm}:${ss}`;
        }
      },
    });

    await state.engineWarmupPromise;
    document.title = "Poke'Catch 远程计算节点（已就绪）";
    if (statusPill) {
      statusPill.textContent = `已就绪 · ${workerTarget} 核待命`;
      statusPill.style.background = "rgba(16,185,129,.16)";
      statusPill.style.color = "#34d399";
      statusPill.style.borderColor = "rgba(16,185,129,.4)";
    }
    if (typeof window !== "undefined" && typeof CustomEvent === "function") {
      window.dispatchEvent(new CustomEvent("pokecatch:webapp-peer-ready"));
    }
  } catch (err) {
    console.error("远程计算节点初始化失败：", err);
    if (statusPill) {
      statusPill.textContent = "初始化失败";
      statusPill.style.background = "rgba(239,68,68,.16)";
      statusPill.style.color = "#fca5a5";
      statusPill.style.borderColor = "rgba(239,68,68,.4)";
    }
    if (lastEl) {
      lastEl.textContent = `错误：${err?.message || String(err)}`;
    }
  }
}

async function initApp() {
  if (typeof location !== "undefined" && new URLSearchParams(location.search || "").get("worker") === "1") {
    await initWorkerDaemonMode();
    return;
  }
  let dataLoaded = false;
  try {
    installThemeTransitionGuard();
    initSiteAnnouncement(document);
    installSelectTitleSync(document);
    installWheelScrollPassthrough(document);
    const hasInitialShareHash = Boolean(decodeShareState(location.hash));
    const pbkBoxPayload = parsePbkBoxHash(location.hash);
    setBusy(true, "正在加载数据...");
    installSpriteFallbackHandler(document);
    loadOptionalCustomNav();
    const typeChartCtl = initTypeChartPopover();

    const [gdRes, riRes] = await Promise.all([
      fetchVersionedAsset("./data/game_data_web.json?v=017d4c3c17"),
      fetchVersionedAsset("./data/reachability_battles.json?v=017d4c3c17"),
    ]);
    if (!gdRes.ok || !riRes.ok) {
      throw new Error("加载静态游戏数据失败");
    }
    const [gdBuf, riRaw] = await Promise.all([
      gdRes.arrayBuffer(),
      riRes.json(),
    ]);
    const gameDataBytes = new Uint8Array(gdBuf);
    const gdRaw = JSON.parse(new TextDecoder().decode(gameDataBytes));
    hydrateReachabilityIndex(riRaw);
    state.gameData = indexGameData(gdRaw);
    state.reachIndex = riRaw;
    state.liveCandyDay = readCachedCandyDayFile();
    state.modeConfig = sanitizeModeConfig(
      {
        ...getBaseDefaultModeConfig(),
        ...(state.liveCandyDay?.candyType ? { candyType: state.liveCandyDay.candyType } : {}),
        blocBossId: state.liveCandyDay?.blocBossId || currentBlocBossId(),
        ...(state.liveCandyDay?.blocTaste ? { blocTaste: state.liveCandyDay.blocTaste } : {}),
        progSearchDepth: loadSavedProgSearchDepth(),
      },
      state.gameData,
      state.reachIndex
    );
    dataLoaded = true;

    applyVersionBadge(document.getElementById("version-badge"), gdRaw.meta);
    typeChartCtl.update({
      typeChart: gdRaw.type_chart,
      typesMeta: gdRaw.types,
      version: gdRaw.meta?.version || gdRaw.meta?.game_version || "",
    });

    state.workerPool = new EngineWorkerPool(undefined, { gameDataBytes });
    registerWebAppPeer(gdRaw, { isDaemon: false });
    state.customState = loadCustomSimState(state.gameData);
    const hasInitialBox = (state.customState?.importedBox?.length || 0) > 0;
    state.preferredStageView = hasInitialBox ? "box" : "public";
    state.stageView = state.preferredStageView;
    if (state.customState?.ugPlanner?.subView === "planner") {
      state.modeConfig = sanitizeModeConfig(
        { ...state.modeConfig, ugSubMode: "planner" },
        state.gameData,
        state.reachIndex
      );
    }
    applyDecodedHash();
    renderTabs();
    renderDynamicControls();
    renderResultArea();
    bindEvents();
    installStickyHeaderObserver();
    syncMobileChrome();

    // JSON 就绪即开放交互，WASM 在后台低优先级流式预热
    setBusy(false, defaultRunButtonText(state.topTab));
    setStatus("数据加载就绪");
    if (pbkBoxPayload) {
      // 来自油猴脚本「一键同步」：先清掉 hash（避免刷新重复导入、地址栏不留长串），再解压导入 BOX
      try {
        history.replaceState(null, "", location.pathname + location.search);
      } catch {}
      try {
        const md = await decodePbkBoxPayload(pbkBoxPayload);
        customCtrl.importBoxMarkdownText(md, document);
        // 导入后切到「玩法配队与模拟」的 BOX 视图，直接看到刚同步的 BOX
        if (state.topTab !== "stage") switchTopTab("stage");
      } catch (err) {
        setStatus("从 PokeBoom 油猴脚本同步 BOX 失败：" + (err?.message || String(err)));
      }
    }
    if (state.pendingOpenBoxModal) {
      state.pendingOpenBoxModal = false;
      customCtrl.openBoxModal();
    }
    startEngineWarmup().catch((err) => {
      if (!err?.cancelled) {
        console.error("后台计算引擎预热异常：", err);
      }
    });
    if (!state.liveCandyDay) {
      fetchTodayCandyDayFile(state.gameData).then((liveDay) => {
        if (!liveDay) return;
        state.liveCandyDay = liveDay;
        if (state.modeConfig) {
          const patch = {};
          if (!state.userTouchedCandyType && liveDay.candyType) patch.candyType = liveDay.candyType;
          if (!state.userTouchedBlocBoss && liveDay.blocBossId) patch.blocBossId = liveDay.blocBossId;
          if (!state.userTouchedBlocTaste && liveDay.blocTaste) patch.blocTaste = liveDay.blocTaste;
          if (Object.keys(patch).length > 0) {
            state.modeConfig = sanitizeModeConfig(
              { ...state.modeConfig, ...patch },
              state.gameData,
              state.reachIndex
            );
            const affectsActiveMode =
              (state.mode === "candy" && patch.candyType) ||
              ((state.mode === "realtime_boss" || state.mode === "realtime") &&
                (patch.blocBossId || patch.blocTaste));
            if (affectsActiveMode && !state.busy) {
              renderDynamicControls();
              if (isStageBoxViewActive()) {
                customCtrl.markCustomResultStale();
                customCtrl.renderCustomOutput();
              } else if (isStagePublicViewActive()) {
                if (state.tierBundles && state.tierModeKey === state.mode) {
                  state.tierResultStale = true;
                }
                renderResultArea();
              }
            }
          }
        }
      });
    }
    // 2027-01-01：进入页面自动计算改成开关（默认关=手动；左侧 BOX 设置里「进入页面自动计算」勾上才自动跑）
    if (
      state.customState?.autoRunOnLoad === true &&
      (hasInitialShareHash || Boolean(decodeShareState(location.hash))) &&
      !customCtrl.isGlobalBoxModalOpen() &&
      !isCustomUndergroundPlannerBlocked() &&
      !(isStageBoxViewActive() && state.mode === "tower" && !(state.customState?.importedBox?.length > 0))
    ) {
      await handleRunCalculation();
    }
  } catch (err) {
    console.error(err);
    const runBtn = document.getElementById("run-btn");
    if (!dataLoaded) {
      document.getElementById("version-badge").textContent = "数据加载失败";
      if (runBtn) runBtn.textContent = "数据加载失败";
    } else if (runBtn) {
      runBtn.textContent = "引擎初始化失败";
    }
    setStatus(`初始化失败：${err?.message || String(err)}`);
  }
}

initApp();
