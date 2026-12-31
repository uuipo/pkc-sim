/**
 * 自定义阵容模拟（Tab 2）交互控制器：
 * 负责面板局部刷新、阵容导入、PC BOX 筛选与增删、自动配队与变化技禁用优化事件绑定。
 */

import {
  MAX_MOVE_RULES,
  MAX_STAT_RULES,
  autoBuildTeamFromBox,
  autoOptimizeCustomBans,
  buildTowerClimbRoster,
  closeOpenMoveAutocompletes,
  compareBanOptimizationGain,
  createCustomMonEntry,
  createDefaultBoxFilter,
  createEmptyMoveRule,
  createEmptyStatRule,
  getActiveMoveIndex,
  getDefaultCustomRoster,
  hasEffectiveDamagingMove,
  installMoveFilterAutocomplete,
  isDefaultPlaceholderRoster,
  normalizeCustomTaste,
  normalizeShinyBonusByRegion,
  normalizeUgPlannerState,
  parseUserscriptBoxMarkdown,
  pruneInvalidBansForLevel,
  renderCustomBoxGridHtml,
  renderCustomBoxListHtml,
  renderCustomBoxManagerHtml,
  renderCustomBoxPickerBodyHtml,
  renderCustomMegaStonesPanelHtml,
  renderCustomRosterCardHtml,
  renderCustomSimResultHtml,
  renderCustomWorkspaceHtml,
  renderStageWorkspaceHeaderHtml,
  resolveCustomModeTeamPlan,
  resolveUnderUsedBoxUids,
  runCustomSimulation,
  saveCustomSimState,
  syncMoveFilterHeaderDom,
  syncRosterWithImportedBox,
  syncStatFilterHeaderDom,
  toEngineMonSpec,
  SHINY_DEX_REGIONS,
  TASTE_STAT_KEYS,
  UG_VALID_START_FLOORS,
  validateCustomRoster,
} from "./custom_sim.js?v=20270101d";
import { countBoxAdvancedFilters, renderPickerLineupStripHtml } from "./custom_renderer.js?v=20270101d";
import { modeSupportsPublicTiers, resolveCustomResultModeKey, sanitizeModeConfig } from "./modes.js?v=20270101d";
import { resolvePreferredReplayKind } from "./tier_renderer.js?v=20270101d";
import { formatTierTeamText } from "./text_export.js?v=20270101d";
import { planUndergroundBaysWasm } from "./underground_planner.js?v=20270101d";
import { clampInt, formatDexBadgeCode } from "./utils.js?v=20270101d";

function updateCustomMonTasteFromRow(mon, rowEl, changedField = "") {
  if (!mon || !rowEl) return;
  const up1 = rowEl.querySelector('[data-custom-field="tasteUp1"]')?.value || "";
  const up2 = rowEl.querySelector('[data-custom-field="tasteUp2"]')?.value || "";
  let hated = rowEl.querySelector('[data-custom-field="tasteHated"]')?.value || "";
  if (changedField === "tasteHated" && !hated) {
    mon.taste = null;
    return;
  }
  const upSelKeys = [];
  if (TASTE_STAT_KEYS.includes(up1) && up1 !== hated) upSelKeys.push(up1);
  if (TASTE_STAT_KEYS.includes(up2) && up2 !== up1 && up2 !== hated) upSelKeys.push(up2);
  if (!upSelKeys.length) {
    mon.taste = null;
    return;
  }
  const perUpVal = upSelKeys.length >= 2 ? 9 : 25;
  const upObj = {};
  for (const k of upSelKeys) upObj[k] = perUpVal;
  if (!TASTE_STAT_KEYS.includes(hated)) {
    hated = TASTE_STAT_KEYS.find((k) => !upObj[k]) || "";
  }
  mon.taste = normalizeCustomTaste({ h: hated, up: upObj, n: 0 });
}

export function createCustomController({
  state,
  getCustomModeCtx,
  normalizeStarterFilter,
  isCustomBoxManager = () => false,
  getCustomBattleModeKey = () => state.mode || "story_single",
  switchCustomSubMode = null,
  syncBoxTabBadge = null,
  renderTabs,
  renderDynamicControls,
  renderResultArea,
  syncUrlHash,
  setStatus,
  setBusy,
  defaultRunButtonText,
  handleRunCalculation,
  copyWithFeedback,
  onAfterRefresh = null,
  onSimComplete = null,
  getCustomStageKey = null,
  getCustomStrategyUiMeta = null,
  resetCustomStrategy = null,
  syncStrategyControlState = null,
  ensureEngineReady = async () => {},
}) {
  let autoTeamTimer = null;
  let pickerReplaceSlotIdx = null;
  let pickerFilter = createDefaultBoxFilter();
  let moveFilterTimer = null;
  let statFilterTimer = null;
  let lastBoxModalTriggerEl = null;

  function getGlobalBoxDialog() {
    return typeof document !== "undefined" ? document.getElementById("global-box-dialog") : null;
  }

  function isGlobalBoxModalOpen() {
    return Boolean(getGlobalBoxDialog()?.open);
  }

  function openBoxModal({ expandPaste = false, triggerEl = null } = {}) {
    if (!state.customState || !state.gameData || !state.reachIndex) return;
    const dlg = getGlobalBoxDialog();
    const bodyEl = typeof document !== "undefined" ? document.getElementById("global-box-dialog-body") : null;
    if (!dlg || !bodyEl) return;
    lastBoxModalTriggerEl =
      triggerEl || (typeof document !== "undefined" ? document.activeElement : null);
    clearFilterTimers();
    const modeCtx = getCustomModeCtx();
    const openPaste = Boolean(expandPaste || state.customImportOpen);
    bodyEl.innerHTML = renderCustomBoxManagerHtml({
      customState: state.customState,
      modeCtx,
      gameData: state.gameData,
      importOpen: openPaste,
    });
    const fbEl = bodyEl.querySelector("#custom-import-feedback");
    if (fbEl) fbEl.textContent = state.customImportFeedback || "";
    if (typeof dlg.showModal === "function") {
      if (!dlg.open) dlg.showModal();
    } else {
      dlg.setAttribute("open", "");
    }
    const focusTarget = openPaste
      ? bodyEl.querySelector("#custom-box-paste")
      : bodyEl.querySelector("[data-custom-clipboard-import]");
    focusTarget?.focus?.({ preventScroll: true });
  }

  function closeBoxModal() {
    clearFilterTimers();
    const dlg = getGlobalBoxDialog();
    if (!dlg) return;
    closeOpenMoveAutocompletes(dlg);
    if (typeof dlg.close === "function") {
      if (dlg.open) dlg.close();
    } else {
      dlg.removeAttribute("open");
    }
    if (lastBoxModalTriggerEl && typeof lastBoxModalTriggerEl.focus === "function") {
      try {
        lastBoxModalTriggerEl.focus({ preventScroll: true });
      } catch {
        // 忽略触发器已卸载情况
      }
    }
    lastBoxModalTriggerEl = null;
  }

  function clearAutoTeamTimer() {
    if (autoTeamTimer !== null) {
      clearInterval(autoTeamTimer);
      autoTeamTimer = null;
    }
  }

  function clearFilterTimers({ search = true, move = true, stat = true } = {}) {
    if (search && state.boxSearchTimer) {
      clearTimeout(state.boxSearchTimer);
      state.boxSearchTimer = null;
    }
    if (move && moveFilterTimer) {
      clearTimeout(moveFilterTimer);
      moveFilterTimer = null;
    }
    if (stat && statFilterTimer) {
      clearTimeout(statFilterTimer);
      statFilterTimer = null;
    }
  }

  function getFilterForScope(scope) {
    if (scope === "picker") {
      if (!pickerFilter) pickerFilter = createDefaultBoxFilter();
      return pickerFilter;
    }
    if (!state.customState.boxFilter) state.customState.boxFilter = createDefaultBoxFilter();
    return state.customState.boxFilter;
  }

  function resolveFilterScope(target) {
    const explicit =
      target?.getAttribute?.("data-filter-scope") ||
      target?.getAttribute?.("data-mf-scope") ||
      target?.getAttribute?.("data-sf-scope") ||
      target?.getAttribute?.("data-adv-fold");
    if (explicit === "picker" || explicit === "box") return explicit;
    if (target?.closest?.("#custom-box-picker-dialog")) return "picker";
    return "box";
  }

  function syncAdvBadge(scope, rootEl) {
    const container = rootEl || (scope === "picker" ? getBoxPickerDialog() : document.getElementById("custom-box-grid-container"));
    const badge = container?.querySelector?.(`[data-adv-badge="${scope}"]`);
    if (!badge) return;
    const f = getFilterForScope(scope);
    const showCurLv = scope === "picker" ? (state.customState?.importedBox?.length || 0) > 0 : true;
    const cnt = countBoxAdvancedFilters(f, { showCurLevelToggle: showCurLv });
    badge.hidden = cnt === 0;
    badge.textContent = `已启用 ${cnt} 项`;
  }

  function persistIfBoxScope(scope) {
    if (scope === "box" && state.customState) saveCustomSimState(state.customState);
  }

  function getBoxPickerDialog() {
    return typeof document !== "undefined" ? document.getElementById("custom-box-picker-dialog") : null;
  }

  function closeBoxPicker() {
    clearFilterTimers();
    pickerReplaceSlotIdx = null;
    const dlg = getBoxPickerDialog();
    if (!dlg) return;
    closeOpenMoveAutocompletes(dlg);
    if (typeof dlg.close === "function") {
      if (dlg.open) dlg.close();
    } else {
      dlg.removeAttribute("open");
    }
  }

  function installMoveAutocompleteOn(containerEl) {
    if (!containerEl) return;
    containerEl.addEventListener(
      "toggle",
      (ev) => {
        const det = ev.target;
        if (!det?.matches?.("details[data-adv-fold]")) return;
        const scope = det.getAttribute("data-adv-fold");
        if (scope === "picker" || scope === "box") {
          const f = getFilterForScope(scope);
          f.advOpen = Boolean(det.open);
          persistIfBoxScope(scope);
        }
      },
      true
    );
    installMoveFilterAutocomplete(containerEl, {
      getMoveIndex: () => getActiveMoveIndex(state.gameData),
      getRulesForScope: (scope) => ensureMoveRulesArray(scope),
      onPickMove: (idx, moveName, scope) => {
        clearFilterTimers({ search: false, move: true, stat: false });
        const f = getFilterForScope(scope);
        const rules = ensureMoveRulesArray(scope);
        if (rules[idx]) {
          rules[idx].moveQuery = moveName;
          f.page = 1;
          persistIfBoxScope(scope);
          refreshCustomPanels({ updateBoxList: true, updateRoster: false, updateResult: false });
        }
      },
    });
  }

  function syncBoxPickerStat(modeCtx) {
    const statEl = typeof document !== "undefined" ? document.getElementById("box-picker-stat") : null;
    if (!statEl || !state.customState || !state.gameData) return;
    if (pickerReplaceSlotIdx !== null) {
      statEl.textContent = "单击卡片直接替换该槽位并关闭弹窗";
      return;
    }
    const plan = resolveCustomModeTeamPlan(state.customState, modeCtx, state.gameData);
    statEl.textContent = plan.teamLabel || "";
  }

  function syncBoxPickerHeader(modeCtx = null) {
    if (typeof document === "undefined") return;
    const titleEl = document.getElementById("box-picker-title");
    if (titleEl) {
      titleEl.textContent =
        pickerReplaceSlotIdx !== null ? `更换第 ${pickerReplaceSlotIdx + 1} 位宝可梦` : "选择宝可梦";
    }
    const dlg = getBoxPickerDialog();
    const clearBtn = dlg?.querySelector("[data-custom-clear-selected]");
    if (clearBtn) clearBtn.hidden = pickerReplaceSlotIdx !== null;
    const closeBtn = dlg?.querySelector("[data-custom-close-box-picker]");
    if (closeBtn) {
      if (pickerReplaceSlotIdx !== null) {
        closeBtn.textContent = "关闭";
      } else if (state.customState && state.gameData) {
        const effCtx = modeCtx || getCustomModeCtx();
        const plan = resolveCustomModeTeamPlan(state.customState, effCtx, state.gameData);
        closeBtn.textContent = plan.isClimbBox
          ? `完成（已选 ${plan.selectedMons.length} 只）`
          : `完成（已选 ${plan.selectedMons.length}/${plan.targetCount}）`;
      } else {
        closeBtn.textContent = "完成";
      }
    }
  }

  function syncPickerLineupStrip(modeCtx) {
    if (pickerReplaceSlotIdx !== null) return;
    const stripEl = typeof document !== "undefined" ? document.getElementById("custom-box-picker-lineup-strip") : null;
    if (!stripEl || !state.customState || !state.gameData) return;
    stripEl.outerHTML = renderPickerLineupStripHtml(state.customState, modeCtx, state.gameData);
  }

  function ensureMoveRulesArray(scope = "box") {
    const f = getFilterForScope(scope);
    if (!Array.isArray(f.moveRules) || !f.moveRules.length) {
      f.moveRules = [createEmptyMoveRule()];
    }
    return f.moveRules;
  }

  function ensureStatRulesArray(scope = "box") {
    const f = getFilterForScope(scope);
    if (!Array.isArray(f.statRules) || !f.statRules.length) {
      f.statRules = [createEmptyStatRule()];
    }
    return f.statRules;
  }

  function openBoxPicker(replaceSlotIdx = null, { initialOnlyBox = false } = {}) {
    if (!state.customState || !state.gameData || !state.reachIndex) return;
    const dlg = getBoxPickerDialog();
    const bodyEl = typeof document !== "undefined" ? document.getElementById("custom-box-picker-body") : null;
    if (!dlg || !bodyEl) return;
    pickerReplaceSlotIdx =
      Number.isInteger(replaceSlotIdx) && replaceSlotIdx >= 0 && replaceSlotIdx < (state.customState.roster?.length || 0)
        ? replaceSlotIdx
        : null;
    clearFilterTimers();
    pickerFilter = createDefaultBoxFilter();
    if (initialOnlyBox && (state.customState.importedBox?.length || 0) > 0) {
      pickerFilter.onlyBox = true;
    }
    const modeCtx = getCustomModeCtx();
    bodyEl.innerHTML = renderCustomBoxPickerBodyHtml(state.customState, modeCtx, state.gameData, {
      filter: pickerFilter,
      replaceSlotIdx: pickerReplaceSlotIdx,
    });
    syncBoxPickerHeader(modeCtx);
    syncBoxPickerStat(modeCtx);
    if (typeof dlg.showModal === "function") {
      if (!dlg.open) dlg.showModal();
    } else {
      dlg.setAttribute("open", "");
    }
    const searchInput = dlg.querySelector("#pc-picker-search");
    searchInput?.focus?.({ preventScroll: true });
  }

  function setUgPlannerSubView(rawSubView) {
    if (state.busy || !state.customState) return false;
    const nextSubView = rawSubView === "planner" ? "planner" : "single";
    const norm = normalizeUgPlannerState(state.customState.ugPlanner, state.gameData);
    norm.subView = nextSubView;
    state.customState.ugPlanner = norm;
    saveCustomSimState(state.customState);
    state.modeConfig = sanitizeModeConfig(
      { ...state.modeConfig, ugSubMode: nextSubView },
      state.gameData,
      state.reachIndex
    );
    resetCustomStrategy?.();
    renderDynamicControls();
    renderCustomOutput();
    syncUrlHash();
    return true;
  }

  function triggerUndergroundPlan() {
    if (state.busy || !state.customState || !state.workerPool) return false;
    if (!(state.customState.importedBox?.length > 0)) {
      setStatus("请先在「BOX 管理」导入个人 BOX，再执行地下通道多槽统筹规划");
      return true;
    }
    const normPlanner = normalizeUgPlannerState(state.customState.ugPlanner, state.gameData);
    if (!normPlanner.bays.some((b) => !b.ignored)) {
      setStatus("当前 4 个槽位均已勾选「忽略」，请至少启用 1 个槽位后再执行统筹规划");
      return true;
    }
    clearAutoTeamTimer();
    const modeCtx = getCustomModeCtx();
    const searchMode = state.customState.autoTeamSearchMode === "deep" ? "deep" : "standard";
    const depthLabel = searchMode === "deep" ? "深度搜索" : "标准搜索";
    const stratLabel = normPlanner.strategy === "max_depth" ? "极限冲层" : "总收益优先";
    const reqSeq = ++state.calcSeq;
    const snapCfg = structuredClone(state.modeConfig);
    const t0 = performance.now();
    let latestProgress = `正在执行地下通道多槽统筹规划（${stratLabel} · ${depthLabel}）...`;
    state.autoTeamRunning = true;
    setBusy(true, "正在多槽统筹规划...");
    setStatus(latestProgress);
    if (typeof setInterval === "function") {
      autoTeamTimer = setInterval(() => {
        if (reqSeq !== state.calcSeq || !state.autoTeamRunning) {
          clearAutoTeamTimer();
          return;
        }
        if (!state.engineReady) return;
        const elapsedSec = Math.floor((performance.now() - t0) / 1000);
        if (elapsedSec >= 1) {
          setStatus(`${latestProgress}（已用 ${elapsedSec}s）`);
        }
      }, 500);
    }
    const readyPromise = state.engineReady
      ? Promise.resolve()
      : (() => {
          setStatus("正在准备计算引擎...");
          return ensureEngineReady();
        })();
    readyPromise
      .then(() => {
        if (reqSeq !== state.calcSeq) return null;
        return planUndergroundBaysWasm({
          customState: state.customState,
          modeCtx,
          cfgSnapshot: snapCfg,
          gameData: state.gameData,
          workerPool: state.workerPool,
          onProgress: (msg) => {
            if (reqSeq !== state.calcSeq) return;
            latestProgress = msg;
            const elapsedSec = Math.floor((performance.now() - t0) / 1000);
            setStatus(elapsedSec >= 1 ? `${msg}（已用 ${elapsedSec}s）` : msg);
          },
        });
      })
      .then((ugPlan) => {
        if (!ugPlan || reqSeq !== state.calcSeq) return;
        clearAutoTeamTimer();
        state.autoTeamRunning = false;
        state.customBundle = {
          tier: "custom",
          label: "多槽统筹规划",
          title: modeCtx.title,
          modeKey: "underground:planner",
          isUgPlan: true,
          ugPlan,
          team: [],
          sim: null,
        };
        state.customModeKey = resolveCustomResultModeKey(modeCtx);
        state.customResultStale = false;
        refreshCustomPanels({ updateBoxList: false, updateRoster: true, updateResult: true });
        syncStrategyControlState?.();
        onSimComplete?.();
        const sec = ((performance.now() - t0) / 1000).toFixed(2);
        setStatus(
          `已完成地下通道多槽统筹（${stratLabel} · ${depthLabel} · 派发 ${ugPlan.plannedCount}/${ugPlan.activeBayCount} 槽 · 预计合计 ${ugPlan.aggLoot.shards.toFixed(1)} 碎片，耗时 ${sec}s）`
        );
      })
      .catch((err) => {
        if (reqSeq !== state.calcSeq) return;
        clearAutoTeamTimer();
        state.autoTeamRunning = false;
        if (err?.cancelled) {
          setStatus("已取消多槽统筹规划");
          return;
        }
        console.error(err);
        setStatus(`多槽统筹失败：${err?.message || String(err)}`);
      })
      .finally(() => {
        if (reqSeq === state.calcSeq) {
          clearAutoTeamTimer();
          state.autoTeamRunning = false;
          setBusy(false, defaultRunButtonText(state.topTab));
        }
      });
    return true;
  }

  function triggerAutoBuildTeam() {
    if (state.busy || !state.customState || !state.workerPool) return false;
    const preCtx = getCustomModeCtx();
    if (preCtx?.mode === "underground" && preCtx?.ugSubMode === "planner") {
      return triggerUndergroundPlan();
    }
    if (!(state.customState.importedBox?.length > 0)) {
      setStatus("请先在「BOX 管理」导入 BOX");
      return true;
    }
    clearAutoTeamTimer();
    const modeCtx = getCustomModeCtx();
    const searchMode = state.customState.autoTeamSearchMode === "deep" ? "deep" : "standard";
    const depthLabel = searchMode === "deep" ? "深度搜索" : "标准搜索";
    const stratLabel = modeCtx.speedFarm ? " · 速杀" : "";
    const reqSeq = ++state.calcSeq;
    const snapCfg = structuredClone(state.modeConfig);
    const t0 = performance.now();
    let latestProgress = `正在从 BOX 为「${modeCtx.title}」搜索最优出战阵容（${depthLabel}${stratLabel}）...`;
    state.autoTeamRunning = true;
    setBusy(true, "正在基于 BOX 自动配队...");
    setStatus(latestProgress);
    if (typeof setInterval === "function") {
      autoTeamTimer = setInterval(() => {
        if (reqSeq !== state.calcSeq || !state.autoTeamRunning) {
          clearAutoTeamTimer();
          return;
        }
        if (!state.engineReady) return;
        const elapsedSec = Math.floor((performance.now() - t0) / 1000);
        if (elapsedSec >= 1) {
          setStatus(`${latestProgress}（已用 ${elapsedSec}s）`);
        }
      }, 500);
    }
    const readyPromise = state.engineReady
      ? Promise.resolve()
      : (() => {
          setStatus("正在准备计算引擎...");
          return ensureEngineReady();
        })();
    readyPromise
      .then(() => {
        if (reqSeq !== state.calcSeq) return null;
        return autoBuildTeamFromBox({
          customState: state.customState,
          modeCtx,
          cfgSnapshot: snapCfg,
          gameData: state.gameData,
          workerPool: state.workerPool,
          onProgress: (msg) => {
            if (reqSeq !== state.calcSeq) return;
            latestProgress = msg;
            const elapsedSec = Math.floor((performance.now() - t0) / 1000);
            setStatus(elapsedSec >= 1 ? `${msg}（已用 ${elapsedSec}s）` : msg);
          },
        });
      })
      .then((res) => {
        if (!res || reqSeq !== state.calcSeq) return;
        clearAutoTeamTimer();
        state.autoTeamRunning = false;
        if (res.isTowerFullBox) {
          state.customState.towerBans = res.towerBans || {};
        } else {
          state.customState.roster = res.roster;
        }
        state.rosterManuallyEdited = false;
        state.customState.ignoreLegality = false;
        saveCustomSimState(state.customState);
        if (!modeCtx.supportsSpeedFarm && state.customStrategy === "speed") {
          state.customStrategy = "stable";
        }
        state.customBundle = res.bundle;
        state.customModeKey = resolveCustomResultModeKey(modeCtx);
        state.customResultStale = false;
        state.customReplayKind = resolvePreferredReplayKind(res.bundle?.sim, "win");
        refreshCustomPanels({ updateBoxList: !res.isTowerFullBox, updateRoster: true, updateResult: true });
        syncStrategyControlState?.();
        onSimComplete?.();
        const sec = ((performance.now() - t0) / 1000).toFixed(2);
        const modeTag = res.searchMode === "deep" ? "深度搜索" : "标准搜索";
        const resStratTag = res.strategy === "speed" ? " · 速杀" : "";
        const countNum = res.isTowerFullBox ? (res.bundle?.sim?.roster_count || res.roster.length) : res.roster.length;
        setStatus(
          res.isTowerFullBox
            ? `已完成全盒对战塔变化技优化与模拟（${modeTag} · 共 ${countNum} 只入塔${res.lv100 ? " · 按 100 级模拟" : ""}，耗时 ${sec}s）`
            : `已基于 BOX 自动配队（${modeTag}${resStratTag} · 选出 ${countNum} 只${res.lv100 ? " · 按 100 级模拟" : ""}，耗时 ${sec}s）`
        );
      })
      .catch((err) => {
        if (reqSeq !== state.calcSeq) return;
        clearAutoTeamTimer();
        state.autoTeamRunning = false;
        if (err?.cancelled) {
          setStatus("已取消自动配队");
          return;
        }
        console.error(err);
        setStatus(`自动配队失败：${err?.message || String(err)}`);
      })
      .finally(() => {
        if (reqSeq === state.calcSeq) {
          clearAutoTeamTimer();
          state.autoTeamRunning = false;
          setBusy(false, defaultRunButtonText(state.topTab));
        }
      });
    return true;
  }

  function applyShinyRegionChange(shinyRegion, rawPct) {
    if (!shinyRegion || !state.customState) return false;
    const bonusPct = clampInt(rawPct, 0, 20, 0);
    const byReg = normalizeShinyBonusByRegion(
      state.customState.allyShinyBonusByRegion,
      state.customState.allyShinyBonus ?? 0.2
    );
    byReg[shinyRegion] = bonusPct / 100;
    state.customState.allyShinyBonusByRegion = byReg;
    const vals = SHINY_DEX_REGIONS.map((r) => byReg[r.key]);
    if (vals.every((v) => v === vals[0])) {
      state.customState.allyShinyBonus = vals[0];
    }
    saveCustomSimState(state.customState);
    resetCustomStrategy?.();
    syncStrategyControlState?.();
    markCustomResultStale();
    return true;
  }

  function applyShinyPreset(rawPct, containerRoot) {
    if (state.busy || !state.customState) return false;
    const pct = clampInt(rawPct, 0, 20, 0);
    const val = pct / 100;
    state.customState.allyShinyBonus = val;
    state.customState.allyShinyBonusByRegion = normalizeShinyBonusByRegion(null, val);
    const scope = containerRoot || (typeof document !== "undefined" ? document : null);
    if (scope) {
      for (const reg of SHINY_DEX_REGIONS) {
        const sel = scope.querySelector(`[data-custom-shiny-region="${reg.key}"]`);
        if (sel) sel.value = String(pct);
      }
    }
    saveCustomSimState(state.customState);
    resetCustomStrategy?.();
    syncStrategyControlState?.();
    markCustomResultStale();
    return true;
  }

  function markCustomResultStale() {
    const resModeKey =
      state.gameData && state.reachIndex
        ? resolveCustomResultModeKey(getCustomModeCtx())
        : getCustomBattleModeKey();
    if (state.customBundle && state.customModeKey === resModeKey) {
      state.customResultStale = true;
    } else {
      state.customBundle = null;
      state.customModeKey = null;
      state.customResultStale = false;
    }
  }

  function refreshGlobalBoxDialogContent(modeCtx, { rebuildBox = false, updateBoxList = false } = {}) {
    const dlg = getGlobalBoxDialog();
    if (!dlg?.open) return;
    const boxEl = dlg.querySelector("#custom-box-grid-container");
    if (!boxEl) return;
    if (rebuildBox) {
      boxEl.innerHTML = renderCustomBoxGridHtml(state.customState, modeCtx, state.gameData, { showEmpty: true });
      const megaEl = dlg.querySelector("#custom-mega-stones-container");
      if (megaEl) {
        megaEl.innerHTML = renderCustomMegaStonesPanelHtml(state.customState, state.gameData);
      }
    } else if (updateBoxList) {
      const listEl = dlg.querySelector("#custom-box-list-container");
      if (listEl) {
        listEl.innerHTML = renderCustomBoxListHtml(state.customState, modeCtx, state.gameData, {
          forceBoxOnly: true,
          scope: "box",
          filter: state.customState.boxFilter,
        });
        syncStatFilterHeaderDom(boxEl, state.customState.boxFilter?.statRules, { scope: "box" });
        syncMoveFilterHeaderDom(boxEl, state.customState.boxFilter?.moveRules, {
          scope: "box",
          showCurLevelToggle: true,
          curLevelOnly: Boolean(state.customState.boxFilter?.curLevelOnly),
        });
        syncAdvBadge("box", boxEl);
      } else {
        boxEl.innerHTML = renderCustomBoxGridHtml(state.customState, modeCtx, state.gameData, { showEmpty: true });
      }
    }
  }

  function refreshCustomPanels({
    rebuildBox = false,
    updateBoxList = false,
    updateRoster = true,
    updateResult = false,
  } = {}) {
    if (!state.customState || !state.gameData || !state.reachIndex) return;
    syncBoxTabBadge?.();
    const autoBtn = typeof document !== "undefined" ? document.getElementById("custom-auto-team-btn") : null;
    if (autoBtn) {
      autoBtn.disabled = state.busy || !(state.customState.importedBox?.length > 0);
    }

    const modeCtx = getCustomModeCtx();
    if (isGlobalBoxModalOpen()) {
      refreshGlobalBoxDialogContent(modeCtx, { rebuildBox, updateBoxList });
    }
    if (state.topTab !== "stage" || state.stageView === "public") {
      onAfterRefresh?.(modeCtx);
      return;
    }

    const rosterEl = document.getElementById("custom-roster-container");
    const resEl = document.getElementById("custom-sim-result-container");
    if (!rosterEl || !resEl) {
      renderCustomOutput();
      return;
    }

    const pickerDlg = getBoxPickerDialog();
    if (pickerDlg?.open) {
      if (rebuildBox) {
        const pickerBody = document.getElementById("custom-box-picker-body");
        if (pickerBody) {
          pickerBody.innerHTML = renderCustomBoxPickerBodyHtml(state.customState, modeCtx, state.gameData, {
            filter: pickerFilter,
            replaceSlotIdx: pickerReplaceSlotIdx,
          });
        }
      } else if (updateBoxList) {
        const pickerListEl = document.getElementById("custom-box-picker-list-container");
        if (pickerListEl) {
          pickerListEl.innerHTML = renderCustomBoxListHtml(state.customState, modeCtx, state.gameData, {
            mode: "picker",
            scope: "picker",
            filter: pickerFilter,
          });
        }
        syncStatFilterHeaderDom(pickerDlg, pickerFilter?.statRules, { scope: "picker" });
        syncMoveFilterHeaderDom(pickerDlg, pickerFilter?.moveRules, {
          scope: "picker",
          showCurLevelToggle: (state.customState.importedBox?.length || 0) > 0,
          curLevelOnly: Boolean(pickerFilter?.curLevelOnly),
        });
        syncAdvBadge("picker", pickerDlg);
      }
      if (updateRoster) syncPickerLineupStrip(modeCtx);
      syncBoxPickerHeader(modeCtx);
      syncBoxPickerStat(modeCtx);
    }

    if (updateRoster) {
      const validation = validateCustomRoster(state.customState, modeCtx, state.gameData);
      rosterEl.innerHTML = renderCustomRosterCardHtml({
        customState: state.customState,
        modeCtx,
        validation,
        gameData: state.gameData,
        expandedUids: state.expandedCustomMonUids,
      });
    }
    if (updateResult) {
      const resModeKey = resolveCustomResultModeKey(modeCtx);
      const simBundle =
        state.customBundle && state.customModeKey === resModeKey ? state.customBundle : null;
      resEl.innerHTML = renderCustomSimResultHtml({
        simBundle,
        replayViewKind: state.customReplayKind,
        gameData: state.gameData,
        isStale: Boolean(simBundle && state.customResultStale),
        hasBox: (state.customState.importedBox?.length || 0) > 0,
        customState: state.customState,
        modeCtx,
      });
    }
    onAfterRefresh?.(modeCtx);
  }

  function renderCustomOutput() {
    const root = document.getElementById("result-root");
    if (!state.customState || !state.gameData || !state.reachIndex) return;
    syncBoxTabBadge?.();
    const modeCtx = getCustomModeCtx();
    const boxCount = state.customState.importedBox?.length || 0;
    const headerHtml = renderStageWorkspaceHeaderHtml({
      modeCtx,
      gameData: state.gameData,
      activeView: "box",
      hasBox: boxCount > 0,
      boxCount,
      supportsPublicTiers: modeSupportsPublicTiers(modeCtx.mode),
    });

    const validation = validateCustomRoster(state.customState, modeCtx, state.gameData);
    const resModeKey = resolveCustomResultModeKey(modeCtx);
    const simBundle =
      state.customBundle && state.customModeKey === resModeKey ? state.customBundle : null;
    root.innerHTML = renderCustomWorkspaceHtml({
      customState: state.customState,
      modeCtx,
      validation,
      simBundle,
      replayViewKind: state.customReplayKind,
      gameData: state.gameData,
      isResultStale: Boolean(simBundle && state.customResultStale),
      expandedUids: state.expandedCustomMonUids,
      headerHtml,
    });
    const pickerDlg = getBoxPickerDialog();
    if (pickerDlg?.open) {
      const pickerBody = document.getElementById("custom-box-picker-body");
      if (pickerBody) {
        pickerBody.innerHTML = renderCustomBoxPickerBodyHtml(state.customState, modeCtx, state.gameData, {
          filter: pickerFilter,
          replaceSlotIdx: pickerReplaceSlotIdx,
        });
      }
      syncBoxPickerHeader(modeCtx);
      syncBoxPickerStat(modeCtx);
    }
    onAfterRefresh?.(modeCtx);
  }

  function importTeamToCustomSim({
    team,
    targetMode,
    modeConfigPatch = {},
    starterId = null,
    feedbackMsg = "",
  }) {
    if (!state.customState || !Array.isArray(team) || !team.length) return;
    state.customState.roster = team.map((m) =>
      createCustomMonEntry(m.id, {
        level: m.level ?? 100,
        rank: m.rank ?? 0,
        shiny: Boolean(m.shiny),
        taste: m.taste || null,
        ban: Array.isArray(m.ban) ? [...m.ban] : [],
        unequipFromMegaId: Number(m.unequipFromMegaId || 0),
        enabled: true,
      })
    );
    state.customState.ignoreLegality = false;
    const normTargetMode =
      targetMode === "story_single" || targetMode === "story_gauntlet" ? "story" : targetMode;
    const effectivePatch = { ...modeConfigPatch };
    if (targetMode === "story_single") effectivePatch.storyKind = "single";
    else if (targetMode === "story_gauntlet") {
      effectivePatch.storyKind = effectivePatch.storyKind || effectivePatch.gauntletKind || "pre_gym";
    }
    if (normTargetMode === "underground" && effectivePatch.ugSubMode !== "planner") {
      effectivePatch.ugSubMode = "single";
      const normUgp = normalizeUgPlannerState(state.customState.ugPlanner, state.gameData);
      normUgp.subView = "single";
      state.customState.ugPlanner = normUgp;
    }
    saveCustomSimState(state.customState);
    state.modeConfig = sanitizeModeConfig(
      { ...state.modeConfig, ...effectivePatch },
      state.gameData,
      state.reachIndex
    );
    state.topTab = "stage";
    state.stageView = "box";
    state.preferredStageView = "box";
    state.rosterManuallyEdited = true;
    state.stageSubMode = normTargetMode;
    state.customSubMode = normTargetMode;
    state.lastCustomBattleMode = normTargetMode;
    state.mode = normTargetMode;
    if (starterId !== null && starterId !== undefined) {
      state.starterFilterId = normalizeStarterFilter(normTargetMode, state.modeConfig, starterId);
    }
    state.customBundle = null;
    state.customModeKey = null;
    state.customResultStale = false;
    state.customReplayKind = "win";
    state.customImportOpen = false;
    state.customImportFeedback = feedbackMsg || `已载入 ${team.length} 只宝可梦到微调槽位`;
    closeBoxPicker();
    closeBoxModal();
    renderTabs();
    renderDynamicControls();
    renderResultArea();
    syncUrlHash();
    setStatus(state.customImportFeedback);
    if (typeof window.scrollTo === "function") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  async function triggerClipboardBoxImport(containerRoot) {
    if (!state.customState || state.busy) return;
    const dlg = getGlobalBoxDialog();
    const scope = containerRoot || dlg || (typeof document !== "undefined" ? document : null);
    const boxEl = scope?.querySelector?.(".custom-import-box");
    const pasteEl = scope?.querySelector?.("#custom-box-paste");
    const fbEl = scope?.querySelector?.("#custom-import-feedback");
    if (!navigator.clipboard || typeof navigator.clipboard.readText !== "function") {
      state.customImportOpen = true;
      if (boxEl) boxEl.open = true;
      pasteEl?.focus?.();
      const msg = "当前浏览器环境不支持自动读取剪贴板，请在下方文本框粘贴后点击「解析并导入 BOX」";
      state.customImportFeedback = msg;
      if (fbEl) fbEl.textContent = msg;
      setStatus(msg);
      return;
    }
    try {
      const clipText = await navigator.clipboard.readText();
      if (!clipText || !clipText.trim()) {
        state.customImportOpen = true;
        if (boxEl) boxEl.open = true;
        pasteEl?.focus?.();
        const msg = "剪贴板内容为空：请先在游戏页点击油猴辅助工具顶部「复制BOX练度数据」，或直接粘贴至下方文本框";
        state.customImportFeedback = msg;
        if (fbEl) fbEl.textContent = msg;
        setStatus(msg);
        return;
      }
      if (pasteEl) pasteEl.value = clipText;
      importBoxMarkdownText(clipText, scope);
    } catch {
      state.customImportOpen = true;
      if (boxEl) boxEl.open = true;
      pasteEl?.focus?.();
      const msg = "浏览器拒绝直接读取剪贴板，已自动展开粘贴框，请按 Ctrl+V / 长按粘贴后点击「解析并导入 BOX」";
      state.customImportFeedback = msg;
      if (fbEl) fbEl.textContent = msg;
      setStatus(msg);
    }
  }

  // 2027-01-01（油猴 v1.7.0 `## 地下通道` 段）：导入时把地下通道多槽统筹的 槽位主题 / 今日剩余次数 / 最高已解锁出发层 对上游戏
  //   国服游戏的额外主题 key 与本站数据 key 不同：bones→ossuary（骸骨）、nest→hideout（巢穴）
  const UG_THEME_KEY_ALIASES = { bones: "ossuary", nest: "hideout" };
  function applyImportedUnderInfo(underInfo) {
    if (!state.customState || !underInfo) return null;
    const ud = state.gameData;
    const validThemes = new Set((ud?.side_modes?.underground_themes || []).map((t) => t.key).filter(Boolean));
    const mapThemeKey = (raw) => {
      const k = String(raw || "").trim().toLowerCase();
      if (!k) return "";
      if (!validThemes.size || validThemes.has(k)) return k;
      const alias = UG_THEME_KEY_ALIASES[k];
      return alias && validThemes.has(alias) ? alias : "";
    };
    const norm = normalizeUgPlannerState(state.customState.ugPlanner, ud);
    const bays = Array.isArray(underInfo.bays) ? underInfo.bays : [];
    let baysApplied = 0;
    for (const b of bays) {
      const idx = Number(b?.bay);
      if (!Number.isInteger(idx) || idx < 0 || idx >= norm.bays.length) continue;
      const key = mapThemeKey(b.theme);
      if (!key) continue;
      norm.bays[idx].theme = key;
      baysApplied++;
    }
    // 今日剩余次数 = perDay（PER_DAY + 已购槽位 PER_BOUGHT） - 今日已派出 sent
    let remainingSet = null;
    if (Number.isFinite(Number(underInfo.sent))) {
      const ugCfg = ud?.config?.UNDERGROUND || {};
      const basePerDay = Number(ugCfg.PER_DAY);
      if (Number.isFinite(basePerDay) && basePerDay > 0) {
        const baysCount = Math.max(
          1,
          ...bays.map((b) => Number(b?.bay) + 1).filter((n) => Number.isFinite(n) && n > 0)
        );
        const baseSlots = Math.max(1, Number(ugCfg.SLOTS) || 1);
        const bought = Math.max(0, Math.min((ugCfg.PER_BOUGHT || []).length, baysCount - baseSlots));
        const perDay =
          basePerDay +
          (ugCfg.PER_BOUGHT || []).slice(0, bought).reduce((a, n) => a + Number(n || 0), 0);
        remainingSet = clampInt(perDay - Math.max(0, Number(underInfo.sent) || 0), 1, 10, 8);
        norm.remainingRuns = remainingSet;
      }
    }
    // 最高已解锁出发层：max(floor ∈ UG_VALID_START_FLOORS 且 floor <= 最高层 best)
    let maxStartSet = null;
    const best = Math.floor(Number(underInfo.best) || 0);
    if (best > 0) {
      const unlocked = UG_VALID_START_FLOORS.filter((f) => f <= best);
      if (unlocked.length) {
        maxStartSet = Math.max(...unlocked);
        norm.maxStartFloor = maxStartSet;
      }
    }
    state.customState.ugPlanner = normalizeUgPlannerState(norm, ud);
    return { baysApplied, baysTotal: bays.length, remainingSet, maxStartSet };
  }

  function importBoxMarkdownText(rawText, resultRoot) {
    if (!state.customState) return;
    const dlg = getGlobalBoxDialog();
    const scope = resultRoot || dlg || (typeof document !== "undefined" ? document : null);
    const boxEl = scope?.querySelector?.(".custom-import-box");
    state.customState.pasteText = rawText;
    const parsed = parseUserscriptBoxMarkdown(rawText, state.gameData);
    if (parsed.error || !parsed.items.length) {
      state.customImportOpen = true;
      if (boxEl) boxEl.open = true;
      state.customImportFeedback = parsed.error || "未解析到有效宝可梦";
      const fbEl = scope?.querySelector?.("#custom-import-feedback") || document.getElementById("custom-import-feedback");
      if (fbEl) fbEl.textContent = state.customImportFeedback;
      setStatus(state.customImportFeedback);
      return;
    }
    const prevHadBox = (state.customState.importedBox?.length || 0) > 0;
    const wasPlaceholder = isDefaultPlaceholderRoster(state.customState.roster);
    const oldBoxByUid = new Map((state.customState.importedBox || []).map((b) => [b.uid, b]));

    state.customState.importedBox = parsed.items;
    state.customState.importedLoans = Array.isArray(parsed.loans) ? parsed.loans : [];
    state.customState.ownedMegaStones = parsed.ownedMegaStones || null;
    state.customState.ownedPlates = parsed.ownedPlates || null;
    state.customState.regionProgress = parsed.regionProgress || null;
    if (parsed.shinyBonusByRegion) {
      state.customState.allyShinyBonusByRegion = parsed.shinyBonusByRegion;
    }
    const underSync = applyImportedUnderInfo(parsed.underInfo);

    let syncedRosterCount = 0;
    let updatedRosterCount = 0;
    if (!wasPlaceholder && (state.customState.roster?.length || 0) > 0) {
      const syncRes = syncRosterWithImportedBox(state.customState.roster, parsed.items, state.gameData);
      state.customState.roster = syncRes.roster;
      syncedRosterCount = syncRes.syncedCount;
      updatedRosterCount = syncRes.updatedCount;
      markCustomResultStale();
    } else {
      state.customState.roster = [];
      state.rosterManuallyEdited = false;
      state.customBundle = null;
      state.customModeKey = null;
      state.customResultStale = false;
    }

    const remapUidToNewBox = (oldUid) => {
      const direct = parsed.items.find((b) => b.uid === oldUid);
      const oldMon = oldBoxByUid.get(oldUid);
      if (direct && (!oldMon || (Number(direct.id) === Number(oldMon.id) && Boolean(direct.shiny) === Boolean(oldMon.shiny)))) {
        return direct.uid;
      }
      if (!oldMon) return "";
      const hit = parsed.items.find(
        (b) => Number(b.id) === Number(oldMon.id) && Boolean(b.shiny) === Boolean(oldMon.shiny)
      );
      return hit ? hit.uid : "";
    };
    state.customState.ugExcludedUids = [
      ...new Set((state.customState.ugExcludedUids || []).map(remapUidToNewBox).filter(Boolean)),
    ];
    // 2027-01-01 v1.7.3：`## 地下通道已用` → 今日已出发 / 下矿中的 BOX 个体自动加入「今日已出战排除」
    const underUsedUids = resolveUnderUsedBoxUids(state.customState.importedBox, parsed.underUsed);
    const underUsedSync = { matched: underUsedUids.length, added: 0 };
    if (underUsedUids.length) {
      const usedSet = new Set(state.customState.ugExcludedUids);
      for (const uid of underUsedUids) {
        if (!usedSet.has(uid)) {
          usedSet.add(uid);
          underUsedSync.added++;
        }
      }
      state.customState.ugExcludedUids = [...usedSet];
    }
    const remappedTowerBans = {};
    for (const [oldUid, bans] of Object.entries(state.customState.towerBans || {})) {
      const nextUid = remapUidToNewBox(oldUid);
      if (nextUid && Array.isArray(bans) && bans.length) {
        remappedTowerBans[nextUid] = bans;
      }
    }
    state.customState.towerBans = remappedTowerBans;
    state.customState.boxFilter = createDefaultBoxFilter();
    state.customState.ignoreLegality = false;
    if (!prevHadBox) {
      state.preferredStageView = "box";
      state.stageView = "box";
    }
    saveCustomSimState(state.customState);
    resetCustomStrategy?.();
    syncStrategyControlState?.();
    state.customImportOpen = false;
    if (boxEl) boxEl.open = false;

    const syncedParts = [];
    if (parsed.ownedMegaStones?.known) syncedParts.push("超级石");
    if (parsed.shinyBonusByRegion) syncedParts.push("地区异色图鉴加成");
    if (parsed.loans?.length) {
      const availLoans = parsed.loans.filter((l) => l.available).length;
      syncedParts.push(`好友借出 ${parsed.loans.length} 只（可借 ${availLoans}）`);
    }
    if (underSync) {
      const ubits = [];
      if (underSync.baysApplied > 0) ubits.push(`槽位主题 ${underSync.baysApplied}/${underSync.baysTotal}`);
      if (underSync.remainingSet != null) ubits.push(`今日剩余 ${underSync.remainingSet} 次`);
      if (underSync.maxStartSet != null) ubits.push(`出发层上限 ${underSync.maxStartSet}`);
      if (ubits.length) syncedParts.push(`地下通道（${ubits.join(" · ")}）`);
    }
    if (underUsedSync.matched > 0) {
      syncedParts.push(`下矿已用 ${underUsedSync.matched} 只（已自动标为今日已出战）`);
    }
    if (syncedRosterCount > 0) {
      syncedParts.push(
        updatedRosterCount > 0
          ? `热更新在编阵容 ${syncedRosterCount} 只（${updatedRosterCount} 只练度变动）`
          : `核验在编阵容 ${syncedRosterCount} 只`
      );
    }
    const syncNote = syncedParts.length ? `（已同步${syncedParts.join("、")}）` : "";
    const loanSkipNote = parsed.loansSkipped > 0 ? `（好友借出跳过 ${parsed.loansSkipped} 行未匹配条目）` : "";
    state.customImportFeedback = `已导入 ${parsed.items.length} 只宝可梦到我的 BOX${syncNote}${parsed.skipped > 0 ? `（跳过 ${parsed.skipped} 行未匹配条目）` : ""}${loanSkipNote}`;

    if (isGlobalBoxModalOpen()) {
      const bodyEl = document.getElementById("global-box-dialog-body");
      if (bodyEl) {
        bodyEl.innerHTML = renderCustomBoxManagerHtml({
          customState: state.customState,
          modeCtx: getCustomModeCtx(),
          gameData: state.gameData,
          importOpen: false,
        });
      }
    }
    syncBoxTabBadge?.();
    if (state.topTab === "stage") {
      renderDynamicControls();
      renderResultArea();
    }
    const fbEl =
      document.getElementById("global-box-dialog-body")?.querySelector("#custom-import-feedback") ||
      document.getElementById("custom-import-feedback");
    if (fbEl) fbEl.textContent = state.customImportFeedback;
    setStatus(state.customImportFeedback);
  }

  function handleFormChange(target) {
    if (target.hasAttribute("data-ugp-subview") && state.customState) {
      return setUgPlannerSubView(target.value);
    }
    if (target.hasAttribute("data-ugp-strategy") && state.customState) {
      const norm = normalizeUgPlannerState(state.customState.ugPlanner, state.gameData);
      norm.strategy = target.value === "max_depth" ? "max_depth" : "total_value";
      state.customState.ugPlanner = norm;
      saveCustomSimState(state.customState);
      markCustomResultStale();
      refreshCustomPanels({ updateRoster: true, updateResult: true });
      return true;
    }
    if (target.hasAttribute("data-ugp-runs") && state.customState) {
      const norm = normalizeUgPlannerState(state.customState.ugPlanner, state.gameData);
      norm.remainingRuns = clampInt(target.value, 1, 10, 8);
      target.value = String(norm.remainingRuns);
      state.customState.ugPlanner = norm;
      saveCustomSimState(state.customState);
      markCustomResultStale();
      refreshCustomPanels({ updateRoster: true, updateResult: true });
      return true;
    }
    if (target.hasAttribute("data-ugp-max-start") && state.customState) {
      const norm = normalizeUgPlannerState(
        { ...state.customState.ugPlanner, maxStartFloor: Number(target.value) },
        state.gameData
      );
      state.customState.ugPlanner = norm;
      saveCustomSimState(state.customState);
      markCustomResultStale();
      refreshCustomPanels({ updateRoster: true, updateResult: true });
      return true;
    }
    if (target.hasAttribute("data-custom-strategy") && state.customState) {
      const meta = getCustomStrategyUiMeta?.();
      const reqVal = target.value === "speed" ? "speed" : "stable";
      const nextVal = reqVal === "speed" && meta?.allowed ? "speed" : "stable";
      if (nextVal !== state.customStrategy) {
        state.customStrategy = nextVal;
        markCustomResultStale();
        refreshCustomPanels({ updateRoster: false, updateResult: true });
      }
      syncStrategyControlState?.();
      if (!state.busy && (state.customState.importedBox?.length || 0) > 0) {
        triggerAutoBuildTeam();
      }
      return true;
    }
    if (target.hasAttribute("data-custom-autoteam-lv100") && state.customState) {
      const checked = Boolean(target.checked);
      state.customState.autoTeamLv100 = checked;
      state.customState.autoTeamAllowLevelUp = checked;
      saveCustomSimState(state.customState);
      resetCustomStrategy?.();
      syncStrategyControlState?.();
      if (state.topTab === "stage") {
        const modeCtx = getCustomModeCtx();
        const isTowerClimb = modeCtx?.mode === "tower";
        const isUgPlanner = modeCtx?.mode === "underground" && modeCtx?.ugSubMode === "planner";
        if (isTowerClimb || isUgPlanner) {
          markCustomResultStale();
          refreshCustomPanels({ updateRoster: isTowerClimb, updateResult: true });
        }
      }
      return true;
    }
    if (target.hasAttribute("data-custom-autoteam-rankup") && state.customState) {
      state.customState.autoTeamAllowRankUp = Boolean(target.checked);
      saveCustomSimState(state.customState);
      resetCustomStrategy?.();
      syncStrategyControlState?.();
      if (state.topTab === "stage") {
        const modeCtx = getCustomModeCtx();
        const isTowerClimb = modeCtx?.mode === "tower";
        const isUgPlanner = modeCtx?.mode === "underground" && modeCtx?.ugSubMode === "planner";
        if (isTowerClimb || isUgPlanner) {
          markCustomResultStale();
          refreshCustomPanels({ updateRoster: isTowerClimb, updateResult: true });
        }
      }
      return true;
    }
    if (target.hasAttribute("data-custom-use-loans") && state.customState) {
      state.customState.useFriendLoans = Boolean(target.checked);
      saveCustomSimState(state.customState);
      if (state.topTab === "stage") {
        const isUgPlanner = state.mode === "underground" && state.modeConfig?.ugSubMode === "planner";
        markCustomResultStale();
        refreshCustomPanels({ updateRoster: isUgPlanner, updateResult: true });
      }
      return true;
    }
    if (target.hasAttribute("data-custom-autoteam-unequip") && state.customState) {
      state.customState.autoTeamAllowUnequipMega = Boolean(target.checked);
      saveCustomSimState(state.customState);
      resetCustomStrategy?.();
      syncStrategyControlState?.();
      if (state.topTab === "stage") {
        const modeCtx = getCustomModeCtx();
        if (modeCtx?.mode === "underground" && modeCtx?.ugSubMode === "planner") {
          markCustomResultStale();
          refreshCustomPanels({ updateRoster: false, updateResult: true });
        }
      }
      return true;
    }
    const shinyRegion = target.getAttribute("data-custom-shiny-region");
    if (applyShinyRegionChange(shinyRegion, target.value)) {
      if (state.topTab === "stage") {
        const modeCtx = getCustomModeCtx();
        const isTowerClimb = modeCtx?.mode === "tower";
        refreshCustomPanels({ updateRoster: isTowerClimb, updateResult: true });
      }
      return true;
    }
    if (target.hasAttribute("data-custom-runs") && state.customState) {
      state.customState.simRuns = clampInt(target.value, 20, 1000, 200);
      saveCustomSimState(state.customState);
      markCustomResultStale();
      if (state.topTab === "stage") {
        refreshCustomPanels({ updateRoster: false, updateResult: true });
      }
      return true;
    }
    if (target.hasAttribute("data-custom-search-mode") && state.customState) {
      state.customState.autoTeamSearchMode = target.value === "deep" ? "deep" : "standard";
      saveCustomSimState(state.customState);
      if (state.topTab === "stage") {
        const modeCtx = getCustomModeCtx();
        if (modeCtx?.mode === "underground" && modeCtx?.ugSubMode === "planner") {
          markCustomResultStale();
          refreshCustomPanels({ updateRoster: false, updateResult: true });
        }
      }
      return true;
    }
    // 2027-01-01：进入页面是否自动计算（默认关=手动；关掉后带 #s= 的加载/刷新不再自动跑，点「运行」才算）
    if (target.hasAttribute("data-custom-auto-run-on-load") && state.customState) {
      state.customState.autoRunOnLoad = Boolean(target.checked);
      saveCustomSimState(state.customState);
      setStatus(
        state.customState.autoRunOnLoad
          ? "已开启：进入页面自动计算（带 #s= 状态链接加载/刷新后会直接开算）"
          : "已设为手动：进入页面不再自动计算，点「运行」按钮才计算"
      );
      return true;
    }
    return false;
  }

  function handleFormClick(target, form) {
    if (target.closest("[data-custom-cancel-autoteam]")) {
      if (state.autoTeamRunning) {
        clearAutoTeamTimer();
        state.calcSeq++;
        state.autoTeamRunning = false;
        state.workerPool?.cancelAll("已取消自动配队");
        setBusy(false, defaultRunButtonText(state.topTab));
        setStatus("已取消自动配队");
      }
      return true;
    }
    if (target.closest("[data-ug-mark-team-used]") && !state.busy && state.customState) {
      const modeCtx = getCustomModeCtx();
      const plan = resolveCustomModeTeamPlan(state.customState, modeCtx, state.gameData);
      const validSet = new Set((state.customState.importedBox || []).map((m) => m.uid));
      const toAdd = plan.selectedMons.map((m) => m.boxUid).filter((uid) => uid && validSet.has(uid));
      if (toAdd.length) {
        const nextSet = new Set(Array.isArray(state.customState.ugExcludedUids) ? state.customState.ugExcludedUids : []);
        let added = 0;
        for (const uid of toAdd) {
          if (!nextSet.has(uid)) {
            nextSet.add(uid);
            added++;
          }
        }
        state.customState.ugExcludedUids = [...nextSet];
        saveCustomSimState(state.customState);
        refreshCustomPanels({ updateBoxList: true, updateRoster: true, updateResult: false });
        setStatus(
          added > 0
            ? `已将当前 ${added} 只地下探险队员标记为今日已出战（共排除 ${nextSet.size} 只）`
            : "当前出战队员均已在今日已用列表中"
        );
      } else {
        setStatus("当前阵容中无来自 BOX 的队员可标记；请先添加 BOX 队员或自动配队");
      }
      return true;
    }

    const ugToggleBtn = target.closest("[data-ug-toggle-used-uid]");
    if (ugToggleBtn && !state.busy && state.customState) {
      const uid = ugToggleBtn.getAttribute("data-ug-toggle-used-uid");
      if (uid) {
        const nextSet = new Set(Array.isArray(state.customState.ugExcludedUids) ? state.customState.ugExcludedUids : []);
        const nowExcluded = !nextSet.has(uid);
        if (nowExcluded) nextSet.add(uid);
        else nextSet.delete(uid);
        state.customState.ugExcludedUids = [...nextSet];
        saveCustomSimState(state.customState);
        const modeCtx = getCustomModeCtx();
        const isUgPlanner = modeCtx?.mode === "underground" && modeCtx?.ugSubMode === "planner";
        if (isUgPlanner) markCustomResultStale();
        refreshCustomPanels({ updateBoxList: true, updateRoster: true, updateResult: isUgPlanner });
        setStatus(
          nowExcluded
            ? `已标记为今日已出战（共排除 ${nextSet.size} 只）`
            : `已取消今日已出战标记（当前排除 ${nextSet.size} 只）`
        );
      }
      return true;
    }

    if (target.closest("[data-ug-clear-used]") && !state.busy && state.customState) {
      state.customState.ugExcludedUids = [];
      saveCustomSimState(state.customState);
      const modeCtx = getCustomModeCtx();
      const isUgPlanner = modeCtx?.mode === "underground" && modeCtx?.ugSubMode === "planner";
      if (isUgPlanner) markCustomResultStale();
      refreshCustomPanels({ updateBoxList: true, updateRoster: true, updateResult: isUgPlanner });
      setStatus("已清空地下探险今日已出战列表");
      return true;
    }

    if (target.closest("[data-custom-auto-team]") && !state.busy && state.customState && state.workerPool) {
      return triggerAutoBuildTeam();
    }
    if (target.closest("[data-custom-goto-box]") && !state.busy) {
      closeBoxPicker();
      openBoxModal({ triggerEl: target.closest("[data-custom-goto-box]") });
      return true;
    }
    const shinyPresetBtn = target.closest("[data-custom-shiny-preset]");
    if (shinyPresetBtn && applyShinyPreset(shinyPresetBtn.getAttribute("data-custom-shiny-preset"), form)) {
      if (state.topTab === "stage") {
        const modeCtx = getCustomModeCtx();
        const isTowerClimb = modeCtx?.mode === "tower";
        refreshCustomPanels({ updateRoster: isTowerClimb, updateResult: true });
      }
      return true;
    }
    return false;
  }

  function handleResultInput(target, ev = null) {
    if (ev?.isComposing && ev.type === "input") return false;
    if (target.hasAttribute("data-box-search") && state.customState) {
      const scope = resolveFilterScope(target);
      const val = target.value;
      if (state.boxSearchTimer) clearTimeout(state.boxSearchTimer);
      const apply = () => {
        state.boxSearchTimer = null;
        if (!state.customState) return;
        const f = getFilterForScope(scope);
        f.q = val;
        f.page = 1;
        persistIfBoxScope(scope);
        refreshCustomPanels({ updateBoxList: true, updateRoster: false, updateResult: false });
      };
      if (ev?.type === "compositionend") apply();
      else state.boxSearchTimer = setTimeout(apply, 120);
      return true;
    }
    const sfField = target.getAttribute("data-sf-field");
    if (sfField && (sfField === "minVal" || sfField === "maxVal") && state.customState) {
      const scope = resolveFilterScope(target);
      const idx = Number(target.getAttribute("data-sf-idx"));
      const f = getFilterForScope(scope);
      const rules = ensureStatRulesArray(scope);
      if (!rules[idx]) return true;
      rules[idx][sfField] = target.value;
      f.page = 1;
      if (statFilterTimer) clearTimeout(statFilterTimer);
      const apply = () => {
        statFilterTimer = null;
        if (!state.customState) return;
        persistIfBoxScope(scope);
        refreshCustomPanels({ updateBoxList: true, updateRoster: false, updateResult: false });
      };
      if (ev?.type === "compositionend") apply();
      else statFilterTimer = setTimeout(apply, 120);
      return true;
    }
    const mfField = target.getAttribute("data-mf-field");
    if (mfField && (mfField === "moveQuery" || mfField === "minPower" || mfField === "maxPower") && state.customState) {
      const scope = resolveFilterScope(target);
      const idx = Number(target.getAttribute("data-mf-idx"));
      const f = getFilterForScope(scope);
      const rules = ensureMoveRulesArray(scope);
      if (!rules[idx]) return true;
      rules[idx][mfField] = target.value;
      f.page = 1;
      if (moveFilterTimer) clearTimeout(moveFilterTimer);
      const apply = () => {
        moveFilterTimer = null;
        if (!state.customState) return;
        persistIfBoxScope(scope);
        refreshCustomPanels({ updateBoxList: true, updateRoster: false, updateResult: false });
      };
      if (ev?.type === "compositionend") apply();
      else moveFilterTimer = setTimeout(apply, 120);
      return true;
    }
    return false;
  }

  function handlePickerKeydown(ev, pickerDlg) {
    if (ev.key !== "Enter" || ev.isComposing) return;
    if (ev.target?.id !== "pc-picker-search" || pickerReplaceSlotIdx === null) return;
    pickerFilter.q = ev.target.value;
    pickerFilter.page = 1;
    clearFilterTimers({ search: true, move: false, stat: false });
    refreshCustomPanels({ updateBoxList: true, updateRoster: false, updateResult: false });
    const firstCard = pickerDlg?.querySelector?.("#custom-box-picker-list-container .pc-card");
    if (firstCard) {
      ev.preventDefault();
      firstCard.click();
    }
  }

  function handleResultChange(target, resultRoot) {
    if (target.id === "custom-box-file" && state.customState && !state.busy) {
      const file = target.files?.[0];
      if (!file) return true;
      file
        .text()
        .then((rawText) => {
          const pasteEl = document.getElementById("custom-box-paste");
          if (pasteEl) pasteEl.value = rawText;
          importBoxMarkdownText(rawText, resultRoot);
        })
        .catch(() => {
          state.customImportFeedback = "读取文件失败，请确认选择的是 UTF-8 编码的 .md 或 .txt 文件";
          const fbEl = document.getElementById("custom-import-feedback");
          if (fbEl) fbEl.textContent = state.customImportFeedback;
          setStatus(state.customImportFeedback);
        })
        .finally(() => {
          target.value = "";
        });
      return true;
    }
    if (target.id === "custom-box-paste" && state.customState) {
      state.customState.pasteText = target.value;
      return true;
    }
    if (state.busy || !state.customState) return false;

    const ugpBayThemeAttr = target.getAttribute("data-ugp-bay-theme");
    if (ugpBayThemeAttr !== null) {
      const bayIdx = Number(ugpBayThemeAttr);
      const norm = normalizeUgPlannerState(state.customState.ugPlanner, state.gameData);
      if (Number.isInteger(bayIdx) && bayIdx >= 0 && bayIdx < norm.bays.length) {
        norm.bays[bayIdx].theme = target.value;
        state.customState.ugPlanner = normalizeUgPlannerState(norm, state.gameData);
        saveCustomSimState(state.customState);
        markCustomResultStale();
        refreshCustomPanels({ updateRoster: true, updateResult: true });
      }
      return true;
    }

    const ugpBayIgnoreAttr = target.getAttribute("data-ugp-bay-ignore");
    if (ugpBayIgnoreAttr !== null) {
      const bayIdx = Number(ugpBayIgnoreAttr);
      const norm = normalizeUgPlannerState(state.customState.ugPlanner, state.gameData);
      if (Number.isInteger(bayIdx) && bayIdx >= 0 && bayIdx < norm.bays.length) {
        norm.bays[bayIdx].ignored = Boolean(target.checked);
        state.customState.ugPlanner = norm;
        saveCustomSimState(state.customState);
        markCustomResultStale();
        refreshCustomPanels({ updateRoster: true, updateResult: true });
      }
      return true;
    }

    const shinyRegion = target.getAttribute("data-custom-shiny-region");
    if (applyShinyRegionChange(shinyRegion, target.value)) {
      if (state.topTab === "stage") {
        const modeCtx = getCustomModeCtx();
        const isTowerClimb = modeCtx?.mode === "tower";
        refreshCustomPanels({ updateRoster: isTowerClimb, updateResult: true });
      }
      return true;
    }

    if (target.hasAttribute("data-custom-autoteam-lv100")) {
      const checked = Boolean(target.checked);
      state.customState.autoTeamLv100 = checked;
      state.customState.autoTeamAllowLevelUp = checked;
      saveCustomSimState(state.customState);
      return true;
    }
    if (target.hasAttribute("data-custom-autoteam-rankup")) {
      state.customState.autoTeamAllowRankUp = Boolean(target.checked);
      saveCustomSimState(state.customState);
      return true;
    }
    if (target.hasAttribute("data-custom-autoteam-unequip")) {
      state.customState.autoTeamAllowUnequipMega = Boolean(target.checked);
      saveCustomSimState(state.customState);
      return true;
    }

    const boxFilterKey = target.getAttribute("data-box-filter");
    if (boxFilterKey) {
      const scope = resolveFilterScope(target);
      const f = getFilterForScope(scope);
      const val =
        boxFilterKey === "minRank" || boxFilterKey === "pageSize"
          ? clampInt(target.value, 0, 9999, 0)
          : target.value;
      f[boxFilterKey] = val;
      if (boxFilterKey === "type" && !val) f.type2 = "";
      else if (boxFilterKey === "type" && f.type2 === val) f.type2 = "";
      f.page = 1;
      persistIfBoxScope(scope);
      refreshCustomPanels({
        rebuildBox: boxFilterKey === "type",
        updateBoxList: true,
        updateRoster: false,
        updateResult: false,
      });
      return true;
    }

    const sfField = target.getAttribute("data-sf-field");
    if (sfField) {
      if (statFilterTimer) {
        clearTimeout(statFilterTimer);
        statFilterTimer = null;
      }
      const scope = resolveFilterScope(target);
      const idx = Number(target.getAttribute("data-sf-idx"));
      const f = getFilterForScope(scope);
      const rules = ensureStatRulesArray(scope);
      if (rules[idx]) {
        rules[idx][sfField] = target.value;
        f.page = 1;
        persistIfBoxScope(scope);
        refreshCustomPanels({ updateBoxList: true, updateRoster: false, updateResult: false });
      }
      return true;
    }

    const mfField = target.getAttribute("data-mf-field");
    if (mfField) {
      if (moveFilterTimer) {
        clearTimeout(moveFilterTimer);
        moveFilterTimer = null;
      }
      const scope = resolveFilterScope(target);
      const idx = Number(target.getAttribute("data-mf-idx"));
      const f = getFilterForScope(scope);
      const rules = ensureMoveRulesArray(scope);
      if (rules[idx]) {
        rules[idx][mfField] = target.value;
        f.page = 1;
        persistIfBoxScope(scope);
        refreshCustomPanels({ updateBoxList: true, updateRoster: false, updateResult: false });
      }
      return true;
    }

    if (target.hasAttribute("data-mf-cur-lv")) {
      const scope = resolveFilterScope(target);
      const f = getFilterForScope(scope);
      f.curLevelOnly = Boolean(target.checked);
      f.page = 1;
      persistIfBoxScope(scope);
      refreshCustomPanels({ updateBoxList: true, updateRoster: false, updateResult: false });
      return true;
    }

    const boxBoolKey = target.getAttribute("data-box-bool");
    if (boxBoolKey) {
      const scope = resolveFilterScope(target);
      const f = getFilterForScope(scope);
      f[boxBoolKey] = Boolean(target.checked);
      const scopeRoot =
        scope === "picker" ? getBoxPickerDialog() : isGlobalBoxModalOpen() ? getGlobalBoxDialog() : resultRoot;
      if (boxBoolKey === "onlySelected" && target.checked) {
        f.onlyUnselected = false;
        const other = scopeRoot?.querySelector?.('[data-box-bool="onlyUnselected"]');
        if (other) other.checked = false;
      } else if (boxBoolKey === "onlyUnselected" && target.checked) {
        f.onlySelected = false;
        const other = scopeRoot?.querySelector?.('[data-box-bool="onlySelected"]');
        if (other) other.checked = false;
      }
      f.page = 1;
      persistIfBoxScope(scope);
      refreshCustomPanels({ updateBoxList: true, updateRoster: false, updateResult: false });
      return true;
    }

    if (target.hasAttribute("data-custom-ignore-legality")) {
      state.customState.ignoreLegality = Boolean(target.checked);
      saveCustomSimState(state.customState);
      markCustomResultStale();
      refreshCustomPanels({ updateRoster: true, updateResult: true });
      return true;
    }

    const field = target.getAttribute("data-custom-field");
    if (!field) return false;
    const idx = Number(target.getAttribute("data-idx"));
    const mon = state.customState.roster?.[idx];
    if (!mon) return true;

    if (field === "enabled") {
      mon.enabled = Boolean(target.checked);
    } else if (field === "level") {
      mon.level = clampInt(target.value, 1, 100, 100);
      delete mon.origLevel;
      pruneInvalidBansForLevel(mon, state.gameData);
    } else if (field === "rank") {
      mon.rank = clampInt(target.value, 0, 5, 0);
      delete mon.origRank;
    } else if (field === "shiny") {
      const nextShiny = Boolean(target.checked);
      mon.shiny = nextShiny;
      const usedBoxUids = new Set(
        (state.customState.roster || [])
          .filter((r, i) => i !== idx && r.boxUid)
          .map((r) => r.boxUid)
      );
      const candidates = (state.customState.importedBox || []).filter(
        (b) => Number(b.id) === Number(mon.id) && Boolean(b.shiny) === nextShiny && !usedBoxUids.has(b.uid)
      );
      const curLv = mon.level;
      const curRk = mon.rank;
      candidates.sort(
        (a, b) =>
          Number(b.level === curLv && b.rank === curRk) - Number(a.level === curLv && a.rank === curRk) ||
          b.rank - a.rank ||
          b.level - a.level
      );
      const matchedBox = candidates[0] || null;
      if (matchedBox) {
        mon.boxUid = matchedBox.uid;
        mon.level = matchedBox.level;
        mon.rank = matchedBox.rank;
        mon.taste = matchedBox.taste;
        pruneInvalidBansForLevel(mon, state.gameData);
      } else {
        mon.boxUid = "";
      }
      mon.unequipFromMegaId = 0;
      delete mon.origLevel;
      delete mon.origRank;
    } else if (field === "tasteUp1" || field === "tasteUp2" || field === "tasteHated") {
      updateCustomMonTasteFromRow(mon, target.closest(".custom-mon-row"), field);
    }
    state.rosterManuallyEdited = true;
    saveCustomSimState(state.customState);
    markCustomResultStale();
    refreshCustomPanels({
      updateBoxList: field === "enabled" || field === "shiny",
      updateRoster: true,
      updateResult: true,
    });
    return true;
  }

  function handleResultClick(target, resultRoot) {
    const ugpSubBtn = target.closest("[data-ugp-switch-subview]");
    if (ugpSubBtn && !state.busy) {
      return setUgPlannerSubView(ugpSubBtn.getAttribute("data-ugp-switch-subview"));
    }

    if (target.closest("[data-ugp-run]") && !state.busy && state.customState && state.workerPool) {
      return triggerUndergroundPlan();
    }

    if (target.closest("[data-ugp-mark-all-used]") && !state.busy && state.customState) {
      const ugPlan = state.customBundle?.isUgPlan ? state.customBundle.ugPlan : null;
      if (!ugPlan?.bays?.length) return true;
      const validSet = new Set((state.customState.importedBox || []).map((m) => m.uid));
      const nextSet = new Set(
        Array.isArray(state.customState.ugExcludedUids) ? state.customState.ugExcludedUids : []
      );
      let added = 0;
      for (const b of ugPlan.bays) {
        if (b.status !== "planned") continue;
        for (const rm of b.rosterEntries || []) {
          if (rm.boxUid && validSet.has(rm.boxUid) && !nextSet.has(rm.boxUid)) {
            nextSet.add(rm.boxUid);
            added++;
          }
        }
      }
      state.customState.ugExcludedUids = [...nextSet];
      saveCustomSimState(state.customState);
      markCustomResultStale();
      refreshCustomPanels({ updateBoxList: true, updateRoster: true, updateResult: true });
      const norm = normalizeUgPlannerState(state.customState.ugPlanner, state.gameData);
      const nextRunsHint = Math.max(1, norm.remainingRuns - (ugPlan.plannedCount || 0));
      setStatus(
        added > 0
          ? `已将本轮 ${ugPlan.plannedCount} 槽共 ${added} 只队员标记为今日已出战（累计排除 ${nextSet.size} 只；若本轮已全部出发，可将左侧剩余次数调为 ${nextRunsHint} 次继续统筹下一批）`
          : "本轮规划队员均已在今日已出战列表中"
      );
      return true;
    }

    const ugpUsedBtn = target.closest("[data-ugp-toggle-used-uid]");
    if (ugpUsedBtn && !state.busy && state.customState) {
      const uid = ugpUsedBtn.getAttribute("data-ugp-toggle-used-uid");
      if (uid) {
        const nextSet = new Set(Array.isArray(state.customState.ugExcludedUids) ? state.customState.ugExcludedUids : []);
        const nowExcluded = !nextSet.has(uid);
        if (nowExcluded) nextSet.add(uid);
        else nextSet.delete(uid);
        state.customState.ugExcludedUids = [...nextSet];
        saveCustomSimState(state.customState);
        markCustomResultStale();
        refreshCustomPanels({ updateBoxList: true, updateRoster: true, updateResult: true });
        setStatus(
          nowExcluded
            ? `已标记为今日已出战（共排除 ${nextSet.size} 只）`
            : `已取消今日已出战标记（当前排除 ${nextSet.size} 只）`
        );
      }
      return true;
    }

    const ugpLoadSingleBtn = target.closest("[data-ugp-load-single]");
    if (ugpLoadSingleBtn && !state.busy && state.customState) {
      const bayIdx = Number(ugpLoadSingleBtn.getAttribute("data-ugp-load-single"));
      const bayRes = state.customBundle?.ugPlan?.bays?.find(
        (b) => b.bay === bayIdx && b.status === "planned"
      );
      if (bayRes?.rosterEntries?.length) {
        state.customState.roster = bayRes.rosterEntries.map((m) => createCustomMonEntry(m.id, m));
        state.rosterManuallyEdited = true;
        state.customState.ignoreLegality = false;
        const norm = normalizeUgPlannerState(state.customState.ugPlanner, state.gameData);
        norm.subView = "single";
        state.customState.ugPlanner = norm;
        saveCustomSimState(state.customState);
        state.modeConfig = sanitizeModeConfig(
          {
            ...state.modeConfig,
            ugSubMode: "single",
            ugTheme: bayRes.themeKey,
            ugStartFloor: bayRes.recommendedFloor,
          },
          state.gameData,
          state.reachIndex
        );
        resetCustomStrategy?.();
        renderDynamicControls();
        renderCustomOutput();
        syncUrlHash();
        setStatus(
          `已将「槽位 ${bayIdx + 1} · ${bayRes.themeNameZh}（${bayRes.recommendedFloor} 层出发）」3 人队载入单队模拟`
        );
        handleRunCalculation();
      }
      return true;
    }

    const pickSlotBtn = target.closest("[data-custom-pick-slot]");
    if (pickSlotBtn && !state.busy) {
      const slotIdx = Number(pickSlotBtn.getAttribute("data-custom-pick-slot"));
      openBoxPicker(Number.isInteger(slotIdx) ? slotIdx : null);
      return true;
    }

    const openPickerBtn = target.closest("[data-custom-open-box-picker]");
    if (openPickerBtn && !state.busy) {
      const mode = openPickerBtn.getAttribute("data-custom-open-box-picker");
      openBoxPicker(null, { initialOnlyBox: mode === "box" });
      return true;
    }

    const removePickerSlotBtn = target.closest("[data-picker-remove-roster-idx]");
    if (removePickerSlotBtn && !state.busy && state.customState) {
      const idx = Number(removePickerSlotBtn.getAttribute("data-picker-remove-roster-idx"));
      if (Number.isInteger(idx) && idx >= 0 && idx < (state.customState.roster?.length || 0)) {
        state.customState.roster.splice(idx, 1);
        state.rosterManuallyEdited = true;
        saveCustomSimState(state.customState);
        markCustomResultStale();
        refreshCustomPanels({ updateBoxList: true, updateRoster: true, updateResult: true });
      }
      return true;
    }

    const sfAddBtn = target.closest("[data-sf-add]");
    if (sfAddBtn && state.customState) {
      const scope = resolveFilterScope(sfAddBtn);
      const f = getFilterForScope(scope);
      const rules = ensureStatRulesArray(scope);
      if (rules.length < MAX_STAT_RULES) {
        rules.push(createEmptyStatRule());
        f.advOpen = true;
        persistIfBoxScope(scope);
        refreshCustomPanels({ rebuildBox: true, updateRoster: false, updateResult: false });
      }
      return true;
    }

    const sfDelBtn = target.closest("[data-sf-del]");
    if (sfDelBtn && state.customState) {
      clearFilterTimers({ search: false, move: false, stat: true });
      const scope = resolveFilterScope(sfDelBtn);
      const f = getFilterForScope(scope);
      const idx = Number(sfDelBtn.getAttribute("data-sf-del"));
      const rules = ensureStatRulesArray(scope);
      if (idx >= 0 && idx < rules.length) {
        rules.splice(idx, 1);
        if (!rules.length) rules.push(createEmptyStatRule());
        f.page = 1;
        persistIfBoxScope(scope);
        refreshCustomPanels({ rebuildBox: true, updateRoster: false, updateResult: false });
      }
      return true;
    }

    const sfClearBtn = target.closest("[data-sf-clear]");
    if (sfClearBtn && state.customState) {
      clearFilterTimers({ search: false, move: false, stat: true });
      const scope = resolveFilterScope(sfClearBtn);
      const f = getFilterForScope(scope);
      f.statRules = [createEmptyStatRule()];
      f.page = 1;
      persistIfBoxScope(scope);
      refreshCustomPanels({ rebuildBox: true, updateRoster: false, updateResult: false });
      return true;
    }

    const mfAddBtn = target.closest("[data-mf-add]");
    if (mfAddBtn && state.customState) {
      const scope = resolveFilterScope(mfAddBtn);
      const f = getFilterForScope(scope);
      const rules = ensureMoveRulesArray(scope);
      if (rules.length < MAX_MOVE_RULES) {
        rules.push(createEmptyMoveRule());
        f.advOpen = true;
        persistIfBoxScope(scope);
        refreshCustomPanels({ rebuildBox: true, updateRoster: false, updateResult: false });
      }
      return true;
    }

    const mfDelBtn = target.closest("[data-mf-del]");
    if (mfDelBtn && state.customState) {
      clearFilterTimers({ search: false, move: true, stat: false });
      const scope = resolveFilterScope(mfDelBtn);
      const f = getFilterForScope(scope);
      const idx = Number(mfDelBtn.getAttribute("data-mf-del"));
      const rules = ensureMoveRulesArray(scope);
      if (idx >= 0 && idx < rules.length) {
        rules.splice(idx, 1);
        if (!rules.length) rules.push(createEmptyMoveRule());
        f.page = 1;
        persistIfBoxScope(scope);
        refreshCustomPanels({ rebuildBox: true, updateRoster: false, updateResult: false });
      }
      return true;
    }

    const mfClearBtn = target.closest("[data-mf-clear]");
    if (mfClearBtn && state.customState) {
      clearFilterTimers({ search: false, move: true, stat: false });
      const scope = resolveFilterScope(mfClearBtn);
      const f = getFilterForScope(scope);
      f.moveRules = [createEmptyMoveRule()];
      f.curLevelOnly = false;
      f.page = 1;
      persistIfBoxScope(scope);
      refreshCustomPanels({ rebuildBox: true, updateRoster: false, updateResult: false });
      return true;
    }

    if (target.closest("[data-custom-close-box-picker]")) {
      closeBoxPicker();
      return true;
    }

    if (target.closest("[data-close-box-modal]")) {
      closeBoxModal();
      return true;
    }

    if (target.closest("[data-custom-goto-box]") && !state.busy) {
      closeBoxPicker();
      openBoxModal({ triggerEl: target.closest("[data-custom-goto-box]") });
      return true;
    }

    if (target.closest("[data-custom-goto-battle]") && !state.busy) {
      closeBoxPicker();
      closeBoxModal();
      switchCustomSubMode?.(getCustomBattleModeKey());
      return true;
    }

    if (target.closest("[data-custom-clipboard-import]") && !state.busy) {
      triggerClipboardBoxImport(resultRoot);
      return true;
    }

    const shinyPresetBtn = target.closest("[data-custom-shiny-preset]");
    if (shinyPresetBtn && applyShinyPreset(shinyPresetBtn.getAttribute("data-custom-shiny-preset"), resultRoot)) {
      refreshCustomPanels({ updateRoster: false, updateResult: true });
      return true;
    }

    const expandBtn = target.closest("[data-custom-toggle-expand]");
    if (expandBtn) {
      const uid = expandBtn.getAttribute("data-custom-toggle-expand");
      const rowEl = expandBtn.closest(".custom-mon-row");
      if (uid && rowEl && state.expandedCustomMonUids) {
        const nextOpen = !state.expandedCustomMonUids.has(uid);
        if (nextOpen) state.expandedCustomMonUids.add(uid);
        else state.expandedCustomMonUids.delete(uid);
        rowEl.classList.toggle("is-expanded", nextOpen);
        const drawerEl = rowEl.querySelector(".custom-slot-drawer");
        if (drawerEl) drawerEl.hidden = !nextOpen;
        expandBtn.setAttribute("aria-expanded", nextOpen ? "true" : "false");
        expandBtn.textContent = nextOpen ? "收起" : "微调";
      }
      return true;
    }

    if (target.closest("[data-custom-upload-box]") && !state.busy) {
      const fileInp =
        resultRoot?.querySelector?.("#custom-box-file") || document.getElementById("custom-box-file");
      fileInp?.click();
      return true;
    }

    if (target.closest("[data-custom-run-sim]") && !state.busy) {
      state.rosterManuallyEdited = true;
      handleRunCalculation({ forceCustomSim: true });
      return true;
    }

    if (target.closest("[data-custom-import-box]") && !state.busy && state.customState) {
      const pasteEl =
        resultRoot?.querySelector?.("#custom-box-paste") || document.getElementById("custom-box-paste");
      const rawText = pasteEl ? pasteEl.value : state.customState.pasteText || "";
      importBoxMarkdownText(rawText, resultRoot);
      return true;
    }

    if (target.closest("[data-custom-clear-paste]") && !state.busy && state.customState) {
      state.customImportOpen = true;
      state.customState.pasteText = "";
      state.customImportFeedback = "";
      const pasteEl =
        resultRoot?.querySelector?.("#custom-box-paste") || document.getElementById("custom-box-paste");
      if (pasteEl) pasteEl.value = "";
      const fbEl =
        resultRoot?.querySelector?.("#custom-import-feedback") || document.getElementById("custom-import-feedback");
      if (fbEl) fbEl.textContent = "";
      return true;
    }

    const boxToggleBtn = target.closest("[data-box-toggle-uid]");
    if (boxToggleBtn && !state.busy && state.customState) {
      const uid = boxToggleBtn.getAttribute("data-box-toggle-uid");
      const boxMon = state.customState.importedBox?.find((m) => m.uid === uid);
      if (boxMon) {
        const inReplaceMode =
          pickerReplaceSlotIdx !== null &&
          Boolean(getBoxPickerDialog()?.open) &&
          !isCustomBoxManager() &&
          Boolean(state.customState.roster?.[pickerReplaceSlotIdx]);
        if (inReplaceMode) {
          const slotIdx = pickerReplaceSlotIdx;
          const otherIdx = state.customState.roster.findIndex((r, i) => i !== slotIdx && r.boxUid === uid);
          if (otherIdx >= 0) {
            [state.customState.roster[slotIdx], state.customState.roster[otherIdx]] = [
              state.customState.roster[otherIdx],
              state.customState.roster[slotIdx],
            ];
          } else {
            const cur = state.customState.roster[slotIdx];
            state.customState.roster[slotIdx] = createCustomMonEntry(boxMon.id, {
              uid: cur.uid,
              enabled: cur.enabled !== false,
              boxUid: boxMon.uid,
              level: boxMon.level,
              rank: boxMon.rank,
              shiny: boxMon.shiny,
              taste: boxMon.taste,
              ban: Array.isArray(boxMon.ban) ? [...boxMon.ban] : [],
              ...(boxMon.reg ? { reg: boxMon.reg } : {}),
            });
          }
          closeBoxPicker();
        } else {
          const existIdx = state.customState.roster.findIndex((r) => r.boxUid === uid);
          if (existIdx >= 0) {
            state.customState.roster.splice(existIdx, 1);
          } else {
            state.customState.roster.push(
              createCustomMonEntry(boxMon.id, {
                boxUid: boxMon.uid,
                level: boxMon.level,
                rank: boxMon.rank,
                shiny: boxMon.shiny,
                taste: boxMon.taste,
                ban: Array.isArray(boxMon.ban) ? [...boxMon.ban] : [],
                ...(boxMon.reg ? { reg: boxMon.reg } : {}),
                enabled: true,
              })
            );
          }
        }
        state.rosterManuallyEdited = true;
        saveCustomSimState(state.customState);
        markCustomResultStale();
        refreshCustomPanels({ updateBoxList: true, updateRoster: true, updateResult: true });
      }
      return true;
    }

    const tplPickBtn = target.closest("[data-picker-tpl-id]");
    if (tplPickBtn && !state.busy && state.customState) {
      const tplId = Math.trunc(Number(tplPickBtn.getAttribute("data-picker-tpl-id")));
      if (state.gameData?.pokemonById?.has(tplId)) {
        const inReplaceMode =
          pickerReplaceSlotIdx !== null &&
          Boolean(getBoxPickerDialog()?.open) &&
          !isCustomBoxManager() &&
          Boolean(state.customState.roster?.[pickerReplaceSlotIdx]);
        if (inReplaceMode) {
          const cur = state.customState.roster[pickerReplaceSlotIdx];
          state.customState.roster[pickerReplaceSlotIdx] = createCustomMonEntry(tplId, {
            uid: cur.uid,
            enabled: cur.enabled !== false,
            boxUid: "",
            unequipFromMegaId: 0,
            level: 100,
            rank: 0,
            shiny: false,
            taste: null,
            ban: [],
          });
          closeBoxPicker();
        } else {
          let existIdx = -1;
          for (let i = state.customState.roster.length - 1; i >= 0; i--) {
            const r = state.customState.roster[i];
            if (!r.boxUid && Number(r.id) === tplId) {
              existIdx = i;
              break;
            }
          }
          if (existIdx >= 0) {
            state.customState.roster.splice(existIdx, 1);
          } else {
            state.customState.roster.push(
              createCustomMonEntry(tplId, {
                boxUid: "",
                unequipFromMegaId: 0,
                level: 100,
                rank: 0,
                shiny: false,
                taste: null,
                ban: [],
                enabled: true,
              })
            );
          }
        }
        state.rosterManuallyEdited = true;
        saveCustomSimState(state.customState);
        markCustomResultStale();
        refreshCustomPanels({ updateBoxList: true, updateRoster: true, updateResult: true });
      }
      return true;
    }

    const boxPageBtn = target.closest("[data-box-page]");
    if (boxPageBtn && !boxPageBtn.disabled && !state.busy && state.customState) {
      const scope = resolveFilterScope(boxPageBtn);
      const f = getFilterForScope(scope);
      const nextPage = Math.max(1, Math.trunc(Number(boxPageBtn.getAttribute("data-box-page")) || 1));
      f.page = nextPage;
      persistIfBoxScope(scope);
      refreshCustomPanels({ updateBoxList: true, updateRoster: false, updateResult: false });
      return true;
    }

    const clearPillBtn = target.closest("[data-box-clear-pill]");
    if (clearPillBtn && !state.busy && state.customState) {
      const scope = resolveFilterScope(clearPillBtn);
      const f = getFilterForScope(scope);
      const key = clearPillBtn.getAttribute("data-box-clear-pill");
      const def = createDefaultBoxFilter();
      if (key && key.startsWith("statRule:")) {
        clearFilterTimers({ search: false, move: false, stat: true });
        const idx = Number(key.slice("statRule:".length));
        const rules = ensureStatRulesArray(scope);
        if (idx >= 0 && idx < rules.length) {
          rules.splice(idx, 1);
          if (!rules.length) rules.push(createEmptyStatRule());
        }
        f.page = 1;
        persistIfBoxScope(scope);
        refreshCustomPanels({ rebuildBox: true, updateRoster: false, updateResult: false });
      } else if (key && key.startsWith("moveRule:")) {
        clearFilterTimers({ search: false, move: true, stat: false });
        const idx = Number(key.slice("moveRule:".length));
        const rules = ensureMoveRulesArray(scope);
        if (idx >= 0 && idx < rules.length) {
          rules.splice(idx, 1);
          if (!rules.length) rules.push(createEmptyMoveRule());
        }
        f.page = 1;
        persistIfBoxScope(scope);
        refreshCustomPanels({ rebuildBox: true, updateRoster: false, updateResult: false });
      } else if (key && key in def) {
        if (key === "q") clearFilterTimers({ search: true, move: false, stat: false });
        if (key === "curLevelOnly") clearFilterTimers({ search: false, move: true, stat: false });
        f[key] = def[key];
        if (key === "type") f.type2 = "";
        f.page = 1;
        persistIfBoxScope(scope);
        refreshCustomPanels({ rebuildBox: true, updateRoster: false, updateResult: false });
      }
      return true;
    }

    const resetFiltersBtn = target.closest("[data-box-reset-filters]");
    if (resetFiltersBtn && !state.busy && state.customState) {
      clearFilterTimers();
      const scope = resolveFilterScope(resetFiltersBtn);
      if (scope === "picker") {
        pickerFilter = createDefaultBoxFilter();
      } else {
        state.customState.boxFilter = createDefaultBoxFilter();
        saveCustomSimState(state.customState);
      }
      refreshCustomPanels({ rebuildBox: true, updateRoster: false, updateResult: false });
      return true;
    }

    if (target.closest("[data-custom-clear-selected]") && !state.busy && state.customState) {
      state.customState.roster = [];
      state.rosterManuallyEdited = false;
      state.customState.ignoreLegality = false;
      saveCustomSimState(state.customState);
      markCustomResultStale();
      refreshCustomPanels({ updateBoxList: true, updateRoster: true, updateResult: true });
      setStatus("已清空当前上场阵容");
      return true;
    }

    if (target.closest("[data-custom-clear-box]") && !state.busy && state.customState) {
      clearFilterTimers();
      state.customState.importedBox = [];
      state.customState.importedLoans = [];
      state.customState.ownedMegaStones = null;
      state.customState.ownedPlates = null;
      state.customState.regionProgress = null;
      state.customState.ugExcludedUids = [];
      state.customState.towerBans = {};
      state.customState.boxFilter = createDefaultBoxFilter();
      state.customImportFeedback = "";
      for (const r of state.customState.roster) r.boxUid = "";
      saveCustomSimState(state.customState);
      markCustomResultStale();
      if (isGlobalBoxModalOpen()) {
        const bodyEl = document.getElementById("global-box-dialog-body");
        if (bodyEl) {
          bodyEl.innerHTML = renderCustomBoxManagerHtml({
            customState: state.customState,
            modeCtx: getCustomModeCtx(),
            gameData: state.gameData,
            importOpen: false,
          });
        }
      }
      refreshCustomPanels({ rebuildBox: true, updateRoster: true, updateResult: true });
      setStatus("已清空已导入的 BOX");
      return true;
    }

    if (target.closest("[data-ug-mark-team-used]") && !state.busy && state.customState) {
      const modeCtx = getCustomModeCtx();
      const plan = resolveCustomModeTeamPlan(state.customState, modeCtx, state.gameData);
      const validSet = new Set((state.customState.importedBox || []).map((m) => m.uid));
      const toAdd = plan.selectedMons.map((m) => m.boxUid).filter((uid) => uid && validSet.has(uid));
      if (toAdd.length) {
        const nextSet = new Set(Array.isArray(state.customState.ugExcludedUids) ? state.customState.ugExcludedUids : []);
        let added = 0;
        for (const uid of toAdd) {
          if (!nextSet.has(uid)) {
            nextSet.add(uid);
            added++;
          }
        }
        state.customState.ugExcludedUids = [...nextSet];
        saveCustomSimState(state.customState);
        refreshCustomPanels({ updateBoxList: true, updateRoster: true, updateResult: false });
        setStatus(
          added > 0
            ? `已将当前 ${added} 只地下探险队员标记为今日已出战（共排除 ${nextSet.size} 只）`
            : "当前出战队员均已在今日已用列表中"
        );
      } else {
        setStatus("当前阵容中无来自 BOX 的队员可标记；请先添加 BOX 队员或自动配队");
      }
      return true;
    }

    const ugToggleBtn = target.closest("[data-ug-toggle-used-uid]");
    if (ugToggleBtn && !state.busy && state.customState) {
      const uid = ugToggleBtn.getAttribute("data-ug-toggle-used-uid");
      if (uid) {
        const nextSet = new Set(Array.isArray(state.customState.ugExcludedUids) ? state.customState.ugExcludedUids : []);
        const nowExcluded = !nextSet.has(uid);
        if (nowExcluded) nextSet.add(uid);
        else nextSet.delete(uid);
        state.customState.ugExcludedUids = [...nextSet];
        saveCustomSimState(state.customState);
        const modeCtx = getCustomModeCtx();
        const isUgPlanner = modeCtx?.mode === "underground" && modeCtx?.ugSubMode === "planner";
        if (isUgPlanner) markCustomResultStale();
        refreshCustomPanels({ updateBoxList: true, updateRoster: true, updateResult: isUgPlanner });
        setStatus(
          nowExcluded
            ? `已标记为今日已出战（共排除 ${nextSet.size} 只）`
            : `已取消今日已出战标记（当前排除 ${nextSet.size} 只）`
        );
      }
      return true;
    }

    if (target.closest("[data-ug-clear-used]") && !state.busy && state.customState) {
      state.customState.ugExcludedUids = [];
      saveCustomSimState(state.customState);
      const modeCtx = getCustomModeCtx();
      const isUgPlanner = modeCtx?.mode === "underground" && modeCtx?.ugSubMode === "planner";
      if (isUgPlanner) markCustomResultStale();
      refreshCustomPanels({ updateBoxList: true, updateRoster: true, updateResult: isUgPlanner });
      setStatus("已清空地下探险今日已出战列表");
      return true;
    }

    if (target.closest("[data-custom-auto-team]") && !state.busy && state.customState && state.workerPool) {
      return triggerAutoBuildTeam();
    }

    const copyCustomBtn = target.closest("[data-copy-custom-team]");
    if (copyCustomBtn && !copyCustomBtn.disabled && state.customState) {
      const modeCtx = getCustomModeCtx();
      const plan = resolveCustomModeTeamPlan(state.customState, modeCtx, state.gameData);
      if (plan.selectedMons.length) {
        const resModeKey = resolveCustomResultModeKey(modeCtx);
        const tb =
          state.customBundle && state.customModeKey === resModeKey
            ? state.customBundle
            : {
                tier: "custom",
                label: "自定义阵容",
                title: modeCtx.title,
                team: plan.selectedMons,
                sim: null,
              };
        const text = formatTierTeamText({
          title: modeCtx.title,
          modeKey: modeCtx.mode,
          tierBundle: tb,
          gameData: state.gameData,
        });
        copyWithFeedback(copyCustomBtn, text, "已复制自定义阵容到剪贴板");
      }
      return true;
    }

    if (target.closest("[data-custom-clear-roster]") && !state.busy && state.customState) {
      state.customState.roster = getDefaultCustomRoster(state.gameData);
      state.customState.ignoreLegality = false;
      state.customImportFeedback = "";
      saveCustomSimState(state.customState);
      markCustomResultStale();
      refreshCustomPanels({ updateBoxList: true, updateRoster: true, updateResult: true });
      setStatus("已重置默认阵容");
      return true;
    }

    const moveBtn = target.closest("[data-custom-move]");
    if (moveBtn && !state.busy && state.customState) {
      const idx = Number(moveBtn.getAttribute("data-custom-move"));
      const dir = Number(moveBtn.getAttribute("data-dir")) || 0;
      const roster = state.customState.roster;
      const nextIdx = idx + dir;
      if (idx >= 0 && nextIdx >= 0 && idx < roster.length && nextIdx < roster.length) {
        [roster[idx], roster[nextIdx]] = [roster[nextIdx], roster[idx]];
        state.rosterManuallyEdited = true;
        saveCustomSimState(state.customState);
        markCustomResultStale();
        refreshCustomPanels({ updateBoxList: true, updateRoster: true, updateResult: true });
      }
      return true;
    }

    const delBtn = target.closest("[data-custom-del]");
    if (delBtn && !state.busy && state.customState) {
      const idx = Number(delBtn.getAttribute("data-custom-del"));
      if (idx >= 0 && idx < state.customState.roster.length) {
        state.customState.roster.splice(idx, 1);
        state.rosterManuallyEdited = state.customState.roster.length > 0;
        saveCustomSimState(state.customState);
        markCustomResultStale();
        refreshCustomPanels({
          updateBoxList: true,
          updateRoster: true,
          updateResult: true,
        });
      }
      return true;
    }

    const toggleBanBtn = target.closest("[data-custom-toggle-ban]");
    if (toggleBanBtn && !toggleBanBtn.disabled && !state.busy && state.customState) {
      const idx = Number(toggleBanBtn.getAttribute("data-custom-toggle-ban"));
      const moveKey = toggleBanBtn.getAttribute("data-move-key");
      const mon = state.customState.roster?.[idx];
      if (mon && moveKey) {
        const sp = state.gameData?.pokemonById?.get(Number(mon.id));
        const nextSet = new Set(mon.ban || []);
        if (nextSet.has(moveKey)) {
          nextSet.delete(moveKey);
        } else {
          nextSet.add(moveKey);
          if (sp && !hasEffectiveDamagingMove(sp, mon.level, [...nextSet], state.gameData)) {
            setStatus("至少保留 1 个有效伤害招式，无法禁用");
            return true;
          }
        }
        mon.ban = [...nextSet];
        state.rosterManuallyEdited = true;
        saveCustomSimState(state.customState);
        markCustomResultStale();
        refreshCustomPanels({ updateRoster: true, updateResult: true });
      }
      return true;
    }

    const toggleTowerBanBtn = target.closest("[data-tower-toggle-ban]");
    if (toggleTowerBanBtn && !toggleTowerBanBtn.disabled && !state.busy && state.customState) {
      const boxUid = toggleTowerBanBtn.getAttribute("data-tower-toggle-ban");
      const moveKey = toggleTowerBanBtn.getAttribute("data-move-key");
      const { fullBox } = buildTowerClimbRoster(state.customState, state.gameData, {
        lv100: Boolean(state.customState.autoTeamLv100),
      });
      const mon = fullBox.find((m) => (m.boxUid || m.uid) === boxUid);
      if (mon && moveKey) {
        const sp = state.gameData?.pokemonById?.get(Number(mon.id));
        const nextSet = new Set(mon.ban || []);
        if (nextSet.has(moveKey)) {
          nextSet.delete(moveKey);
        } else {
          nextSet.add(moveKey);
          if (sp && !hasEffectiveDamagingMove(sp, mon.level, [...nextSet], state.gameData)) {
            setStatus("至少保留 1 个有效伤害招式，无法禁用");
            return true;
          }
        }
        const nextBans = { ...(state.customState.towerBans || {}) };
        if (nextSet.size > 0) nextBans[boxUid] = [...nextSet];
        else delete nextBans[boxUid];
        state.customState.towerBans = nextBans;
        state.rosterManuallyEdited = true;
        saveCustomSimState(state.customState);
        markCustomResultStale();
        refreshCustomPanels({ updateRoster: true, updateResult: true });
      }
      return true;
    }

    if (target.closest("[data-tower-clear-bans]") && !state.busy && state.customState) {
      state.customState.towerBans = {};
      state.rosterManuallyEdited = true;
      saveCustomSimState(state.customState);
      markCustomResultStale();
      refreshCustomPanels({ updateRoster: true, updateResult: true });
      setStatus("已清空对战塔前排变化技禁用");
      return true;
    }

    const optBanBtn = target.closest("[data-custom-opt-bans]");
    if (optBanBtn && !state.busy && state.customState && state.workerPool) {
      const modeCtx = getCustomModeCtx();
      const validation = validateCustomRoster(state.customState, modeCtx, state.gameData);
      if (!validation.effectiveLegal) {
        refreshCustomPanels({ updateRoster: true, updateResult: false });
        setStatus(validation.errors[0] || "当前阵容不满足模式限制");
        return true;
      }
      const beforeSpecOpts = {};
      const beforeTeam = validation.plan.selectedMons.map((m) =>
        toEngineMonSpec(m, state.customState, state.gameData, beforeSpecOpts)
      );
      const resModeKey = resolveCustomResultModeKey(modeCtx);
      const prevBundleSim =
        state.customBundle && state.customModeKey === resModeKey && !state.customResultStale
          ? state.customBundle.sim
          : null;
      const reqSeq = ++state.calcSeq;
      const snapCfg = structuredClone(state.modeConfig);
      setBusy(true, "正在优化变化技禁用...");
      setStatus("正在评估并优化当前队伍的变化技禁用组合...");
      const readyPromise = state.engineReady
        ? Promise.resolve()
        : (() => {
            setStatus("正在准备计算引擎...");
            return ensureEngineReady();
          })();
      readyPromise
        .then(() => {
          if (reqSeq !== state.calcSeq) return null;
          return autoOptimizeCustomBans({
            customState: state.customState,
            modeCtx,
            cfgSnapshot: snapCfg,
            gameData: state.gameData,
            workerPool: state.workerPool,
            onProgress: (msg) => {
              if (reqSeq === state.calcSeq) setStatus(msg);
            },
          });
        })
        .then(async (optRes) => {
          if (!optRes || reqSeq !== state.calcSeq) return;
          if (optRes.isTowerFullBox) {
            state.customState.towerBans = optRes.towerBans || {};
          } else {
            state.customState.roster = optRes.roster;
          }
          state.rosterManuallyEdited = true;
          saveCustomSimState(state.customState);
          const bundle = await runCustomSimulation({
            customState: state.customState,
            modeCtx,
            cfgSnapshot: snapCfg,
            gameData: state.gameData,
            workerPool: state.workerPool,
            baselineTeam: beforeTeam,
          });
          if (reqSeq !== state.calcSeq) return;
          state.customBundle = bundle;
          state.customModeKey = resolveCustomResultModeKey(modeCtx);
          state.customResultStale = false;
          state.customReplayKind = resolvePreferredReplayKind(bundle?.sim, "win");
          refreshCustomPanels({ updateRoster: true, updateResult: true });
          onSimComplete?.();
          const gain = prevBundleSim
            ? compareBanOptimizationGain(modeCtx.mode, prevBundleSim, bundle.sim, {
                speedFarm: Boolean(modeCtx.speedFarm),
                teamSize: modeCtx.mode === "raid" ? 6 : beforeTeam.length || 6,
                multiNonGauntlet: !modeCtx.gauntlet && (modeCtx.battles?.length || 0) > 1,
              })
            : bundle.banOptAlert;
          const gainTxt =
            gain && (gain.improved || gain.deltaText)
              ? `，${gain.metricLabel} ${gain.beforeText} → ${gain.afterText}（${gain.deltaText}）`
              : "";
          setStatus(
            optRes.note ||
              (optRes.changedCount > 0
                ? `已完成变化技优化（调整 ${optRes.changedCount} 项${gainTxt}）并更新模拟结果`
                : "当前变化技设置已为最优并更新模拟结果")
          );
        })
        .catch((err) => {
          console.error(err);
          if (reqSeq === state.calcSeq) setStatus(`优化失败：${err?.message || String(err)}`);
        })
        .finally(() => {
          if (reqSeq === state.calcSeq) {
            setBusy(false, defaultRunButtonText(state.topTab));
          }
        });
      return true;
    }

    return false;
  }

  return {
    markCustomResultStale,
    refreshCustomPanels,
    renderCustomOutput,
    importTeamToCustomSim,
    importBoxMarkdownText,
    triggerClipboardBoxImport,
    openBoxModal,
    closeBoxModal,
    isGlobalBoxModalOpen,
    openBoxPicker,
    closeBoxPicker,
    installMoveAutocompleteOn,
    triggerAutoBuildTeam,
    triggerUndergroundPlan,
    handleFormChange,
    handleFormClick,
    handleResultInput,
    handlePickerKeydown,
    handleResultChange,
    handleResultClick,
  };
}
