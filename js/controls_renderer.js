/**
 * 左侧面板动态表单控件渲染模块。
 */

import { UG_VALID_START_FLOORS, normalizeUgPlannerState } from "./custom_box.js?v=017d4c3c17";
import { getRegionStarterLines } from "./reachability.js?v=017d4c3c17";
import { monImgHtml } from "./sprites.js?v=017d4c3c17";
import {
  ALL_TYPES,
  CANDY_PROGRESS_OPTIONS,
  CANDY_TARGET_OPTIONS,
  TYPE_LABELS_ZH,
  REGION_LABELS_ZH,
  TASTE_LABELS_ZH,
  getBlocBossIds,
  getRaidBossesForType,
  isLegendChromaCapable,
  stripLegendZoneTag,
} from "./modes.js?v=017d4c3c17";
import { esc, formatDexBadgeCode, sortByDexOrder } from "./utils.js?v=017d4c3c17";

export const MODE_DESCRIPTIONS = {
  progression: "计算单地区各关键节点阵容演进与对局回放。",
  story: "针对主线章节道馆/头目单战、道路/馆前连战与联盟挑战，基于个人 BOX 自动配队或微调模拟。",
  league_elite: "通关后精英联盟 I–V 阶五连战配队与模拟（限带 1 只传说宝可梦）。",
  legend_capture: "传说区域、游走传说与世界首领捕获战配队与模拟。",
  legend_elite: "传说区域精英 I–V 与 ✦ 异色阶挑战配队与模拟（限带 1 只传说宝可梦）。",
  raid: "常驻每日异色团体战配队与模拟（2 只己方 + 4 只随机助战，限带 1 只传说宝可梦）。",
  mega_raid: "周二传说超级团体战与道路天气超级战配队与模拟。",
  candy: "糖果工厂每日单属性爬塔配队与里程碑收益模拟。",
  tower: "基于个人 BOX 的对战塔全盒出战顺位排行、接力冲层/BP 模拟与前排变化技优化。",
  underground: "神奥地下通道 3 人探险队配队、多槽统筹规划与挖掘产出模拟。",
  realtime_boss: "宝可方块首领（10 只）与世界首领阿尔宙斯一阶段破盾（3 队 × 6 只）配队与模拟。",
};

export const CUSTOM_MODE_DESCRIPTIONS = MODE_DESCRIPTIONS;

const POKEBALL_LINE_SVG = `<svg class="choice-pokeball-icon" width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9.25" stroke="currentColor" stroke-width="1.7"/><path d="M2.75 12h6.25m6 0h6.25" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.7"/></svg>`;

function renderSegmentedControl({ label, name, cfgKey, options, currentValue, cols }) {
  const curStr = String(currentValue ?? "");
  const colCount = cols || options.length;
  const items = options
    .map((opt) => {
      const valStr = String(opt.value);
      const checked = valStr === curStr;
      return `
        <label class="seg-option">
          <input type="radio" name="${esc(name)}" value="${esc(valStr)}" data-cfg="${esc(cfgKey)}" ${checked ? "checked" : ""}>
          <span>${esc(opt.label)}</span>
        </label>
      `;
    })
    .join("");
  return `
    <fieldset class="ctrl-fieldset">
      <legend class="ctrl-label">${esc(label)}</legend>
      <div class="seg-control seg-cols-${colCount}">${items}</div>
    </fieldset>
  `;
}

export function renderStrategyControlHtml({
  name,
  attrName,
  currentStrategy = "stable",
  strategyState = null,
}) {
  const speedAllowed = strategyState ? Boolean(strategyState.allowed) : true;
  const effStrat = speedAllowed && currentStrategy === "speed" ? "speed" : "stable";
  const speedReason =
    strategyState?.reason ||
    "在保证高胜率的前提下优先压低通关回合数";
  return `
    <fieldset class="ctrl-fieldset">
      <legend class="ctrl-label">配队策略</legend>
      <div class="seg-control seg-cols-2">
        <label class="seg-option" title="以最高胜率与稳健通关为目标（默认）">
          <input type="radio" name="${esc(name)}" value="stable" ${esc(attrName)}="stable" ${effStrat === "stable" ? "checked" : ""}>
          <span>稳定</span>
        </label>
        <label class="seg-option" data-strategy-speed-label="${esc(name)}" title="${esc(speedReason)}">
          <input type="radio" name="${esc(name)}" value="speed" ${esc(attrName)}="speed" ${effStrat === "speed" ? "checked" : ""} ${speedAllowed ? "" : "disabled"}>
          <span>速杀</span>
        </label>
      </div>
    </fieldset>
  `;
}

function renderStarterChoiceCards({
  label,
  name,
  starters,
  selectedId,
  zeroLabel,
  attrName,
  attrVal,
  gameData,
}) {
  const selNum = Number(selectedId) || 0;
  const attrStr = `${esc(attrName)}="${esc(attrVal)}"`;
  const starterCards = starters
    .map((s) => {
      const sp = gameData.pokemonById?.get(s.base_id);
      const checked = s.base_id === selNum;
      return `
        <label class="choice-card">
          <input type="radio" name="${esc(name)}" value="${s.base_id}" ${attrStr} ${checked ? "checked" : ""}>
          <span class="choice-card-media">${monImgHtml(s.base_id, false, "", 32, "choice-sprite", sp?.key || sp?.name || "")}</span>
          <span class="choice-card-text">
            <span class="choice-card-name">${esc(s.name_zh)}</span>
            <span class="choice-card-meta">${formatDexBadgeCode(sp || s.base_id, gameData)}</span>
          </span>
        </label>
      `;
    })
    .join("");

  const anyCard = `
    <label class="choice-card is-any">
      <input type="radio" name="${esc(name)}" value="0" ${attrStr} ${selNum === 0 ? "checked" : ""}>
      <span class="choice-card-media">${POKEBALL_LINE_SVG}</span>
      <span class="choice-card-text">
        <span class="choice-card-name">${esc(zeroLabel)}</span>
        <span class="choice-card-meta">自由搭配</span>
      </span>
    </label>
  `;

  return `
    <fieldset class="ctrl-fieldset">
      <legend class="ctrl-label">${esc(label)}</legend>
      <div class="starter-choice-grid">${starterCards}${anyCard}</div>
    </fieldset>
  `;
}

function renderTasteChoiceCards({ currentValue }) {
  const curStr = String(currentValue || "atk");
  const cards = Object.entries(TASTE_LABELS_ZH)
    .map(([k, zh]) => {
      const m = String(zh).match(/^(.+?)\s*\((.+)\)$/);
      const title = m ? m[1] : zh;
      const note = m ? m[2] : "";
      const checked = k === curStr;
      return `
        <label class="taste-card">
          <input type="radio" name="ctrl-bloc-taste" value="${esc(k)}" data-cfg="blocTaste" ${checked ? "checked" : ""}>
          <span class="taste-card-name">${esc(title)}</span>
          ${note ? `<span class="taste-card-meta">${esc(note)}</span>` : ""}
        </label>
      `;
    })
    .join("");

  return `
    <fieldset class="ctrl-fieldset">
      <legend class="ctrl-label">今日口味规则</legend>
      <div class="taste-choice-grid">${cards}</div>
    </fieldset>
  `;
}

function renderNumberStepper({ id, label, cfgKey, value, min, max, step = 1, unit = "F" }) {
  return `
    <div class="field-group">
      <label for="${esc(id)}">${esc(label)}</label>
      <div class="num-stepper">
        <button type="button" class="stepper-btn" data-step-dir="-1" aria-label="减少${esc(label)}">−</button>
        <div class="stepper-input-wrap">
          <input
            id="${esc(id)}"
            type="number"
            min="${min}"
            max="${max}"
            step="${step}"
            value="${esc(value)}"
            data-cfg="${esc(cfgKey)}"
            inputmode="numeric"
          >
          ${unit ? `<span class="stepper-unit" aria-hidden="true">${esc(unit)}</span>` : ""}
        </div>
        <button type="button" class="stepper-btn" data-step-dir="1" aria-label="增加${esc(label)}">+</button>
      </div>
    </div>
  `;
}

export function renderDynamicModeControls({
  mode,
  modeConfig: cfg,
  starterFilterId,
  gameData: gd,
  reachIndex: ri,
  liveCandyDay = null,
  isCustomBattle = false,
  ugPlanner = null,
}) {
  if (!gd || !ri || !cfg) return "";
  const regOrder = ri.region_order || ["kanto", "johto", "hoenn", "sinnoh", "unova", "kalos"];
  const regionOptions = regOrder
    .filter((r) => Boolean(ri.regions?.[r] || REGION_LABELS_ZH[r]))
    .map((r) => ({
      value: r,
      label: ri.regions?.[r]?.name_zh || REGION_LABELS_ZH[r] || r,
    }));

  if (mode === "progression") {
    const lines = getRegionStarterLines(gd, ri, cfg.progRegion);
    const rawStarter = Number(cfg.progStarterId);
    const selStarter =
      rawStarter === 0
        ? 0
        : lines.some((l) => l.base_id === rawStarter)
          ? rawStarter
          : lines[0]?.base_id ?? 0;

    return `
      ${renderSegmentedControl({
        label: "推进地区",
        name: "ctrl-prog-reg",
        cfgKey: "progRegion",
        options: regionOptions,
        currentValue: cfg.progRegion,
        cols: regionOptions.length,
      })}
      ${renderStarterChoiceCards({
        label: "开局御三家",
        name: "ctrl-prog-st",
        starters: lines,
        selectedId: selStarter,
        zeroLabel: "不锁定",
        attrName: "data-cfg",
        attrVal: "progStarterId",
        gameData: gd,
      })}
      ${renderSegmentedControl({
        label: "获取池",
        name: "ctrl-prog-style",
        cfgKey: "progStyle",
        options: [
          { value: "f2p", label: "稳定速通" },
          { value: "full", label: "自定义开荒" },
        ],
        currentValue: cfg.progStyle,
        cols: 2,
      })}
      ${renderSegmentedControl({
        label: "搜索深度",
        name: "ctrl-prog-depth",
        cfgKey: "progSearchDepth",
        options: [
          { value: "standard", label: "标准搜索" },
          { value: "deep", label: "深度搜索" },
        ],
        currentValue: cfg.progSearchDepth === "deep" ? "deep" : "standard",
        cols: 2,
      })}
      <label class="switch-item">
        <span class="switch-label">包含联盟后解锁下一地区的关底章节</span>
        <input
          type="checkbox"
          switch
          role="switch"
          class="ui-switch"
          data-cfg-bool="progIncludePostLeague"
          ${cfg.progIncludePostLeague ? "checked" : ""}
        >
      </label>
    `;
  }

  if (mode === "story" || mode === "story_single" || mode === "story_gauntlet") {
    const sk =
      mode === "story_single"
        ? "single"
        : mode === "story_gauntlet"
          ? cfg.gauntletKind || "pre_gym"
          : cfg.storyKind || "single";
    const isLeagueMode = sk === "league_healed" || sk === "league_unhealed";
    const curCh = ri.chapters?.[Number(cfg.chapterIdx)] || ri.chapters?.[0];
    const activeReg = isLeagueMode ? cfg.storyRegion || "sinnoh" : curCh?.region || "kanto";
    const starters = getRegionStarterLines(gd, ri, activeReg);
    const validStarter = starters.some((s) => s.base_id === Number(starterFilterId))
      ? Number(starterFilterId)
      : 0;
    const subCtrl = isLeagueMode
      ? renderSegmentedControl({
          label: "联盟所属地区",
          name: "ctrl-sg-reg",
          cfgKey: "storyRegion",
          options: regionOptions,
          currentValue: cfg.storyRegion,
          cols: regionOptions.length,
        })
      : `
      <div class="field-group">
        <label for="ctrl-ch">目标主线章节</label>
        <select id="ctrl-ch" data-cfg="chapterIdx">
          ${(ri.chapters || []).map((c) => `<option value="${c.index}" ${c.index === Number(cfg.chapterIdx) ? "selected" : ""}>${esc(c.title)} (Lv.${c.level_cap})</option>`).join("")}
        </select>
      </div>
    `;
    return `
      <div class="field-group">
        <label for="ctrl-story-kind">挑战范围</label>
        <select id="ctrl-story-kind" data-cfg="storyKind">
          <option value="single" ${sk === "single" ? "selected" : ""}>道馆 / 头目单场首领战</option>
          <option value="pre_gym" ${sk === "pre_gym" ? "selected" : ""}>馆前训练家 + 首领无回血直连</option>
          <option value="joint" ${sk === "joint" ? "selected" : ""}>长途道路 + 馆前 + 首领联合连战</option>
          <option value="road" ${sk === "road" ? "selected" : ""}>本章最长无回血道路连战</option>
          <option value="league_unhealed" ${sk === "league_unhealed" ? "selected" : ""}>宝可梦联盟全程（每房 4 训练家 + 头目直连）</option>
          <option value="league_healed" ${sk === "league_healed" ? "selected" : ""}>宝可梦联盟首领战（仅四天王与冠军，每战回血）</option>
        </select>
      </div>
      ${subCtrl}
      ${renderStarterChoiceCards({
        label: "劲敌克制对应的开局御三家",
        name: "ctrl-st-filter",
        starters,
        selectedId: validStarter,
        zeroLabel: "不限御三家",
        attrName: "data-starter-filter",
        attrVal: "1",
        gameData: gd,
      })}
    `;
  }

  if (mode === "league_elite") {
    return `
      ${renderSegmentedControl({
        label: "联盟地区",
        name: "ctrl-el-reg",
        cfgKey: "eliteLeagueRegion",
        options: regionOptions,
        currentValue: cfg.eliteLeagueRegion,
        cols: regionOptions.length,
      })}
      ${renderSegmentedControl({
        label: "精英阶数",
        name: "ctrl-el-tier",
        cfgKey: "eliteLeagueTier",
        options: [1, 2, 3, 4, 5].map((t) => ({ value: t, label: ["I", "II", "III", "IV", "V"][t - 1] })),
        currentValue: Number(cfg.eliteLeagueTier),
        cols: 5,
      })}
    `;
  }

  if (mode === "legend_capture") {
    const legList = sortByDexOrder(ri.legend_fights || [], (lf) => lf.foe_id, gd);
    return `
      <div class="field-group">
        <label for="ctrl-leg-key">目标传说 / 幻之宝可梦</label>
        <select id="ctrl-leg-key" data-cfg="legendKey">
          ${legList
            .map((lf) => {
              const k = `${lf.zone_id}:${lf.foe_id}`;
              return `<option value="${esc(k)}" ${k === cfg.legendKey ? "selected" : ""}>${formatDexBadgeCode(lf.foe_id, gd)} ${esc(lf.desc)}</option>`;
            })
            .join("")}
        </select>
      </div>
    `;
  }

  if (mode === "legend_elite") {
    const eliteList = sortByDexOrder(
      (ri.legend_fights || []).filter((f) => f.elite_template != null),
      (lf) => lf.foe_id,
      gd
    );
    const curLf = eliteList.find((f) => `${f.zone_id}:${f.foe_id}` === cfg.legendEliteKey) || eliteList[0];
    const hasChroma = isLegendChromaCapable(gd, curLf);
    const tierOpts = [1, 2, 3, 4, 5, ...(hasChroma ? [6] : [])].map((t) => ({
      value: t,
      label: t === 6 ? "✦" : ["I", "II", "III", "IV", "V"][t - 1],
    }));
    return `
      <div class="field-group">
        <label for="ctrl-le-key">目标传说区域</label>
        <select id="ctrl-le-key" data-cfg="legendEliteKey">
          ${eliteList
            .map((lf) => {
              const k = `${lf.zone_id}:${lf.foe_id}`;
              const cleanDesc = stripLegendZoneTag(lf.desc);
              return `<option value="${esc(k)}" ${k === cfg.legendEliteKey ? "selected" : ""}>${formatDexBadgeCode(lf.foe_id, gd)} ${esc(cleanDesc)}</option>`;
            })
            .join("")}
        </select>
      </div>
      ${renderSegmentedControl({
        label: hasChroma ? "精英阶数（✦ 异色挑战 · 限带 1 只传说宝可梦）" : "精英阶数（限带 1 只传说宝可梦）",
        name: "ctrl-le-tier",
        cfgKey: "legendEliteTier",
        options: tierOpts,
        currentValue: Number(cfg.legendEliteTier),
        cols: hasChroma ? 6 : 5,
      })}
    `;
  }

  if (mode === "mega_raid") {
    const subMode = cfg.megaSubMode === "mega_chapter" ? "mega_chapter" : "mega_zone";
    const subNav = renderSegmentedControl({
      label: "超级团体战类别",
      name: "ctrl-mega-sub",
      cfgKey: "megaSubMode",
      options: [
        { value: "mega_zone", label: "周二传说超级团体战" },
        { value: "mega_chapter", label: "道路天气超级战" },
      ],
      currentValue: subMode,
      cols: 2,
    });
    if (subMode === "mega_chapter") {
      const mChs = sortByDexOrder(ri.mega_chapter_fights || [], (mc) => mc.mega_id, gd);
      return `
        ${subNav}
        <div class="field-group">
          <label for="ctrl-mc-key">道路天气超级首领</label>
          <select id="ctrl-mc-key" data-cfg="megaChapterKey">
            ${mChs
              .map((mc) => {
                const k = `${mc.key}:${mc.mega_id}`;
                const regZh = REGION_LABELS_ZH[mc.region] || mc.region;
                return `<option value="${esc(k)}" ${k === cfg.megaChapterKey ? "selected" : ""}>${formatDexBadgeCode(mc.mega_id, gd)} ${esc(mc.mega_name_zh)} (${esc(regZh)} · ${esc(mc.chapter_zh)})</option>`;
              })
              .join("")}
          </select>
        </div>
      `;
    }
    const mZones = sortByDexOrder(ri.mega_zone_fights || [], (mf) => mf.foe_id, gd);
    const curMf = mZones.find((mf) => `${mf.zone_id}:${mf.foe_id}` === cfg.megaZoneKey) || mZones[0];
    const hasMegaChroma = isLegendChromaCapable(gd, curMf);
    const megaTierOpts = [7, 1, 2, 3, 4, 5, ...(hasMegaChroma ? [6] : [])].map((t) => ({
      value: t,
      label: t === 7 ? "●" : t === 6 ? "✦" : ["I", "II", "III", "IV", "V"][t - 1],
    }));
    const rawCurMzt = Number(cfg.megaZoneTier ?? 1);
    const curMzt = rawCurMzt === 7 ? 7 : Math.min(hasMegaChroma ? 6 : 5, Math.max(1, rawCurMzt));
    return `
      ${subNav}
      <div class="field-group">
        <label for="ctrl-mz-key">周二传说超级团体战首领</label>
        <select id="ctrl-mz-key" data-cfg="megaZoneKey">
          ${mZones
            .map((mf) => {
              const k = `${mf.zone_id}:${mf.foe_id}`;
              return `<option value="${esc(k)}" ${k === cfg.megaZoneKey ? "selected" : ""}>${formatDexBadgeCode(mf.foe_id, gd)} ${esc(stripLegendZoneTag(mf.desc))}</option>`;
            })
            .join("")}
        </select>
      </div>
      ${renderSegmentedControl({
        label: hasMegaChroma
          ? "挑战阶数（● 前置捕获 / I–V 阶 / ✦ 异色 · 限带 1 只传说宝可梦）"
          : "挑战阶数（● 前置捕获 / I–V 阶 · 限带 1 只传说宝可梦）",
        name: "ctrl-mz-tier",
        cfgKey: "megaZoneTier",
        options: megaTierOpts,
        currentValue: curMzt,
        cols: hasMegaChroma ? 7 : 6,
      })}
    `;
  }

  if (mode === "raid") {
    const bosses = getRaidBossesForType(gd, cfg.raidType || "water");
    const selBossId = bosses.some((b) => b.id === Number(cfg.raidBossId))
      ? Number(cfg.raidBossId)
      : 0;
    return `
      <div class="field-group">
        <label for="ctrl-raid-type">场地属性</label>
        <select id="ctrl-raid-type" data-cfg="raidType">
          ${ALL_TYPES.map((t) => `<option value="${t}" ${t === cfg.raidType ? "selected" : ""}>${TYPE_LABELS_ZH[t]}属性</option>`).join("")}
        </select>
      </div>
      <div class="field-group">
        <label for="ctrl-raid-boss">指定首领（可选）</label>
        <select id="ctrl-raid-boss" data-cfg="raidBossId">
          <option value="0" ${!selBossId ? "selected" : ""}>默认代表首领</option>
          ${bosses.map((b) => `<option value="${b.id}" ${b.id === selBossId ? "selected" : ""}>${formatDexBadgeCode(b, gd)} ${esc(b.name_zh)} (种族${b.bst})</option>`).join("")}
        </select>
      </div>
    `;
  }

  if (mode === "candy") {
    const todayType = liveCandyDay?.candyType && ALL_TYPES.includes(liveCandyDay.candyType)
      ? liveCandyDay.candyType
      : "";
    const typeLabel = todayType
      ? `当日工厂属性主题（今日：${TYPE_LABELS_ZH[todayType]}）`
      : "当日工厂属性主题";
    const curProg = CANDY_PROGRESS_OPTIONS.some((o) => o.value === cfg.candyProgress)
      ? cfg.candyProgress
      : "mixed";
    const curTarget = CANDY_TARGET_OPTIONS.some((o) => o.value === Number(cfg.candyTarget))
      ? Number(cfg.candyTarget)
      : 100;
    return `
      <div class="field-group">
        <label for="ctrl-candy-type">${esc(typeLabel)}</label>
        <select id="ctrl-candy-type" data-cfg="candyType">
          ${ALL_TYPES.map((t) => `<option value="${t}" ${t === cfg.candyType ? "selected" : ""}>${TYPE_LABELS_ZH[t]}属性日${t === todayType ? "（今日）" : ""}</option>`).join("")}
        </select>
      </div>
      ${renderSegmentedControl({
        label: "目标里程碑",
        name: "ctrl-candy-target",
        cfgKey: "candyTarget",
        options: CANDY_TARGET_OPTIONS.map((o) => ({ value: o.value, label: o.label })),
        currentValue: curTarget,
        cols: 3,
      })}
      <div class="field-group">
        <label for="ctrl-candy-prog">通关进度</label>
        <select id="ctrl-candy-prog" data-cfg="candyProgress">
          ${CANDY_PROGRESS_OPTIONS.map((o) => `<option value="${esc(o.value)}" ${o.value === curProg ? "selected" : ""}>${esc(o.label)}</option>`).join("")}
        </select>
      </div>
      ${renderSegmentedControl({
        label: "当日阵容",
        name: "ctrl-candy-day",
        cfgKey: "candyDayMode",
        options: [
          { value: "current", label: "今日固定阵容" },
          { value: "random", label: "随机日均值" },
        ],
        currentValue: cfg.candyDayMode === "random" ? "random" : "current",
        cols: 2,
      })}
    `;
  }

  if (mode === "tower") {
    const isRandom = cfg.towerWeekMode === "random";
    return `
      ${renderSegmentedControl({
        label: "本周对手",
        name: "ctrl-tw-wk",
        cfgKey: "towerWeekMode",
        options: [
          { value: "current", label: "本周固定阵容" },
          { value: "random", label: "跨周随机均值" },
        ],
        currentValue: isRandom ? "random" : "current",
        cols: 2,
      })}
      ${renderNumberStepper({
        id: "ctrl-tw-max",
        label: "模拟冲塔上限层数",
        cfgKey: "towerMaxFloor",
        value: cfg.towerMaxFloor || 500,
        min: 50,
        max: 500,
        step: 10,
      })}
    `;
  }

  if (mode === "underground") {
    const ugList = gd.side_modes?.underground_themes || [];
    const ugCeil = Number(gd.config?.UNDERGROUND?.FLOORS) || 1000;
    const normPlanner = isCustomBattle ? normalizeUgPlannerState(ugPlanner, gd) : null;
    const isPlanner = Boolean(isCustomBattle && (cfg.ugSubMode === "planner" || normPlanner?.subView === "planner"));
    const subSwitchHtml = isCustomBattle
      ? `
      <fieldset class="ctrl-fieldset">
        <legend class="ctrl-label">评估模式</legend>
        <div class="seg-control seg-cols-2">
          <label class="seg-option">
            <input type="radio" name="ctrl-ug-sub" value="planner" data-ugp-subview="planner" ${isPlanner ? "checked" : ""}>
            <span>多槽统筹规划</span>
          </label>
          <label class="seg-option">
            <input type="radio" name="ctrl-ug-sub" value="single" data-ugp-subview="single" ${!isPlanner ? "checked" : ""}>
            <span>单队手动模拟</span>
          </label>
        </div>
      </fieldset>
    `
      : "";

    if (isPlanner && normPlanner) {
      return `
        ${subSwitchHtml}
        <fieldset class="ctrl-fieldset">
          <legend class="ctrl-label">规划策略</legend>
          <div class="seg-control seg-cols-2">
            <label class="seg-option" title="按等效碎片总价值统筹启用槽位与后续趟次主力预留">
              <input type="radio" name="ctrl-ugp-strat" value="total_value" data-ugp-strategy="total_value" ${normPlanner.strategy === "total_value" ? "checked" : ""}>
              <span>总收益优先</span>
            </label>
            <label class="seg-option" title="集中最强战力优先冲击单槽极限深层">
              <input type="radio" name="ctrl-ugp-strat" value="max_depth" data-ugp-strategy="max_depth" ${normPlanner.strategy === "max_depth" ? "checked" : ""}>
              <span>极限冲层</span>
            </label>
          </div>
        </fieldset>
        <div class="field-group">
          <label for="ctrl-ugp-runs">今日剩余次数</label>
          <div class="num-stepper">
            <button type="button" class="stepper-btn" data-step-dir="-1" aria-label="减少今日剩余次数">−</button>
            <div class="stepper-input-wrap">
              <input
                id="ctrl-ugp-runs"
                type="number"
                min="1"
                max="10"
                step="1"
                value="${esc(normPlanner.remainingRuns)}"
                data-ugp-runs="1"
                inputmode="numeric"
              >
              <span class="stepper-unit" aria-hidden="true">次</span>
            </div>
            <button type="button" class="stepper-btn" data-step-dir="1" aria-label="增加今日剩余次数">+</button>
          </div>
        </div>
        <div class="field-group">
          <label for="ctrl-ugp-maxstart">最高已解锁出发层</label>
          <select id="ctrl-ugp-maxstart" data-ugp-max-start="1">
            ${[...UG_VALID_START_FLOORS]
              .reverse()
              .map(
                (f) =>
                  `<option value="${f}" ${f === normPlanner.maxStartFloor ? "selected" : ""}>${f} 层${f === 150 ? "（全解锁）" : ""}</option>`
              )
              .join("")}
          </select>
        </div>
        ${renderNumberStepper({
          id: "ctrl-ug-max",
          label: "目标层数上限",
          cfgKey: "ugMaxFloor",
          value: cfg.ugMaxFloor || ugCeil,
          min: 50,
          max: ugCeil,
          step: 50,
        })}
      `;
    }

    return `
      ${subSwitchHtml}
      <div class="field-group">
        <label for="ctrl-ug-th">地下通道地层主题</label>
        <select id="ctrl-ug-th" data-cfg="ugTheme">
          ${ugList
            .map(
              (u) =>
                `<option value="${esc(u.key)}" ${u.key === cfg.ugTheme ? "selected" : ""}>${esc(u.name_zh)} (${u.types.map((t) => TYPE_LABELS_ZH[t]).join("/")})</option>`
            )
            .join("")}
        </select>
      </div>
      ${renderNumberStepper({
        id: "ctrl-ug-start",
        label: "出发层数",
        cfgKey: "ugStartFloor",
        value: cfg.ugStartFloor || 1,
        min: 1,
        max: ugCeil,
        step: 10,
      })}
      ${renderNumberStepper({
        id: "ctrl-ug-max",
        label: "目标层数上限",
        cfgKey: "ugMaxFloor",
        value: cfg.ugMaxFloor || ugCeil,
        min: 50,
        max: ugCeil,
        step: 50,
      })}
    `;
  }

  const blocIds = getBlocBossIds(gd);
  const todayBlocBossId =
    Number.isInteger(liveCandyDay?.blocBossId) && blocIds.includes(liveCandyDay.blocBossId)
      ? liveCandyDay.blocBossId
      : 0;
  const subFields =
    cfg.rtSubMode === "world_boss"
      ? `<p class="muted-note">组合 3 队 × 6 只不重复破盾阵容（一阶段护盾无口味加成，固定异色加成 +10%）。</p>`
      : `
    <div class="field-group">
      <label for="ctrl-bloc-id">宝可方块首领</label>
      <select id="ctrl-bloc-id" data-cfg="blocBossId">
        ${blocIds
          .map((id) => {
            const sp = gd.pokemonById.get(Number(id));
            const todaySuffix = Number(id) === todayBlocBossId ? "（今日）" : "";
            return `<option value="${id}" ${Number(id) === Number(cfg.blocBossId) ? "selected" : ""}>${formatDexBadgeCode(sp || id, gd)} ${esc(sp?.name_zh || "")}${todaySuffix}</option>`;
          })
          .join("")}
      </select>
    </div>
    ${renderTasteChoiceCards({ currentValue: cfg.blocTaste })}
  `;
  return `
    ${renderSegmentedControl({
      label: "实时挑战模式",
      name: "ctrl-rt-sub",
      cfgKey: "rtSubMode",
      options: [
        { value: "bloc", label: "宝可方块首领" },
        { value: "world_boss", label: "世界首领破盾" },
      ],
      currentValue: cfg.rtSubMode === "world_boss" ? "world_boss" : "bloc",
      cols: 2,
    })}
    ${subFields}
  `;
}
