/**
 * 顶栏游戏版本号徽标格式化与当前版本「属性克制关系表」悬停浮窗模块。
 */

import { esc } from "./utils.js?v=017d4c3c17";

// 全站 UI 统一的 18 属性展示顺序（对齐官方克制表顺序）
export const UI_TYPE_ORDER = [
  "normal", "grass", "fire", "water", "electric", "bug",
  "flying", "rock", "poison", "ground", "ice", "fighting",
  "psychic", "ghost", "dragon", "dark", "steel", "fairy",
];

export const TYPE_VISUAL_META = {
  normal: {
    zh: "一般",
    bg: "#919aa2",
    svg: `<circle cx="12" cy="12" r="6.8" fill="none" stroke="#fff" stroke-width="3.2"/>`,
  },
  grass: {
    zh: "草",
    bg: "#5dbe62",
    svg: `<path d="M18.5 5.5C11 5.5 6 9.5 6 16.5c0 1.2.4 2 1 2.5 3-3.5 6.5-5.8 10.5-7-3.2 2.4-5.7 4.9-7.5 7.7 5.8-.3 9.5-4.7 8.5-14.2Z" fill="#fff"/>`,
  },
  fire: {
    zh: "火",
    bg: "#f97c39",
    svg: `<path d="M13 3.5c.7 3.2-1.8 4.9-1.8 7.3 0 1.5 1.1 2.5 2.4 2.5 1.5 0 2.5-1.2 2.4-3 2.1 1.7 3 4.2 2.2 6.8-.9 2.7-3.4 4.2-6.3 4.2-3.7 0-6.4-2.7-6.4-6.2 0-3.1 2-5.6 4.1-7.4-.2 1.5.5 2.6 1.5 2.9-.4-2.4.3-4.9 1.9-7.1Z" fill="#fff"/>`,
  },
  water: {
    zh: "水",
    bg: "#3899f8",
    svg: `<path d="M12 3.6C8.3 8.8 6.2 12 6.2 15a5.8 5.8 0 0 0 11.6 0c0-3-2.1-6.2-5.8-11.4Zm-1.8 14.3a3.5 3.5 0 0 1-1.7-3.1c0-.5.5-.7.8-.3.6 1.3 1.4 2 2.4 2.4.5.2.3 1-.5 1Z" fill="#fff" fill-rule="evenodd"/>`,
  },
  electric: {
    zh: "电",
    bg: "#eab308",
    svg: `<path d="M13.8 3.2 6.8 12.6h4.5l-1.3 8.2 7.2-9.6h-4.6l1.2-8Z" fill="#fff"/>`,
  },
  bug: {
    zh: "虫",
    bg: "#92bc2c",
    svg: `<path d="M9 5.5 7.2 3.8M15 5.5l1.8-1.7" stroke="#fff" stroke-width="1.7" stroke-linecap="round"/><path d="M12 6.2c-3.1 0-5.3 2.5-5.3 6.1 0 4 2.3 7.2 5.3 7.5V11h-3.8c.5-2.1 1.9-3.2 3.8-3.2s3.3 1.1 3.8 3.2H12v8.8c3-.3 5.3-3.5 5.3-7.5 0-3.6-2.2-6.1-5.3-6.1Z" fill="#fff"/>`,
  },
  flying: {
    zh: "飞行",
    bg: "#7da6de",
    svg: `<path d="M19.5 6.2c-4.4 0-8.2 1.8-10.7 4.7 2.2-.5 4.5-.5 6.8-.1-2.5 1.1-4.8 2.6-6.5 4.6 2-.3 4-.2 5.7.2-2.2 1-4.3 2.3-5.9 4.1 5.3-.6 9.5-4.7 10.6-13.5Z" fill="#fff"/>`,
  },
  rock: {
    zh: "岩石",
    bg: "#b8a668",
    svg: `<path d="M9.5 4.5 4.5 10l2.2 7.5 6.6 2 1.5-5.8-5.3-9.2Zm2.1.3 4.8 8.3 3.2-1.8-2.3-5.2-5.7-1.3Zm4.1 9.9-1.2 4.7 4.3-2.5-.5-3.7-2.6 1.5Z" fill="#fff"/>`,
  },
  poison: {
    zh: "毒",
    bg: "#9f5bba",
    svg: `<circle cx="9.2" cy="8.2" r="2.2" fill="#fff"/><circle cx="15" cy="6.6" r="1.6" fill="#fff"/><circle cx="14.5" cy="11.2" r="1.9" fill="#fff"/><path d="M5 16.4c0-1.6 3.1-2.9 7-2.9s7 1.3 7 2.9-3.1 2.8-7 2.8-7-1.2-7-2.8Z" fill="#fff"/>`,
  },
  ground: {
    zh: "地面",
    bg: "#c7893b",
    svg: `<path d="M8.4 6.5h7.2l4 9.5H4.4l4-9.5Zm-4 11.3h15.2v1.8H4.4v-1.8Z" fill="#fff"/>`,
  },
  ice: {
    zh: "冰",
    bg: "#4cc3d9",
    svg: `<path d="M12 3.5 14.2 7 12 10.5 9.8 7 12 3.5Zm0 10 2.2 3.5-2.2 3.5-2.2-3.5 2.2-3.5ZM3.8 12l3.4-2.2L10.6 12l-3.4 2.2L3.8 12Zm9.6 0 3.4-2.2 3.4 2.2-3.4 2.2-3.4-2.2Z" fill="#fff"/>`,
  },
  fighting: {
    zh: "格斗",
    bg: "#f28c28",
    svg: `<path d="M7.2 8.2a1.6 1.6 0 0 1 3.1-.4 1.6 1.6 0 0 1 3.1.2 1.6 1.6 0 0 1 3 .7c.9.2 1.6 1 1.6 2v2.8c0 3.3-2.5 5.8-5.8 5.8-3.4 0-5.8-2.4-5.8-5.7v-3.2c0-1.2.4-2 .8-2.2Z" fill="#fff"/>`,
  },
  psychic: {
    zh: "超能力",
    bg: "#f45d86",
    svg: `<path d="M12 4.5a7.5 7.5 0 1 0 7.5 7.5c0-2.9-2.3-5.2-5.2-5.2a3.8 3.8 0 0 0-3.8 3.8c0 1.4 1.1 2.5 2.5 2.5s2.2-.9 2.2-2" fill="none" stroke="#fff" stroke-width="2.3" stroke-linecap="round"/>`,
  },
  ghost: {
    zh: "幽灵",
    bg: "#6b557b",
    svg: `<path d="M12 4.5c-4.3 0-7.2 3.1-7.2 7.3 0 3.7 2.5 7.2 6.8 7.5 1.8.1 3.2-.6 4-1.6.5.9 1.6 1.4 3.2 1.1-1-.9-1.4-2-1.2-3.4.9-1.1 1.6-2.4 1.6-3.9 0-4-3.1-7-7.2-7Zm-2.5 6.8a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.8Zm5.1 0a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.8Z" fill="#fff" fill-rule="evenodd"/>`,
  },
  dragon: {
    zh: "龙",
    bg: "#4e63d6",
    svg: `<path d="M7 4.5 9.8 8C7.6 9.3 6.2 11.4 6.2 14c0 3.1 2.5 5.6 5.8 5.6s5.8-2.5 5.8-5.6c0-2.6-1.4-4.7-3.6-6L17 4.5l-3.3 2.1L12 4.8l-1.7 1.8L7 4.5Zm2.6 8.3 2 1.5-2 .8v-2.3Zm4.8 0v2.3l-2-.8 2-1.5Z" fill="#fff" fill-rule="evenodd"/>`,
  },
  dark: {
    zh: "恶",
    bg: "#514747",
    svg: `<path d="M12 4.3a7.7 7.7 0 1 0 0 15.4 7.7 7.7 0 0 0 0-15.4Zm1.9 2.3a5.5 5.5 0 0 1 0 10.8 5.8 5.8 0 0 0 0-10.8Z" fill="#fff" fill-rule="evenodd"/>`,
  },
  steel: {
    zh: "钢",
    bg: "#5a96ad",
    svg: `<path d="M12 3.8 19.2 8v8L12 20.2 4.8 16V8L12 3.8Zm0 4.6a3.6 3.6 0 1 0 0 7.2 3.6 3.6 0 0 0 0-7.2Z" fill="#fff" fill-rule="evenodd"/>`,
  },
  fairy: {
    zh: "妖精",
    bg: "#ee87c7",
    svg: `<path d="M12 9.4C9.5 5.2 5 4.8 4.8 8.3c-.1 2.2 1.7 3.5 3.9 4-1.8.8-3 2.1-2.5 3.8.6 1.9 3.4 1.7 5.8-1.7 2.4 3.4 5.2 3.6 5.8 1.7.5-1.7-.7-3-2.5-3.8 2.2-.5 4-1.8 3.9-4-.2-3.5-4.7-3.1-7.2 1.1Z" fill="#fff"/>`,
  },
};

const FALLBACK_TYPE_CHART = {
  normal: { rock: 0.5, ghost: 0, steel: 0.5 },
  fire: { fire: 0.5, water: 0.5, grass: 2, ice: 2, bug: 2, rock: 0.5, dragon: 0.5, steel: 2 },
  water: { fire: 2, water: 0.5, grass: 0.5, ground: 2, rock: 2, dragon: 0.5 },
  electric: { water: 2, electric: 0.5, grass: 0.5, ground: 0, flying: 2, dragon: 0.5 },
  grass: { fire: 0.5, water: 2, grass: 0.5, poison: 0.5, ground: 2, flying: 0.5, bug: 0.5, rock: 2, dragon: 0.5, steel: 0.5 },
  ice: { fire: 0.5, water: 0.5, grass: 2, ice: 0.5, ground: 2, flying: 2, dragon: 2, steel: 0.5 },
  fighting: { normal: 2, ice: 2, poison: 0.5, flying: 0.5, psychic: 0.5, bug: 0.5, rock: 2, ghost: 0, dark: 2, steel: 2, fairy: 0.5 },
  poison: { grass: 2, poison: 0.5, ground: 0.5, rock: 0.5, ghost: 0.5, steel: 0, fairy: 2 },
  ground: { fire: 2, electric: 2, grass: 0.5, poison: 2, flying: 0, bug: 0.5, rock: 2, steel: 2 },
  flying: { electric: 0.5, grass: 2, fighting: 2, bug: 2, rock: 0.5, steel: 0.5 },
  psychic: { fighting: 2, poison: 2, psychic: 0.5, dark: 0, steel: 0.5 },
  bug: { fire: 0.5, grass: 2, fighting: 0.5, poison: 0.5, flying: 0.5, psychic: 2, ghost: 0.5, dark: 2, steel: 0.5, fairy: 0.5 },
  rock: { fire: 2, ice: 2, fighting: 0.5, ground: 0.5, flying: 2, bug: 2, steel: 0.5 },
  ghost: { normal: 0, psychic: 2, ghost: 2, dark: 0.5 },
  dragon: { dragon: 2, steel: 0.5, fairy: 0 },
  dark: { fighting: 0.5, psychic: 2, ghost: 2, dark: 0.5, fairy: 0.5 },
  steel: { fire: 0.5, water: 0.5, electric: 0.5, ice: 2, rock: 2, steel: 0.5, fairy: 2 },
  fairy: { fire: 0.5, fighting: 2, poison: 0.5, dragon: 2, dark: 2, steel: 0.5 },
};

export function formatGameVersionText(version) {
  const clean = String(version ?? "").trim().replace(/^v/i, "") || "—";
  return `游戏版本号v${clean}`;
}

export function applyVersionBadge(el, meta) {
  if (!el) return;
  const ver = meta?.version || meta?.game_version || "—";
  const bld = String(meta?.build || "").trim();
  el.textContent = formatGameVersionText(ver);
  if (bld) {
    el.title = `构建标识：${bld}`;
  } else {
    el.removeAttribute("title");
  }
}

export function resolveOrderedTypeKeys(typeChart = null, typesMeta = null) {
  const present = new Set();
  if (typeChart && typeof typeChart === "object") {
    for (const k of Object.keys(typeChart)) present.add(k);
  }
  if (Array.isArray(typesMeta)) {
    for (const item of typesMeta) {
      if (item?.key) present.add(item.key);
    }
  } else if (typesMeta && typeof typesMeta === "object") {
    for (const k of Object.keys(typesMeta)) present.add(k);
  }
  if (!present.size) return [...UI_TYPE_ORDER];
  const ordered = UI_TYPE_ORDER.filter((k) => present.has(k));
  for (const k of present) {
    if (!ordered.includes(k)) ordered.push(k);
  }
  return ordered;
}

function resolveTypeLabelAndIcon(typeKey, customLabelMap) {
  const preset = TYPE_VISUAL_META[typeKey];
  const zh = customLabelMap.get(typeKey) || preset?.zh || typeKey;
  const bg = preset?.bg || "#64748b";
  const svg =
    preset?.svg ||
    `<circle cx="12" cy="12" r="6" fill="none" stroke="#fff" stroke-width="2.6"/>`;
  return { zh, bg, svg };
}

function renderTypeSquareIconHtml(bg, svg) {
  return `<span class="tc-type-icon" style="background:${esc(bg)}" aria-hidden="true"><svg viewBox="0 0 24 24">${svg}</svg></span>`;
}

export function formatTypeMultiplierCell(rawVal) {
  const val = Number.isFinite(Number(rawVal)) ? Number(rawVal) : 1;
  if (Math.abs(val - 1) < 1e-6) {
    return { val: 1, text: "", cls: "" };
  }
  if (Math.abs(val) < 1e-6) {
    return { val: 0, text: "x0", cls: "tc-eff-zero" };
  }
  if (val > 1) {
    return { val, text: `x${Number(val.toFixed(2))}`, cls: "tc-eff-super" };
  }
  return { val, text: `x${Number(val.toFixed(2))}`, cls: "tc-eff-resist" };
}

export function buildTypeChartPopoverHtml({ typeChart = null, typesMeta = null, version = "" } = {}) {
  const chart = typeChart && typeof typeChart === "object" && Object.keys(typeChart).length
    ? typeChart
    : FALLBACK_TYPE_CHART;
  const customLabels = new Map();
  if (Array.isArray(typesMeta)) {
    for (const t of typesMeta) {
      if (t?.key && (t.label || t.name_zh)) customLabels.set(t.key, t.label || t.name_zh);
    }
  } else if (typesMeta && typeof typesMeta === "object") {
    for (const [k, t] of Object.entries(typesMeta)) {
      if (t?.name_zh || t?.label) customLabels.set(k, t.name_zh || t.label);
    }
  }

  const order = resolveOrderedTypeKeys(chart, typesMeta);
  const colgroup = `<colgroup><col class="tc-col-rowhead">${order.map(() => `<col class="tc-col-type">`).join("")}</colgroup>`;
  const theadCols = order
    .map((tk, cIdx) => {
      const m = resolveTypeLabelAndIcon(tk, customLabels);
      return `<th class="tc-def-th" scope="col" data-tc-col-head="${cIdx}"><div class="tc-def-th-inner">${renderTypeSquareIconHtml(m.bg, m.svg)}<span>${esc(m.zh)}</span></div></th>`;
    })
    .join("");

  const tbodyRows = order
    .map((atkKey, rIdx) => {
      const atkMeta = resolveTypeLabelAndIcon(atkKey, customLabels);
      const rowObj = chart[atkKey] || {};
      const cells = order
        .map((defKey, cIdx) => {
          const rawVal = Object.prototype.hasOwnProperty.call(rowObj, defKey) ? rowObj[defKey] : 1;
          const cell = formatTypeMultiplierCell(rawVal);
          return `<td class="tc-cell${cell.cls ? ` ${cell.cls}` : ""}" data-tc-r="${rIdx}" data-tc-c="${cIdx}" data-tc-val="${cell.val}" data-tc-atk="${esc(atkMeta.zh)}" data-tc-def="${esc(resolveTypeLabelAndIcon(defKey, customLabels).zh)}">${esc(cell.text)}</td>`;
        })
        .join("");
      return `<tr><th class="tc-atk-th" scope="row" data-tc-row-head="${rIdx}"><div class="tc-atk-th-inner"><span>${esc(atkMeta.zh)}</span>${renderTypeSquareIconHtml(atkMeta.bg, atkMeta.svg)}</div></th>${cells}</tr>`;
    })
    .join("");

  const cleanVer = String(version ?? "").trim().replace(/^v/i, "");
  const defaultHint = cleanVer
    ? `悬停单元格可十字对齐行列（当前版本 v${cleanVer}）`
    : "悬停单元格可十字对齐行列";

  return `
    <div class="tc-tabs-head" aria-hidden="true">
      <div class="tc-tab-atk">攻击招式的属性</div>
      <div class="tc-tab-def">守方宝可梦的属性</div>
    </div>
    <div class="tc-scroll-wrap" tabindex="0">
      <table class="tc-table" aria-label="属性克制关系矩阵（纵轴为攻击招式的属性，横轴为守方宝可梦的属性）">
        ${colgroup}
        <thead><tr><th class="tc-corner" scope="col"><span class="sr-only">攻击招式 \\ 守方宝可梦</span></th>${theadCols}</tr></thead>
        <tbody>${tbodyRows}</tbody>
      </table>
    </div>
    <div class="tc-footer">
      <div class="tc-legend">
        <span class="tc-legend-item"><span class="tc-legend-box tc-eff-super">x2</span>= 效果绝佳！</span>
        <span class="tc-legend-sep" aria-hidden="true">/</span>
        <span class="tc-legend-item"><span class="tc-legend-box tc-eff-resist">x0.5</span>= 效果不好</span>
        <span class="tc-legend-sep" aria-hidden="true">/</span>
        <span class="tc-legend-item"><span class="tc-legend-box tc-eff-zero">x0</span>= 没有效果</span>
        <span class="tc-legend-sep" aria-hidden="true">/</span>
        <span class="tc-legend-item"><span class="tc-legend-box" aria-label="空白单元格"></span>= 一般效果</span>
      </div>
      <div class="tc-readout" data-tc-readout="1" data-default-hint="${esc(defaultHint)}">${esc(defaultHint)}</div>
    </div>
  `;
}

export function initTypeChartPopover({
  anchorId = "type-chart-anchor",
  buttonId = "type-chart-btn",
  popoverId = "type-chart-popover",
  typeChart = null,
  typesMeta = null,
  version = "",
} = {}) {
  if (typeof document === "undefined") return { update() {} };
  const anchorEl = document.getElementById(anchorId);
  const btnEl = document.getElementById(buttonId);
  const popoverEl = document.getElementById(popoverId);
  if (!anchorEl || !btnEl || !popoverEl) return { update() {} };

  let currentOpts = { typeChart, typesMeta, version };
  let rendered = false;
  let hideTimer = null;
  let lastHoverOpenTs = 0;
  let activeR = -1;
  let activeC = -1;

  function ensureRendered() {
    if (rendered) return;
    popoverEl.innerHTML = buildTypeChartPopoverHtml(currentOpts);
    rendered = true;
  }

  function clearCrosshair() {
    if (activeR === -1 && activeC === -1) return;
    for (const el of popoverEl.querySelectorAll(".is-cross, .is-cross-focus, .is-cross-head")) {
      el.classList.remove("is-cross", "is-cross-focus", "is-cross-head");
    }
    activeR = -1;
    activeC = -1;
    const readoutEl = popoverEl.querySelector("[data-tc-readout]");
    if (readoutEl) {
      readoutEl.textContent = readoutEl.getAttribute("data-default-hint") || "";
    }
  }

  function applyCrosshairFromCell(td) {
    const r = Number(td.getAttribute("data-tc-r"));
    const c = Number(td.getAttribute("data-tc-c"));
    if (!Number.isInteger(r) || !Number.isInteger(c)) return;
    if (r === activeR && c === activeC) return;
    clearCrosshair();
    activeR = r;
    activeC = c;

    for (const cell of popoverEl.querySelectorAll(`td[data-tc-r="${r}"], td[data-tc-c="${c}"]`)) {
      cell.classList.add("is-cross");
    }
    td.classList.add("is-cross-focus");
    popoverEl.querySelector(`th[data-tc-row-head="${r}"]`)?.classList.add("is-cross-head");
    popoverEl.querySelector(`th[data-tc-col-head="${c}"]`)?.classList.add("is-cross-head");

    const readoutEl = popoverEl.querySelector("[data-tc-readout]");
    if (readoutEl) {
      const atk = td.getAttribute("data-tc-atk") || "";
      const def = td.getAttribute("data-tc-def") || "";
      const val = Number(td.getAttribute("data-tc-val"));
      const desc =
        Math.abs(val) < 1e-6
          ? "x0（没有效果）"
          : val > 1
            ? `x${Number(val.toFixed(2))}（效果绝佳！）`
            : val < 1
              ? `x${Number(val.toFixed(2))}（效果不好）`
              : "一般效果（x1）";
      readoutEl.textContent = `${atk}（攻） → ${def}（守）：${desc}`;
    }
  }

  function clampHorizontalPosition() {
    if (typeof window === "undefined") return;
    popoverEl.style.insetInlineStart = "";
    if (window.innerWidth < 960) return;
    const rect = popoverEl.getBoundingClientRect();
    const margin = 12;
    if (rect.right > window.innerWidth - margin) {
      const shift = Math.round(rect.right - (window.innerWidth - margin));
      const maxLeftShift = Math.round(rect.left - margin);
      const actualShift = Math.min(shift, Math.max(0, maxLeftShift));
      popoverEl.style.insetInlineStart = `${-actualShift}px`;
    } else if (rect.left < margin) {
      popoverEl.style.insetInlineStart = `${Math.round(margin - rect.left)}px`;
    }
  }

  function openPopover(fromHover = false) {
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
    ensureRendered();
    const wasClosed = popoverEl.hidden;
    popoverEl.hidden = false;
    btnEl.setAttribute("aria-expanded", "true");
    if (fromHover && wasClosed) {
      lastHoverOpenTs = Date.now();
    }
    clampHorizontalPosition();
  }

  function closePopoverNow() {
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
    if (popoverEl.hidden) return;
    popoverEl.hidden = true;
    btnEl.setAttribute("aria-expanded", "false");
    clearCrosshair();
  }

  function scheduleClose(delayMs = 130) {
    if (hideTimer) clearTimeout(hideTimer);
    if (delayMs <= 0) {
      closePopoverNow();
      return;
    }
    hideTimer = setTimeout(() => {
      hideTimer = null;
      closePopoverNow();
    }, delayMs);
  }

  anchorEl.addEventListener("pointerenter", (ev) => {
    if (ev.pointerType === "touch") return;
    openPopover(true);
  });

  anchorEl.addEventListener("pointerleave", (ev) => {
    if (ev.pointerType === "touch") return;
    scheduleClose(130);
  });

  btnEl.addEventListener("click", () => {
    if (!popoverEl.hidden) {
      // 避免鼠标刚悬停展开后紧接着点击按钮导致意外闪烁关闭
      if (Date.now() - lastHoverOpenTs < 260) return;
      closePopoverNow();
    } else {
      openPopover(false);
    }
  });

  popoverEl.addEventListener("pointerover", (ev) => {
    const td = ev.target.closest?.("td.tc-cell");
    if (td) applyCrosshairFromCell(td);
    else if (ev.target.closest?.(".tc-table")) clearCrosshair();
  });

  popoverEl.addEventListener("pointerleave", clearCrosshair);

  popoverEl.addEventListener("click", (ev) => {
    const td = ev.target.closest?.("td.tc-cell");
    if (td) applyCrosshairFromCell(td);
  });

  document.addEventListener("pointerdown", (ev) => {
    if (!popoverEl.hidden && !anchorEl.contains(ev.target)) {
      closePopoverNow();
    }
  });

  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && !popoverEl.hidden) {
      closePopoverNow();
      btnEl.focus?.();
    }
  });

  if (typeof window !== "undefined") {
    window.addEventListener(
      "resize",
      () => {
        if (!popoverEl.hidden) clampHorizontalPosition();
      },
      { passive: true }
    );
  }

  return {
    update(nextOpts = {}) {
      currentOpts = { ...currentOpts, ...nextOpts };
      rendered = false;
      activeR = -1;
      activeC = -1;
      if (!popoverEl.hidden) {
        ensureRendered();
        clampHorizontalPosition();
      }
    },
    open: () => openPopover(false),
    close: closePopoverNow,
  };
}
