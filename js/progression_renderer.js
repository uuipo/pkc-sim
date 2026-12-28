/**
 * 整地区阵容演进路线与分阶段对局回放渲染模块。
 */

import { monImgHtml } from "./sprites.js?v=017d4c3c17";
import { TYPE_LABELS_ZH } from "./modes.js?v=017d4c3c17";
import { renderBattleTraceList } from "./replay_renderer.js?v=017d4c3c17";
import { resolvePreferredReplayKind } from "./tier_renderer.js?v=017d4c3c17";
import { esc, formatDexBadgeCode, fmtPct } from "./utils.js?v=017d4c3c17";

function stageChapterLabel(st) {
  if (st.startChapter === st.endChapter || !st.endTitle || st.startTitle === st.endTitle) {
    return st.startTitle;
  }
  return `${st.startTitle} → ${st.endTitle}`;
}

function stageTransitionSummary(st) {
  if (st.stageIndex === 1) return "开局组建";
  const parts = [];
  if (st.swappedCount === 0) parts.push("原阵容沿用");
  else parts.push(`替换 ${st.swappedCount} 只`);
  if (st.evolvedCount > 0) parts.push(`进化 ${st.evolvedCount} 只`);
  return parts.join(" · ");
}

function renderChangeBadge(slot, gameData) {
  if (slot.changeKind === "keep") {
    return `<span class="evo-badge evo-keep">保留</span>`;
  }
  if (slot.changeKind === "evolve") {
    const prevSp = gameData.pokemonById.get(slot.prevId);
    const prevCode = formatDexBadgeCode(prevSp || slot.prevId, gameData);
    const prevName = prevSp?.name_zh || prevCode;
    return `<span class="evo-badge evo-up">↑ 由${esc(prevCode)} ${esc(prevName)}进化</span>`;
  }
  if (slot.changeKind === "new") {
    return `<span class="evo-badge evo-new">+ 新入队</span>`;
  }
  return `<span class="evo-badge evo-init">${slot.isStarter ? "御三家主核" : "首章入队"}</span>`;
}

export function renderStageInlineReplayHtml(activeCh, replayViewKind = "win", gameData) {
  if (!activeCh || !activeCh.sim) return "";
  const sim = activeCh.sim;
  const winList = sim.win_replay || [];
  const lossList = sim.loss_replay || [];
  const effKind = resolvePreferredReplayKind(sim, replayViewKind);
  const traces = effKind === "loss" ? lossList : winList;
  const capLabel =
    activeCh.levelCapMin && activeCh.levelCapMax && activeCh.levelCapMin !== activeCh.levelCapMax
      ? `Lv.${activeCh.levelCapMin}→Lv.${activeCh.levelCapMax}`
      : `Lv.${activeCh.levelCap}`;
  return `
    <div class="prog-inline-replay">
      <div class="replay-toolbar">
        <div>
          <strong>${esc(activeCh.title)} · 对局战报回放</strong>
          <span class="muted-note">
            （等级上限 ${capLabel} · 胜率 ${fmtPct(sim.win_rate)} · 场均 ${Number(sim.avg_rounds || 0).toFixed(1)} 回合 · 场均存活 ${Number(sim.avg_survivors || 0).toFixed(2)} 只）
          </span>
        </div>
        <div class="replay-actions">
          <div class="seg-btn-group" role="group" aria-label="章节对局回放类型">
            <button
              type="button"
              class="seg-btn ${effKind === "win" ? "is-selected" : ""}"
              data-prog-replay-kind="win"
              aria-pressed="${effKind === "win" ? "true" : "false"}"
              ${winList.length ? "" : "disabled"}
            >
              代表胜局
            </button>
            <button
              type="button"
              class="seg-btn ${effKind === "loss" ? "is-selected" : ""}"
              data-prog-replay-kind="loss"
              aria-pressed="${effKind === "loss" ? "true" : "false"}"
              ${lossList.length ? "" : "disabled"}
            >
              代表败局
            </button>
          </div>
          <button type="button" class="btn btn-sm btn-outline" data-prog-close-replay="1">
            收起回放
          </button>
        </div>
      </div>
      ${renderBattleTraceList(traces, gameData)}
    </div>
  `;
}

export function renderProgressionPlanHtml({
  plan,
  selectedChapterKey = null,
  replayViewKind = "win",
  gameData,
}) {
  if (!plan || !plan.stages?.length) {
    return `<p class="muted-note">暂无地区演进结果。</p>`;
  }

  const starterSp = plan.starterId ? gameData.pokemonById.get(plan.starterId) : null;
  const starterName = starterSp
    ? `${formatDexBadgeCode(starterSp, gameData)} ${starterSp.name_zh}开局`
    : "不限御三家开局";
  const unlockText = plan.nextRegionZh
    ? `通关后解锁${plan.nextRegionZh}`
    : "直达主线终章";

  const leagueInfo = plan.leagueStage?.leagueRushInfo;
  const leagueMinCap = leagueInfo?.minRoomCap ?? plan.leagueStage?.levelCapMin ?? 100;
  const leagueMaxCap = leagueInfo?.maxRoomCap ?? plan.leagueStage?.levelCapMax ?? 100;
  const leagueBadgeHtml = leagueInfo
    ? leagueInfo.safeLevel <= leagueMinCap
      ? `联盟各房上限 Lv.${leagueMinCap}→Lv.${leagueMaxCap} · 进门 <strong>Lv.${leagueInfo.safeLevel}</strong> 可直推（省去约 <strong>${leagueInfo.xpSavedPct.toFixed(1)}%</strong> 升级经验）`
      : leagueInfo.safeLevel >= leagueMaxCap
        ? `联盟各房上限 Lv.${leagueMinCap}→Lv.${leagueMaxCap} · 终战推荐 <strong>Lv.${leagueInfo.safeLevel}</strong>`
        : `联盟各房上限 Lv.${leagueMinCap}→Lv.${leagueMaxCap} · 终战推荐 <strong>Lv.${leagueInfo.safeLevel}</strong>（较刷满 Lv.100 省去约 <strong>${leagueInfo.xpSavedPct.toFixed(1)}%</strong> 升级经验）`
    : "全程不含传说与幻之宝可梦";

  const stagesHtml = plan.stages
    .map((st) => {
      const capText =
        st.levelCapMin === st.levelCapMax
          ? `Lv.${st.levelCapMax}`
          : `Lv.${st.levelCapMin} → Lv.${st.levelCapMax}`;

      const renderedSlotCards = st.slots.map((slot) => {
        const sp = gameData.pokemonById.get(slot.id);
        const code = formatDexBadgeCode(sp || slot.id, gameData);
        const name = sp?.name_zh || code;
        const types = (sp?.types || []).map((t) => TYPE_LABELS_ZH[t] || t).join("/");
        const bans = (slot.ban || []).map((k) => gameData.moves?.[k]?.name_zh || k);
        const originTxt = slot.originText || "";

        return `
          <div class="prog-slot-card change-${esc(slot.changeKind)}">
            <div class="prog-slot-hdr">
              <span class="slot-col-num">#${slot.colIdx + 1}</span>
              ${renderChangeBadge(slot, gameData)}
            </div>
            <div class="mon-slot-top">
              ${monImgHtml(slot.id, false, "", 48, "slot-sprite", sp?.key || sp?.name || "")}
              <div class="mon-slot-meta">
                <div class="mon-slot-name"><span class="mon-dex-code">${esc(code)}</span> ${esc(name)}</div>
                <div class="mon-slot-sub">${esc(types)} · 种族 ${sp?.bst || "—"}</div>
              </div>
            </div>
            ${bans.length ? `<div class="ban-chip-row">${bans.map((b) => `<span class="ban-chip">禁: ${esc(b)}</span>`).join("")}</div>` : ""}
            ${originTxt ? `<div class="origin-note" title="${esc(originTxt)}">${esc(originTxt)}</div>` : ""}
          </div>
        `;
      });
      for (let emptyCol = st.slots.length; emptyCol < 6; emptyCol++) {
        renderedSlotCards.push(`
          <div class="prog-slot-card prog-slot-empty">
            <div class="prog-slot-hdr">
              <span class="slot-col-num">#${emptyCol + 1}</span>
              <span class="evo-badge evo-keep">待扩编</span>
            </div>
            <div class="mon-slot-sub">本章可达家族不足 6 个，后续章节补齐</div>
          </div>
        `);
      }
      const slotsHtml = renderedSlotCards.join("");

      const chapterPillsHtml = st.chapters
        .map((ch) => {
          const isSel = ch.key === selectedChapterKey;
          const wr = fmtPct(ch.sim?.win_rate || 0);
          const shortLbl = ch.isLeague ? `联盟连战 (${wr})` : `${ch.title} (${wr})`;
          const chainTag = ch.isLeague
            ? "无回血连战"
            : ch.gauntlet
              ? ch.hasLongRoad
                ? `${ch.roadCount}场长途`
                : `馆前连战`
              : "首领单战";
          return `
            <button
              type="button"
              class="chapter-replay-pill ${isSel ? "is-active" : ""}"
              data-prog-chapter="${esc(ch.key)}"
              aria-expanded="${isSel ? "true" : "false"}"
            >
              <span>${esc(shortLbl)}</span>
              <small>${esc(chainTag)}</small>
            </button>
          `;
        })
        .join("");

      const activeCh = st.chapters.find((c) => c.key === selectedChapterKey);
      const activeReplayHtml = renderStageInlineReplayHtml(activeCh, replayViewKind, gameData);

      return `
        <article class="prog-stage-card ${st.isLeague ? "is-league-stage" : ""} ${st.isUnlockFinale ? "is-unlock-stage" : ""}">
          <header class="prog-stage-hdr">
            <div class="prog-stage-title-wrap">
              <span class="stage-step-num">阶段 ${st.stageIndex}</span>
              <h3 class="prog-stage-title">${esc(stageChapterLabel(st))}</h3>
              ${st.isUnlockFinale ? `<span class="badge badge-eff">${plan.nextRegionZh ? `通关解锁${esc(plan.nextRegionZh)}` : "主线终章"}</span>` : ""}
            </div>
            <div class="prog-stage-badges">
              <span class="badge">${esc(capText)}</span>
              <span class="badge">${esc(stageTransitionSummary(st))}</span>
              <span class="badge badge-status">最低胜率 ${fmtPct(st.minWinRate)}</span>
              ${st.leagueRushInfo ? `<span class="badge badge-warn">${st.leagueRushInfo.safeLevel <= (st.leagueRushInfo.minRoomCap ?? st.levelCapMin ?? 100) ? "进门推荐" : "终战推荐"} Lv.${st.leagueRushInfo.safeLevel}</span>` : ""}
              <button
                type="button"
                class="btn btn-sm btn-outline"
                data-copy-prog-stage="${st.stageIndex}"
                aria-label="复制阶段 ${st.stageIndex} 阵容"
              >复制本阶段</button>
              <button
                type="button"
                class="btn btn-sm btn-outline"
                data-import-prog-stage="${st.stageIndex}"
                aria-label="导入阶段 ${st.stageIndex} 阵容到自定义模拟"
              >导入到自定义模拟</button>
            </div>
          </header>

          <div class="prog-grid-container">
            <div class="prog-slot-grid">${slotsHtml}</div>
          </div>

          <footer class="prog-stage-ftr">
            <span class="ftr-label">各章胜率与对局回放：</span>
            <div class="chapter-pill-row">${chapterPillsHtml}</div>
          </footer>

          <div class="prog-stage-replay-slot" data-stage-replay="${st.stageIndex}">${activeReplayHtml}</div>
        </article>
      `;
    })
    .join("");

  const depthLabel = plan.searchDepth === "deep" ? "深度搜索" : "标准搜索";
  const elapsedTxt =
    Number.isFinite(Number(plan.elapsedMs)) && Number(plan.elapsedMs) >= 0
      ? ` · 耗时 ${(Number(plan.elapsedMs) / 1000).toFixed(1)}s`
      : "";

  return `
    <section class="progression-wrap" aria-labelledby="prog-summary-heading">
      <header class="prog-summary-banner">
        <div class="prog-summary-main">
          ${starterSp ? monImgHtml(plan.starterId, false, "", 52, "slot-sprite", starterSp.key || starterSp.name || "") : ""}
          <div>
            <h2 id="prog-summary-heading" class="prog-summary-title">
              ${esc(plan.regionZh)} · ${esc(starterName)}演进路线
            </h2>
            <p class="prog-summary-desc">
              共 <strong>${plan.totalStages}</strong> 个阶段 · 累计培养 <strong>${plan.uniqueFamilyCount}</strong> 个家族 · ${esc(unlockText)} · ${esc(depthLabel)}${esc(elapsedTxt)}
            </p>
            <p class="prog-summary-sub">${leagueBadgeHtml}</p>
          </div>
        </div>
        <div class="prog-summary-side">
          <button
            type="button"
            class="btn btn-sm btn-outline"
            data-copy-prog-all="1"
          >复制全路线</button>
        </div>
      </header>
      <div class="prog-stage-list">${stagesHtml}</div>
    </section>
  `;
}
