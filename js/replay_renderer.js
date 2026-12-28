/**
 * 逐回合战报记录与爬塔/实时战推进时间轴渲染模块。
 */

import { monImgHtml } from "./sprites.js?v=017d4c3c17";
import { TYPE_LABELS_ZH } from "./modes.js?v=017d4c3c17";
import { esc, fmtPct, formatBlocStepLabel, formatDexBadgeCode } from "./utils.js?v=017d4c3c17";

const STATUS_ZH = {
  burn: "灼伤",
  poison: "中毒",
  sleep: "睡眠",
  freeze: "冰冻",
  paralysis: "麻痹",
  confusion: "混乱",
};

function safeNonNegInt(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

export function resolveBattleAllyStats(bt) {
  if (!bt || typeof bt !== "object") return [];
  const allies = Array.isArray(bt.allies) ? bt.allies : [];

  if (Array.isArray(bt.ally_stats) && bt.ally_stats.length > 0) {
    return bt.ally_stats.map((as, idx) => {
      const slot = Number.isFinite(Number(as?.slot)) ? Number(as.slot) : idx;
      const snap = allies[slot] || allies.find((x) => x.idx === slot) || null;
      return {
        slot,
        id: Number(as?.id ?? snap?.id ?? 0),
        flv: Number(as?.flv ?? snap?.flv ?? 1),
        shiny: Boolean(as?.shiny ?? snap?.shiny),
        rank: Number(as?.rank ?? snap?.rank ?? 0),
        is_bot: Boolean(as?.is_bot ?? snap?.is_bot),
        start_hp: snap?.start_hp !== undefined ? safeNonNegInt(snap.start_hp) : null,
        max_hp: snap?.max_hp !== undefined ? safeNonNegInt(snap.max_hp) : null,
        dmg_dealt: safeNonNegInt(as?.dmg_dealt),
        dot_dmg: safeNonNegInt(as?.dot_dmg),
        dmg_taken: safeNonNegInt(as?.dmg_taken),
      };
    });
  }

  if (allies.length === 0) return [];

  const stats = allies.map((s, idx) => ({
    slot: Number.isFinite(Number(s?.idx)) ? Number(s.idx) : idx,
    id: Number(s?.id ?? 0),
    flv: Number(s?.flv ?? 1),
    shiny: Boolean(s?.shiny),
    rank: Number(s?.rank ?? 0),
    is_bot: Boolean(s?.is_bot),
    start_hp: s?.start_hp !== undefined ? safeNonNegInt(s.start_hp) : null,
    max_hp: s?.max_hp !== undefined ? safeNonNegInt(s.max_hp) : null,
    dmg_dealt: 0,
    dot_dmg: 0,
    dmg_taken: 0,
  }));
  const bySlot = new Map(stats.map((item) => [item.slot, item]));
  const foeDotBy = new Map();

  for (const ev of bt.events || []) {
    if (!ev || typeof ev !== "object") continue;
    const dmg = safeNonNegInt(ev.dmg);
    if (ev.k === "move") {
      if (ev.ally) {
        if (!ev.miss) {
          const item = bySlot.get(ev.a);
          if (item) item.dmg_dealt += dmg;
          if (ev.st === "burn" || ev.st === "poison") {
            foeDotBy.set(ev.t, ev.a);
          }
        }
      } else if (!ev.miss) {
        const item = bySlot.get(ev.t);
        if (item) item.dmg_taken += dmg;
      }
    } else if (ev.k === "status_move") {
      if (ev.ally && ev.landed && (ev.st === "burn" || ev.st === "poison")) {
        foeDotBy.set(ev.t, ev.a);
      }
    } else if (ev.k === "status_fade" || ev.k === "cure") {
      if (!ev.ally && (ev.st === "burn" || ev.st === "poison")) {
        foeDotBy.delete(ev.a);
      }
    } else if (ev.k === "dot") {
      if (!ev.ally) {
        if (foeDotBy.has(ev.a)) {
          const item = bySlot.get(foeDotBy.get(ev.a));
          if (item) {
            item.dmg_dealt += dmg;
            item.dot_dmg += dmg;
          }
        }
      } else {
        const item = bySlot.get(ev.a);
        if (item) item.dmg_taken += dmg;
      }
    } else if (ev.k === "boss_counter" || ev.k === "boss_single") {
      if (!ev.ally && !ev.miss) {
        const item = bySlot.get(ev.t);
        if (item) item.dmg_taken += dmg;
      }
    } else if (ev.k === "aoe" || ev.k === "boss_burst" || ev.k === "boss_aoe") {
      if (!ev.ally) {
        for (const tArr of ev.targets || []) {
          if (!Array.isArray(tArr)) continue;
          const item = bySlot.get(tArr[0]);
          if (item) item.dmg_taken += safeNonNegInt(tArr[1]);
        }
      }
    } else if (ev.k === "skip" || ev.k === "cant_act" || ev.k === "confuse_self") {
      if (ev.ally && (ev.st === "confusion" || ev.k === "confuse_self") && dmg > 0) {
        const item = bySlot.get(ev.a);
        if (item) item.dmg_taken += dmg;
      }
    }
  }

  return stats;
}

export function resolveTraceTotalAllyStats(traces) {
  if (!Array.isArray(traces) || traces.length === 0) return [];
  const aggMap = new Map();
  for (const bt of traces) {
    const stats = resolveBattleAllyStats(bt);
    for (const s of stats) {
      const key = `${s.slot}:${s.id}:${s.is_bot ? 1 : 0}`;
      let cur = aggMap.get(key);
      if (!cur) {
        cur = {
          slot: s.slot,
          id: s.id,
          flv: s.flv,
          shiny: s.shiny,
          rank: s.rank,
          is_bot: s.is_bot,
          dmg_dealt: 0,
          dot_dmg: 0,
          dmg_taken: 0,
        };
        aggMap.set(key, cur);
      } else if (s.flv > cur.flv) {
        cur.flv = s.flv;
      }
      cur.dmg_dealt += s.dmg_dealt;
      cur.dot_dmg += s.dot_dmg;
      cur.dmg_taken += s.dmg_taken;
    }
  }
  return Array.from(aggMap.values());
}

function renderContribItemsHtml(stats, totalDealt, totalTaken, gameData, showStartHp) {
  return stats
    .map((s) => {
      const sp = gameData?.pokemonById?.get(s.id);
      const code = formatDexBadgeCode(sp || s.id, gameData);
      const name = sp?.name_zh ? `${code} ${sp.name_zh}` : code;
      const dealtRatio =
        totalDealt > 0 && Number.isFinite(s.dmg_dealt / totalDealt)
          ? Math.min(1, Math.max(0, s.dmg_dealt / totalDealt))
          : 0;
      const takenRatio =
        totalTaken > 0 && Number.isFinite(s.dmg_taken / totalTaken)
          ? Math.min(1, Math.max(0, s.dmg_taken / totalTaken))
          : 0;
      const dealtPctStr = fmtPct(dealtRatio, 1);
      const takenPctStr = fmtPct(takenRatio, 1);
      const dealtBarPct = `${(dealtRatio * 100).toFixed(1)}%`;
      const takenBarPct = `${(takenRatio * 100).toFixed(1)}%`;
      const isIdle = s.dmg_dealt === 0 && s.dmg_taken === 0;

      let rightMetaHtml = "";
      if (showStartHp) {
        const hasHp = s.start_hp !== null && s.max_hp !== null && s.max_hp > 0;
        const faintedStart = hasHp && s.start_hp <= 0;
        const hpText = hasHp ? `HP ${s.start_hp}/${s.max_hp}` : "";
        if (hpText) {
          rightMetaHtml = `<span class="contrib-hp ${faintedStart ? "is-ko" : ""}">${esc(hpText)}</span>`;
        }
      } else if (s.flv > 0) {
        const rkText = s.rank > 0 ? ` · ${s.rank}阶` : "";
        rightMetaHtml = `<span class="contrib-hp">Lv.${s.flv}${rkText}</span>`;
      }

      return `
        <div class="replay-contrib-item ${isIdle ? "is-idle" : ""}" data-ally-slot="${s.slot}" data-dmg-dealt="${s.dmg_dealt}" data-dmg-taken="${s.dmg_taken}">
          <div class="replay-contrib-mon">
            <span class="replay-contrib-ident">
              ${monImgHtml(s.id, s.shiny, "", 24, "mini-sprite", sp?.key || sp?.name || "")}
              <span class="replay-contrib-name">${esc(name)}</span>
              ${s.is_bot ? `<span class="contrib-tag is-bot">助战</span>` : ""}
            </span>
            ${rightMetaHtml}
          </div>
          <div class="replay-contrib-metrics">
            <div class="contrib-metric">
              <div class="contrib-metric-top">
                <span class="contrib-lbl">输出</span>
                <span class="contrib-val"><strong>${dealtPctStr}</strong> <span class="contrib-raw">(${s.dmg_dealt.toLocaleString()})</span></span>
              </div>
              <div class="contrib-bar-track" aria-hidden="true">
                <div class="contrib-bar-fill is-dealt" style="--pct: ${dealtBarPct};"></div>
              </div>
            </div>
            <div class="contrib-metric">
              <div class="contrib-metric-top">
                <span class="contrib-lbl">承伤</span>
                <span class="contrib-val"><strong>${takenPctStr}</strong> <span class="contrib-raw">(${s.dmg_taken.toLocaleString()})</span></span>
              </div>
              <div class="contrib-bar-track" aria-hidden="true">
                <div class="contrib-bar-fill is-taken" style="--pct: ${takenBarPct};"></div>
              </div>
            </div>
          </div>
        </div>
      `;
    })
    .join("");
}

function renderTotalContribPanelHtml(traces, gameData) {
  const stats = resolveTraceTotalAllyStats(traces);
  if (!stats.length) return "";

  const totalDealt = stats.reduce((acc, s) => acc + s.dmg_dealt, 0);
  const totalTaken = stats.reduce((acc, s) => acc + s.dmg_taken, 0);
  const itemsHtml = renderContribItemsHtml(stats, totalDealt, totalTaken, gameData, false);

  return `
    <div class="replay-contrib-panel replay-total-panel" data-total-dealt="${totalDealt}" data-total-taken="${totalTaken}">
      <div class="replay-contrib-hdr">
        <span class="replay-contrib-title">整轮合计 · 输出与承伤（共 ${traces.length} 战）</span>
        <span class="replay-contrib-totals">总伤害 ${totalDealt.toLocaleString()} · 总承伤 ${totalTaken.toLocaleString()}</span>
      </div>
      <div class="replay-contrib-grid">${itemsHtml}</div>
    </div>
  `;
}

function renderBattleContribPanelHtml(bt, gameData) {
  const stats = resolveBattleAllyStats(bt);
  if (!stats.length) return "";

  const totalDealt = stats.reduce((acc, s) => acc + s.dmg_dealt, 0);
  const totalTaken = stats.reduce((acc, s) => acc + s.dmg_taken, 0);
  const itemsHtml = renderContribItemsHtml(stats, totalDealt, totalTaken, gameData, true);

  return `
    <div class="replay-contrib-panel">
      <div class="replay-contrib-hdr">
        <span class="replay-contrib-title">本战输出与承伤占比</span>
        <span class="replay-contrib-totals">总输出 ${totalDealt.toLocaleString()} · 总承伤 ${totalTaken.toLocaleString()}</span>
      </div>
      <div class="replay-contrib-grid">${itemsHtml}</div>
    </div>
  `;
}

export function renderBattleTraceList(traces, gameData) {
  if (!Array.isArray(traces) || traces.length === 0) {
    return `<p class="muted-note">本次模拟中未出现该类型的对局记录（例如胜率 100% 时无败局，或胜率 0% 时无胜局）。</p>`;
  }

  const totalContribHtml = renderTotalContribPanelHtml(traces, gameData);
  const cardsHtml = traces
    .map((bt, bIdx) => {
      const allies = bt.allies || [];
      const enemies = bt.enemies || [];
      const monLabel = (isAlly, idx) => {
        const list = isAlly ? allies : enemies;
        const snap = list[idx] || list.find((x) => x.idx === idx);
        if (!snap) return isAlly ? `我方#${idx + 1}` : `敌方#${idx + 1}`;
        const sp = gameData?.pokemonById?.get(snap.id);
        const code = formatDexBadgeCode(sp || snap.id, gameData);
        const name = sp?.name_zh ? `${code} ${sp.name_zh}` : code;
        const rk = snap.rank > 0 ? ` [${snap.rank}阶]` : "";
        const side = isAlly ? (snap.is_bot ? "我方助战" : "我方") : "敌方";
        return `${side} ${esc(name)} (Lv.${snap.flv}${rk})`;
      };
      const moveName = (key) => {
        if (!key) return "挣扎";
        return esc(gameData?.moves?.[key]?.name_zh || key);
      };

      const byRound = new Map();
      for (const ev of bt.events || []) {
        const r = ev.r || 1;
        if (!byRound.has(r)) byRound.set(r, []);
        byRound.get(r).push(ev);
      }

      const roundsHtml = Array.from(byRound.entries())
        .map(([roundNum, evs]) => {
          const lines = evs
            .map((ev) => {
              const actor = ev.a !== undefined ? monLabel(ev.ally, ev.a) : "";
              const target = ev.t !== undefined ? monLabel(!ev.ally, ev.t) : "";
              const hpBadge =
                ev.mhp > 0
                  ? `<span class="replay-hp">剩余HP ${ev.hp}/${ev.mhp} (${Math.round((ev.hp / ev.mhp) * 100)}%)</span>`
                  : "";
              const koBadge = ev.ko ? `<span class="badge badge-danger">击倒!</span>` : "";

              switch (ev.k) {
                case "move": {
                  if (ev.miss) {
                    return `<li class="ev-miss">${actor} 使用 <strong>${moveName(ev.mv)}</strong> → 未命中 ${target}</li>`;
                  }
                  const effTag =
                    ev.eff && Math.abs(ev.eff - 1) > 0.01 ? `<span class="badge badge-eff">${ev.eff}×</span>` : "";
                  const critTag = ev.crits > 0 ? `<span class="badge badge-warn">要害×${ev.crits}</span>` : "";
                  const hitTag = ev.hits > 1 ? `<span class="badge">${ev.hits}连击</span>` : "";
                  const pityTag = ev.pity ? `<span class="badge">保底必中</span>` : "";
                  const stTag = ev.st
                    ? `<span class="badge badge-status">+${STATUS_ZH[ev.st] || ev.st}</span>`
                    : "";
                  return `<li class="${ev.ally ? "ev-ally" : "ev-foe"}">${actor} 使用 <strong>${moveName(ev.mv)}</strong> 对 ${target} 造成 <strong>${ev.dmg}</strong> 伤害 ${effTag}${critTag}${hitTag}${pityTag}${stTag} ${hpBadge} ${koBadge}</li>`;
                }
                case "status_move": {
                  const resTxt = ev.landed
                    ? `成功施加 <span class="badge badge-status">${STATUS_ZH[ev.st] || ev.st}</span>`
                    : "未能生效/未命中";
                  return `<li class="${ev.ally ? "ev-ally" : "ev-foe"}">${actor} 对 ${target} 施放变化招 <strong>${moveName(ev.mv)}</strong> → ${resTxt}</li>`;
                }
                case "boss_burst":
                case "aoe":
                case "boss_aoe": {
                  const hitsTxt = (ev.targets || [])
                    .map((tArr) => {
                      const ti = tArr[0];
                      const dmg = tArr[1];
                      const ko = tArr.length >= 5 ? Boolean(tArr[4]) : Boolean(tArr[2]);
                      return `${monLabel(true, ti)} -${dmg}${ko ? "(倒下)" : ""}`;
                    })
                    .join("，");
                  const kindZh =
                    ev.k === "boss_burst" || ev.st === "burst"
                      ? "满怒全体攻击"
                      : ev.k === "aoe"
                        ? "首领全体攻击"
                        : "首领全体反击";
                  return `<li class="ev-boss-aoe"><span class="badge badge-danger">${kindZh}</span> ${actor} 释放 <strong>${moveName(ev.mv)}</strong> → ${hitsTxt}</li>`;
                }
                case "boss_counter":
                case "boss_single": {
                  if (ev.miss) {
                    return `<li class="ev-miss"><span class="badge badge-warn">首领反击</span> ${actor} 使用 <strong>${moveName(ev.mv)}</strong> → 未命中 ${target}</li>`;
                  }
                  const effTag =
                    ev.eff && Math.abs(ev.eff - 1) > 0.01 ? `<span class="badge badge-eff">${ev.eff}×</span>` : "";
                  const critTag = ev.crits > 0 ? `<span class="badge badge-warn">要害×${ev.crits}</span>` : "";
                  const rmax = Number(ev.rmax ?? ev.rage_max ?? 0);
                  const rageTag =
                    rmax > 0 ? `<span class="badge">怒气 ${ev.rage ?? 0}/${rmax}</span>` : "";
                  const kindZh = ev.st === "burst" ? "满怒攻击" : "首领反击";
                  return `<li class="ev-foe"><span class="badge badge-warn">${kindZh}</span> ${actor} 使用 <strong>${moveName(ev.mv)}</strong> 命中 ${target} 造成 <strong>${ev.dmg}</strong> 伤害 ${effTag}${critTag}${rageTag} ${hpBadge} ${koBadge}</li>`;
                }
                case "dot": {
                  return `<li class="ev-dot">${actor} 受 <strong>${STATUS_ZH[ev.st] || ev.st}</strong> 持续伤害 <strong>-${ev.dmg}</strong> ${hpBadge} ${koBadge}</li>`;
                }
                case "skip":
                case "cant_act": {
                  if (ev.st === "confusion" && ev.dmg > 0) {
                    return `<li class="ev-dot">${actor} 混乱自伤 <strong>-${ev.dmg}</strong> ${hpBadge} ${koBadge}</li>`;
                  }
                  return `<li class="ev-muted">${actor} 因 <strong>${STATUS_ZH[ev.st] || ev.st}</strong> 本回合无法行动</li>`;
                }
                case "confuse_self": {
                  return `<li class="ev-dot">${actor} 混乱自伤 <strong>-${ev.dmg}</strong> ${hpBadge} ${koBadge}</li>`;
                }
                case "status_fade":
                case "cure": {
                  return `<li class="ev-muted">${actor} 解除了 ${STATUS_ZH[ev.st] || ev.st} 状态</li>`;
                }
                case "boss_cc_block": {
                  return `<li class="ev-muted">${actor} 因 <strong>${STATUS_ZH[ev.st] || ev.st}</strong> 被阻断了反击</li>`;
                }
                case "switch": {
                  const isAllySwitch = ev.ally !== false;
                  const names = (ev.slots || []).map((si) => monLabel(isAllySwitch, si)).join(" / ");
                  const prefix = isAllySwitch ? "我方自动换人" : "敌方替补上场";
                  return `<li class="ev-switch">${prefix} → 派上 ${names}</li>`;
                }
                default:
                  return "";
              }
            })
            .filter(Boolean)
            .join("");

          return `<div class="replay-round"><div class="replay-round-hdr">第 ${roundNum} 回合</div><ul class="replay-ev-list">${lines}</ul></div>`;
        })
        .join("");

      const contribPanelHtml = renderBattleContribPanelHtml(bt, gameData);
      const chainBadge =
        traces.length > 1 && bIdx > 0
          ? bt.healed_before
            ? `<span class="badge badge-status">战前已回血</span>`
            : `<span class="badge">延续上战状态</span>`
          : "";

      const auraWarn =
        bt.aura > 1.001
          ? `<span class="badge badge-danger">光环惩罚 ×${bt.aura.toFixed(2)} (首领伤害×${bt.enemy_dmg_mult.toFixed(2)})</span>`
          : "";

      return `
        <details class="replay-battle-card">
          <summary class="replay-battle-summary">
            <span><strong>第 ${bIdx + 1} 战 · ${esc(bt.battle_id)}</strong> (${bt.won ? "胜利" : bt.stalled ? "回合耗尽判负" : "全灭"} · ${bt.rounds} 回合 · 存活 ${bt.survivors} 只)</span>
            ${chainBadge}
            ${auraWarn}
          </summary>
          ${contribPanelHtml}
          <div class="replay-rounds-wrap">${roundsHtml}</div>
        </details>
      `;
    })
    .join("");

  return `${totalContribHtml}${cardsHtml}`;
}

function wrapTimelineDisclosure(label, rowList) {
  if (!rowList.length) {
    return `<p class="muted-note">暂无推进时间轴记录。</p>`;
  }
  return `
    <details class="replay-timeline-card">
      <summary class="replay-battle-summary">
        <span><strong>${esc(label)}</strong>（共 ${rowList.length} 条记录）</span>
      </summary>
      <div class="replay-rounds-wrap">
        <ul class="replay-ev-list">${rowList.join("")}</ul>
      </div>
    </details>
  `;
}

export function renderClimbTimeline(mode, timeline, gameData) {
  if (!Array.isArray(timeline) || timeline.length === 0) {
    return `<p class="muted-note">暂无推进时间轴记录。</p>`;
  }

  if (mode === "simulate_bloc") {
    const rowList = timeline
      .slice(0, 120)
      .map((ev) => {
        const t = `${Number(ev.t).toFixed(2)}s`;
        if (ev.k === "rise") {
          const stepLabel = formatBlocStepLabel(ev.lv, ev.r);
          return `<li class="ev-switch"><strong>[${t}]</strong> 首领突破至 <strong>${esc(stepLabel)}</strong> (HP ${ev.hp.toLocaleString()})</li>`;
        }
        if (ev.k === "sp") {
          const mvZh = gameData.moves?.[ev.mv]?.name_zh || ev.mv;
          return `<li class="ev-ally"><strong>[${t}]</strong> 槽位#${ev.a + 1} 释放 3× 必杀 <strong>${esc(mvZh)}</strong> → <strong>${ev.dmg.toLocaleString()}</strong> 伤害${ev.crit ? " (暴击!)" : ""}</li>`;
        }
        if (ev.k === "crit") {
          const mvZh = gameData.moves?.[ev.mv]?.name_zh || ev.mv;
          return `<li class="ev-ally"><strong>[${t}]</strong> 槽位#${ev.a + 1} 普攻暴击 <strong>${esc(mvZh)}</strong> → <strong>${ev.dmg.toLocaleString()}</strong> 伤害</li>`;
        }
        if (ev.k === "boss") {
          const mvZh = gameData.moves?.[ev.mv]?.name_zh || ev.mv;
          const koCnt = (ev.targets || []).filter((x) => x[2]).length;
          return `<li class="ev-foe"><strong>[${t}]</strong> 首领释放 ${ev.aoe ? "全体" : "单体"} <strong>${esc(mvZh)}</strong> (命中 ${(ev.targets || []).length} 只${koCnt ? `，击倒 ${koCnt} 只!` : ""})</li>`;
        }
        return "";
      })
      .filter(Boolean);
    return wrapTimelineDisclosure("首领阶段推进与技能时间轴", rowList);
  }

  if (mode === "simulate_candy") {
    const rowList = timeline.map((ev) => {
      if (ev.kind === "camp") {
        return `<li class="ev-switch"><strong>F${ev.floor} 糖果营地</strong> → 全队满血复活并结算糖果奖励</li>`;
      }
      const foes = (ev.enemies || [])
        .map((id) => {
          const sp = gameData.pokemonById.get(id);
          const code = formatDexBadgeCode(sp || id, gameData);
          return esc(sp?.name_zh ? `${code} ${sp.name_zh}` : code);
        })
        .join("、");
      return `<li class="${ev.won ? "ev-ally" : "ev-boss-aoe"}"><strong>F${ev.floor}</strong> (敌 Lv.${ev.foe_lv}${ev.foe_rank > 0 ? `·${ev.foe_rank}阶` : ""}: ${foes}) → ${ev.won ? `胜 (${ev.rounds}轮，存${ev.survivors}只，余HP ${Math.round(ev.hp_pct * 100)}%)` : "团灭止步"}</li>`;
    });
    return wrapTimelineDisclosure("糖果工厂逐层推进记录", rowList);
  }

  if (mode === "simulate_tower") {
    const rowList = timeline.map((ev) => {
      const th = (ev.theme || []).map((t) => TYPE_LABELS_ZH[t] || t).join("+");
      const labelOf = (id) => {
        const sp = gameData.pokemonById.get(id);
        const code = formatDexBadgeCode(sp || id, gameData);
        return esc(sp?.name_zh ? `${code} ${sp.name_zh}` : code);
      };
      const party = (ev.party || []).map(labelOf).join("/");
      const kos = (ev.fainted || []).length
        ? `<span class="badge badge-danger">阵亡: ${(ev.fainted || []).map(labelOf).join("、")}</span>`
        : "";
      return `<li class="${ev.won ? (ev.boss ? "ev-switch" : "ev-ally") : "ev-boss-aoe"}"><strong>F${ev.floor}${ev.boss ? " [头脑]" : ""}</strong> [${th}] 出战(${party}) → ${ev.won ? `胜 (${ev.rounds}轮 · 盒余可用 ${ev.alive_box} 只)` : "全盒可用宝可梦全灭止步"} ${kos}</li>`;
    });
    return wrapTimelineDisclosure("对战塔逐层推进记录", rowList);
  }

  if (mode === "simulate_underground") {
    const rowList = timeline.map((ev) => {
      if (ev.kind === "camp") {
        return `<li class="ev-switch"><strong>${ev.floor}F 地下营地</strong> → 全队满血复活</li>`;
      }
      const fSp = gameData.pokemonById.get(ev.foe);
      const fCode = formatDexBadgeCode(fSp || ev.foe, gameData);
      const foeName = esc(fSp?.name_zh ? `${fCode} ${fSp.name_zh}` : fCode);
      if (ev.kind === "guardian") {
        return `<li class="${ev.won ? "ev-ally" : "ev-boss-aoe"}"><strong>${ev.floor}F 地层守卫</strong> ${foeName} (Lv.${ev.foe_lv} · 面板×${Number(ev.stat_mult).toFixed(2)}) → ${ev.won ? `击败 (${ev.rounds}轮 · 存${ev.survivors}只)` : "守卫战全灭"}</li>`;
      }
      return `<li class="ev-boss-aoe"><strong>${ev.floor}F 普通层全灭</strong> → 败于 ${foeName} (Lv.${ev.foe_lv})</li>`;
    });
    return wrapTimelineDisclosure("地下通道推进与守卫记录", rowList);
  }

  return "";
}
