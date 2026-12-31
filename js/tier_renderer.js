/**
 * 单玩法推荐阵容卡片（入门/零资源档、成型实战档）与战报详情渲染模块。
 */

import { monImgHtml } from "./sprites.js?v=017d4c3c17";
import { TYPE_LABELS_ZH } from "./modes.js?v=017d4c3c17";
import { renderBattleTraceList, renderClimbTimeline } from "./replay_renderer.js?v=017d4c3c17";
import { formatTierPrimaryMetric } from "./text_export.js?v=017d4c3c17";
import { esc, formatBlocProgress, formatDexBadgeCode, fmtNum, fmtPct } from "./utils.js?v=017d4c3c17";

function renderMonMiniCard(mon, gameData, originsById) {
  const id = Number(mon.id);
  const sp = gameData.pokemonById.get(id);
  const code = formatDexBadgeCode(sp || id, gameData);
  const name = sp?.name_zh || code;
  const types = (sp?.types || []).map((t) => TYPE_LABELS_ZH[t] || t).join("/");
  const shiny = Boolean(mon.shiny);
  const rank = Number(mon.rank || 0);
  const lv = Number(mon.level || 100);
  const banKeys = mon.ban || mon.banned_moves || [];
  const banChips = banKeys.map((k) => {
    const mv = gameData.moves?.[k];
    const isDmg = Boolean(mv && Number(mv.power || 0) > 0);
    return { label: mv?.name_zh || k, isDmg };
  });
  const isUnequip = Boolean(mon.unequip_mega || Number(mon.unequipFromMegaId || 0) > 0);
  const origLv = Math.trunc(Number(mon.origLevel ?? mon.orig_level ?? 0));
  const origRkRaw = mon.origRank ?? mon.orig_rank;
  const origRk = origRkRaw !== undefined && origRkRaw !== null && origRkRaw !== "" ? Math.trunc(Number(origRkRaw)) : -1;
  const gParts = [];
  if (origLv > 0 && lv > origLv) gParts.push(`Lv.${origLv}→${lv}`);
  if (origRk >= 0 && rank > origRk) gParts.push(`${origRk > 0 ? `${origRk}阶` : "0阶"}→${rank}阶`);
  const growthBadge = gParts.length
    ? ` <span class="badge badge-growth">需补：${esc(gParts.join("、"))}</span>`
    : "";
  const loanBadge = mon.isLoan
    ? ` <span class="badge badge-loan" title="好友借出的宠物（每支队伍最多借 1 只）">借：${esc(mon.loanOwner || "好友")}${mon.loanTier ? `（${esc(mon.loanTier)}）` : ""}</span>`
    : "";
  const orig = originsById?.get(id);
  const originTxt = orig ? [orig.acquisition, orig.rate_summary].filter(Boolean).join(" · ") : "";

  return `
    <div class="mon-slot-card ${shiny ? "is-shiny" : ""}">
      <div class="mon-slot-top">
        ${monImgHtml(id, shiny, "", 48, "slot-sprite", sp?.key || sp?.name || "")}
        <div class="mon-slot-meta">
          <div class="mon-slot-name"><span class="mon-dex-code">${esc(code)}</span> ${esc(name)}${isUnequip ? ` <span class="badge badge-unequip">需卸超级石</span>` : ""}${growthBadge}${loanBadge}</div>
          <div class="mon-slot-sub">Lv.${lv}${rank > 0 ? ` · ${rank}阶` : ""}${shiny ? " · 异色" : ""} · ${esc(types)}</div>
        </div>
      </div>
      ${banChips.length ? `<div class="ban-chip-row">${banChips.map((b) => `<span class="ban-chip${b.isDmg ? " is-bloc-ban" : ""}">${b.isDmg ? "禁(首领): " : "禁: "}${esc(b.label)}</span>`).join("")}</div>` : ""}
      ${originTxt ? `<div class="origin-note" title="${esc(originTxt)}">${esc(originTxt)}</div>` : ""}
    </div>
  `;
}

function collectTierCardBans(modeKey, tierBundle, gameData) {
  if (!tierBundle || modeKey === "world_boss" || tierBundle.sim?.mode === "world_boss") return [];
  const team = Array.isArray(tierBundle.team) ? tierBundle.team : [];
  const items = [];
  const seen = new Set();
  for (const mon of team) {
    const rawBans = Array.isArray(mon?.ban)
      ? mon.ban
      : Array.isArray(mon?.banned_moves)
        ? mon.banned_moves
        : [];
    const moveKeys = [...new Set(rawBans.map(String).filter(Boolean))].filter((k) => {
      const mv = gameData.moves?.[k];
      return !(mv && Number(mv.power || 0) > 0);
    });
    if (!moveKeys.length) continue;
    const sp = gameData.pokemonById?.get(Number(mon.id));
    const code = formatDexBadgeCode(sp || mon.id, gameData);
    const name = sp?.name_zh || sp?.name || code;
    const moveNames = moveKeys.map((k) => gameData.moves?.[k]?.name_zh || k);
    const text = `${code} ${name} 禁用 ${moveNames.join("、")}`;
    if (!seen.has(text)) {
      seen.add(text);
      items.push(text);
    }
  }
  return items;
}

function collectTierCardBlocDmgBans(modeKey, tierBundle, gameData) {
  if (!tierBundle || (modeKey !== "bloc" && tierBundle.sim?.mode !== "simulate_bloc")) return [];
  const team = Array.isArray(tierBundle.team) ? tierBundle.team : [];
  const items = [];
  const seen = new Set();
  for (const mon of team) {
    const rawBans = Array.isArray(mon?.ban)
      ? mon.ban
      : Array.isArray(mon?.banned_moves)
        ? mon.banned_moves
        : [];
    const moveKeys = [...new Set(rawBans.map(String).filter(Boolean))].filter((k) => {
      const mv = gameData.moves?.[k];
      return Boolean(mv && Number(mv.power || 0) > 0);
    });
    if (!moveKeys.length) continue;
    const sp = gameData.pokemonById?.get(Number(mon.id));
    const code = formatDexBadgeCode(sp || mon.id, gameData);
    const name = sp?.name_zh || sp?.name || code;
    const moveNames = moveKeys.map((k) => gameData.moves?.[k]?.name_zh || k);
    const text = `${code} ${name} 禁用 ${moveNames.join("、")}`;
    if (!seen.has(text)) {
      seen.add(text);
      items.push(text);
    }
  }
  return items;
}

export function renderTierCompactSwitcherHtml({ modeKey, tierBundles, activeTierKey, gameData }) {
  if (!Array.isArray(tierBundles) || !tierBundles.length) return "";
  const tabs = tierBundles
    .map((tb) => {
      const hasTeam = Boolean(tb.team && tb.team.length > 0);
      const isSelected = hasTeam && tb.tier === activeTierKey;
      const isInfeasibleLow =
        (tb.tier === "low" || tb.tier === "f2p") &&
        hasTeam &&
        tb.sim &&
        typeof tb.sim.win_rate === "number" &&
        tb.sim.win_rate < 0.05;
      const metricText = !hasTeam
        ? "无阵容"
        : isInfeasibleLow
          ? "难以通关"
          : formatTierPrimaryMetric(modeKey, tb, gameData);
      return `
        <button
          type="button"
          role="tab"
          class="tier-compact-tab ${isSelected ? "is-active" : ""} ${isInfeasibleLow ? "is-infeasible" : ""}"
          data-select-tier="${esc(tb.tier)}"
          aria-selected="${isSelected ? "true" : "false"}"
          ${hasTeam ? "" : "disabled"}
        >
          <span class="tier-compact-tab-name">${esc(tb.label)}</span>
          <span class="tier-compact-tab-metric">${esc(metricText)}</span>
        </button>
      `;
    })
    .join("");
  return `<div class="tier-compact-switcher" role="tablist" aria-label="三档参考作业切换">${tabs}</div>`;
}

export function renderTierDeckHtml({ modeKey, tierBundles, activeTierKey, gameData }) {
  return tierBundles
    .map((tb) => {
      const hasTeam = Boolean(tb.team && tb.team.length > 0);
      const isSelected = hasTeam && tb.tier === activeTierKey;
      const originsById = new Map((tb.origins || []).map((o) => [o.id, o]));

      let rosterHtml = "";
      if (!hasTeam) {
        rosterHtml = `<p class="muted-note">当前筛选条件下暂无可用阵容。</p>`;
      } else if (tb.sim?.mode === "world_boss" && Array.isArray(tb.sim.teams)) {
        const nonEmptyWaves = tb.sim.teams.filter(
          (w) => Array.isArray(w?.mons) && w.mons.length > 0
        );
        rosterHtml = nonEmptyWaves
          .map(
            (w, wi) => `
            <div class="wave-group">
              <div class="wave-title">第 ${wi + 1} 队（${w.durationS}s） · 均伤 ${Math.round(w.expectedDamage || 0).toLocaleString()}</div>
              <div class="mon-grid-compact">
                ${w.mons.map((m) => renderMonMiniCard(m, gameData, originsById)).join("")}
              </div>
            </div>
          `
          )
          .join("");
      } else {
        rosterHtml = `
          <div class="mon-grid-compact">
            ${tb.team.map((m) => renderMonMiniCard(m, gameData, originsById)).join("")}
          </div>
        `;
      }

      const isInfeasibleLow =
        (tb.tier === "low" || tb.tier === "f2p") &&
        hasTeam &&
        tb.sim &&
        typeof tb.sim.win_rate === "number" &&
        tb.sim.win_rate < 0.05;
      const metricText = isInfeasibleLow ? "难以通关" : formatTierPrimaryMetric(modeKey, tb, gameData);
      const pillCls = !hasTeam ? "is-empty" : isInfeasibleLow ? "is-infeasible" : "";

      const isCandyCard = hasTeam && (modeKey === "candy" || tb.sim?.mode === "simulate_candy");
      const candyMilestoneStripHtml = isCandyCard
        ? `
          <div class="candy-milestone-strip" aria-label="糖果工厂里程碑通关率与收益">
            <span class="candy-ms-chip ${Number(tb.candyTarget) === 50 ? "is-target" : ""}">F50 <strong>${fmtPct(tb.sim?.milestones?.F50 ?? 0)}</strong></span>
            <span class="candy-ms-chip ${!tb.candyTarget || Number(tb.candyTarget) === 100 ? "is-target" : ""}">F100 <strong>${fmtPct(tb.sim?.milestones?.F100 ?? 0)}</strong></span>
            <span class="candy-ms-chip ${Number(tb.candyTarget) === 150 ? "is-target" : ""}">F150 <strong>${fmtPct(tb.sim?.milestones?.F150 ?? 0)}</strong></span>
            <span class="candy-ms-chip is-loot">神奇糖果 <strong>${fmtNum(tb.sim?.avg_rare_candy ?? 0, 1)}</strong></span>
          </div>
        `
        : "";

      const btnLabel = isSelected ? "当前战报" : "查看战报";
      const btnAria = !hasTeam
        ? `暂无战报（${esc(tb.label)}）`
        : isSelected
          ? `当前战报（${esc(tb.label)}）`
          : `查看战报（${esc(tb.label)}）`;

      const blocDmgItems = hasTeam ? collectTierCardBlocDmgBans(modeKey, tb, gameData) : [];
      const blocDmgAlertHtml = blocDmgItems.length
        ? `
          <div class="tier-ban-alert" role="note">
            <span class="badge badge-bloc-ban">首领专属增伤禁招</span>
            <span>仅限宝可方块首领临时禁用（打其他玩法记得解禁）：${esc(blocDmgItems.join("；"))}</span>
          </div>
        `
        : "";
      const banItems = hasTeam ? collectTierCardBans(modeKey, tb, gameData) : [];
      const banAlertHtml = `${blocDmgAlertHtml}${
        banItems.length
          ? `
          <div class="tier-ban-alert" role="note">
            <span class="badge badge-ban-opt">变化技优化</span>
            <span>出战前请禁用：${esc(banItems.join("；"))}</span>
          </div>
        `
          : ""
      }`;

      const isTowerClimbRec = Boolean(tb.isFullBoxClimb || tb.sim?.mode === "simulate_tower");
      const canImportToCustom = hasTeam && !isTowerClimbRec;
      const importAria = !hasTeam
        ? `暂无可载入阵容（${esc(tb.label)}）`
        : `载入微调（${esc(tb.label)}）`;

      return `
        <article class="tier-card ${isSelected ? "is-active" : ""}" data-tier-card="${esc(tb.tier)}">
          <header class="tier-card-hdr">
            <div>
              <h3 class="tier-title">${esc(tb.label)}</h3>
              <p class="tier-subtitle">${esc(tb.subLabel)}</p>
            </div>
            <div class="tier-metric-pill ${pillCls}">${esc(metricText)}</div>
          </header>
          ${candyMilestoneStripHtml}
          ${banAlertHtml}
          ${rosterHtml}
          <footer class="tier-card-ftr">
            <span class="muted-note">候选池 ${tb.poolCount} 只</span>
            <div class="tier-card-actions">
              <button
                type="button"
                class="btn btn-sm btn-outline"
                data-import-tier="${esc(tb.tier)}"
                aria-label="${importAria}"
                title="载入到「我的 BOX 配队与微调」替换队员或微调参数后重新模拟"
                ${canImportToCustom ? "" : "disabled"}
              >载入微调</button>
              <button
                type="button"
                class="btn btn-sm btn-outline"
                data-copy-tier="${esc(tb.tier)}"
                aria-label="${hasTeam ? `复制阵容（${esc(tb.label)}）` : `暂无可复制阵容（${esc(tb.label)}）`}"
                ${hasTeam ? "" : "disabled"}
              >复制阵容</button>
              <button
                type="button"
                class="btn btn-sm ${isSelected ? "btn-primary" : "btn-outline"} tier-select-report-btn"
                data-select-tier="${esc(tb.tier)}"
                aria-label="${btnAria}"
                ${hasTeam ? "" : "disabled"}
              >
                ${btnLabel}
              </button>
            </div>
          </footer>
        </article>
      `;
    })
    .join("");
}

export function resolvePreferredReplayKind(sim, preferred = "win") {
  if (!sim) return preferred;
  const winLen = Array.isArray(sim.win_replay) ? sim.win_replay.length : 0;
  const lossLen = Array.isArray(sim.loss_replay) ? sim.loss_replay.length : 0;
  if (preferred === "win" && winLen === 0 && lossLen > 0) return "loss";
  if (preferred === "loss" && lossLen === 0 && winLen > 0) return "win";
  return preferred;
}

export function renderTierReplayBoxHtml(sim, replayViewKind, gameData) {
  if (!sim) return "";
  if (sim.timeline) {
    const wipeTraces = Array.isArray(sim.wipe_replay)
      ? sim.wipe_replay
      : sim.wipe_replay
        ? [sim.wipe_replay]
        : [];
    return `
      <div class="replay-subsection">
        <h4 class="sub-hdr">代表局推进时间轴</h4>
        ${renderClimbTimeline(sim.mode, sim.timeline, gameData)}
      </div>
      ${
        wipeTraces.length
          ? `<div class="replay-subsection"><h4 class="sub-hdr">止步层逐回合战报回放</h4>${renderBattleTraceList(wipeTraces, gameData)}</div>`
          : ""
      }
    `;
  }
  if (sim.win_replay !== undefined || sim.loss_replay !== undefined) {
    const winList = sim.win_replay || [];
    const lossList = sim.loss_replay || [];
    const effKind = resolvePreferredReplayKind(sim, replayViewKind);
    const activeTraces = effKind === "loss" ? lossList : winList;
    return `
      <div class="replay-subsection">
        <div class="replay-toolbar">
          <h4 class="sub-hdr">逐回合对局战报回放</h4>
          <div class="seg-btn-group" role="group" aria-label="对局回放类型">
            <button
              type="button"
              class="seg-btn ${effKind === "win" ? "is-selected" : ""}"
              data-replay-kind="win"
              aria-pressed="${effKind === "win" ? "true" : "false"}"
              ${winList.length ? "" : "disabled"}
            >
              代表胜局 (${winList.length ? "可查看" : "无"})
            </button>
            <button
              type="button"
              class="seg-btn ${effKind === "loss" ? "is-selected" : ""}"
              data-replay-kind="loss"
              aria-pressed="${effKind === "loss" ? "true" : "false"}"
              ${lossList.length ? "" : "disabled"}
            >
              代表败局 (${lossList.length ? "可查看" : "无"})
            </button>
          </div>
        </div>
        ${renderBattleTraceList(activeTraces, gameData)}
      </div>
    `;
  }
  return "";
}

export function renderActiveTierDetailHtml({
  tierBundle,
  replayViewKind = "win",
  gameData,
}) {
  const sim = tierBundle?.sim;
  if (!tierBundle || !sim || !tierBundle.team?.length) return "";

  const metrics = [];
  if (sim.win_rate !== undefined) {
    metrics.push(["胜率", fmtPct(sim.win_rate)]);
    metrics.push(["平均回合", fmtNum(sim.avg_rounds, 1)]);
    if (sim.avg_survivors !== undefined) metrics.push(["平均存活", `${fmtNum(sim.avg_survivors, 2)} 只`]);
    if (sim.stall_rate > 0) metrics.push(["超时判负率", fmtPct(sim.stall_rate)]);
    if (sim.aura > 1.001) metrics.push(["升阶光环", `×${fmtNum(sim.aura, 2)}`]);
  }
  if (sim.avg_floor !== undefined) {
    metrics.push(["期望推进层数", `${fmtNum(sim.avg_floor, 1)}F`]);
    if (sim.p10_floor !== undefined && sim.p90_floor !== undefined) {
      metrics.push(["P10–P90 区间", `${sim.p10_floor}F – ${sim.p90_floor}F`]);
    }
  }
  if (sim.mode === "simulate_candy") {
    if (sim.milestones?.F50 !== undefined) metrics.push(["F50 通关率", fmtPct(sim.milestones.F50)]);
    if (sim.milestones?.F100 !== undefined) metrics.push(["F100 通关率", fmtPct(sim.milestones.F100)]);
    if (sim.milestones?.F150 !== undefined) metrics.push(["F150 通关率", fmtPct(sim.milestones.F150)]);
    metrics.push(["期望神奇糖果", fmtNum(sim.avg_rare_candy, 1)]);
    metrics.push(["期望经验糖果(XL/特大)", `${fmtNum(sim.avg_candy_xl, 1)} / ${fmtNum(sim.avg_candy_big, 1)}`]);
  }
  if (sim.mode === "simulate_tower") {
    metrics.push(["入塔可用盒宠", `${sim.roster_count || 0} 只`]);
    if (sim.milestones?.F70 !== undefined) metrics.push(["F70 通关率", fmtPct(sim.milestones.F70)]);
    if (sim.milestones?.F100 !== undefined) metrics.push(["F100 通关率", fmtPct(sim.milestones.F100)]);
    if (sim.milestones?.F150 !== undefined && sim.milestones.F150 > 0) metrics.push(["F150 通关率", fmtPct(sim.milestones.F150)]);
    if (sim.milestones?.F200 !== undefined && sim.milestones.F200 > 0) metrics.push(["F200 通关率", fmtPct(sim.milestones.F200)]);
    if (sim.avg_bp !== undefined) metrics.push(["期望对战点", `${fmtNum(sim.avg_bp, 1)} BP`]);
  }
  if (sim.mode === "simulate_underground") {
    const ugMax = Number(tierBundle.ugMaxFloor || 1000);
    const cMax = sim.milestones?.[`F${ugMax}`] ?? sim.milestones?.F1000 ?? sim.milestones?.F500;
    if (cMax !== undefined) metrics.push([`${ugMax}F 通底率`, fmtPct(cMax)]);
    if (sim.expected_loot) {
      const lt = sim.expected_loot;
      const rareItems =
        Number(lt.items ?? 0) ||
        Number(lt.rare_candy || 0) +
          Number(lt.evo_sinnoh || 0) +
          Number(lt.evo_cross || 0) +
          Number(lt.fossil || 0) +
          Number(lt.plate || 0);
      const geodeMega = Number(lt.geode_mega ?? lt.geode_4 ?? 0);
      const totalGeodes =
        Number(lt.geode_common ?? lt.geode_0 ?? 0) +
        Number(lt.geode_uncommon ?? lt.geode_1 ?? 0) +
        Number(lt.geode_rare ?? lt.geode_2 ?? 0) +
        Number(lt.geode_legend ?? lt.geode_3 ?? 0) +
        geodeMega;
      metrics.push(["期望碎片", fmtNum(lt.shards, 1)]);
      metrics.push(["期望进化与稀有道具", fmtNum(rareItems, 2)]);
      if (totalGeodes > 0) metrics.push(["期望总晶洞", fmtNum(totalGeodes, 2)]);
      if (geodeMega > 0) metrics.push(["期望至尊晶洞", fmtNum(geodeMega, 2)]);
    }
  }
  if (sim.mode === "simulate_bloc") {
    const blocDmg = Number(sim.avg_total_damage ?? sim.avg_damage ?? 0);
    metrics.push(["期望进度", formatBlocProgress(sim, gameData)]);
    metrics.push(["单局平均总伤", Math.round(blocDmg).toLocaleString()]);
    metrics.push(["期望彩虹方块", fmtNum(sim.avg_rainbow_blocks, 2)]);
  }
  if (sim.mode === "world_boss") {
    metrics.push(["单日三队期望总伤", Math.round(sim.dailyExpectedDamage || 0).toLocaleString()]);
    metrics.push(["三日累计期望总伤", Math.round(sim.threeDayExpectedDamage || 0).toLocaleString()]);
    metrics.push(["最低破盾进度占比", `${sim.minShieldPct}%`]);
    (sim.teams || []).forEach((w, wi) => {
      if (Array.isArray(w?.mons) && w.mons.length > 0) {
        metrics.push([
          `第 ${wi + 1} 队（${w.durationS}s${w.capped80 ? " · 满时" : ""}）`,
          `均伤 ${Math.round(w.expectedDamage || 0).toLocaleString()}`,
        ]);
      }
    });
  }

  const metricsHtml = metrics
    .map(
      ([k, v]) => `
      <div class="stat-kpi">
        <div class="stat-kpi-label">${esc(k)}</div>
        <div class="stat-kpi-val">${esc(v)}</div>
      </div>
    `
    )
    .join("");

  let perMonTableHtml = "";
  const perMonList = sim.per_mon_stats || sim.per_mon || [];
  const teamArr = Array.isArray(tierBundle.team) ? tierBundle.team : [];
  const unequipMons = [];
  const seenUnequipKeys = new Set();
  teamArr.forEach((m, idx) => {
    const pm = perMonList.find((x) => !x?.is_bot_summary && Number(x.slot) === idx) || perMonList[idx];
    if (m?.unequip_mega || Number(m?.unequipFromMegaId || 0) > 0 || pm?.unequip_mega) {
      const mid = Number(m?.id ?? pm?.id);
      const sp = gameData.pokemonById.get(mid);
      const code = formatDexBadgeCode(sp || mid, gameData);
      const disp = `${code} ${sp?.name_zh || sp?.name || ""}`.trim();
      const key = `${idx}:${mid}`;
      if (!seenUnequipKeys.has(key)) {
        seenUnequipKeys.add(key);
        unequipMons.push(disp);
      }
    }
  });
  const unequipNoteHtml = unequipMons.length
    ? `
      <div class="unequip-report-note" role="note">
        <span class="badge badge-unequip">需卸超级石</span>
        <span>以下队员由已超级进化个体卸石还原，游戏内出战前请先卸下对应超级石：${esc(unequipMons.join("、"))}</span>
      </div>
    `
    : "";

  const detailBlocDmgItems =
    tierBundle.tier !== "custom" ? collectTierCardBlocDmgBans(tierBundle.modeKey || sim.mode, tierBundle, gameData) : [];
  const detailBlocDmgNoteHtml = detailBlocDmgItems.length
    ? `
      <div class="ban-report-note" role="note">
        <span class="badge badge-bloc-ban">首领专属增伤禁招</span>
        <span>以下高威力招式仅因宝可方块首领必中而临时禁用，打其他常规战斗前请记得解禁：${esc(detailBlocDmgItems.join("；"))}</span>
      </div>
    `
    : "";
  const detailBanItems =
    tierBundle.tier !== "custom" ? collectTierCardBans(tierBundle.modeKey || sim.mode, tierBundle, gameData) : [];
  const detailBanNoteHtml = `${detailBlocDmgNoteHtml}${
    detailBanItems.length
      ? `
      <div class="ban-report-note" role="note">
        <span class="badge badge-ban-opt">变化技优化提醒</span>
        <span>出战前请在宝可梦详情页按此设置：${esc(detailBanItems.join("；"))}</span>
      </div>
    `
      : ""
  }`;

  if (perMonList.length > 0) {
    const rows = perMonList
      .map((pm, pmIdx) => {
        const isBotRow = Boolean(pm.is_bot_summary);
        const sp = isBotRow ? null : gameData.pokemonById.get(Number(pm.id));
        const code = isBotRow ? "" : formatDexBadgeCode(sp || pm.id, gameData);
        const name = isBotRow ? "4 只随机助战合计" : sp?.name_zh || code;
        const teamSlot = Number.isInteger(pm.slot) ? pm.slot : pmIdx;
        const teamMon = !isBotRow && teamSlot >= 0 ? teamArr[teamSlot] : null;
        const isUnequip =
          !isBotRow &&
          Boolean(pm.unequip_mega || teamMon?.unequip_mega || Number(teamMon?.unequipFromMegaId || 0) > 0);
        const unequipTag = isUnequip
          ? ` <span class="badge badge-unequip" title="出战前需在游戏内卸下对应超级石">需卸超级石</span>`
          : "";
        const nameHtml = isBotRow
          ? `<span>${esc(name)}</span>`
          : `<span><span class="mon-dex-code">${esc(code)}</span> ${esc(name)}${unequipTag}</span>`;
        const mvZh = pm.primary_move
          ? gameData.moves?.[pm.primary_move]?.name_zh || pm.primary_move
          : "—";
        const dmg = Math.round(pm.avg_damage ?? 0).toLocaleString();
        const sharePct = pm.damage_share !== undefined ? fmtPct(pm.damage_share) : "—";
        const shareRatio = pm.damage_share !== undefined
          ? Math.min(1, Math.max(0, Number(pm.damage_share) || 0))
          : null;
        const shareCellHtml = shareRatio !== null
          ? `<span class="tbl-share-wrap"><span class="tbl-share-track" aria-hidden="true"><span class="tbl-share-fill" style="--pct: ${(shareRatio * 100).toFixed(1)}%;"></span></span><span>${esc(sharePct)}</span></span>`
          : esc(sharePct);
        const koPct = pm.ko_rate !== undefined ? fmtPct(pm.ko_rate) : "—";
        return `
          <tr>
            <th scope="row">
              <span class="tbl-mon-cell">
                ${isBotRow ? "" : monImgHtml(pm.id, Boolean(pm.shiny), "", 28, "mini-sprite", sp?.key || sp?.name || "")}
                ${nameHtml}
              </span>
            </th>
            <td>${esc(mvZh)}</td>
            <td class="col-num">${esc(dmg)}</td>
            <td class="col-num">${shareCellHtml}</td>
            <td class="col-num">${esc(koPct)}</td>
          </tr>
        `;
      })
      .join("");

    perMonTableHtml = `
      <div tabindex="0" role="region" aria-labelledby="tier-mon-stats-caption" class="table-wrapper">
        <table class="data-table" style="--label-2:'主力招式'; --label-3:'场均伤害'; --label-4:'输出占比'; --label-5:'阵亡率';">
          <caption id="tier-mon-stats-caption" class="sr-only">${esc(tierBundle.label)} 队员场均输出统计</caption>
          <thead>
            <tr>
              <th scope="col">队员</th>
              <th scope="col">主力招式</th>
              <th scope="col" class="col-num">场均伤害</th>
              <th scope="col" class="col-num">输出占比</th>
              <th scope="col" class="col-num">阵亡率</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `;
  } else if (sim.mode === "world_boss" && Array.isArray(sim.teams)) {
    const dailyTotal = Number(sim.dailyExpectedDamage) || 0;
    const wbRows = [];
    let flatSlot = 0;
    sim.teams.forEach((w, wi) => {
      if (!Array.isArray(w?.mons) || w.mons.length === 0) return;
      const dur = Number(w.durationS) || 0;
      const waveLabel = `第 ${wi + 1} 队 (${w.durationS}s)`;
      w.mons.forEach((wm) => {
        const curSlot = flatSlot++;
        const teamMon = teamArr[curSlot];
        const mid = Number(wm.id ?? teamMon?.id);
        const sp = gameData.pokemonById.get(mid);
        const code = formatDexBadgeCode(sp || mid, gameData);
        const name = sp?.name_zh || sp?.name || code;
        const isUnequip = Boolean(
          wm.unequip_mega ||
            Number(wm.unequipFromMegaId || 0) > 0 ||
            teamMon?.unequip_mega ||
            Number(teamMon?.unequipFromMegaId || 0) > 0
        );
        const unequipTag = isUnequip
          ? ` <span class="badge badge-unequip" title="出战前需在游戏内卸下对应超级石">需卸超级石</span>`
          : "";
        const wbPower = Math.round(Number(wm.wbPower) || 0);
        const monDmg = Math.round((Number(wm.wbPower) || 0) * dur);
        const shareRatio = dailyTotal > 0 ? Math.min(1, Math.max(0, monDmg / dailyTotal)) : 0;
        const sharePct = fmtPct(shareRatio);
        wbRows.push(`
          <tr>
            <th scope="row">
              <span class="tbl-mon-cell">
                ${monImgHtml(mid, Boolean(wm.shiny), "", 28, "mini-sprite", sp?.key || sp?.name || "")}
                <span><span class="mon-dex-code">${esc(code)}</span> ${esc(name)}${unequipTag}</span>
              </span>
            </th>
            <td>${esc(waveLabel)}</td>
            <td class="col-num">${esc(wbPower.toLocaleString())}</td>
            <td class="col-num">${esc(monDmg.toLocaleString())}</td>
            <td class="col-num"><span class="tbl-share-wrap"><span class="tbl-share-track" aria-hidden="true"><span class="tbl-share-fill" style="--pct: ${(shareRatio * 100).toFixed(1)}%;"></span></span><span>${esc(sharePct)}</span></span></td>
          </tr>
        `);
      });
    });

    if (wbRows.length > 0) {
      perMonTableHtml = `
        <div tabindex="0" role="region" aria-labelledby="tier-mon-stats-caption" class="table-wrapper">
          <table class="data-table" style="--label-2:'所属编队'; --label-3:'有效双攻'; --label-4:'单轮期望伤'; --label-5:'总伤占比';">
            <caption id="tier-mon-stats-caption" class="sr-only">${esc(tierBundle.label)} 世界首领三队队员伤害统计</caption>
            <thead>
              <tr>
                <th scope="col">队员</th>
                <th scope="col">所属编队</th>
                <th scope="col" class="col-num">有效双攻</th>
                <th scope="col" class="col-num">单轮期望伤</th>
                <th scope="col" class="col-num">总伤占比</th>
              </tr>
            </thead>
            <tbody>${wbRows.join("")}</tbody>
          </table>
        </div>
      `;
    }
  }

  const replayInnerHtml = renderTierReplayBoxHtml(sim, replayViewKind, gameData);
  const replaySummaryTitle = sim.timeline
    ? "推进时间轴与止步回放"
    : "对局回放与合计统计";
  const replaySectionHtml = replayInnerHtml
    ? `
      <details class="replay-section-fold">
        <summary class="replay-battle-summary replay-section-summary">
          <span><strong>${replaySummaryTitle}</strong></span>
        </summary>
        <div id="tier-replay-box" class="replay-section-body">${replayInnerHtml}</div>
      </details>
    `
    : `<div id="tier-replay-box"></div>`;

  return `
    <section class="detail-panel" aria-labelledby="active-tier-detail-title">
      <header class="detail-panel-hdr">
        <h3 id="active-tier-detail-title">${esc(tierBundle.label)} · 战报统计与对局回放</h3>
      </header>
      <div class="stat-kpi-grid">${metricsHtml}</div>
      ${detailBanNoteHtml}
      ${unequipNoteHtml}
      ${perMonTableHtml}
      ${replaySectionHtml}
    </section>
  `;
}
