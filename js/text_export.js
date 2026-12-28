/**
 * 纯文本阵容导出格式化模块（单关双档卡片、地区演进单阶段与整地区全路线）。
 */

import { fmtNum, fmtPct, formatBlocProgress, formatDexBadgeCode } from "./utils.js?v=017d4c3c17";

const TASTE_STAT_ZH = {
  atk: "物攻",
  def: "物防",
  spa: "特攻",
  spd: "特防",
  spe: "速度",
};

const TIER_FALLBACK_LABELS = {
  low: "平民档",
  mid: "中配档",
  high: "高配档",
  luxury: "中配档",
  f2p: "平民档",
};

function cleanPlainText(value) {
  return String(value ?? "")
    .replace(/\*+/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function formatTasteShortText(taste) {
  if (!taste || typeof taste !== "object") return "";
  const upParts = [];
  if (Array.isArray(taste.up)) {
    for (const k of taste.up) {
      if (TASTE_STAT_ZH[k]) upParts.push(TASTE_STAT_ZH[k]);
    }
  } else if (taste.up && typeof taste.up === "object") {
    for (const [k, val] of Object.entries(taste.up)) {
      if (Number(val) > 0 && TASTE_STAT_ZH[k]) {
        upParts.push(TASTE_STAT_ZH[k]);
      }
    }
  }
  const hatedZh = taste.h && TASTE_STAT_ZH[taste.h] ? TASTE_STAT_ZH[taste.h] : "";
  if (!upParts.length && !hatedZh) return "";
  return `方块${upParts.map((s) => `+${s}`).join("")}${hatedZh ? `-${hatedZh}` : ""}`;
}

export function formatMonTextLine(mon, index, gameData, options = {}) {
  const id = Number(mon?.id);
  const sp = gameData?.pokemonById?.get(id);
  const dexCode = formatDexBadgeCode(sp || id, gameData);
  const rawName = cleanPlainText(mon?.name_zh || sp?.name_zh || sp?.name);
  const displayName = rawName ? `${dexCode} ${rawName}` : dexCode;
  const lv = Number(mon?.level || options.defaultLevel || 100);
  const prefix = options.prefix ? `${options.prefix} ` : "";

  const parts = [`${index + 1}. ${prefix}${displayName} Lv.${lv}`];

  const rank = Number(mon?.rank || 0);
  if (rank > 0) {
    parts.push(`${rank}阶`);
  }
  if (mon?.shiny === true) {
    parts.push("异色");
  }
  const isUnequip = Boolean(mon?.unequip_mega || Number(mon?.unequipFromMegaId || 0) > 0);
  if (isUnequip) {
    parts.push("需卸超级石");
  }
  const tasteTxt = formatTasteShortText(mon?.taste);
  if (tasteTxt) {
    parts.push(tasteTxt);
  }
  const rawBans = Array.isArray(mon?.ban)
    ? mon.ban
    : Array.isArray(mon?.banned_moves)
      ? mon.banned_moves
      : [];
  if (rawBans.length > 0) {
    const banNames = rawBans
      .map((k) => cleanPlainText(gameData?.moves?.[k]?.name_zh || k))
      .filter(Boolean);
    if (banNames.length > 0) {
      parts.push(`禁:${banNames.join("/")}`);
    }
  }

  let line = parts.join(" · ");
  const suffixNote = cleanPlainText(options.trailingNote || "");
  if (suffixNote) {
    line += `（${suffixNote}）`;
  }
  return line;
}

export function formatTierPrimaryMetric(modeKey, bundle, gameData = null) {
  const sim = bundle?.sim;
  if (!sim || !bundle?.team?.length) return "—";
  if (modeKey === "candy" || sim.mode === "simulate_candy") {
    const reqF = [50, 100, 150].includes(Number(bundle?.candyTarget))
      ? Number(bundle.candyTarget)
      : 100;
    const effF = sim.milestones?.[`F${reqF}`] !== undefined ? reqF : 50;
    const cVal = sim.milestones?.[`F${effF}`];
    return `均 ${fmtNum(sim.avg_floor, 1)}F${cVal !== undefined ? ` · 通${effF}F ${fmtPct(cVal)}` : ""}`;
  }
  if (sim.mode === "simulate_tower") {
    const c70 = sim.milestones?.F70;
    return `均 ${fmtNum(sim.avg_floor, 1)}F${c70 !== undefined ? ` · 通70F ${fmtPct(c70)}` : ""}`;
  }
  if (modeKey === "underground" || sim.mode === "simulate_underground") {
    const ugMax = Number(bundle.ugMaxFloor || 1000);
    const clearVal = sim.milestones?.[`F${ugMax}`] ?? sim.milestones?.F1000 ?? sim.milestones?.F500;
    return `均 ${fmtNum(sim.avg_floor, 1)}F${clearVal !== undefined ? ` · 通底 ${fmtPct(clearVal)}` : ""}`;
  }
  if (sim.mode === "simulate_bloc") {
    const blocDmg = Number(sim.avg_total_damage ?? sim.avg_damage ?? 0);
    return `进度 ${formatBlocProgress(sim, gameData)} · 均伤 ${Math.round(blocDmg).toLocaleString("en-US")}`;
  }
  if (sim.mode === "world_boss") {
    return `单日总伤 ${Math.round(sim.dailyExpectedDamage || 0).toLocaleString("en-US")}`;
  }
  return `胜率 ${fmtPct(sim.win_rate)}`;
}

export function formatTierTeamText(arg1, arg2) {
  const opts =
    arg1 && typeof arg1 === "object" && "tierBundle" in arg1
      ? arg1
      : { tierBundle: arg1, gameData: arg2 };
  const { tierBundle, gameData } = opts;
  if (!tierBundle || !Array.isArray(tierBundle.team) || tierBundle.team.length === 0) {
    return "";
  }

  const modeKey = opts.modeKey || tierBundle.modeKey || "";
  const rawTitle = opts.title || tierBundle.title || "当前关卡";
  const stageTitle = cleanPlainText(rawTitle) || "当前关卡";
  const tierLabel = cleanPlainText(
    tierBundle.label || TIER_FALLBACK_LABELS[tierBundle.tier] || tierBundle.tier || "推荐阵容"
  );
  const metricText = cleanPlainText(formatTierPrimaryMetric(modeKey, tierBundle, gameData));
  const lines = [`${stageTitle}｜${tierLabel}（${metricText}）`];

  if (tierBundle.sim?.mode === "world_boss" && Array.isArray(tierBundle.sim.teams)) {
    const nonEmptyWaves = tierBundle.sim.teams.filter(
      (w) => Array.isArray(w?.mons) && w.mons.length > 0
    );
    nonEmptyWaves.forEach((wave, wi) => {
      const dmgTxt = Math.round(wave.expectedDamage || 0).toLocaleString("en-US");
      lines.push(`第 ${wi + 1} 队（${wave.durationS}s · 均伤 ${dmgTxt}）：`);
      wave.mons.forEach((mon, mi) => {
        lines.push(formatMonTextLine(mon, mi, gameData));
      });
    });
    return lines.join("\n");
  }

  tierBundle.team.forEach((mon, idx) => {
    lines.push(formatMonTextLine(mon, idx, gameData));
  });
  return lines.join("\n");
}

export function formatStageChapterRangeTitle(stage) {
  if (!stage) return "";
  if (stage.title) return cleanPlainText(stage.title);
  if (stage.startChapter === stage.endChapter || !stage.endTitle || stage.startTitle === stage.endTitle) {
    return cleanPlainText(stage.startTitle || "");
  }
  return cleanPlainText(`${stage.startTitle} → ${stage.endTitle}`);
}

function resolveStageLevelCapDisplay(stage) {
  if (stage?.levelCap !== undefined && stage?.levelCap !== null) {
    return String(stage.levelCap);
  }
  const minCap = Number(stage?.levelCapMin || 0);
  const maxCap = Number(stage?.levelCapMax || minCap || 100);
  if (minCap > 0 && minCap !== maxCap) {
    return `${minCap}–${maxCap}`;
  }
  return String(maxCap);
}

function resolveSlotTransition(slot) {
  const raw = slot?.transition || slot?.changeKind || "keep";
  if (raw === "new" || raw === "replace" || raw === "init") return "new";
  if (raw === "evolve") return "evolve";
  return "keep";
}

function resolveSlotAcquisition(slot) {
  if (typeof slot?.acquisition === "string" && slot.acquisition.trim()) {
    return slot.acquisition.trim();
  }
  if (typeof slot?.originText === "string" && slot.originText.trim()) {
    return slot.originText.split(" · ")[0].trim();
  }
  return "";
}

export function formatProgressionStageText(arg1, arg2) {
  const opts =
    arg1 && typeof arg1 === "object" && "stage" in arg1
      ? arg1
      : { stage: arg1, gameData: arg2 };
  const { stage, gameData } = opts;
  if (!stage || !Array.isArray(stage.slots) || stage.slots.length === 0) {
    return "";
  }

  const stageNum = Number(stage.stageIndex || 1);
  const rangeTitle = formatStageChapterRangeTitle(stage);
  const capDisp = resolveStageLevelCapDisplay(stage);
  const minWr = fmtPct(stage.minWinRate ?? 0);
  const rushLv = stage.leagueRushInfo?.safeLevel;
  const rushSuffix = rushLv ? ` · 联盟推荐等级 Lv.${rushLv}` : "";

  const header = `阶段 ${stageNum} · ${rangeTitle}（上限 Lv.${capDisp} · 最低胜率 ${minWr}${rushSuffix}）`;
  const defaultLv = Number(stage.levelCap || stage.levelCapMax || 100);

  const lines = [header];
  stage.slots.slice(0, 6).forEach((slot, idx) => {
    const trans = resolveSlotTransition(slot);
    let prefix = "";
    let trailingNote = "";
    if (trans === "new") {
      prefix = "[新]";
      trailingNote = resolveSlotAcquisition(slot);
    } else if (trans === "evolve") {
      prefix = "[↑]";
    }
    lines.push(
      formatMonTextLine(slot, idx, gameData, {
        defaultLevel: defaultLv,
        prefix,
        trailingNote,
      })
    );
  });

  return lines.join("\n");
}

export function formatProgressionFullText(arg1, arg2) {
  const opts =
    arg1 && typeof arg1 === "object" && "plan" in arg1
      ? arg1
      : { plan: arg1, gameData: arg2 };
  const { plan, gameData } = opts;
  if (!plan || !Array.isArray(plan.stages) || plan.stages.length === 0) {
    return "";
  }

  const regionZh = cleanPlainText(plan.regionZh || plan.region || "");
  const starterSp = plan.starterId ? gameData?.pokemonById?.get(Number(plan.starterId)) : null;
  const starterZh = cleanPlainText(plan.starterNameZh || starterSp?.name_zh || "不限御三家");
  const totalStages = Number(plan.totalStages || plan.stages.length);
  const leagueSafeLv =
    plan.leagueStage?.leagueRushInfo?.safeLevel ??
    plan.stages.find((s) => s?.leagueRushInfo?.safeLevel)?.leagueRushInfo?.safeLevel ??
    null;
  const rushPart = leagueSafeLv ? ` · 联盟推荐 Lv.${leagueSafeLv}` : "";

  const topHeader = `${regionZh} · ${starterZh}开荒演进路线（共 ${totalStages} 阶段${rushPart}）`;
  const stageBlocks = plan.stages
    .map((st) => formatProgressionStageText({ stage: st, gameData }))
    .filter(Boolean);

  return [topHeader, ...stageBlocks].join("\n\n");
}
