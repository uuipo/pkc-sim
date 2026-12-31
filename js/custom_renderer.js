/**
 * 自定义阵容模拟（Tab 2）侧栏、阵容编辑卡、BOX 网格与结果区 HTML 渲染模块。
 */

import { ALL_TYPES, REGION_LABELS_ZH as MODE_REGION_LABELS_ZH, TASTE_LABELS_ZH, TYPE_LABELS_ZH } from "./modes.js?v=20270101d";
import { renderStrategyControlHtml } from "./controls_renderer.js?v=20270101d";
import { monImgHtml } from "./sprites.js?v=20270101d";
import { renderActiveTierDetailHtml } from "./tier_renderer.js?v=20270101d";
import { clampInt, compareDexOrder, esc, fmtNum, formatDexBadgeCode, formatDexId } from "./utils.js?v=20270101d";
import {
  BOX_SORT_OPTIONS,
  FRIEND_LOAN_MODES,
  GREASYFORK_HELPER_URL,
  ROMAN_RANKS,
  SHINY_DEX_REGIONS,
  TASTE_STAT_KEYS,
  TASTE_STAT_LABELS,
  formatShinyBonusSummary,
  getLearnableStatusMoves,
  getSpeciesShinyDexRegion,
  hasEffectiveDamagingMove,
  normalizeBoxFilter,
  normalizeShinyBonusByRegion,
  normalizeUgPlannerState,
} from "./custom_box.js?v=20270101d";
import { resolveCustomModeTeamPlan } from "./custom_engine.js?v=20270101d";
import { formatUndergroundGeodeBreakdownZh } from "./underground_planner.js?v=20270101d";
import {
  REGION_FILTER_OPTIONS,
  REGION_LABELS_ZH,
  buildDexFormAliases,
  countActiveMoveRules,
  countActiveStatRules,
  describeMoveRule,
  describeRarityFilter,
  describeStatRule,
  describeTypePairFilter,
  ensureActiveMovesDatalist,
  evaluateEntryAgainstStatRules,
  evaluateLearnsetAgainstMoveRules,
  formatMoveChipHtml,
  getActiveMoveIndex,
  isMoveRuleActive,
  isStatRuleActive,
  matchesRarityFilter,
  matchesSearchTokens,
  matchesTypePairFilter,
  renderMoveFilterControlsHtml,
  renderRaritySelectOptionsHtml,
  renderStatFilterControlsHtml,
  renderType2OptionsHtml,
  tokenizeSearchQuery,
} from "./mon_filter.js?v=20270101d";

const WEATHER_LABELS_ZH = {
  sun: "大晴天",
  sunny: "大晴天",
  rain: "下雨",
  sandstorm: "沙暴",
  sand: "沙暴",
  hail: "冰雹",
  snow: "冰雹",
  fog: "浓雾",
  wind: "强风",
};

export function buildStageIntelItems(modeCtx, gameData) {
  if (!modeCtx || !gameData) return [];
  const items = [];
  const mode = modeCtx.mode;

  // 1. 敌方属性 / 关卡主题
  if (mode === "candy") {
    const m = /\[(.+?)属性日/.exec(modeCtx.title || "");
    const tLabel = m ? `${m[1]}属性专场` : "单属性爬塔";
    items.push({
      kind: "type",
      label: `${tLabel} · 敌方池 #001–#${modeCtx.candyMaxDex || 721}`,
    });
  } else if (mode === "tower") {
    const themes = Array.isArray(modeCtx.towerEffectiveThemes) && modeCtx.towerEffectiveThemes.length === 2
      ? `首段 ${TYPE_LABELS_ZH[modeCtx.towerEffectiveThemes[0]] || ""}+${TYPE_LABELS_ZH[modeCtx.towerEffectiveThemes[1]] || ""} · 每 10 层轮换`
      : "每 10 层双属性轮换";
    items.push({
      kind: "type",
      label: `3v3 连续接力 · ${themes}`,
    });
  } else if (mode === "underground") {
    const ugObj = modeCtx.ugThemeObj;
    const tStr = (ugObj?.types || []).map((t) => TYPE_LABELS_ZH[t] || t).join("/");
    items.push({
      kind: "type",
      label: modeCtx.ugSubMode === "planner"
        ? "1–4 槽多队不重复探险 · 同主题属性享探险加成"
        : `地层主题：${ugObj?.name_zh || "坑道"}${tStr ? `（${tStr}属性加成）` : ""}`,
    });
  } else if (mode === "bloc") {
    const bsp = gameData.pokemonById?.get(Number(modeCtx.blocBossId));
    const tStr = (bsp?.types || []).map((t) => TYPE_LABELS_ZH[t] || t).join("/");
    const tasteZh = TASTE_LABELS_ZH[modeCtx.blocTaste] || modeCtx.blocTaste || "";
    items.push({
      kind: "type",
      label: `敌方属性：${tStr || "一般"}${tasteZh ? ` · ${tasteZh}` : ""}`,
    });
  } else if (mode === "world_boss") {
    items.push({
      kind: "type",
      label: "敌方无属性克制 · 吃单只最高物/特攻与总战力续时",
    });
  } else if (Array.isArray(modeCtx.battles) && modeCtx.battles.length > 0) {
    const battles = modeCtx.battles;
    if (battles.length === 1 && Array.isArray(battles[0].enemies) && battles[0].enemies.length === 1) {
      const foeId = Number(battles[0].enemies[0].id);
      const foeSp = gameData.pokemonById?.get(foeId);
      const tStr = (foeSp?.types || []).map((t) => TYPE_LABELS_ZH[t] || t).join("/");
      if (tStr) {
        items.push({ kind: "type", label: `敌方属性：${tStr}` });
      }
    } else {
      const typeCounts = new Map();
      let foeTotal = 0;
      for (const b of battles) {
        for (const e of b.enemies || []) {
          foeTotal++;
          const sp = gameData.pokemonById?.get(Number(e.id));
          for (const t of sp?.types || []) {
            typeCounts.set(t, (typeCounts.get(t) || 0) + 1);
          }
        }
      }
      const sortedTypes = [...typeCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([t]) => TYPE_LABELS_ZH[t] || t);
      if (sortedTypes.length > 0) {
        const topTxt = sortedTypes.slice(0, 4).join("/");
        const moreTxt = sortedTypes.length > 4 ? ` 等${sortedTypes.length}系` : "";
        items.push({
          kind: "type",
          label: `敌方属性：${topTxt}${moreTxt}（${battles.length}战${foeTotal ? `/${foeTotal}只` : ""}）`,
        });
      }
    }
  }

  // 2. 场地天气乘区
  if (Array.isArray(modeCtx.battles) && modeCtx.battles.length > 0) {
    const weatherSummaries = [];
    const seenW = new Set();
    for (const b of modeCtx.battles) {
      const wKey = b?.weather;
      const wDmg =
        b?.weather_damage ||
        (wKey ? gameData.config?.WEATHER?.TYPES?.[wKey]?.damage : null);
      if (!wKey && !wDmg) continue;
      const multParts = [];
      if (wDmg && typeof wDmg === "object") {
        for (const [tk, mult] of Object.entries(wDmg)) {
          const num = Number(mult);
          if (Number.isFinite(num) && Math.abs(num - 1) > 1e-3) {
            multParts.push(`${TYPE_LABELS_ZH[tk] || tk}×${fmtNum(num, num * 10 % 1 === 0 ? 1 : 2)}`);
          }
        }
      }
      const wName = WEATHER_LABELS_ZH[wKey] || wKey || "场地修正";
      const sig = `${wName}:${multParts.join(",")}`;
      if (!seenW.has(sig)) {
        seenW.add(sig);
        weatherSummaries.push(multParts.length ? `${wName}（${multParts.join(" / ")}）` : wName);
      }
    }
    if (weatherSummaries.length === 1) {
      items.push({ kind: "weather", label: `天气乘区：${weatherSummaries[0]}` });
    } else if (weatherSummaries.length > 1) {
      items.push({
        kind: "weather",
        label: `多天气场地：${weatherSummaries.slice(0, 2).join("；")}${weatherSummaries.length > 2 ? " 等" : ""}`,
      });
    }
  }

  // 3. 升阶光环 / 精英阶位
  if (modeCtx.hasRankAura) {
    items.push({
      kind: "aura",
      label: "升阶光环生效：非异色升阶强化敌方，异色免疫",
    });
  } else if (Number(modeCtx.eliteTier) > 0) {
    const t = Number(modeCtx.eliteTier);
    const tLabel = t === 6 ? "✦ 异色阶" : `${ROMAN_RANKS[Math.min(5, t)]} 阶`;
    items.push({
      kind: "elite",
      label: `精英基准：${tLabel}`,
    });
  }

  // 4. 传说与超级进化编队限制
  if (mode === "tower") {
    items.push({ kind: "cap", label: "编队限制：全盒同单品去重 · 独一无二禁入" });
  } else if (mode === "world_boss") {
    items.push({ kind: "cap", label: "编队限制：3队×6只今日不可重用 · 每队限1超级与同源形态" });
  } else {
    const legCap =
      modeCtx.maxLegends === 0
        ? "禁传说/幻之"
        : modeCtx.maxLegends > 0
          ? `限 ${modeCtx.maxLegends} 只传说`
          : "不限传说";
    const candyNoMega =
      mode === "candy" &&
      Number(modeCtx.allyMaxDexId) > 0 &&
      Number(modeCtx.allyMaxDexId) < (gameData.maxImplementedDex || 721);
    const megaCap = modeCtx.isStoryChapter
      ? `等级上限 Lv.${modeCtx.levelCap || 100}`
      : candyNoMega
        ? "该进度无超级进化"
        : "限 1 只超级进化";
    const sizeCap = modeCtx.teamSize && modeCtx.teamSize !== 6 ? `${modeCtx.teamSize} 只上阵 · ` : "";
    items.push({ kind: "cap", label: `${sizeCap}${legCap} · ${megaCap}` });
  }

  return items;
}

export function renderStageWorkspaceHeaderHtml({
  modeCtx,
  gameData,
  activeView = "box",
  hasBox = false,
  boxCount = 0,
  supportsPublicTiers = true,
}) {
  const intelItems = buildStageIntelItems(modeCtx, gameData);
  const intelHtml = intelItems
    .map((it) => `<span class="stage-intel-chip is-${esc(it.kind)}">${esc(it.label)}</span>`)
    .join("");
  const boxBadgeText = hasBox ? `已导 ${boxCount}` : "微调模拟";
  const publicDisabledReason =
    modeCtx?.mode === "story"
      ? "主线公共开荒路线请点击顶栏「地区开荒演进」"
      : modeCtx?.mode === "tower"
        ? "对战塔按个人整盒顺位接力参战，仅提供个人 BOX 顺位与冲层模拟"
        : "";
  const storyHintHtml =
    modeCtx?.mode === "story"
      ? `<button type="button" class="btn btn-xs btn-outline stage-goto-prog-btn" data-goto-progression="1">查看公共开荒演进路线 →</button>`
      : "";

  return `
    <header class="stage-workspace-hdr pane-card" aria-label="当前关卡情报与视角切换">
      <div class="stage-workspace-top">
        <div class="stage-title-block">
          <h2 class="stage-main-title">${esc(modeCtx?.title || "关卡配队与模拟")}</h2>
          <div class="stage-intel-bar" aria-label="关卡敌方情报与编队限制">
            ${intelHtml}
          </div>
        </div>
        <div class="stage-view-switcher-wrap">
          ${storyHintHtml}
          <div class="stage-view-switcher" role="tablist" aria-label="配队视角切换">
            <button
              type="button"
              role="tab"
              class="stage-view-tab ${activeView === "box" ? "is-active" : ""}"
              data-stage-view="box"
              aria-selected="${activeView === "box" ? "true" : "false"}"
            >
              <span>我的 BOX 配队与微调</span>
              <span class="stage-view-badge ${hasBox ? "has-box" : ""}">${esc(boxBadgeText)}</span>
            </button>
            <button
              type="button"
              role="tab"
              class="stage-view-tab ${activeView === "public" ? "is-active" : ""}"
              data-stage-view="public"
              aria-selected="${activeView === "public" ? "true" : "false"}"
              ${supportsPublicTiers ? "" : `disabled title="${esc(publicDisabledReason)}"`}
            >
              <span>三档公共参考作业</span>
              ${supportsPublicTiers ? `<span class="stage-view-badge">平民/中配/高配</span>` : `<span class="stage-view-badge">仅个人BOX</span>`}
            </button>
          </div>
        </div>
      </div>
    </header>
  `;
}

export function renderCustomSidebarHtml(
  customState,
  gameData = null,
  strategyMeta = null,
  options = {}
) {
  const isUgPlanner = Boolean(options?.isUgPlanner);
  const runs = clampInt(customState?.simRuns ?? 200, 20, 1000, 200);
  const boxCount = Array.isArray(customState?.importedBox) ? customState.importedBox.length : 0;
  const loanCount = Array.isArray(customState?.importedLoans) ? customState.importedLoans.length : 0;
  const loanModeSupported = isUgPlanner || FRIEND_LOAN_MODES.includes(String(options?.modeKey || ""));
  const availLoanCount = Array.isArray(customState?.importedLoans)
    ? customState.importedLoans.filter((l) => l && l.available !== false).length
    : 0;
  const loanToggleHtml =
    loanModeSupported && availLoanCount > 0
      ? `
    <label class="filter-chip custom-sidebar-loans" title="基于 BOX 自动配队 / 地下通道多槽统筹时，是否把好友借出的宠物一起参与（游戏规则：每支队伍最多借 1 只；地下通道借入的槽位回程碎片/道具按友谊等级 +3~15%，晶洞不变）">
      <input type="checkbox" data-custom-use-loans="1" ${customState?.useFriendLoans !== false ? "checked" : ""}>
      <span>使用好友借出宠物（可借 ${availLoanCount} 只）</span>
    </label>`
      : "";
  const shinySummary = formatShinyBonusSummary(customState);
  const allowUnequip = Boolean(customState?.autoTeamAllowUnequipMega);
  const searchMode = customState?.autoTeamSearchMode === "deep" ? "deep" : "standard";
  // 2027-01-01：好友借出名单（含状态：可借 / 今日已用（到巴黎 00:00 重置=借冷却） / 挖矿中（在 under 槽位队伍里） / 地区未通关）
  //   —— 只有「可借」的会参与自动配队 / 多槽统筹（导入时 available = status === "可借"）
  const loanListHtml =
    loanCount > 0
      ? (() => {
          const loans = (customState.importedLoans || [])
            .slice()
            .sort(
              (a, b) =>
                Number(b.available !== false) - Number(a.available !== false) ||
                (Number(b.bonus) || 0) - (Number(a.bonus) || 0)
            );
          const rows = loans
            .map((l) => {
              const sp = gameData?.pokemonById?.get(Number(l.id));
              const code = formatDexBadgeCode(sp || l.id, gameData);
              const nm = sp?.name_zh || sp?.name || String(l.id);
              const pct = Math.round((Number(l.bonus) || 0) * 100);
              const st = l.status || (l.available !== false ? "可借" : "不可借");
              return `<div class="loan-row${l.available !== false ? "" : " is-unavailable"}"><span class="loan-row-name">${esc(code)} ${esc(nm)}${l.shiny ? " ✨" : ""}</span><span class="loan-row-meta">${esc(l.owner || "好友")}${l.tier ? `（${esc(l.tier)}）` : ""} +${pct}%</span><span class="loan-row-status">${esc(st)}</span></div>`;
            })
            .join("");
          return `<details class="rules-fold custom-sidebar-loan-list"><summary class="rules-fold-summary"><span>好友借出名单（可借 ${availLoanCount} / 共 ${loanCount}）</span></summary><div class="loan-list">${rows}</div></details>`;
        })()
      : "";
  const strategyHtml = isUgPlanner
    ? ""
    : renderStrategyControlHtml({
        name: "ctrl-custom-strategy",
        attrName: "data-custom-strategy",
        currentStrategy: strategyMeta?.strategy || "stable",
        strategyState: strategyMeta || {
          allowed: true,
          reason: "在保证高胜率的前提下优先压低通关回合数",
        },
      });
  const runsFieldHtml = isUgPlanner
    ? ""
    : `
    <div class="field-group">
      <label for="ctrl-custom-runs">模拟场次</label>
      <select id="ctrl-custom-runs" data-custom-runs="1">
        ${[100, 200, 400, 800]
          .map((v) => `<option value="${v}" ${runs === v ? "selected" : ""}>${v} 场</option>`)
          .join("")}
      </select>
    </div>`;
  return `${runsFieldHtml}
    <div class="field-group">
      <label for="ctrl-custom-search-mode">自动配队搜索深度</label>
      <select id="ctrl-custom-search-mode" data-custom-search-mode="1">
        <option value="standard" ${searchMode === "standard" ? "selected" : ""}>标准搜索（约 1–3s）</option>
        <option value="deep" ${searchMode === "deep" ? "selected" : ""}>深度搜索（约 5–15s）</option>
      </select>
    </div>
    ${strategyHtml}
    <label class="filter-chip pc-lv100-toggle custom-sidebar-lv100" title="基于 BOX 自动配队时允许临时将低等级成员模拟提升至章节上限或 100 级，不改写原始 BOX">
      <input type="checkbox" data-custom-autoteam-lv100="1" ${customState?.autoTeamLv100 || customState?.autoTeamAllowLevelUp ? "checked" : ""}>
      <span>允许提升级别</span>
    </label>
    <label class="filter-chip pc-lv100-toggle custom-sidebar-rankup" title="基于 BOX 自动配队时允许临时模拟提升等阶（需满 100 级；升阶光环关卡保留非异色保护），不改写原始 BOX">
      <input type="checkbox" data-custom-autoteam-rankup="1" ${customState?.autoTeamAllowRankUp ? "checked" : ""}>
      <span>允许提升等阶</span>
    </label>
    ${loanToggleHtml}
    <label class="filter-chip custom-sidebar-autorun" title="勾选：打开/刷新页面（带 #s= 状态链接）时自动开始计算；不勾（默认）：进入页面不计算，点「运行」按钮才算（防止每次加载都卡）">
      <input type="checkbox" data-custom-auto-run-on-load="1" ${customState?.autoRunOnLoad === true ? "checked" : ""}>
      <span>进入页面自动计算（关闭 = 手动）</span>
    </label>
    ${loanListHtml}
    <details class="rules-fold custom-advanced-experimental"${allowUnequip ? " open" : ""}>
      <summary class="rules-fold-summary">
        <span>高级 / 实验选项</span>
      </summary>
      <div style="display:flex;flex-direction:column;gap:0.32rem;margin-block-start:0.4rem;">
        <label class="filter-chip custom-sidebar-unequip" title="v0.6.24 官方已移除取回超级石按钮，默认关闭；开启后可为 42 种常规超级进化宝可梦卸下超级石还原普通形态参与配队（不含 8 只周二传说永久超级神兽）">
          <input type="checkbox" data-custom-autoteam-unequip="1" ${allowUnequip ? "checked" : ""}>
          <span>允许自动卸石还原普通形态</span>
        </label>
        <span class="muted-note">v0.6.24 官方已移除取回超级石按钮，默认关闭</span>
      </div>
    </details>
    <div class="custom-sidebar-box-summary">
      <div class="custom-sidebar-box-info">
        <span class="custom-sidebar-box-count">${boxCount > 0 ? `已导入 BOX：${boxCount} 只` : "尚未导入 BOX"}${loanCount > 0 ? ` · 好友借出 ${loanCount} 只` : ""}</span>
        <span class="muted-note">${esc(shinySummary)}</span>
      </div>
      <button type="button" class="btn btn-xs btn-outline" data-custom-goto-box="1">
        ${boxCount > 0 ? "管理 BOX" : "导入 BOX"}
      </button>
    </div>
  `;
}

export function renderCustomShinyRegionPanelHtml(customState) {
  const byReg = normalizeShinyBonusByRegion(
    customState?.allyShinyBonusByRegion,
    customState?.allyShinyBonus ?? 0.2
  );
  const pctOptions = [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20];
  return `
    <section class="pane-card custom-shiny-panel" aria-labelledby="custom-shiny-heading">
      <div class="slider-label-row">
        <h3 id="custom-shiny-heading" class="pane-heading">地区异色图鉴加成</h3>
        <div class="custom-shiny-presets">
          <button type="button" class="btn btn-xs btn-outline" data-custom-shiny-preset="0">全0%</button>
          <button type="button" class="btn btn-xs btn-outline" data-custom-shiny-preset="20">全20%</button>
        </div>
      </div>
      <div class="custom-shiny-region-grid">
        ${SHINY_DEX_REGIONS.map((reg) => {
          const curPct = Math.round(byReg[reg.key] * 100);
          return `
            <label class="custom-shiny-reg-item">
              <span>${esc(reg.label)}</span>
              <select
                id="ctrl-custom-shiny-${reg.key}"
                data-custom-shiny-region="${reg.key}"
                aria-label="${esc(reg.label)}异色图鉴加成"
              >
                ${pctOptions
                  .map((p) => `<option value="${p}" ${curPct === p ? "selected" : ""}>+${p}%</option>`)
                  .join("")}
              </select>
            </label>
          `;
        }).join("")}
      </div>
      <p class="muted-note custom-shiny-note">超级进化形态按原物种所属地区异色图鉴加成计算；世界首领固定 +10%。</p>
    </section>
  `;
}

export function renderCustomMegaStonesPanelHtml(customState, gameData) {
  const stones = customState?.ownedMegaStones;
  if (!stones?.known || !stones.knownIds?.length) {
    return `
      <section class="pane-card mega-stones-card" aria-labelledby="mega-stones-heading">
        <div class="mega-stones-hdr">
          <h3 id="mega-stones-heading" class="pane-heading">超级石清单</h3>
          <span class="badge">未同步</span>
        </div>
        <p class="muted-note custom-shiny-note">导入包含「### 超级石」段落的完整「# 练度信息」后，将自动校验可配队的超级进化形态。</p>
      </section>
    `;
  }
  const normSet = new Set(stones.normal || []);
  const shinySet = new Set(stones.shiny || []);
  const entries = stones.knownIds.map((megaId) => {
    const sp = gameData?.pokemonById?.get(Number(megaId));
    return {
      megaId: Number(megaId),
      code: formatDexBadgeCode(sp || megaId, gameData),
      name: sp?.name_zh || sp?.name || formatDexId(megaId),
      hasN: normSet.has(Number(megaId)),
      hasS: shinySet.has(Number(megaId)),
    };
  });
  const normTotal = entries.filter((e) => e.hasN).length;
  const shinyTotal = entries.filter((e) => e.hasS).length;
  return `
    <section class="pane-card mega-stones-card" aria-labelledby="mega-stones-heading">
      <div class="mega-stones-hdr">
        <h3 id="mega-stones-heading" class="pane-heading">超级石清单</h3>
        <span class="mega-stones-summary">普通 ${normTotal}/${entries.length} · 异色 ${shinyTotal}/${entries.length}</span>
      </div>
      <div class="mega-stones-grid">
        ${entries
          .map((e) => {
            const cls = e.hasN && e.hasS ? "is-full" : e.hasN || e.hasS ? "is-partial" : "is-missing";
            return `
              <div class="mega-stone-chip ${cls}" title="${esc(`${e.code} ${e.name}｜普通：${e.hasN ? "已持有" : "未获得"} · 异色：${e.hasS ? "已持有" : "未获得"}`)}">
                <span class="mega-stone-name">${esc(`${e.code} ${e.name}`)}</span>
                <span class="mega-stone-flags">
                  <span class="${e.hasN ? "is-hit" : "is-miss"}">普${e.hasN ? "✓" : "—"}</span>
                  <span class="${e.hasS ? "is-hit" : "is-miss"}">异${e.hasS ? "✓" : "—"}</span>
                </span>
              </div>
            `;
          })
          .join("")}
      </div>
    </section>
  `;
}

function getSelectedBoxSlotMap(customState, modeCtx, gameData) {
  const map = new Map();
  const plan = resolveCustomModeTeamPlan(customState, modeCtx, gameData);
  const roster = customState?.roster || [];
  for (let i = 0; i < roster.length; i++) {
    const r = roster[i];
    if (!r.boxUid) continue;
    const activeIdx = r.enabled !== false ? plan.selectedMons.indexOf(r) : -1;
    let label = `队列 #${i + 1}`;
    if (activeIdx >= 0) {
      const suffix = Number(r.unequipFromMegaId) > 0 ? "·卸石" : "";
      label = plan.isWorldBoss
        ? `${Math.floor(activeIdx / 6) + 1}队#${(activeIdx % 6) + 1}${suffix}`
        : `上场 #${activeIdx + 1}${suffix}`;
    } else if (r.enabled === false) {
      label = "已停用";
    }
    map.set(r.boxUid, { rosterIdx: i, label, isActive: activeIdx >= 0 });
  }
  return map;
}

export function getSelectedTemplateSlotMap(customState, modeCtx, gameData) {
  const map = new Map();
  const plan = resolveCustomModeTeamPlan(customState, modeCtx, gameData);
  const roster = customState?.roster || [];
  for (let i = 0; i < roster.length; i++) {
    const r = roster[i];
    if (r.boxUid) continue;
    const sid = Number(r.id);
    if (!Number.isFinite(sid) || sid <= 0) continue;
    const activeIdx = r.enabled !== false ? plan.selectedMons.indexOf(r) : -1;
    let label = `队列 #${i + 1}`;
    if (activeIdx >= 0) {
      label = plan.isWorldBoss
        ? `${Math.floor(activeIdx / 6) + 1}队#${(activeIdx % 6) + 1}`
        : `上场 #${activeIdx + 1}`;
    } else if (r.enabled === false) {
      label = "已停用";
    }
    map.set(sid, { rosterIdx: i, label, isActive: activeIdx >= 0 });
  }
  return map;
}

function buildSpeciesSearchMeta(sp, gameData) {
  const code = formatDexBadgeCode(sp, gameData);
  const formAliases = buildDexFormAliases(code);
  const haystack = `${code} ${formAliases} ${sp.id} ${(sp.name_zh || "").toLowerCase()} ${(sp.name_en || "").toLowerCase()} ${(sp.name || "").toLowerCase()}`.toLowerCase();
  return {
    dexCode: code,
    num: Number(sp.num || sp.id),
    id: Number(sp.id),
    haystack,
    haystackCompact: haystack.replace(/\s+/g, ""),
  };
}

export function countBoxAdvancedFilters(filter, { showCurLevelToggle = false } = {}) {
  const f = normalizeBoxFilter(filter);
  return (
    (f.minRank > 0 ? 1 : 0) +
    (f.onlyShiny ? 1 : 0) +
    (f.onlyTaste ? 1 : 0) +
    (f.onlySelected ? 1 : 0) +
    (f.onlyUnselected ? 1 : 0) +
    countActiveStatRules(f.statRules) +
    countActiveMoveRules(f.moveRules) +
    (showCurLevelToggle && f.curLevelOnly ? 1 : 0)
  );
}

export function getFilteredBoxState(customState, modeCtx, gameData, options = {}) {
  const box = Array.isArray(customState?.importedBox) ? customState.importedBox : [];
  const allSpecies = Array.isArray(gameData?.pokemon) ? gameData.pokemon : [];
  const filter = normalizeBoxFilter(options.filter || customState?.boxFilter);
  const isPickerMode = options.mode === "picker" && !options.forceBoxOnly;
  const selectedMap = getSelectedBoxSlotMap(customState, modeCtx, gameData);
  const selectedDefaultMap = getSelectedTemplateSlotMap(customState, modeCtx, gameData);
  const isUnderground = modeCtx?.mode === "underground";
  const ugExcludedSet = isUnderground
    ? new Set(Array.isArray(customState?.ugExcludedUids) ? customState.ugExcludedUids : [])
    : null;
  const tokens = tokenizeSearchQuery(filter.q);
  const moveIndex = getActiveMoveIndex(gameData);
  const activeMoveCount = countActiveMoveRules(filter.moveRules);
  const activeStatCount = countActiveStatRules(filter.statRules);
  const curLevelOnly = Boolean(filter.curLevelOnly);

  const hasImportedBox = box.length > 0;
  const onlyBoxActive = !isPickerMode || (hasImportedBox && Boolean(filter.onlyBox));
  const ownedSpeciesIds = new Set();
  for (let i = 0; i < box.length; i++) {
    const bid = Number(box[i]?.id);
    if (Number.isFinite(bid) && bid > 0) ownedSpeciesIds.add(bid);
  }

  const matched = [];
  let filteredBoxCount = 0;
  let filteredDefaultCount = 0;

  for (let i = 0; i < box.length; i++) {
    const mon = box[i];
    const sp = gameData?.pokemonById?.get(Number(mon.id));
    if (!sp) continue;
    const isSel = selectedMap.has(mon.uid);
    if (filter.onlySelected && !isSel) continue;
    if (filter.onlyUnselected && isSel) continue;
    if (filter.onlyShiny && !mon.shiny) continue;
    if (filter.onlyTaste && !mon.taste) continue;
    if (filter.minRank > 0 && (Number(mon.rank) || 0) < filter.minRank) continue;
    if (filter.reg && getSpeciesShinyDexRegion(sp, gameData) !== filter.reg) continue;
    if (!matchesTypePairFilter(sp.types, filter.type, filter.type2)) continue;
    if (!matchesRarityFilter(sp, filter.rarity)) continue;
    if (activeStatCount > 0 && !evaluateEntryAgainstStatRules(sp, filter.statRules)) continue;
    if (tokens.length && !matchesSearchTokens(buildSpeciesSearchMeta(sp, gameData), tokens)) continue;

    let matchedMoves = [];
    let needsLevelUpTo = 0;
    if (activeMoveCount > 0) {
      const evalRes = evaluateLearnsetAgainstMoveRules(
        moveIndex.getLearnset(sp),
        filter.moveRules,
        moveIndex,
        { currentLevel: mon.level, currentLevelOnly: curLevelOnly }
      );
      if (!evalRes.matched) continue;
      matchedMoves = evalRes.matchedItems;
      needsLevelUpTo = evalRes.needsLevelUpTo;
    }

    filteredBoxCount++;
    matched.push({
      kind: "box",
      isBox: true,
      mon,
      sp,
      origIdx: i,
      selInfo: selectedMap.get(mon.uid) || null,
      isUgUsed: Boolean(ugExcludedSet && ugExcludedSet.has(mon.uid)),
      matchedMoves,
      needsLevelUpTo,
    });
  }

  if (isPickerMode && !onlyBoxActive && !filter.onlyShiny && !filter.onlyTaste && filter.minRank === 0) {
    for (let i = 0; i < allSpecies.length; i++) {
      const sp = allSpecies[i];
      if (!sp || ownedSpeciesIds.has(Number(sp.id))) continue;
      const defSel = selectedDefaultMap.get(Number(sp.id)) || null;
      if (filter.onlySelected && !defSel) continue;
      if (filter.onlyUnselected && defSel) continue;
      if (filter.reg && getSpeciesShinyDexRegion(sp, gameData) !== filter.reg) continue;
      if (!matchesTypePairFilter(sp.types, filter.type, filter.type2)) continue;
      if (!matchesRarityFilter(sp, filter.rarity)) continue;
      if (activeStatCount > 0 && !evaluateEntryAgainstStatRules(sp, filter.statRules)) continue;
      if (tokens.length && !matchesSearchTokens(buildSpeciesSearchMeta(sp, gameData), tokens)) continue;

      let matchedMoves = [];
      if (activeMoveCount > 0) {
        const evalRes = evaluateLearnsetAgainstMoveRules(
          moveIndex.getLearnset(sp),
          filter.moveRules,
          moveIndex,
          { currentLevel: 100, currentLevelOnly: false }
        );
        if (!evalRes.matched) continue;
        matchedMoves = evalRes.matchedItems;
      }

      filteredDefaultCount++;
      matched.push({
        kind: "default",
        isBox: false,
        mon: {
          uid: `dex:${sp.id}`,
          id: sp.id,
          level: 100,
          rank: 0,
          shiny: false,
          taste: null,
        },
        sp,
        origIdx: box.length + i,
        selInfo: defSel,
        isUgUsed: false,
        matchedMoves,
        needsLevelUpTo: 0,
      });
    }
  }

  matched.sort((a, b) => {
    const boxDiff = (b.isBox ? 1 : 0) - (a.isBox ? 1 : 0);
    if (filter.sort === "level_desc") {
      return (
        boxDiff ||
        b.mon.level - a.mon.level ||
        b.mon.rank - a.mon.rank ||
        (b.sp.bst || 0) - (a.sp.bst || 0) ||
        compareDexOrder(a.sp, b.sp, gameData) ||
        a.origIdx - b.origIdx
      );
    }
    if (filter.sort === "rank_desc") {
      return (
        boxDiff ||
        b.mon.rank - a.mon.rank ||
        b.mon.level - a.mon.level ||
        (b.sp.bst || 0) - (a.sp.bst || 0) ||
        compareDexOrder(a.sp, b.sp, gameData) ||
        a.origIdx - b.origIdx
      );
    }
    if (filter.sort === "bst_desc") {
      return (
        (b.sp.bst || 0) - (a.sp.bst || 0) ||
        boxDiff ||
        b.mon.rank - a.mon.rank ||
        b.mon.level - a.mon.level ||
        compareDexOrder(a.sp, b.sp, gameData) ||
        a.origIdx - b.origIdx
      );
    }
    return (
      compareDexOrder(a.sp, b.sp, gameData) ||
      boxDiff ||
      b.mon.rank - a.mon.rank ||
      b.mon.level - a.mon.level ||
      (b.mon.shiny ? 1 : 0) - (a.mon.shiny ? 1 : 0) ||
      a.origIdx - b.origIdx
    );
  });

  const totalPages = Math.max(1, Math.ceil(matched.length / filter.pageSize));
  const page = Math.min(totalPages, Math.max(1, filter.page));
  const start = (page - 1) * filter.pageSize;
  const pageItems = matched.slice(start, start + filter.pageSize);

  const activePills = [];
  if (isPickerMode && hasImportedBox && filter.onlyBox) {
    activePills.push({ key: "onlyBox", label: "仅看 BOX" });
  }
  if (filter.q.trim()) activePills.push({ key: "q", label: `搜索: ${filter.q.trim()}` });
  if (filter.reg) activePills.push({ key: "reg", label: `地区: ${REGION_LABELS_ZH[filter.reg] || filter.reg}` });
  if (filter.type) activePills.push({ key: "type", label: `属性: ${describeTypePairFilter(filter.type, filter.type2)}` });
  if (filter.rarity) activePills.push({ key: "rarity", label: `分类: ${describeRarityFilter(filter.rarity)}` });
  if (filter.minRank > 0) activePills.push({ key: "minRank", label: `≥ ${ROMAN_RANKS[filter.minRank]} 阶` });
  if (filter.onlyShiny) activePills.push({ key: "onlyShiny", label: "仅异色" });
  if (filter.onlyTaste) activePills.push({ key: "onlyTaste", label: "有宝可方块" });
  if (filter.onlySelected) activePills.push({ key: "onlySelected", label: "仅已上场" });
  if (filter.onlyUnselected) activePills.push({ key: "onlyUnselected", label: "仅未上场" });
  if (curLevelOnly && (!isPickerMode || hasImportedBox)) {
    activePills.push({ key: "curLevelOnly", label: "仅当前等级已学" });
  }
  for (let i = 0; i < filter.statRules.length; i++) {
    if (isStatRuleActive(filter.statRules[i])) {
      activePills.push({ key: `statRule:${i}`, label: `种族: ${describeStatRule(filter.statRules[i])}` });
    }
  }
  for (let i = 0; i < filter.moveRules.length; i++) {
    if (isMoveRuleActive(filter.moveRules[i])) {
      activePills.push({ key: `moveRule:${i}`, label: `招式${i + 1}: ${describeMoveRule(filter.moveRules[i])}` });
    }
  }

  const totalPoolCount = isPickerMode
    ? onlyBoxActive
      ? box.length
      : box.length + (allSpecies.length - ownedSpeciesIds.size)
    : box.length;

  return {
    total: totalPoolCount,
    boxTotal: box.length,
    speciesTotal: allSpecies.length,
    filteredCount: matched.length,
    filteredBoxCount,
    filteredDefaultCount,
    selectedCount: isPickerMode ? selectedMap.size + selectedDefaultMap.size : selectedMap.size,
    hasImportedBox,
    isPickerMode,
    onlyBoxActive,
    page,
    totalPages,
    pageSize: filter.pageSize,
    pageItems,
    activePills,
    filter,
    isUnderground,
    ugExcludedCount: ugExcludedSet ? ugExcludedSet.size : 0,
  };
}

function renderPcMoveHitsHtml(matchedMoves, currentLevel, needsLevelUpTo) {
  if (!Array.isArray(matchedMoves) || !matchedMoves.length) return "";
  const shown = matchedMoves.slice(0, 2);
  const rest = matchedMoves.length - shown.length;
  const chips = shown.map((it) => formatMoveChipHtml(it, { currentLevel, compact: true })).join("");
  const more = rest > 0 ? `<span class="pc-move-more">+${rest}</span>` : "";
  const lvHint = needsLevelUpTo > 0 ? `<span class="pc-lvup-hint">需升至Lv.${needsLevelUpTo}</span>` : "";
  return `<div class="pc-move-hits">${chips}${more}${lvHint}</div>`;
}

const PC_CARD_STAT_DIMS = [
  ["hp", "HP"],
  ["atk", "ATK"],
  ["def", "DEF"],
  ["spa", "SPA"],
  ["spd", "SPD"],
  ["spe", "SPE"],
];

function renderPcCardStatsHtml(sp) {
  const st = sp?.stats && typeof sp.stats === "object" ? sp.stats : {};
  const vals = PC_CARD_STAT_DIMS.map(([key, label]) => ({
    label,
    val: Math.max(0, Math.trunc(Number(st[key] ?? sp?.[key]) || 0)),
  }));
  const aria = `种族值 ${vals.map((d) => `${d.label} ${d.val}`).join(" / ")}`;
  return `<div class="pc-card-stats" aria-label="${esc(aria)}">${vals
    .map((d) => `<span class="pc-stat-cell"><em>${d.label}</em><b>${d.val}</b></span>`)
    .join("")}</div>`;
}

function renderPcBoxCardHtml(item, gameData, options = {}) {
  const { isBox = true, mon, sp, selInfo, isUgUsed, matchedMoves, needsLevelUpTo } = item;
  const isPicker = Boolean(options.isPicker);
  const isUnderground = Boolean(options.isUnderground) && isBox;
  const code = formatDexBadgeCode(sp, gameData);
  const rankBadge = mon.rank > 0 ? `<span class="pc-rank-pill">${ROMAN_RANKS[mon.rank]}阶</span>` : "";
  const tasteHint =
    isBox && mon.taste
      ? `<span class="pc-taste-dot" title="宝可方块：+${Object.keys(mon.taste.up || {}).map((k) => TASTE_STAT_LABELS[k] || k).join("/")}${mon.taste.h ? ` / -${TASTE_STAT_LABELS[mon.taste.h] || mon.taste.h}` : ""}">◆</span>`
      : "";
  const shinyIcon = isBox && mon.shiny ? `<span class="pc-shiny-star" aria-label="异色">✨</span>` : "";
  const boxBadge = isPicker && isBox ? `<span class="pc-box-badge">BOX</span>` : "";
  const selBadge = selInfo ? `<span class="pc-slot-badge">${esc(selInfo.label)}</span>` : "";
  const ugUsedBadge = isUnderground && isUgUsed ? `<span class="pc-ug-used-badge">今日已出战</span>` : "";
  const statsHtml = renderPcCardStatsHtml(sp);
  const moveHitsHtml = renderPcMoveHitsHtml(matchedMoves, mon.level, needsLevelUpTo);
  const actionAttr = isBox
    ? `data-box-toggle-uid="${esc(mon.uid)}"`
    : `data-picker-tpl-id="${sp.id}"`;
  const titleText = isBox
    ? `${code} ${sp.name_zh || sp.name}${isPicker ? " [BOX]" : ""} Lv.${mon.level}${mon.rank > 0 ? ` ${ROMAN_RANKS[mon.rank]}阶` : ""}${mon.shiny ? " 异色" : ""}${ugUsedBadge ? " · 地下探险今日已出战" : ""}（点击${selInfo ? "移出或替换" : "加入"}出战阵容）`
    : `${code} ${sp.name_zh || sp.name} · 默认 Lv.100 · 0阶 · 0方块 · 非异色（点击${selInfo ? "移出或替换" : "加入"}出战阵容）`;

  const cardHtml = `
    <button
      type="button"
      class="pc-card ${selInfo ? "is-selected" : ""} ${isBox && mon.shiny ? "is-shiny" : ""} ${sp.is_mega ? "is-mega" : ""} ${ugUsedBadge ? "is-ug-used" : ""}"
      ${actionAttr}
      aria-pressed="${selInfo ? "true" : "false"}"
      title="${esc(titleText)}"
    >
      <div class="pc-card-top">
        <span class="pc-card-ident">
          <span class="pc-card-code">${esc(code)}</span>${shinyIcon}${tasteHint}
        </span>
        ${boxBadge || ugUsedBadge || selBadge ? `<span class="pc-card-badges">${boxBadge}${ugUsedBadge}${selBadge}</span>` : ""}
      </div>
      <div class="pc-card-sprite">
        ${monImgHtml(mon.id, Boolean(isBox && mon.shiny), "", 52, "pc-sprite-img", sp.key || sp.name || "")}
      </div>
      <div class="pc-card-name">${esc(sp.name_zh || sp.name)}</div>
      <div class="pc-card-foot">
        <span class="pc-lv">Lv.${mon.level}</span>
        ${rankBadge}
      </div>
      ${statsHtml}
      ${moveHitsHtml}
    </button>
  `;
  if (!isUnderground) return cardHtml;
  return `
    <div class="pc-card-shell ${isUgUsed ? "is-ug-used" : ""}">
      ${cardHtml}
      <button
        type="button"
        class="pc-ug-ban-btn ${isUgUsed ? "is-active" : ""}"
        data-ug-toggle-used-uid="${esc(mon.uid)}"
        aria-pressed="${isUgUsed ? "true" : "false"}"
        title="${isUgUsed ? "取消地下探险今日已出战标记" : "标记为地下探险今日已出战"}"
      >${isUgUsed ? "已用 ×" : "标已用"}</button>
    </div>
  `;
}

export function renderCustomBoxListHtml(customState, modeCtx, gameData, options = {}) {
  const bState = getFilteredBoxState(customState, modeCtx, gameData, options);
  const pillsHtml = bState.activePills.length
    ? `
      <div class="pc-active-pills">
        ${bState.activePills
          .map(
            (p) =>
              `<button type="button" class="btn btn-xs btn-outline pc-pill-btn" data-box-clear-pill="${esc(p.key)}" data-filter-scope="${esc(options.scope || (options.mode === "picker" ? "picker" : "box"))}">${esc(p.label)} ×</button>`
          )
          .join("")}
        <button type="button" class="btn btn-xs btn-outline" data-box-reset-filters="1" data-filter-scope="${esc(options.scope || (options.mode === "picker" ? "picker" : "box"))}">重置筛选</button>
      </div>
    `
    : "";

  const gridHtml = bState.pageItems.length
    ? `<div class="pc-grid${bState.isPickerMode ? " is-picker-grid" : ""}">${bState.pageItems.map((it) => renderPcBoxCardHtml(it, gameData, { isUnderground: bState.isUnderground, isPicker: bState.isPickerMode })).join("")}</div>`
    : `<div class="pc-empty">当前筛选条件下无匹配宝可梦。</div>`;

  const ugSuffix = bState.isUnderground && bState.ugExcludedCount > 0 ? ` · 今日已出战排除 ${bState.ugExcludedCount} 只` : "";
  const countSummary = bState.isPickerMode
    ? bState.hasImportedBox
      ? bState.onlyBoxActive
        ? `匹配 BOX ${bState.filteredCount} / ${bState.boxTotal} 只`
        : `匹配 ${bState.filteredCount} 项（含 BOX ${bState.filteredBoxCount} 只）`
      : `匹配 ${bState.filteredCount} / ${bState.speciesTotal} 项`
    : `匹配 ${bState.filteredCount} / 总计 ${bState.boxTotal} 只`;
  const pagerHtml =
    bState.totalPages > 1 || bState.filteredCount > 60
      ? `
        <div class="pc-pager" id="custom-box-pager">
          <span class="muted-note">显示 ${bState.filteredCount ? (bState.page - 1) * bState.pageSize + 1 : 0}–${Math.min(bState.filteredCount, bState.page * bState.pageSize)} / ${countSummary}${ugSuffix}</span>
          <div class="pc-pager-ops">
            <select data-box-filter="pageSize" data-filter-scope="${esc(options.scope || (options.mode === "picker" ? "picker" : "box"))}" aria-label="每页显示数量">
              <option value="60" ${bState.pageSize === 60 ? "selected" : ""}>每页 60</option>
              <option value="120" ${bState.pageSize === 120 ? "selected" : ""}>每页 120</option>
            </select>
            <button type="button" class="btn btn-xs btn-outline" data-box-page="${bState.page - 1}" data-filter-scope="${esc(options.scope || (options.mode === "picker" ? "picker" : "box"))}" ${bState.page <= 1 ? "disabled" : ""}>上一页</button>
            <span class="pc-page-num">${bState.page} / ${bState.totalPages}</span>
            <button type="button" class="btn btn-xs btn-outline" data-box-page="${bState.page + 1}" data-filter-scope="${esc(options.scope || (options.mode === "picker" ? "picker" : "box"))}" ${bState.page >= bState.totalPages ? "disabled" : ""}>下一页</button>
          </div>
        </div>
      `
      : `<div class="pc-pager" id="custom-box-pager"><span class="muted-note">${countSummary} · 已选 ${bState.selectedCount} 只${ugSuffix}</span></div>`;

  return `${pillsHtml}${gridHtml}${pagerHtml}`;
}

function renderBoxFilterBarHtml(filter, searchId = "pc-box-search", _gameData = null, options = {}) {
  const scope = options.scope || "box";
  const showCurLevelToggle = Boolean(options.showCurLevelToggle);
  const advActiveCount = countBoxAdvancedFilters(filter, { showCurLevelToggle });
  const advOpen = Boolean(filter.advOpen) || advActiveCount > 0;
  const statFilterHtml = renderStatFilterControlsHtml(filter.statRules, { scope });
  const moveFilterHtml = renderMoveFilterControlsHtml(filter.moveRules, {
    scope,
    showCurLevelToggle,
    curLevelOnly: Boolean(filter.curLevelOnly),
  });
  return `
    <div class="pc-filter-bar" data-filter-bar-scope="${esc(scope)}">
      <input
        type="search"
        id="${esc(searchId)}"
        class="pc-search-input"
        placeholder="搜索名称、英文名或编号（如 #445 / 烈咬陆鲨）"
        value="${esc(filter.q)}"
        data-box-search="1"
        data-filter-scope="${esc(scope)}"
        aria-label="检索宝可梦"
      >
      <select data-box-filter="reg" data-filter-scope="${esc(scope)}" aria-label="按地区筛选">
        <option value="">全部地区</option>
        ${REGION_FILTER_OPTIONS.map((r) => `<option value="${r.key}" ${filter.reg === r.key ? "selected" : ""}>${esc(r.label)}</option>`).join("")}
      </select>
      <select data-box-filter="type" data-filter-scope="${esc(scope)}" aria-label="按主属性筛选">
        <option value="">全部属性</option>
        ${ALL_TYPES.map((t) => `<option value="${t}" ${filter.type === t ? "selected" : ""}>${esc(TYPE_LABELS_ZH[t] || t)}</option>`).join("")}
      </select>
      <select data-box-filter="type2" data-filter-scope="${esc(scope)}" aria-label="按副属性筛选"${filter.type ? "" : " hidden"}>
        ${renderType2OptionsHtml(filter.type, filter.type2)}
      </select>
      <select data-box-filter="rarity" data-filter-scope="${esc(scope)}" aria-label="按罕见度或分类筛选">
        ${renderRaritySelectOptionsHtml(filter.rarity, "全部罕见度 / 分类")}
      </select>
      <select data-box-filter="sort" data-filter-scope="${esc(scope)}" aria-label="排序方式">
        ${BOX_SORT_OPTIONS.map((o) => `<option value="${o.value}" ${filter.sort === o.value ? "selected" : ""}>${esc(o.label)}</option>`).join("")}
      </select>
    </div>

    <details class="rules-fold pc-adv-fold" data-adv-fold="${esc(scope)}"${advOpen ? " open" : ""}>
      <summary class="rules-fold-summary">
        <span>高级筛选（种族值 / 技能 / 个体状态）</span>
        <span class="badge" data-adv-badge="${esc(scope)}"${advActiveCount > 0 ? "" : " hidden"}>已启用 ${advActiveCount} 项</span>
      </summary>
      <div class="pc-adv-fold-body">
        <div class="pc-chip-row">
          <select class="pc-rank-select" data-box-filter="minRank" data-filter-scope="${esc(scope)}" aria-label="按最低等阶筛选">
            <option value="0" ${filter.minRank === 0 ? "selected" : ""}>全部等阶</option>
            ${[1, 2, 3, 4, 5]
              .map((r) => `<option value="${r}" ${filter.minRank === r ? "selected" : ""}>≥ ${ROMAN_RANKS[r]} 阶</option>`)
              .join("")}
          </select>
          <label class="filter-chip"><input type="checkbox" data-box-bool="onlyShiny" data-filter-scope="${esc(scope)}" ${filter.onlyShiny ? "checked" : ""}><span>仅异色</span></label>
          <label class="filter-chip"><input type="checkbox" data-box-bool="onlyTaste" data-filter-scope="${esc(scope)}" ${filter.onlyTaste ? "checked" : ""}><span>有宝可方块</span></label>
          <label class="filter-chip"><input type="checkbox" data-box-bool="onlySelected" data-filter-scope="${esc(scope)}" ${filter.onlySelected ? "checked" : ""}><span>仅已上场</span></label>
          <label class="filter-chip"><input type="checkbox" data-box-bool="onlyUnselected" data-filter-scope="${esc(scope)}" ${filter.onlyUnselected ? "checked" : ""}><span>仅未上场</span></label>
        </div>

        <div class="move-filter-fieldset pc-stat-filter-box" data-sf-container="${esc(scope)}">
          ${statFilterHtml}
        </div>

        <div class="move-filter-fieldset pc-move-filter-box" data-mf-container="${esc(scope)}">
          ${moveFilterHtml}
        </div>
      </div>
    </details>
  `;
}

export function renderPickerLineupStripHtml(customState, modeCtx, gameData) {
  const plan = resolveCustomModeTeamPlan(customState, modeCtx, gameData);
  const roster = Array.isArray(customState?.roster) ? customState.roster : [];
  if (plan.isClimbFullBox) {
    return `
      <div id="custom-box-picker-lineup-strip" class="picker-lineup-strip">
        <span class="picker-lineup-label">当前模式为全盒自动接力（共 ${plan.selectedMons.length} 只入塔），无需手动勾选出战位。</span>
      </div>
    `;
  }
  const activeCount = plan.selectedMons.length;
  const slots = [];
  for (let i = 0; i < roster.length; i++) {
    const mon = roster[i];
    const sp = gameData?.pokemonById?.get(Number(mon.id));
    if (!sp) continue;
    const activeIdx = mon.enabled !== false ? plan.selectedMons.indexOf(mon) : -1;
    const slotTag = activeIdx >= 0
      ? plan.isWorldBoss
        ? `${Math.floor(activeIdx / 6) + 1}队#${(activeIdx % 6) + 1}`
        : `#${activeIdx + 1}`
      : mon.enabled === false
        ? "停用"
        : `候补#${i + 1}`;
    const nameZh = sp.name_zh || sp.name || `#${mon.id}`;
    slots.push(`
      <button
        type="button"
        class="picker-slot-chip${activeIdx >= 0 ? " is-active" : ""}"
        data-picker-remove-roster-idx="${i}"
        title="点击从阵容移出 ${esc(nameZh)}"
      >
        <span class="picker-slot-idx">${esc(slotTag)}</span>
        ${monImgHtml(mon.id, Boolean(mon.shiny), "", 24, "picker-slot-img", sp.key || sp.name || "")}
        <span class="picker-slot-name">${esc(nameZh)}</span>
        <span class="picker-slot-x" aria-hidden="true">×</span>
      </button>
    `);
  }
  if (!plan.isClimbBox && plan.targetCount <= 10) {
    for (let s = activeCount; s < plan.targetCount; s++) {
      slots.push(`<span class="picker-slot-empty" aria-hidden="true">#${s + 1} 空位</span>`);
    }
  }
  const capLabel = plan.isClimbBox ? `已选 ${activeCount} 只` : `已选 ${activeCount}/${plan.targetCount}`;
  return `
    <div id="custom-box-picker-lineup-strip" class="picker-lineup-strip" role="region" aria-label="当前出战阵容预览">
      <span class="picker-lineup-label">当前阵容（${esc(capLabel)}）</span>
      <div class="picker-lineup-slots">${slots.join("") || `<span class="muted-note">暂未选择宝可梦</span>`}</div>
    </div>
  `;
}

export function renderCustomBoxPickerBodyHtml(customState, modeCtx, gameData, options = {}) {
  if (typeof document !== "undefined" && gameData) {
    ensureActiveMovesDatalist(document, getActiveMoveIndex(gameData));
  }
  const box = customState?.importedBox || [];
  const f = normalizeBoxFilter(options.filter || customState?.boxFilter);
  const isReplaceMode = options.replaceSlotIdx !== null && options.replaceSlotIdx !== undefined;
  const sourceBarHtml = `
    <div class="picker-source-bar">
      <div class="picker-source-meta">
        ${
          box.length > 0
            ? `<label class="filter-chip picker-only-box-chip"><input type="checkbox" data-box-bool="onlyBox" data-filter-scope="picker" ${f.onlyBox ? "checked" : ""}><span>仅看 BOX（${box.length}）</span></label>`
            : ""
        }
        <span class="muted-note picker-source-note">默认 Lv.100 · 0阶 · 0方块 · 非异色</span>
      </div>
      ${box.length === 0 ? `<button type="button" class="btn btn-xs btn-outline" data-custom-goto-box="1">导入个人 BOX</button>` : ""}
    </div>
  `;
  const lineupStripHtml = isReplaceMode ? "" : renderPickerLineupStripHtml(customState, modeCtx, gameData);
  return `
    ${sourceBarHtml}
    ${lineupStripHtml}
    ${renderBoxFilterBarHtml(f, "pc-picker-search", gameData, { scope: "picker", showCurLevelToggle: box.length > 0 })}
    <div id="custom-box-picker-list-container">
      ${renderCustomBoxListHtml(customState, modeCtx, gameData, { mode: "picker", scope: "picker", filter: f })}
    </div>
  `;
}

export function renderCustomBoxGridHtml(customState, modeCtx, gameData, options = {}) {
  if (typeof document !== "undefined" && gameData) {
    ensureActiveMovesDatalist(document, getActiveMoveIndex(gameData));
  }
  const box = customState?.importedBox || [];
  const { showEmpty = false } = options;
  if (!box.length) {
    if (!showEmpty) return "";
    return `
      <section class="pane-card pc-box-section" aria-labelledby="pc-box-heading">
        <header class="pc-box-hdr">
          <div>
            <h3 id="pc-box-heading" class="pane-heading">已导入 BOX（0 只）</h3>
            <p class="custom-roster-sub">尚未导入宝可梦数据，请先在左上方粘贴或上传油猴导出的 Markdown 文件。</p>
          </div>
        </header>
        <div class="pc-empty">导入成功后即可在此筛选浏览整盒宝可梦，或前往各玩法页签一键自动配队。</div>
      </section>
    `;
  }
  const f = normalizeBoxFilter(customState.boxFilter);

  const stones = customState?.ownedMegaStones;
  const stoneNote = stones?.known
    ? ` · 超级石：普通 ${stones.normal.length} / 异色 ${stones.shiny.length}（未持对应超级石）`
    : "";
  const loans = Array.isArray(customState?.importedLoans) ? customState.importedLoans : [];
  const loanNote = loans.length
    ? ` · 好友借出：${loans.length} 只（可借 ${loans.filter((l) => l.available).length}）`
    : "";

  return `
    <section class="pane-card pc-box-section" aria-labelledby="pc-box-heading">
      <header class="pc-box-hdr">
        <div>
          <h3 id="pc-box-heading" class="pane-heading">已导入 BOX（共 ${box.length} 只）</h3>
          <p class="custom-roster-sub">单击卡片可预选/移出当前出战阵容，或切至目标玩法一键基于 BOX 自动配队${esc(stoneNote)}${esc(loanNote)}。</p>
        </div>
        <div class="pc-box-auto-bar">
          <button type="button" class="btn btn-sm btn-primary" data-custom-goto-battle="1">返回配队工作台</button>
          <button type="button" class="btn btn-sm btn-outline" data-custom-clear-selected="1">清空已选阵容</button>
          <button type="button" class="btn btn-sm btn-outline" data-custom-clear-box="1">清空 BOX</button>
        </div>
      </header>

      ${renderBoxFilterBarHtml(f, "pc-box-search", gameData, { scope: "box", showCurLevelToggle: true })}

      <div id="custom-box-list-container">
        ${renderCustomBoxListHtml(customState, modeCtx, gameData, { forceBoxOnly: true })}
      </div>
    </section>
  `;
}

function renderCustomMonRowHtml(mon, idx, totalLen, modeCtx, gameData, plan, expandedUids = null) {
  const sp = gameData.pokemonById.get(Number(mon.id));
  const code = formatDexBadgeCode(sp || mon.id, gameData);
  const monName = sp?.name_zh || sp?.name || formatDexId(mon.id);
  const statusMoves = getLearnableStatusMoves(sp, mon.level, gameData);
  const banSet = new Set(mon.ban || []);
  const canBan = hasEffectiveDamagingMove(sp, mon.level, [], gameData);

  let posShort = `候补#${idx + 1}`;
  let isFielded = false;
  if (mon.enabled !== false) {
    const enabledPos = plan.selectedMons.indexOf(mon);
    if (enabledPos >= 0) {
      isFielded = true;
      posShort = plan.isWorldBoss
        ? `${Math.floor(enabledPos / 6) + 1}队#${(enabledPos % 6) + 1}`
        : `#${enabledPos + 1}`;
    }
  } else {
    posShort = "已停用";
  }

  const unequipMegaId = Number(mon.unequipFromMegaId) || 0;
  let unequipBadgeHtml = "";
  if (unequipMegaId > 0) {
    const megaSp = gameData.pokemonById.get(unequipMegaId);
    const megaCode = formatDexBadgeCode(megaSp || unequipMegaId, gameData);
    const megaName = megaSp?.name_zh || megaSp?.name || megaCode;
    unequipBadgeHtml = `<span class="badge badge-unequip" title="原为 ${esc(megaCode)} ${esc(megaName)}，出战前需在游戏内卸下对应超级石">需卸超级石</span>`;
  }

  let growthBadgeHtml = "";
  const origLv = Math.trunc(Number(mon.origLevel ?? mon.orig_level ?? 0));
  const origRkRaw = mon.origRank ?? mon.orig_rank;
  const origRk = origRkRaw !== undefined && origRkRaw !== null && origRkRaw !== "" ? Math.trunc(Number(origRkRaw)) : -1;
  const gParts = [];
  if (origLv > 0 && mon.level > origLv) gParts.push(`Lv.${origLv}→${mon.level}`);
  if (origRk >= 0 && mon.rank > origRk) gParts.push(`${origRk > 0 ? `${ROMAN_RANKS[origRk]}阶` : "0阶"}→${ROMAN_RANKS[mon.rank]}阶`);
  if (gParts.length) {
    growthBadgeHtml = `<span class="badge badge-growth" title="该成员在模拟中临时提升了练度，游戏内出战前请先补齐">需补：${esc(gParts.join("、"))}</span>`;
  }

  const tasteUpKeys = Object.keys(mon.taste?.up || {});
  const up1 = tasteUpKeys[0] || "";
  const up2 = tasteUpKeys[1] || "";
  const hated = mon.taste?.h || "";
  const tasteSummary = up1
    ? `+${[up1, up2].filter(Boolean).map((k) => TASTE_STAT_LABELS[k] || k).join("/")}${hated ? `-${TASTE_STAT_LABELS[hated] || hated}` : ""}`
    : "";
  const rowUid = mon.uid || `idx_${idx}`;
  const isExpanded = Boolean(expandedUids && expandedUids.has(rowUid));

  const statusKeySet = new Set(statusMoves.map((sm) => sm.key));
  const extraDmgBanKeys = [...banSet].filter((k) => !statusKeySet.has(k));
  const activeBanLabels = [...banSet].map((k) => ({
    name: gameData.moves?.[k]?.name_zh || k,
    isDmg: Boolean(gameData.moves?.[k] && Number(gameData.moves[k].power || 0) > 0),
  }));
  const compactBansHtml = activeBanLabels.length
    ? `<div class="ban-chip-row compact-slot-bans">${activeBanLabels
        .map((b) => `<span class="ban-chip${b.isDmg ? " is-bloc-ban" : ""}">${b.isDmg ? "禁(首领): " : "禁: "}${esc(b.name)}</span>`)
        .join("")}</div>`
    : "";

  const dmgBanTogglesHtml = extraDmgBanKeys
    .map((k) => {
      const mvName = gameData.moves?.[k]?.name_zh || k;
      return `
            <button
              type="button"
              class="btn btn-xs custom-ban-pill is-banned is-bloc-ban"
              data-custom-toggle-ban="${idx}"
              data-move-key="${esc(k)}"
              title="首领专属增伤禁招（打其他玩法记得解禁），点击解禁"
            >禁(伤害): ${esc(mvName)}</button>
          `;
    })
    .join("");
  const banTogglesHtml = statusMoves.length || dmgBanTogglesHtml
    ? dmgBanTogglesHtml +
      statusMoves
        .map((sm) => {
          const isBanned = banSet.has(sm.key);
          return `
            <button
              type="button"
              class="btn btn-xs custom-ban-pill ${isBanned ? "is-banned" : ""}"
              data-custom-toggle-ban="${idx}"
              data-move-key="${esc(sm.key)}"
              ${canBan ? "" : "disabled"}
              title="${isBanned ? "点击启用该变化招式" : "点击禁用该变化招式"}"
            >${isBanned ? "禁: " : ""}${esc(sm.name_zh)}</button>
          `;
        })
        .join("")
    : `<span class="muted-note">无变化技</span>`;

  const metaTokens = [
    `Lv.${mon.level}`,
    mon.rank > 0 ? `${ROMAN_RANKS[mon.rank]}阶` : "0阶",
    ...(mon.shiny ? ["异色"] : []),
    ...(tasteSummary ? [tasteSummary] : []),
  ];

  return `
    <div class="custom-mon-row custom-slot-card ${mon.enabled === false ? "is-disabled" : ""} ${mon.shiny ? "is-shiny" : ""} ${isExpanded ? "is-expanded" : ""}" data-custom-row="${idx}" data-custom-uid="${esc(rowUid)}">
      <div class="custom-slot-main">
        <button
          type="button"
          class="custom-slot-pick-area"
          data-custom-pick-slot="${idx}"
          aria-label="更换第 ${idx + 1} 位宝可梦：${esc(code)} ${esc(monName)}"
          title="点击更换该槽位宝可梦"
        >
          ${monImgHtml(mon.id, Boolean(mon.shiny), "", 48, "slot-sprite custom-row-sprite", sp?.key || sp?.name || "")}
          <span class="custom-slot-text">
            <span class="custom-slot-topline">
              <span class="badge ${isFielded ? "badge-eff" : ""}">${esc(posShort)}</span>
              <span class="custom-slot-title"><span class="mon-dex-code">${esc(code)}</span> ${esc(monName)}</span>
              ${
                mon.isLoan
                  ? `<span class="badge badge-loan" title="好友借出的宠物（每支队伍最多借 1 只）">借：${esc(mon.loanOwner || "好友")}${mon.loanTier ? `（${esc(mon.loanTier)}）` : ""}</span>`
                  : mon.boxUid
                    ? `<span class="custom-species-src-tag is-box">BOX</span>`
                    : ""
              }
            </span>
            <span class="custom-slot-subline">
              ${metaTokens
                .map(
                  (tok, ti) =>
                    `${ti > 0 ? `<span class="custom-slot-meta-sep" aria-hidden="true"> · </span>` : ""}<span class="custom-slot-meta-item">${esc(tok)}</span>`
                )
                .join("")}
            </span>
          </span>
        </button>
        <div class="custom-slot-side-ops">
          <button
            type="button"
            class="btn btn-xs btn-outline custom-slot-tune-btn"
            data-custom-toggle-expand="${esc(rowUid)}"
            aria-expanded="${isExpanded ? "true" : "false"}"
            title="展开调整等级、等阶、异色、宝可方块与禁用变化技"
          >${isExpanded ? "收起" : "微调"}</button>
          <button
            type="button"
            class="btn btn-xs btn-outline custom-slot-del-btn"
            data-custom-del="${idx}"
            aria-label="移除 ${esc(monName)}"
            title="从阵容移除"
          >×</button>
        </div>
      </div>
      ${unequipBadgeHtml || growthBadgeHtml ? `<div class="custom-slot-badges">${unequipBadgeHtml}${growthBadgeHtml}</div>` : ""}
      ${!isExpanded ? compactBansHtml : ""}

      <div class="custom-slot-drawer" ${isExpanded ? "" : "hidden"}>
        <div class="custom-slot-drawer-row">
          <label class="custom-enable-chk" title="是否纳入当前出战池">
            <input type="checkbox" data-custom-field="enabled" data-idx="${idx}" ${mon.enabled !== false ? "checked" : ""}>
            <span>启用上场</span>
          </label>
          <label class="custom-mini-field">
            <span>Lv</span>
            <input type="number" min="1" max="100" value="${mon.level}" data-custom-field="level" data-idx="${idx}" aria-label="等级">
          </label>
          <label class="custom-mini-field">
            <span>阶</span>
            <select data-custom-field="rank" data-idx="${idx}" aria-label="等阶">
              ${[0, 1, 2, 3, 4, 5].map((r) => `<option value="${r}" ${mon.rank === r ? "selected" : ""}>${r === 0 ? "0阶" : `${ROMAN_RANKS[r]}阶`}</option>`).join("")}
            </select>
          </label>
          <label class="filter-chip custom-shiny-chip">
            <input type="checkbox" data-custom-field="shiny" data-idx="${idx}" ${mon.shiny ? "checked" : ""}>
            <span>异色</span>
          </label>
          <div class="custom-row-ops">
            <button type="button" class="btn btn-xs btn-outline" data-custom-move="${idx}" data-dir="-1" title="前移顺位" ${idx === 0 ? "disabled" : ""}>← 前移</button>
            <button type="button" class="btn btn-xs btn-outline" data-custom-move="${idx}" data-dir="1" title="后移顺位" ${idx >= totalLen - 1 ? "disabled" : ""}>后移 →</button>
          </div>
        </div>
        <div class="custom-slot-drawer-row">
          <label class="custom-mini-field">
            <span>方块+1</span>
            <select data-custom-field="tasteUp1" data-idx="${idx}" aria-label="宝可方块增益1">
              <option value="">无方块</option>
              ${TASTE_STAT_KEYS.map((k) => `<option value="${k}" ${up1 === k ? "selected" : ""}>+${TASTE_STAT_LABELS[k]}</option>`).join("")}
            </select>
          </label>
          <label class="custom-mini-field">
            <span>+2</span>
            <select data-custom-field="tasteUp2" data-idx="${idx}" aria-label="宝可方块增益2">
              <option value="">无</option>
              ${TASTE_STAT_KEYS.map((k) => `<option value="${k}" ${up2 === k ? "selected" : ""}>+${TASTE_STAT_LABELS[k]}</option>`).join("")}
            </select>
          </label>
          <label class="custom-mini-field">
            <span>减益</span>
            <select data-custom-field="tasteHated" data-idx="${idx}" aria-label="宝可方块减益">
              <option value="">无</option>
              ${TASTE_STAT_KEYS.map((k) => `<option value="${k}" ${hated === k ? "selected" : ""}>-${TASTE_STAT_LABELS[k]}</option>`).join("")}
            </select>
          </label>
        </div>
        <div class="custom-ban-bar">
          <span class="custom-ban-label">变化技开关：</span>
          <div class="ban-chip-row">${banTogglesHtml}</div>
        </div>
      </div>
    </div>
  `;
}

function renderTowerFullBoxCardHtml({ customState, modeCtx, plan, gameData }) {
  const fullBox = plan.selectedMons || [];
  const preview = plan.frontlinePreview || fullBox.slice(0, 20);
  const banCount = Object.values(customState?.towerBans || {}).reduce(
    (sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
    0
  );
  const lv100Note = customState?.autoTeamLv100 ? " · 按 100 级模拟" : "";

  const rowsHtml = preview
    .map((mon, idx) => {
      const sp = gameData.pokemonById.get(Number(mon.id));
      const code = formatDexBadgeCode(sp || mon.id, gameData);
      const name = sp?.name_zh || sp?.name || code;
      const rankBadge = mon.rank > 0 ? `${ROMAN_RANKS[mon.rank]}阶` : "";
      const fullIdx = fullBox.indexOf(mon);
      const rankNum = (fullIdx >= 0 ? fullIdx : idx) + 1;
      const roleTag = rankNum <= 6 ? `<span class="badge badge-eff">首发 #${rankNum}</span>` : `<span class="badge">顺位 #${rankNum}</span>`;
      const statusMoves = getLearnableStatusMoves(sp, mon.level, gameData);
      const banSet = new Set(mon.ban || []);
      const canBan = hasEffectiveDamagingMove(sp, mon.level, [], gameData);
      const uid = mon.boxUid || mon.uid || "";
      const banPillsHtml = statusMoves.length
        ? statusMoves
            .map((sm) => {
              const isBanned = banSet.has(sm.key);
              return `<button type="button" class="btn btn-xs custom-ban-pill ${isBanned ? "is-banned" : ""}" data-tower-toggle-ban="${esc(uid)}" data-move-key="${esc(sm.key)}" ${canBan ? "" : "disabled"} title="${isBanned ? "点击启用该变化招式" : "点击禁用该变化招式"}">${isBanned ? "禁: " : ""}${esc(sm.name_zh)}</button>`;
            })
            .join("")
        : `<span class="muted-note">无变化技</span>`;

      const origLv = Math.trunc(Number(mon.origLevel ?? mon.orig_level ?? 0));
      const origRkRaw = mon.origRank ?? mon.orig_rank;
      const origRk = origRkRaw !== undefined && origRkRaw !== null && origRkRaw !== "" ? Math.trunc(Number(origRkRaw)) : -1;
      const gParts = [];
      if (origLv > 0 && mon.level > origLv) gParts.push(`Lv.${origLv}→${mon.level}`);
      if (origRk >= 0 && mon.rank > origRk) gParts.push(`${origRk > 0 ? `${ROMAN_RANKS[origRk]}阶` : "0阶"}→${ROMAN_RANKS[mon.rank]}阶`);
      const growthTag = gParts.length
        ? ` <span class="badge badge-growth">需补：${esc(gParts.join("、"))}</span>`
        : "";
      return `
        <div class="tower-fullbox-row ${mon.shiny ? "is-shiny" : ""}" data-tower-uid="${esc(uid)}">
          <div class="tower-fullbox-ident">
            ${roleTag}
            ${monImgHtml(mon.id, Boolean(mon.shiny), "", 30, "slot-sprite", sp?.key || sp?.name || "")}
            <div class="tower-fullbox-meta">
              <div class="tower-fullbox-name"><span class="mon-dex-code">${esc(code)}</span> ${esc(name)}${mon.shiny ? " ✨" : ""}${growthTag}</div>
              <div class="tower-fullbox-sub">Lv.${mon.level}${rankBadge ? ` · ${rankBadge}` : ""}${mon.statSum ? ` · 总面板 ${mon.statSum}` : ""}</div>
            </div>
          </div>
          <div class="tower-fullbox-bans">${banPillsHtml}</div>
        </div>
      `;
    })
    .join("");

  const shinySummary = formatShinyBonusSummary(customState);
  const restCount = Math.max(0, fullBox.length - preview.length);
  return `
    <section class="pane-card custom-roster-card tower-fullbox-panel" aria-labelledby="custom-roster-heading">
      <header class="custom-roster-hdr">
        <div class="custom-roster-title-wrap">
          <h3 id="custom-roster-heading" class="pane-heading">对战塔全盒接力顺位（共 ${fullBox.length} 只入塔）</h3>
          <p class="custom-roster-sub">自动使用已导入 BOX 经官方去重后的全部 <strong>${fullBox.length}</strong> 只宝可梦（${esc(shinySummary)}${lv100Note}），「预估冲层」与「自动优化」结果统一置顶显示于上方战报区。</p>
        </div>
        <div class="custom-toolbar-actions">
          <button type="button" class="btn btn-sm btn-primary" data-custom-run-sim="1">预估冲层</button>
          <button type="button" class="btn btn-sm btn-outline" data-custom-opt-bans="1" ${fullBox.length ? "" : "disabled"}>自动优化前排变化技</button>
          ${banCount > 0 ? `<button type="button" class="btn btn-sm btn-outline" data-tower-clear-bans="1">清空禁招 (${banCount})</button>` : ""}
          <button type="button" class="btn btn-sm btn-outline" data-custom-goto-box="1">查看完整 BOX</button>
        </div>
      </header>

      <div class="custom-alert tower-fullbox-info" role="note">
        对战塔自动按「6 项实际面板总和」降序出战（前 6 只首发，战败后由第 7 只起依次自动递补直至全盒阵亡），因此不展示手动 6/18 人上场编辑；下方列出前排顺位以便随时开关变化技。
      </div>

      <div class="tower-fullbox-list">
        ${rowsHtml || `<p class="muted-note">当前 BOX 中暂无可用宝可梦。</p>`}
      </div>
      ${restCount > 0 ? `<p class="muted-note tower-fullbox-more">其余 ${restCount} 只盒内宝可梦将按 6 项面板总和从高到低自动顺位接力参战，无需手动挑选。</p>` : ""}
    </section>
  `;
}

function renderUndergroundSubViewBarHtml(isPlanner) {
  return `
    <div class="ugp-subview-bar" role="group" aria-label="地下通道评估模式切换">
      <button
        type="button"
        class="ugp-subview-btn ${isPlanner ? "is-active" : ""}"
        data-ugp-switch-subview="planner"
        aria-pressed="${isPlanner ? "true" : "false"}"
      >多槽统筹规划（1–4 槽）</button>
      <button
        type="button"
        class="ugp-subview-btn ${!isPlanner ? "is-active" : ""}"
        data-ugp-switch-subview="single"
        aria-pressed="${!isPlanner ? "true" : "false"}"
      >单队手动模拟（3 只）</button>
    </div>
  `;
}

function renderUndergroundPlannerConfigCardHtml({ customState, gameData }) {
  const normPlanner = normalizeUgPlannerState(customState?.ugPlanner, gameData);
  const ugList = gameData?.side_modes?.underground_themes || [];
  const boxCount = customState?.importedBox?.length || 0;
  const hasBox = boxCount > 0;
  const activeBayCount = normPlanner.bays.filter((b) => !b.ignored).length;
  const ignoredBayCount = normPlanner.bays.length - activeBayCount;

  let ugUsedPanelHtml = "";
  if (hasBox) {
    const boxMap = new Map((customState.importedBox || []).map((m) => [m.uid, m]));
    const excludedList = (customState.ugExcludedUids || []).map((uid) => boxMap.get(uid)).filter(Boolean);
    const chipsHtml = excludedList
      .map((m) => {
        const sp = gameData.pokemonById.get(Number(m.id));
        const name = sp?.name_zh || sp?.name || formatDexBadgeCode(m.id, gameData);
        const rankTxt = m.rank > 0 ? ` ${ROMAN_RANKS[m.rank]}阶` : "";
        return `<button type="button" class="ug-used-chip" data-ug-toggle-used-uid="${esc(m.uid)}" title="点击取消今日已出战标记">${m.shiny ? "✨ " : ""}${esc(name)} Lv.${m.level}${esc(rankTxt)} ×</button>`;
      })
      .join("");
    ugUsedPanelHtml = `
      <div class="ug-used-panel">
        <div class="ug-used-hdr">
          <span class="ug-used-title">今日已出战排除（已排除 <strong>${excludedList.length}</strong> 只）</span>
          <div class="ug-used-ops">
            <button type="button" class="btn btn-xs btn-outline" data-custom-open-box-picker="box">从 BOX 勾选已用</button>
            ${excludedList.length ? `<button type="button" class="btn btn-xs btn-outline" data-ug-clear-used="1">一键清空</button>` : ""}
          </div>
        </div>
        ${chipsHtml ? `<div class="ug-used-chips">${chipsHtml}</div>` : `<p class="muted-note ug-used-hint">完成一轮多槽探险后，可在右侧结果区一键将本轮已规划队员全部标记已出战，直接继续统筹下一批。</p>`}
      </div>
    `;
  }

  const baysHtml = normPlanner.bays
    .map((bay, idx) => {
      const themeObj = ugList.find((u) => u.key === bay.theme) || ugList[0];
      const typesLabel = (themeObj?.types || []).map((t) => TYPE_LABELS_ZH[t] || t).join(" / ");
      return `
        <div class="ugp-bay-card ${bay.ignored ? "is-ignored" : ""}" data-ugp-bay-card="${idx}">
          <div class="ugp-bay-card-hdr">
            <span class="ugp-bay-title">槽位 ${idx + 1}</span>
            <label
              class="ugp-ignore-toggle"
              title="勾选后跳过此槽位（自动长期记忆），适合卡住不想刷的地层主题或屏蔽未解锁槽位"
            >
              <input type="checkbox" data-ugp-bay-ignore="${idx}" ${bay.ignored ? "checked" : ""}>
              <span>${bay.ignored ? "已忽略" : "忽略此槽"}</span>
            </label>
          </div>
          <div class="ugp-bay-field">
            <label class="ugp-bay-select-label" for="ugp-bay-theme-${idx}">地层主题</label>
            <select id="ugp-bay-theme-${idx}" data-ugp-bay-theme="${idx}">
              ${ugList
                .map(
                  (u) =>
                    `<option value="${esc(u.key)}" ${u.key === bay.theme ? "selected" : ""}>${esc(u.name_zh)}（${u.types.map((t) => TYPE_LABELS_ZH[t] || t).join("/")}）</option>`
                )
                .join("")}
            </select>
          </div>
          <div class="ugp-bay-meta">${
            bay.ignored ? "本轮跳过 · 不扣次数 · 不占宝可梦" : `属性加成：${esc(typesLabel)}`
          }</div>
        </div>
      `;
    })
    .join("");

  const noBoxAlert = !hasBox
    ? `
      <div class="custom-alert custom-alert-warn">
        <span>多槽统筹规划需基于个人 BOX 分配互不冲突的多支 3 人探险队，请先前往「BOX 管理」导入油猴导出的练度数据。</span>
      </div>
    `
    : activeBayCount === 0
      ? `
      <div class="custom-alert custom-alert-warn">
        <span>当前 4 个槽位均已勾选「忽略」，请至少启用 1 个槽位后再执行统筹规划。</span>
      </div>
    `
      : "";

  const stratLabel = normPlanner.strategy === "max_depth" ? "极限冲层" : "总收益优先";
  return `
    <section class="pane-card custom-roster-card ugp-config-card" aria-labelledby="custom-roster-heading">
      <header class="custom-roster-hdr">
        <div>
          <h3 id="custom-roster-heading" class="pane-heading">地下通道多槽配置 · 启用 ${activeBayCount}/4 槽${ignoredBayCount > 0 ? `（已忽略 ${ignoredBayCount} 槽）` : ""}</h3>
          <p class="custom-roster-sub">不想刷的地层主题（如「远古」）或未解锁槽位可勾选「忽略此槽」（自动记忆），统筹时不扣次数、不占宝可梦。</p>
        </div>
        <div class="custom-toolbar-actions">
          <button type="button" class="btn btn-sm btn-primary" data-ugp-run="1" ${hasBox && activeBayCount > 0 ? "" : "disabled"}>开始多槽统筹规划</button>
          <button type="button" class="btn btn-sm btn-outline" data-custom-goto-box="1">${hasBox ? `管理 BOX (${boxCount})` : "导入 BOX"}</button>
        </div>
      </header>

      ${renderUndergroundSubViewBarHtml(true)}
      ${noBoxAlert}
      ${ugUsedPanelHtml}

      <div class="ugp-bays-grid">
        ${baysHtml}
      </div>

      <p class="muted-note ugp-config-foot">当前设置：${esc(stratLabel)} · 今日剩余 ${normPlanner.remainingRuns} 次 · 最高已解锁出发层 ${normPlanner.maxStartFloor} 层（可在左侧「目标关卡与模拟设置」调整）。</p>
    </section>
  `;
}

export function renderCustomRosterCardHtml({ customState, modeCtx, validation, gameData, expandedUids = null }) {
  if (modeCtx?.mode === "underground" && modeCtx?.ugSubMode === "planner") {
    return renderUndergroundPlannerConfigCardHtml({ customState, modeCtx, gameData });
  }
  const { plan, errors, warnings, legal } = validation;
  const boxCount = customState?.importedBox?.length || 0;
  const hasBox = boxCount > 0;
  if (modeCtx?.mode === "tower") {
    if (plan.isClimbFullBox) {
      return renderTowerFullBoxCardHtml({ customState, modeCtx, plan, gameData });
    }
    return `
      <section class="pane-card custom-roster-card tower-empty-box-card" aria-labelledby="custom-roster-heading">
        <header class="custom-roster-hdr">
          <div>
            <h3 id="custom-roster-heading" class="pane-heading">对战塔全盒出战顺位与冲层模拟</h3>
            <p class="custom-roster-sub">官方对战塔自动将盒内满足条件的全部宝可梦按「6 项实际面板总和」降序整盒接力参战（前 6 只首发，战败依次递补）。</p>
          </div>
          <div class="custom-toolbar-actions">
            <button type="button" class="btn btn-sm btn-primary" data-custom-goto-box="1">导入我的 BOX</button>
          </div>
        </header>
        <div class="empty-state tower-onboarding-empty">
          <p class="custom-result-empty-title">尚未导入个人 BOX</p>
          <p>在游戏页辅助工具点击顶部「复制BOX练度数据」，再点击右上角「导入 BOX → 从剪贴板一键读取并导入」，即可查看您的真实入塔顺位、期望冲层/BP 与前排变化技优化。</p>
          <div class="custom-result-empty-ops">
            <button type="button" class="btn btn-sm btn-primary" data-custom-goto-box="1">打开我的 BOX 一键导入</button>
          </div>
        </div>
      </section>
    `;
  }
  const roster = customState.roster || [];
  const rowsHtml = roster
    .map((m, i) => renderCustomMonRowHtml(m, i, roster.length, modeCtx, gameData, plan, expandedUids))
    .join("");
  const addSlotCardHtml =
    !plan.isClimbBox && roster.length < (plan.targetCount || 6)
      ? `
        <button
          type="button"
          class="custom-add-slot-card"
          data-custom-open-box-picker="1"
        >
          <span class="custom-add-slot-plus" aria-hidden="true">+</span>
          <span>添加第 ${roster.length + 1} 位队员（${roster.length}/${plan.targetCount || 6}）</span>
        </button>
      `
      : "";

  const valAlertHtml = !legal
    ? `
      <div class="custom-alert custom-alert-err" role="alert">
        <strong>阵容合法性提示：</strong>
        <ul>${errors.map((e) => `<li>${esc(e)}</li>`).join("")}</ul>
        ${
          plan.selectedMons.length > 0
            ? `
          <label class="custom-override-toggle">
            <input type="checkbox" id="custom-ignore-legality" data-custom-ignore-legality="1" ${customState.ignoreLegality ? "checked" : ""}>
            <span>忽略合法性限制，强制按当前阵容模拟（保留至少 1 只）</span>
          </label>
        `
            : ""
        }
      </div>
    `
    : warnings.length
      ? `
      <div class="custom-alert custom-alert-warn">
        ${warnings.map((w) => `<span>${esc(w)}</span>`).join(" · ")}
      </div>
    `
      : "";

  const primaryBoxBtn = `<button type="button" class="btn btn-sm btn-outline" data-custom-open-box-picker="1">${hasBox ? `选宠 / 添加 (BOX ${boxCount})` : "选宠 / 添加"}</button>`;
  const autoTeamQuickBtn = hasBox
    ? `<button type="button" class="btn btn-sm btn-primary" data-custom-auto-team="1">基于 BOX 自动配队</button>`
    : `<button type="button" class="btn btn-sm btn-outline" data-custom-goto-box="1">导入 BOX</button>`;
  const reSimQuickBtn = plan.selectedMons.length
    ? `<button type="button" class="btn btn-sm ${hasBox ? "btn-outline" : "btn-primary"}" data-custom-run-sim="1">重新模拟</button>`
    : "";

  let ugUsedPanelHtml = "";
  if (modeCtx?.mode === "underground" && hasBox) {
    const boxMap = new Map((customState.importedBox || []).map((m) => [m.uid, m]));
    const excludedList = (customState.ugExcludedUids || []).map((uid) => boxMap.get(uid)).filter(Boolean);
    const excludedSet = new Set(excludedList.map((m) => m.uid));
    const activeWithBox = plan.selectedMons.filter((m) => m.boxUid && boxMap.has(m.boxUid));
    const markableCount = activeWithBox.filter((m) => !excludedSet.has(m.boxUid)).length;
    const chipsHtml = excludedList
      .map((m) => {
        const sp = gameData.pokemonById.get(Number(m.id));
        const name = sp?.name_zh || sp?.name || formatDexBadgeCode(m.id, gameData);
        const rankTxt = m.rank > 0 ? ` ${ROMAN_RANKS[m.rank]}阶` : "";
        return `<button type="button" class="ug-used-chip" data-ug-toggle-used-uid="${esc(m.uid)}" title="点击取消今日已出战标记">${m.shiny ? "✨ " : ""}${esc(name)} Lv.${m.level}${esc(rankTxt)} ×</button>`;
      })
      .join("");
    ugUsedPanelHtml = `
      <div class="ug-used-panel">
        <div class="ug-used-hdr">
          <span class="ug-used-title">今日已出战排除（已排除 <strong>${excludedList.length}</strong> 只）</span>
          <div class="ug-used-ops">
            <button type="button" class="btn btn-xs btn-primary" data-ug-mark-team-used="1" ${markableCount ? "" : "disabled"} title="${activeWithBox.length ? "将当前阵容来自 BOX 的队员标记为今日已出战" : "仅支持标记来自 BOX 或自动配队的成员"}">将当前 ${activeWithBox.length || plan.targetCount} 人队标记已用</button>
            <button type="button" class="btn btn-xs btn-outline" data-custom-open-box-picker="box">从 BOX 勾选已用</button>
            ${excludedList.length ? `<button type="button" class="btn btn-xs btn-outline" data-ug-clear-used="1">一键清空</button>` : ""}
          </div>
        </div>
        ${chipsHtml ? `<div class="ug-used-chips">${chipsHtml}</div>` : `<p class="muted-note ug-used-hint">打完一轮 3 人探险后点击一键标记已用，自动配队时将跳过已排除个体（同物种其余个体仍可选）。</p>`}
      </div>
    `;
  }

  return `
    <section class="pane-card custom-roster-card" aria-labelledby="custom-roster-heading">
      <header class="custom-roster-hdr">
        <div class="custom-roster-title-wrap">
          <h3 id="custom-roster-heading" class="pane-heading">当前出战阵容</h3>
          <p class="custom-roster-sub">${esc(plan.teamLabel)} · 点击槽位可直接换宠，点击「微调」展开个体参数与禁招</p>
        </div>
        <div class="custom-toolbar-actions">
          ${autoTeamQuickBtn}
          ${reSimQuickBtn}
          ${primaryBoxBtn}
          <button type="button" class="btn btn-sm btn-outline" data-custom-opt-bans="1" ${plan.selectedMons.length ? "" : "disabled"}>优化变化技</button>
          <button type="button" class="btn btn-sm btn-outline" data-copy-custom-team="1" ${plan.selectedMons.length ? "" : "disabled"}>复制阵容</button>
          ${roster.length ? `<button type="button" class="btn btn-sm btn-outline" data-custom-clear-selected="1">清空</button>` : ""}
        </div>
      </header>

      ${modeCtx?.mode === "underground" ? renderUndergroundSubViewBarHtml(false) : ""}
      ${ugUsedPanelHtml}
      ${valAlertHtml}

      <div id="custom-roster-list" class="custom-roster-list custom-slot-grid">
        ${rowsHtml}${addSlotCardHtml}
      </div>
      ${
        !rowsHtml
          ? `<p class="muted-note">${
              hasBox
                ? "点击「基于 BOX 自动配队」一步算出最优阵容与战报，或点击上方空位自由挑选队员。"
                : "点击上方空位从全图鉴挑选队员（或从「三档公共参考作业」一键载入微调），也可导入个人 BOX 自动配队。"
            }</p>`
          : ""
      }
    </section>
  `;
}

function renderUndergroundPlannerResultHtml({ simBundle, gameData, isStale = false, customState = null }) {
  const ugPlan = simBundle?.ugPlan;
  if (!ugPlan) return "";
  const staleBar = isStale
    ? `
      <div class="custom-result-stale-bar" role="status">
        <span>槽位配置、已出战列表或模拟参数已变动，下方为上次统筹结果</span>
        <button type="button" class="btn btn-xs btn-primary" data-ugp-run="1">立即重新统筹</button>
      </div>
    `
    : "";
  const growthBar = ugPlan.overallGrowthSummary?.hasGrowth
    ? `
      <div class="custom-alert custom-growth-alert" role="note">
        <strong>📈 潜力养成提醒</strong>：${esc(ugPlan.overallGrowthSummary.summaryText)}
      </div>
    `
    : "";

  const excludedSet = new Set(Array.isArray(customState?.ugExcludedUids) ? customState.ugExcludedUids : []);
  const boxUidSet = new Set(
    (Array.isArray(customState?.importedBox) ? customState.importedBox : []).map((m) => m && m.uid).filter(Boolean)
  );
  const plannedUids = [];
  for (const b of ugPlan.bays || []) {
    if (b.status !== "planned") continue;
    for (const rm of b.rosterEntries || []) {
      if (rm.boxUid) plannedUids.push(rm.boxUid);
    }
  }
  const unmarkedCount = plannedUids.filter((u) => !excludedSet.has(u)).length;
  const allAlreadyMarked = plannedUids.length > 0 && unmarkedCount === 0;
  const stratLabel = ugPlan.strategy === "max_depth" ? "极限冲层" : "总收益优先";
  const depthLabel = ugPlan.searchMode === "deep" ? "深度搜索" : "标准搜索";
  const loanBayCount = (ugPlan.bays || []).filter((b) => b.status === "planned" && b.loan).length;

  const baysHtml = (ugPlan.bays || [])
    .map((b) => {
      if (b.status === "ignored") {
        return `
          <article class="ugp-plan-bay is-ignored" data-ugp-result-bay="${b.bay}">
            <div class="ugp-plan-bay-hdr">
              <span class="ugp-plan-bay-title">槽位 ${b.bay + 1} · ${esc(b.themeNameZh)}（${esc(b.themeTypesLabel)}）</span>
              <span class="badge">已忽略</span>
            </div>
          </article>
        `;
      }
      if (b.status !== "planned") {
        return `
          <article class="ugp-plan-bay is-skipped" data-ugp-result-bay="${b.bay}">
            <div class="ugp-plan-bay-hdr">
              <span class="ugp-plan-bay-title">槽位 ${b.bay + 1} · ${esc(b.themeNameZh)}（${esc(b.themeTypesLabel)}）</span>
              <span class="badge">${esc(b.reason || "本轮未派发")}</span>
            </div>
          </article>
        `;
      }

      const monsHtml = (b.rosterEntries || [])
        .map((rm) => {
          const sp = gameData?.pokemonById?.get(Number(rm.id));
          const code = formatDexBadgeCode(sp || rm.id, gameData);
          const name = sp?.name_zh || sp?.name || code;
          const rankTxt = rm.rank > 0 ? ` ${ROMAN_RANKS[rm.rank]}阶` : "";
          const origLv = Math.trunc(Number(rm.origLevel ?? rm.orig_level ?? 0));
          const origRkRaw = rm.origRank ?? rm.orig_rank;
          const origRk =
            origRkRaw !== undefined && origRkRaw !== null && origRkRaw !== ""
              ? Math.trunc(Number(origRkRaw))
              : -1;
          const gParts = [];
          if (origLv > 0 && rm.level > origLv) gParts.push(`Lv.${origLv}→${rm.level}`);
          if (origRk >= 0 && rm.rank > origRk) {
            gParts.push(`${origRk > 0 ? `${ROMAN_RANKS[origRk]}阶` : "0阶"}→${ROMAN_RANKS[rm.rank]}阶`);
          }
          const badges = [];
          if (rm.isLoan) {
            const loanPct = Math.round((Number(rm.loanBonus) || 0) * 100);
            badges.push(
              `<span class="badge badge-loan" title="好友借出的宠物：每支队伍最多借 1 只；回程 ₽/碎片/道具 +${loanPct}%，晶洞数量不变">借：${esc(rm.loanOwner || "好友")}${rm.loanTier ? `（${esc(rm.loanTier)}）` : ""}${loanPct > 0 ? ` +${loanPct}%` : ""}</span>`
            );
          }
          if (Number(rm.unequipFromMegaId) > 0) {
            badges.push(`<span class="badge badge-unequip">需卸超级石</span>`);
          }
          if (gParts.length) {
            badges.push(`<span class="badge badge-growth">需补：${esc(gParts.join("、"))}</span>`);
          }
          if (rm.ban?.length) {
            const bannedNames = rm.ban
              .map((k) => gameData?.moves?.[k]?.name_zh || k)
              .filter(Boolean);
            if (bannedNames.length) {
              badges.push(`<span class="badge ugp-ban-badge">禁：${esc(bannedNames.join("、"))}</span>`);
            }
          }
          const canMarkUsed = Boolean(rm.boxUid) && boxUidSet.has(rm.boxUid);
          const isUsed = canMarkUsed && excludedSet.has(rm.boxUid);
          return `
            <div class="ugp-mon-card ${rm.shiny ? "is-shiny" : ""}${isUsed ? " is-ug-used" : ""}">
              ${monImgHtml(rm.id, Boolean(rm.shiny), "", 42, "slot-sprite ugp-mon-sprite", sp?.key || sp?.name || "")}
              <div class="ugp-mon-info">
                <div class="ugp-mon-name"><span class="mon-dex-code">${esc(code)}</span> ${esc(name)}${rm.shiny ? " ✨" : ""}</div>
                <div class="ugp-mon-sub">Lv.${rm.level}${esc(rankTxt)}</div>
                ${badges.length ? `<div class="ugp-mon-badges">${badges.join("")}</div>` : ""}
              </div>
              ${
                canMarkUsed
                  ? `<button type="button" class="btn btn-xs btn-outline ugp-used-btn${isUsed ? " is-used" : ""}" data-ugp-toggle-used-uid="${esc(rm.boxUid)}" title="${isUsed ? "已标记今日已出战：点击取消" : "把这一个标记为今日已出战（之后统筹会跳过它，同物种其他个体仍可选）"}">${isUsed ? "已用 ✓" : "标记已用"}</button>`
                  : ""
              }
            </div>
          `;
        })
        .join("");

      const lootLine = b.lootSummary
        ? ` · 期望碎片 <strong>${b.lootSummary.shards.toFixed(1)}</strong> · 晶洞 <strong>${esc(formatUndergroundGeodeBreakdownZh(b.lootSummary))}</strong> · 神奇糖果 <strong>${b.lootSummary.rareCandy.toFixed(2)}</strong>`
        : "";
      const loanLine = b.loan
        ? ` · <span class="ugp-loan-note">借用 ${esc(b.loan.owner || "好友")}${b.loan.tier ? `（${esc(b.loan.tier)}）` : ""} 加成 <strong>+${Math.round((Number(b.loanBonus) || 0) * 100)}%</strong>（₽/碎片/道具，晶洞不变）</span>`
        : "";
      const banNoteHtml = b.banNotes?.length
        ? `<div class="ugp-ban-note">⚡ 出战前请核对招式禁用：${esc(b.banNotes.join("；"))}</div>`
        : "";

      return `
        <article class="ugp-plan-bay is-planned" data-ugp-result-bay="${b.bay}">
          <div class="ugp-plan-bay-hdr">
            <span class="ugp-plan-bay-title">槽位 ${b.bay + 1} · ${esc(b.themeNameZh)}（${esc(b.themeTypesLabel)}）</span>
            <div class="ugp-plan-bay-ops">
              <span class="badge badge-eff">建议 ${b.recommendedFloor} 层出发</span>
              <button
                type="button"
                class="btn btn-xs btn-outline"
                data-ugp-load-single="${b.bay}"
                title="将该槽主题、建议出发层与 3 人阵容载入单队手动模拟查看详细层数分布"
              >载入单队模拟</button>
            </div>
          </div>
          <div class="ugp-plan-metrics">
            期望推进 <strong>${b.avgFloor.toFixed(1)}</strong> 层${b.p20Floor > 0 ? `（P20 ${Math.round(b.p20Floor)} 层）` : ""} · 预计耗时${esc(b.durationText)}${lootLine}${loanLine}
          </div>
          <div class="ugp-mon-grid">
            ${monsHtml}
          </div>
          ${banNoteHtml}
        </article>
      `;
    })
    .join("");

  return `
    ${staleBar}
    ${growthBar}
    <section class="pane-card ugp-result-panel" aria-labelledby="ugp-result-heading">
      <header class="ugp-result-hdr">
        <div class="ugp-result-title-wrap">
          <h3 id="ugp-result-heading" class="pane-heading">地下通道多槽统筹结果</h3>
          <span class="badge">${esc(stratLabel)} · ${esc(depthLabel)}</span>
        </div>
        <button
          type="button"
          class="btn btn-xs btn-primary"
          data-ugp-mark-all-used="1"
          ${unmarkedCount > 0 ? "" : "disabled"}
        >${
          allAlreadyMarked
            ? "本轮规划队伍已标记已出战"
            : `将本轮规划队伍全部标记已出战${plannedUids.length ? `（${plannedUids.length} 只）` : ""}`
        }</button>
      </header>

      <div class="ugp-summary-bar">
        <span>本轮派发 <strong>${ugPlan.plannedCount}/${ugPlan.activeBayCount}</strong> 槽${ugPlan.ignoredBayCount > 0 ? `（已忽略 ${ugPlan.ignoredBayCount} 槽）` : ""}</span>
        <span>预计合计碎片 <strong>${ugPlan.aggLoot.shards.toFixed(1)}</strong></span>
        <span>晶洞 <strong>${esc(formatUndergroundGeodeBreakdownZh(ugPlan.aggLoot))}</strong></span>
        <span>神奇糖果 <strong>${ugPlan.aggLoot.rareCandy.toFixed(2)}</strong></span>
        ${loanBayCount > 0 ? `<span>好友借出 <strong>${loanBayCount}</strong> 槽（加成已计入）</span>` : ""}
        ${ugPlan.reservedCarryCount > 0 ? `<span class="ugp-reserve-note">已为后续趟次预留 ${ugPlan.reservedCarryCount} 只主力</span>` : ""}
      </div>

      <div class="ugp-plan-list">
        ${baysHtml}
      </div>
    </section>
  `;
}

export function renderCustomSimResultHtml({
  simBundle,
  replayViewKind,
  gameData,
  isStale = false,
  hasBox = false,
  customState = null,
  modeCtx = null,
}) {
  if (simBundle?.isUgPlan && simBundle?.ugPlan) {
    return renderUndergroundPlannerResultHtml({
      simBundle,
      gameData,
      isStale,
      customState,
    });
  }
  if (simBundle?.sim) {
    const staleBar = isStale
      ? `
        <div class="custom-result-stale-bar" role="status">
          <span>关卡参数或出战阵容已变动，下方为上次模拟结果</span>
          <button type="button" class="btn btn-xs btn-primary" data-custom-run-sim="1">立即重新模拟</button>
        </div>
      `
      : "";
    const growthSummary = simBundle.growthSummary;
    const growthBar = growthSummary?.hasGrowth
      ? `
        <div class="custom-alert custom-growth-alert" role="note">
          <strong>📈 潜力养成提醒</strong>：${esc(growthSummary.summaryText)}
        </div>
      `
      : "";
    const banOptAlert = simBundle.banOptAlert;
    const blocNukeAlert = banOptAlert?.blocNukeAlert;
    const blocNukeBar = blocNukeAlert
      ? `
        <div class="custom-alert custom-bloc-nuke-alert" role="note">
          <div class="custom-ban-opt-hdr">
            <strong>⚠ ${esc(blocNukeAlert.title || "首领专属增伤禁招（打其他玩法记得解禁）")}</strong>
            <span class="badge badge-bloc-ban">${esc(blocNukeAlert.noNukeStep)} / ${Math.round(blocNukeAlert.noNukeDmg || 0).toLocaleString()} → ${esc(blocNukeAlert.optStep)} / ${Math.round(blocNukeAlert.optDmg || 0).toLocaleString()}（${blocNukeAlert.deltaDmg >= 0 ? "+" : ""}${Math.round(blocNukeAlert.deltaDmg || 0).toLocaleString()}）</span>
          </div>
          <p class="custom-ban-opt-desc">以下高威力招式仅因宝可方块首领必中而临时禁用，打其他常规战斗前请记得解禁：</p>
          <ul class="custom-ban-opt-list">
            ${(blocNukeAlert.items || []).map((it) => `<li>${esc(it.text)}</li>`).join("")}
          </ul>
        </div>
      `
      : "";
    const banOptBar =
      banOptAlert && Array.isArray(banOptAlert.items) && banOptAlert.items.length > 0
        ? `
        <div class="custom-alert custom-ban-opt-alert" role="status">
          <div class="custom-ban-opt-hdr">
            <strong>⚡ ${esc(banOptAlert.title || "变化技优化提醒")}</strong>
            ${
              banOptAlert.metricLabel && banOptAlert.beforeText
                ? `<span class="badge badge-eff">${esc(banOptAlert.metricLabel)} ${esc(banOptAlert.beforeText)} → ${esc(banOptAlert.afterText)}（${esc(banOptAlert.deltaText)}）</span>`
                : ""
            }
          </div>
          <p class="custom-ban-opt-desc">${
            banOptAlert.hasStatusGain === false && banOptAlert.hasUnbanDamaging
              ? "检测到已禁用伤害招式，若此前为打宝可方块首领所设，出战前请记得解禁："
              : `${esc(banOptAlert.comparedLabel || "较不禁用变化技")}可显著提升表现，游戏内出战前请核对以下招式开关：`
          }</p>
          <ul class="custom-ban-opt-list">
            ${banOptAlert.items.map((it) => `<li>${esc(it.text)}</li>`).join("")}
          </ul>
        </div>
      `
        : "";
    const mechWarnings = Array.isArray(simBundle.mechWarnings) ? simBundle.mechWarnings.filter(Boolean) : [];
    const mechBar = mechWarnings.length
      ? `
        <div class="custom-alert custom-alert-warn custom-mech-alert" role="note">
          ${mechWarnings.map((w) => `<div>${esc(w)}</div>`).join("")}
        </div>
      `
      : "";
    return `
      ${staleBar}
      ${growthBar}
      ${blocNukeBar}
      ${banOptBar}
      ${mechBar}
      ${renderActiveTierDetailHtml({
        tierBundle: simBundle,
        replayViewKind,
        gameData,
      })}
    `;
  }
  if (modeCtx?.mode === "underground" && modeCtx?.ugSubMode === "planner") {
    return `
      <div class="empty-state custom-result-empty">
        <p class="custom-result-empty-title">地下通道多槽统筹结果</p>
        <p>配置 1–4 号槽位的地层主题与「忽略此槽」开关后，点击「开始多槽统筹规划」，即可从已导入 BOX 一次性分配互不冲突的多支 3 人探险队、最佳出发层与期望战利品。</p>
        <div class="custom-result-empty-ops">
          ${
            hasBox
              ? `<button type="button" class="btn btn-sm btn-primary" data-ugp-run="1">开始多槽统筹规划</button>`
              : `<button type="button" class="btn btn-sm btn-primary" data-custom-goto-box="1">前往 BOX 管理导入</button>`
          }
        </div>
      </div>
    `;
  }
  if (modeCtx?.mode === "tower") {
    if (!hasBox) return "";
    return `
      <section class="pane-card tower-sim-cta-card" aria-label="对战塔冲层与对战点预估">
        <div class="tower-sim-cta-text">
          <strong class="tower-sim-cta-title">对战塔冲层与对战点预估</strong>
          <p class="muted-note">基于下方全盒入塔顺位模拟期望推进层数、P10–P90 区间、F70/F100/F150/F200 通关率与期望对战点。</p>
        </div>
        <div class="tower-sim-cta-actions">
          <button type="button" class="btn btn-sm btn-primary" data-custom-auto-team="1">自动优化禁招并预估冲层</button>
          <button type="button" class="btn btn-sm btn-outline" data-custom-run-sim="1">直接预估当前全盒</button>
        </div>
      </section>
    `;
  }
  return `
    <div class="empty-state custom-result-empty">
      <p class="custom-result-empty-title">模拟战报与逐回合回放</p>
      <p>${
        hasBox
          ? "点击「基于 BOX 自动配队」一步生成最优出战阵容与战报，或在上方微调槽位后点击「重新模拟」。"
          : "在上方调整出战槽位后点击「模拟当前阵容」，或先导入个人 BOX 一键自动配队。"
      }</p>
      <div class="custom-result-empty-ops">
        ${
          hasBox
            ? `<button type="button" class="btn btn-sm btn-primary" data-custom-auto-team="1">基于 BOX 自动配队</button>
               <button type="button" class="btn btn-sm btn-outline" data-custom-run-sim="1">模拟当前槽位</button>`
            : `<button type="button" class="btn btn-sm btn-primary" data-custom-run-sim="1">模拟当前阵容</button>
               <button type="button" class="btn btn-sm btn-outline" data-custom-goto-box="1">导入我的 BOX</button>`
        }
      </div>
    </div>
  `;
}

export function renderCustomBoxManagerHtml({
  customState,
  modeCtx,
  gameData,
  importOpen = false,
}) {
  const hasBox = (customState?.importedBox?.length || 0) > 0;
  const openAttr = importOpen ? "open" : "";
  return `
    <section class="box-manager-workspace" aria-label="BOX 管理中心">
      <div class="box-manager-top-grid">
        <section class="pane-card custom-import-card" aria-label="导入 BOX">
          <div class="custom-clipboard-hero">
            <div class="custom-clipboard-hero-text">
              <strong>从辅助脚本一键同步个人 BOX</strong>
              <p class="muted-note">在游戏页点击油猴辅助工具顶部「复制BOX练度数据」，回到此处点击下方主按钮即可一步导入（同步超级石与地区异色图鉴加成，并自动热更新在编阵容练度）。</p>
            </div>
            <div class="custom-clipboard-hero-actions">
              <button type="button" class="btn btn-primary custom-clipboard-import-btn" data-custom-clipboard-import="1">
                <svg width="15" height="15" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <rect x="4" y="3.5" width="12" height="14" rx="2" stroke="currentColor" stroke-width="1.6"/>
                  <path d="M7.2 3.5V2.8a1.3 1.3 0 0 1 1.3-1.3h3a1.3 1.3 0 0 1 1.3 1.3v.7M7.5 9.5h5M7.5 13h3.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
                </svg>
                <span>从剪贴板一键读取并导入</span>
              </button>
              <input
                type="file"
                id="custom-box-file"
                accept=".md,.txt,text/markdown,text/plain"
                hidden
              >
              <button type="button" class="btn btn-sm btn-outline" data-custom-upload-box="1">上传 .md/.txt 文件</button>
            </div>
          </div>
          <div id="custom-import-feedback" class="custom-import-feedback muted-note" role="status"></div>
          <details class="custom-import-box rules-fold" ${openAttr}>
            <summary class="rules-fold-summary">
              <span>手动粘贴 Markdown 文本导入（剪贴板权限受限时使用）</span>
            </summary>
            <div class="custom-import-body">
              <p class="custom-import-hint">
                未安装脚本？前往
                <a href="${GREASYFORK_HELPER_URL}" target="_blank" rel="noopener noreferrer">GreasyFork 安装「Poke'Catch辅助工具」</a>
                ，复制「# 练度信息」后粘贴至下方：
              </p>
              <textarea
                id="custom-box-paste"
                class="custom-box-textarea"
                rows="4"
                placeholder="在此粘贴「# 练度信息」或「## BOX」Markdown 表格..."
              >${esc(customState.pasteText || "")}</textarea>
              <div class="custom-import-actions">
                <button type="button" class="btn btn-sm btn-primary" data-custom-import-box="1">解析并导入 BOX</button>
                <button type="button" class="btn btn-sm btn-outline" data-custom-clear-paste="1">清空文本框</button>
              </div>
            </div>
          </details>
        </section>

        <div class="box-manager-meta-col">
          ${renderCustomShinyRegionPanelHtml(customState)}
          <div id="custom-mega-stones-container">
            ${renderCustomMegaStonesPanelHtml(customState, gameData)}
          </div>
        </div>
      </div>

      <div id="custom-box-grid-container">
        ${renderCustomBoxGridHtml(customState, modeCtx, gameData, { showEmpty: true })}
      </div>
    </section>
  `;
}

export function renderCustomWorkspaceHtml({
  customState,
  modeCtx,
  validation,
  simBundle,
  replayViewKind,
  gameData,
  isResultStale = false,
  expandedUids = null,
  headerHtml = "",
}) {
  const hasBox = (customState?.importedBox?.length || 0) > 0;
  const isResultFirst = modeCtx?.mode === "tower";
  const rosterPaneHtml = `
      <div id="custom-roster-container" class="custom-roster-pane">
        ${renderCustomRosterCardHtml({ customState, modeCtx, validation, gameData, expandedUids })}
      </div>`;
  const resultPaneHtml = `
      <div id="custom-sim-result-container" class="custom-result-pane">
        ${renderCustomSimResultHtml({
          simBundle,
          replayViewKind,
          gameData,
          isStale: isResultStale,
          hasBox,
          customState,
          modeCtx,
        })}
      </div>`;
  return `
    ${headerHtml}
    <section class="custom-workspace${isResultFirst ? " is-result-first" : ""}" aria-label="个人 BOX 配队与微调工作区">
      ${isResultFirst ? `${resultPaneHtml}\n${rosterPaneHtml}` : `${rosterPaneHtml}\n${resultPaneHtml}`}
    </section>
  `;
}
