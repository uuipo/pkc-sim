/**
 * 共享宝可梦检索与「按实战有效招式搜索」过滤引擎。
 * 供 pokedex.html 与自定义组队/BOX 管理（index.html）共同复用。
 */

import { ALL_TYPES, TYPE_LABELS_ZH } from "./modes.js?v=017d4c3c17";
import { clampInt, esc } from "./utils.js?v=017d4c3c17";

export const MAX_MOVE_RULES = 3;
export const MAX_STAT_RULES = 3;

export const REGION_FILTER_OPTIONS = [
  { key: "kanto", label: "关都" },
  { key: "johto", label: "城都" },
  { key: "hoenn", label: "丰缘" },
  { key: "sinnoh", label: "神奥" },
  { key: "unova", label: "合众" },
  { key: "kalos", label: "卡洛斯" },
];

export const REGION_LABELS_ZH = Object.fromEntries(
  REGION_FILTER_OPTIONS.map((r) => [r.key, r.label])
);

export const VALID_REGION_FILTER_KEYS = new Set(REGION_FILTER_OPTIONS.map((r) => r.key));

export const RARITY_FILTER_GROUPS = [
  {
    label: "官方罕见度",
    options: [
      { value: "common", label: "常见" },
      { value: "uncommon", label: "少见" },
      { value: "rare", label: "稀有" },
      { value: "legendary", label: "传说" },
      { value: "mega", label: "至尊（周二超级传说）" },
      { value: "unique", label: "独一无二" },
    ],
  },
  {
    label: "常用编队分类",
    options: [
      { value: "non_legend", label: "非传说常规" },
      { value: "all_legend", label: "全部传说与幻之（含至尊）" },
      { value: "all_mega", label: "全部超级进化" },
    ],
  },
];

export const RARITY_FILTER_LABELS_ZH = Object.fromEntries(
  RARITY_FILTER_GROUPS.flatMap((g) => g.options.map((o) => [o.value, o.label]))
);

export const VALID_RARITY_FILTER_KEYS = new Set(Object.keys(RARITY_FILTER_LABELS_ZH));

export function renderRaritySelectOptionsHtml(selectedValue = "", emptyLabel = "全部罕见度 / 分类") {
  const cur = typeof selectedValue === "string" ? selectedValue : "";
  const groupsHtml = RARITY_FILTER_GROUPS.map(
    (grp) =>
      `<optgroup label="${esc(grp.label)}">${grp.options
        .map(
          (o) =>
            `<option value="${esc(o.value)}"${cur === o.value ? " selected" : ""}>${esc(o.label)}</option>`
        )
        .join("")}</optgroup>`
  ).join("");
  return `<option value="">${esc(emptyLabel)}</option>${groupsHtml}`;
}

export function describeRarityFilter(rarityKey) {
  if (!rarityKey || rarityKey === "all") return "";
  return RARITY_FILTER_LABELS_ZH[rarityKey] || rarityKey;
}

export function matchesRarityFilter(entryOrSp, rarityKey) {
  if (!rarityKey || rarityKey === "all") return true;
  if (!entryOrSp || typeof entryOrSp !== "object") return false;
  const tierKey = String(entryOrSp.tier_key || "");
  const isLegOrMyth =
    tierKey === "legendary" ||
    tierKey === "mega" ||
    Boolean(entryOrSp.legendary || entryOrSp.mythical);
  if (rarityKey === "non_legend") return !isLegOrMyth;
  if (rarityKey === "all_legend") return isLegOrMyth;
  if (rarityKey === "all_mega") return Boolean(entryOrSp.is_mega);
  return tierKey === rarityKey;
}

export function normalizeTypePair(rawType1, rawType2) {
  const t1 = typeof rawType1 === "string" && VALID_TYPE_SET.has(rawType1) ? rawType1 : "";
  if (!t1) return { type: "", type2: "" };
  if (rawType2 === "mono") return { type: t1, type2: "mono" };
  const t2 =
    typeof rawType2 === "string" && VALID_TYPE_SET.has(rawType2) && rawType2 !== t1
      ? rawType2
      : "";
  return { type: t1, type2: t2 };
}

export function matchesTypePairFilter(typesArr, type1, type2 = "") {
  if (!type1 || type1 === "all") return true;
  const arr = Array.isArray(typesArr) ? typesArr : [];
  if (!arr.includes(type1)) return false;
  if (!type2 || type2 === "all") return true;
  if (type2 === "mono") return arr.length === 1;
  return arr.includes(type2);
}

export function describeTypePairFilter(type1, type2 = "") {
  if (!type1 || type1 === "all") return "";
  const lbl1 = TYPE_LABELS_ZH[type1] || type1;
  if (!type2 || type2 === "all") return lbl1;
  if (type2 === "mono") return `纯${lbl1}`;
  return `${lbl1} + ${TYPE_LABELS_ZH[type2] || type2}`;
}

export function renderType2OptionsHtml(type1, selectedType2 = "") {
  const cur = type1 ? (selectedType2 === "mono" || (VALID_TYPE_SET.has(selectedType2) && selectedType2 !== type1) ? selectedType2 : "") : "";
  const rest = ALL_TYPES.filter((t) => t !== type1)
    .map((t) => `<option value="${esc(t)}"${cur === t ? " selected" : ""}>${esc(TYPE_LABELS_ZH[t] || t)}</option>`)
    .join("");
  return `<option value="">不限副属性</option><option value="mono"${cur === "mono" ? " selected" : ""}>纯单属性</option>${rest}`;
}

export const STAT_RULE_DIM_OPTIONS = [
  { value: "bst", label: "种族值总和" },
  { value: "max_atk", label: "最高双攻" },
  { value: "hp", label: "HP" },
  { value: "atk", label: "物攻" },
  { value: "def", label: "物防" },
  { value: "spa", label: "特攻" },
  { value: "spd", label: "特防" },
  { value: "spe", label: "速度" },
];

export const STAT_RULE_DIM_LABELS_ZH = Object.fromEntries(
  STAT_RULE_DIM_OPTIONS.map((o) => [o.value, o.label])
);

const VALID_STAT_DIM_SET = new Set(STAT_RULE_DIM_OPTIONS.map((o) => o.value));

export function createEmptyStatRule() {
  return {
    dim: "bst",
    minVal: "",
    maxVal: "",
  };
}

function normalizeStatBoundInput(raw) {
  if (raw === null || raw === undefined || raw === "") return "";
  const s = String(raw).trim();
  if (!s) return "";
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0) return "";
  return String(Math.min(999, Math.round(n)));
}

export function normalizeStatRule(raw) {
  const def = createEmptyStatRule();
  if (!raw || typeof raw !== "object") return def;
  const dim = typeof raw.dim === "string" && VALID_STAT_DIM_SET.has(raw.dim) ? raw.dim : "bst";
  const minVal = normalizeStatBoundInput(raw.minVal);
  const maxVal = normalizeStatBoundInput(raw.maxVal);
  return { dim, minVal, maxVal };
}

export function normalizeStatRules(rawList, { preserveEmpty = true } = {}) {
  const list = Array.isArray(rawList) ? rawList.slice(0, MAX_STAT_RULES).map(normalizeStatRule) : [];
  if (!preserveEmpty) {
    const active = list.filter(isStatRuleActive);
    return active.length ? active : [createEmptyStatRule()];
  }
  return list.length ? list : [createEmptyStatRule()];
}

export function isStatRuleActive(rule) {
  if (!rule || typeof rule !== "object") return false;
  return Boolean(String(rule.minVal ?? "").trim() !== "" || String(rule.maxVal ?? "").trim() !== "");
}

export function countActiveStatRules(rules) {
  if (!Array.isArray(rules)) return 0;
  let count = 0;
  for (const r of rules) {
    if (isStatRuleActive(r)) count++;
  }
  return count;
}

export function describeStatRule(rule) {
  if (!isStatRuleActive(rule)) return "";
  const dimLabel = STAT_RULE_DIM_LABELS_ZH[rule.dim] || rule.dim;
  const minStr = normalizeStatBoundInput(rule.minVal);
  const maxStr = normalizeStatBoundInput(rule.maxVal);
  if (minStr !== "" && maxStr !== "") return `${dimLabel} ${minStr}–${maxStr}`;
  if (minStr !== "") return `${dimLabel} ≥${minStr}`;
  return `${dimLabel} ≤${maxStr}`;
}

export function serializeStatRulesParam(rules) {
  const active = (Array.isArray(rules) ? rules : []).filter(isStatRuleActive).slice(0, MAX_STAT_RULES);
  if (!active.length) return "";
  const chunks = [];
  for (const r of active) {
    const dim = VALID_STAT_DIM_SET.has(r.dim) ? r.dim : "bst";
    const minStr = normalizeStatBoundInput(r.minVal);
    const maxStr = normalizeStatBoundInput(r.maxVal);
    if (minStr === "" && maxStr === "") continue;
    const fields = [`d:${dim}`];
    if (minStr !== "") fields.push(`min:${minStr}`);
    if (maxStr !== "") fields.push(`max:${maxStr}`);
    chunks.push(fields.join(","));
  }
  return chunks.join(";");
}

export function parseStatRulesParam(rawStr) {
  if (!rawStr || typeof rawStr !== "string") return [createEmptyStatRule()];
  const rules = [];
  for (const chunk of rawStr.split(";")) {
    if (rules.length >= MAX_STAT_RULES) break;
    const raw = createEmptyStatRule();
    for (const pair of chunk.split(",")) {
      const colonIdx = pair.indexOf(":");
      if (colonIdx <= 0) continue;
      const k = pair.slice(0, colonIdx);
      const v = pair.slice(colonIdx + 1);
      if (k === "d") raw.dim = v;
      else if (k === "min") raw.minVal = v;
      else if (k === "max") raw.maxVal = v;
    }
    const norm = normalizeStatRule(raw);
    if (isStatRuleActive(norm)) rules.push(norm);
  }
  return rules.length ? rules : [createEmptyStatRule()];
}

export function getStatRuleValue(entryOrSp, dim) {
  if (!entryOrSp || typeof entryOrSp !== "object") return 0;
  const st = entryOrSp.stats && typeof entryOrSp.stats === "object" ? entryOrSp.stats : {};
  if (dim === "bst") {
    const direct = Number(entryOrSp.bst);
    if (Number.isFinite(direct) && direct > 0) return direct;
    return (
      (Number(st.hp) || 0) +
      (Number(st.atk) || 0) +
      (Number(st.def) || 0) +
      (Number(st.spa) || 0) +
      (Number(st.spd) || 0) +
      (Number(st.spe) || 0)
    );
  }
  if (dim === "max_atk") {
    return Math.max(Number(st.atk) || 0, Number(st.spa) || 0);
  }
  return Number(st[dim]) || 0;
}

export function evaluateEntryAgainstStatRules(entryOrSp, rules) {
  const activeRules = (Array.isArray(rules) ? rules : []).filter(isStatRuleActive);
  if (!activeRules.length) return true;
  for (const rule of activeRules) {
    const val = getStatRuleValue(entryOrSp, rule.dim);
    const minStr = String(rule.minVal ?? "").trim();
    const maxStr = String(rule.maxVal ?? "").trim();
    if (minStr !== "") {
      const minNum = Number(minStr);
      if (Number.isFinite(minNum) && val < minNum) return false;
    }
    if (maxStr !== "") {
      const maxNum = Number(maxStr);
      if (Number.isFinite(maxNum) && val > maxNum) return false;
    }
  }
  return true;
}

export function renderStatFilterHeaderInnerHtml(rawRules, options = {}) {
  const rules = normalizeStatRules(rawRules, { preserveEmpty: true });
  const scope = String(options.scope || "default");
  const activeCount = countActiveStatRules(rules);
  const canAdd = rules.length < MAX_STAT_RULES;
  return `
    <span class="mf-title">按种族值筛选${activeCount > 0 ? ` <span class="badge">${activeCount}</span>` : ""}</span>
    <div class="mf-header-ops">
      ${canAdd ? `<button type="button" class="btn btn-xs btn-outline" data-sf-add="1" data-sf-scope="${esc(scope)}">+ 再加一条</button>` : ""}
      ${activeCount > 0 || rules.length > 1 ? `<button type="button" class="btn btn-xs btn-outline" data-sf-clear="1" data-sf-scope="${esc(scope)}">清空种族值条件</button>` : ""}
    </div>
  `;
}

export function syncStatFilterHeaderDom(containerEl, rawRules, options = {}) {
  const hdr = containerEl?.querySelector?.("[data-sf-hdr]") || containerEl?.querySelector?.(".sf-header");
  if (!hdr) return;
  hdr.innerHTML = renderStatFilterHeaderInnerHtml(rawRules, options);
}

export function renderStatFilterControlsHtml(rawRules, options = {}) {
  const rules = normalizeStatRules(rawRules, { preserveEmpty: true });
  const scope = String(options.scope || "default");

  const rowsHtml = rules
    .map((rule, idx) => {
      const delBtn =
        rules.length > 1
          ? `<button type="button" class="btn btn-xs btn-outline mf-del-btn" data-sf-del="${idx}" data-sf-scope="${esc(scope)}" title="删除此条种族值条件" aria-label="删除种族值条件 ${idx + 1}">×</button>`
          : "";
      return `
        <div class="mf-rule-row sf-rule-row" data-sf-row="${idx}">
          ${rules.length > 1 ? `<span class="mf-rule-idx" aria-hidden="true">${idx === 0 ? "种族" : "且"}</span>` : ""}
          <select data-sf-field="dim" data-sf-idx="${idx}" data-sf-scope="${esc(scope)}" aria-label="种族值条件 ${idx + 1} 维度">
            ${STAT_RULE_DIM_OPTIONS.map((o) => `<option value="${esc(o.value)}"${rule.dim === o.value ? " selected" : ""}>${esc(o.label)}</option>`).join("")}
          </select>
          <div class="mf-power-pair sf-bound-pair" role="group" aria-label="种族值条件 ${idx + 1} 数值区间">
            <input
              type="text"
              size="4"
              inputmode="numeric"
              pattern="[0-9]*"
              maxlength="3"
              autocomplete="off"
              placeholder="最小值"
              value="${esc(rule.minVal)}"
              data-sf-field="minVal"
              data-sf-idx="${idx}"
              data-sf-scope="${esc(scope)}"
              aria-label="种族值条件 ${idx + 1} 最小值"
            >
            <span class="mf-power-sep" aria-hidden="true">–</span>
            <input
              type="text"
              size="4"
              inputmode="numeric"
              pattern="[0-9]*"
              maxlength="3"
              autocomplete="off"
              placeholder="最大值"
              value="${esc(rule.maxVal)}"
              data-sf-field="maxVal"
              data-sf-idx="${idx}"
              data-sf-scope="${esc(scope)}"
              aria-label="种族值条件 ${idx + 1} 最大值"
            >
          </div>
          ${delBtn}
        </div>
      `;
    })
    .join("");

  return `
    <div class="mf-header sf-header" data-sf-hdr="${esc(scope)}">
      ${renderStatFilterHeaderInnerHtml(rules, options)}
    </div>
    <div class="mf-rules-list sf-rules-list">${rowsHtml}</div>
    <p class="mf-hint">按基础种族值筛选（最高双攻取物攻与特攻中的较大值），多行之间取「且」。</p>
  `;
}

export const MOVE_CAT_LABELS_ZH = {
  phys: "物理",
  spec: "特殊",
  status: "变化",
};

export const MOVE_STATUS_OPTIONS = [
  { value: "", label: "不限异常" },
  { value: "any", label: "任意异常" },
  { value: "poison", label: "中毒" },
  { value: "paralysis", label: "麻痹" },
  { value: "burn", label: "灼伤" },
  { value: "freeze", label: "冰冻" },
  { value: "sleep", label: "睡眠" },
  { value: "confusion", label: "混乱" },
];

export const MOVE_STATUS_SHORT_ZH = {
  poison: "中毒",
  paralysis: "麻痹",
  burn: "灼伤",
  freeze: "冰冻",
  sleep: "睡眠",
  confusion: "混乱",
  tri: "麻/灼/冰",
};

const VALID_TYPE_SET = new Set(ALL_TYPES);
const VALID_CAT_SET = new Set(["phys", "spec", "status"]);
const VALID_STATUS_SET = new Set(["any", "poison", "paralysis", "burn", "freeze", "sleep", "confusion"]);

export function createEmptyMoveRule() {
  return {
    moveQuery: "",
    type: "",
    cat: "",
    minPower: "",
    maxPower: "",
    status: "",
  };
}

function normalizePowerInput(raw) {
  if (raw === null || raw === undefined || raw === "") return "";
  const s = String(raw).trim();
  if (!s) return "";
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0) return "";
  return String(Math.min(999, Math.round(n)));
}

export function normalizeMoveRule(raw) {
  const def = createEmptyMoveRule();
  if (!raw || typeof raw !== "object") return def;
  const moveQuery = typeof raw.moveQuery === "string" ? raw.moveQuery.trim() : "";
  const type = typeof raw.type === "string" && VALID_TYPE_SET.has(raw.type) ? raw.type : "";
  const cat = typeof raw.cat === "string" && VALID_CAT_SET.has(raw.cat) ? raw.cat : "";
  const status = typeof raw.status === "string" && VALID_STATUS_SET.has(raw.status) ? raw.status : "";
  const minPower = normalizePowerInput(raw.minPower);
  const maxPower = normalizePowerInput(raw.maxPower);
  return { moveQuery, type, cat, minPower, maxPower, status };
}

export function normalizeMoveRules(rawList, { preserveEmpty = true } = {}) {
  const list = Array.isArray(rawList) ? rawList.slice(0, MAX_MOVE_RULES).map(normalizeMoveRule) : [];
  if (!preserveEmpty) {
    const active = list.filter(isMoveRuleActive);
    return active.length ? active : [createEmptyMoveRule()];
  }
  return list.length ? list : [createEmptyMoveRule()];
}

export function isMoveRuleActive(rule) {
  if (!rule || typeof rule !== "object") return false;
  return Boolean(
    (typeof rule.moveQuery === "string" && rule.moveQuery.trim()) ||
      rule.type ||
      rule.cat ||
      String(rule.minPower ?? "").trim() !== "" ||
      String(rule.maxPower ?? "").trim() !== "" ||
      rule.status
  );
}

export function countActiveMoveRules(rules) {
  if (!Array.isArray(rules)) return 0;
  let count = 0;
  for (const r of rules) {
    if (isMoveRuleActive(r)) count++;
  }
  return count;
}

export function describeMoveRule(rule) {
  if (!isMoveRuleActive(rule)) return "";
  const parts = [];
  if (rule.moveQuery?.trim()) parts.push(rule.moveQuery.trim());
  if (rule.type) parts.push(`${TYPE_LABELS_ZH[rule.type] || rule.type}系`);
  if (rule.cat) parts.push(MOVE_CAT_LABELS_ZH[rule.cat] || rule.cat);
  if (rule.minPower !== "" && rule.maxPower !== "") parts.push(`威力${rule.minPower}–${rule.maxPower}`);
  else if (rule.minPower !== "") parts.push(`威力≥${rule.minPower}`);
  else if (rule.maxPower !== "") parts.push(`威力≤${rule.maxPower}`);
  if (rule.status) {
    parts.push(
      rule.status === "any" ? "任意异常" : MOVE_STATUS_SHORT_ZH[rule.status] || rule.status
    );
  }
  return parts.join(" · ");
}

export function serializeMoveRulesParam(rules) {
  const active = (Array.isArray(rules) ? rules : []).filter(isMoveRuleActive).slice(0, MAX_MOVE_RULES);
  if (!active.length) return "";
  const chunks = [];
  for (const r of active) {
    const fields = [];
    if (r.moveQuery?.trim()) fields.push(`q:${encodeURIComponent(r.moveQuery.trim())}`);
    if (r.type) fields.push(`t:${r.type}`);
    if (r.cat) fields.push(`c:${r.cat}`);
    if (r.minPower !== "") fields.push(`min:${r.minPower}`);
    if (r.maxPower !== "") fields.push(`max:${r.maxPower}`);
    if (r.status) fields.push(`s:${r.status}`);
    if (fields.length) chunks.push(fields.join(","));
  }
  return chunks.join(";");
}

export function parseMoveRulesParam(rawStr) {
  if (!rawStr || typeof rawStr !== "string") return [createEmptyMoveRule()];
  const rules = [];
  for (const chunk of rawStr.split(";")) {
    if (rules.length >= MAX_MOVE_RULES) break;
    const raw = createEmptyMoveRule();
    for (const pair of chunk.split(",")) {
      const colonIdx = pair.indexOf(":");
      if (colonIdx <= 0) continue;
      const k = pair.slice(0, colonIdx);
      const v = pair.slice(colonIdx + 1);
      if (k === "q") {
        try {
          raw.moveQuery = decodeURIComponent(v);
        } catch {
          raw.moveQuery = v;
        }
      } else if (k === "t") raw.type = v;
      else if (k === "c") raw.cat = v;
      else if (k === "min") raw.minPower = v;
      else if (k === "max") raw.maxPower = v;
      else if (k === "s") raw.status = v;
    }
    const norm = normalizeMoveRule(raw);
    if (isMoveRuleActive(norm)) rules.push(norm);
  }
  return rules.length ? rules : [createEmptyMoveRule()];
}

export function buildDexFormAliases(dexCode) {
  const m = /^#0*(\d+)(-.+)$/.exec(String(dexCode || "").trim());
  if (!m) return "";
  const numPart = m[1];
  const suffix = m[2];
  const paddedBare = String(dexCode).trim().slice(1);
  const aliases = [`#${numPart}${suffix}`, `${numPart}${suffix}`, paddedBare];
  const subM = /^-0*(\d+)$/.exec(suffix);
  if (subM && subM[1] !== suffix.slice(1)) {
    aliases.push(`#${numPart}-${subM[1]}`, `${numPart}-${subM[1]}`);
  }
  return aliases.join(" ");
}

export function tokenizeSearchQuery(rawQuery) {
  return String(rawQuery || "")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
}

export function matchesSearchTokens(meta, tokens) {
  if (!tokens || !tokens.length) return true;
  const dexCodeLow = String(meta?.dexCode || "").toLowerCase();
  const num = Number(meta?.num || 0);
  const id = Number(meta?.id || 0);
  const haystack = String(meta?.haystack || "").toLowerCase();
  const haystackCompact = meta?.haystackCompact ?? haystack.replace(/\s+/g, "");
  for (const tk of tokens) {
    const dexNumMatch = /^#(0*)(\d+)$/.exec(tk);
    if (dexNumMatch) {
      const leadingZero = dexNumMatch[1].length > 0;
      const wantNum = Number(dexNumMatch[2]);
      if (num === wantNum || id === wantNum) continue;
      if (leadingZero && dexCodeLow.startsWith(tk)) continue;
      return false;
    }
    if (haystack.includes(tk)) continue;
    const tkCompact = tk.replace(/\s+/g, "");
    if (tkCompact && haystackCompact.includes(tkCompact)) continue;
    return false;
  }
  return true;
}

const moveIndexCache = new WeakMap();

function normalizeSingleMove(rawKey, mv) {
  if (!mv || typeof mv !== "object" || mv.blacklisted) return null;
  const powerRaw = Number(mv.power || 0);
  const power = Number.isFinite(powerRaw) && powerRaw > 0 ? (Math.abs(powerRaw - Math.round(powerRaw)) < 1e-6 ? Math.round(powerRaw) : Math.round(powerRaw * 10) / 10) : 0;
  let status = "";
  let statusChance = 0;
  if (typeof mv.status === "string" && mv.status) {
    status = mv.status;
    statusChance = Math.round(Number(mv.status_chance || 0));
  } else if (mv.status_effect && typeof mv.status_effect === "object" && mv.status_effect.status) {
    status = String(mv.status_effect.status);
    statusChance = Math.round(Number(mv.status_effect.chance || 0));
  }
  if (power <= 0 && !status) return null;
  const accRaw = Number(mv.acc || 0);
  const acc = Number.isFinite(accRaw) && accRaw > 0 ? (Math.abs(accRaw - Math.round(accRaw)) < 1e-6 ? Math.round(accRaw) : Math.round(accRaw * 10) / 10) : 0;
  const key = String(mv.key || rawKey);
  return {
    key,
    name_zh: String(mv.name_zh || key),
    type: String(mv.type || "normal"),
    cat: String(mv.cat || (power <= 0 ? "status" : "phys")),
    power,
    acc,
    status,
    status_chance: statusChance,
    multi_hit: mv.multi_hit || null,
  };
}

export function getActiveMoveIndex(dataSource) {
  if (!dataSource || typeof dataSource !== "object") {
    return {
      movesByKey: new Map(),
      sortedMoves: [],
      exactLookup: new Map(),
      getLearnset: () => [],
    };
  }
  const cached = moveIndexCache.get(dataSource);
  if (cached) return cached;

  const movesByKey = new Map();
  const exactLookup = new Map();
  const addExact = (token, moveKey) => {
    const low = String(token || "").trim().toLowerCase();
    if (!low) return;
    let set = exactLookup.get(low);
    if (!set) {
      set = new Set();
      exactLookup.set(low, set);
    }
    set.add(moveKey);
  };

  const rawMoves = dataSource.moves && typeof dataSource.moves === "object" ? dataSource.moves : {};
  for (const [k, mv] of Object.entries(rawMoves)) {
    const norm = normalizeSingleMove(k, mv);
    if (!norm) continue;
    movesByKey.set(norm.key, norm);
    addExact(norm.key, norm.key);
    addExact(norm.key.replace(/-/g, " "), norm.key);
    addExact(norm.name_zh, norm.key);
  }

  const sortedMoves = [...movesByKey.values()].sort(
    (a, b) => a.name_zh.localeCompare(b.name_zh, "zh-Hans-CN") || a.key.localeCompare(b.key)
  );

  const learnsetBySpecies = new WeakMap();
  const getLearnset = (spOrEntry) => {
    if (!spOrEntry || typeof spOrEntry !== "object") return [];
    const hit = learnsetBySpecies.get(spOrEntry);
    if (hit) return hit;
    const rawLearn = spOrEntry.learnset || spOrEntry.learnAll || spOrEntry.learn_all || [];
    const bestByKey = new Map();
    for (let i = 0; i < rawLearn.length; i++) {
      const row = rawLearn[i];
      if (!Array.isArray(row) || row.length < 2) continue;
      const moveKey = String(row[1] || "");
      const move = movesByKey.get(moveKey);
      if (!move) continue;
      const lv = Math.max(1, Math.trunc(Number(row[0]) || 1));
      const prev = bestByKey.get(moveKey);
      if (!prev || lv < prev.level) {
        bestByKey.set(moveKey, { level: lv, order: prev ? prev.order : i, key: moveKey, move });
      }
    }
    const list = [...bestByKey.values()]
      .sort((a, b) => a.level - b.level || a.order - b.order)
      .map(({ level, key, move }) => ({ level, key, move }));
    learnsetBySpecies.set(spOrEntry, list);
    return list;
  };

  const index = { movesByKey, sortedMoves, exactLookup, getLearnset };
  moveIndexCache.set(dataSource, index);
  return index;
}

function doesMoveMatchConstraints(mv, rule) {
  if (!mv) return false;
  if (rule.type && mv.type !== rule.type) return false;
  if (rule.cat && mv.cat !== rule.cat) return false;

  const minStr = String(rule.minPower ?? "").trim();
  const maxStr = String(rule.maxPower ?? "").trim();
  const hasMin = minStr !== "";
  const hasMax = maxStr !== "";
  if (hasMin || hasMax) {
    const minP = hasMin ? Number(minStr) : null;
    const maxP = hasMax ? Number(maxStr) : null;
    const minValid = minP !== null && Number.isFinite(minP);
    const maxValid = maxP !== null && Number.isFinite(maxP);
    if (minValid || maxValid) {
      const allowZero = rule.cat === "status" || (minValid && minP === 0);
      if (!allowZero && mv.power <= 0) return false;
      if (minValid && mv.power < minP) return false;
      if (maxValid && mv.power > maxP) return false;
    }
  }

  if (rule.status) {
    if (rule.status === "any") {
      if (!mv.status) return false;
    } else if (rule.status === "paralysis" || rule.status === "burn" || rule.status === "freeze") {
      if (mv.status !== rule.status && mv.status !== "tri") return false;
    } else if (mv.status !== rule.status) {
      return false;
    }
  }

  return true;
}

function doesMoveMatchRule(item, rule, moveIndex, levelCap) {
  if (!item || item.level > levelCap) return false;
  const mv = item.move;
  if (!mv) return false;

  const qLow = (rule.moveQuery || "").trim().toLowerCase();
  if (qLow) {
    const exactSet = moveIndex?.exactLookup?.get(qLow);
    if (exactSet && exactSet.size > 0) {
      if (!exactSet.has(mv.key)) return false;
    } else {
      const keySpaced = mv.key.replace(/-/g, " ");
      const nameLow = mv.name_zh.toLowerCase();
      if (!nameLow.includes(qLow) && !mv.key.includes(qLow) && !keySpaced.includes(qLow)) {
        return false;
      }
    }
  }

  return doesMoveMatchConstraints(mv, rule);
}

export function getSuggestedMovesForRule(moveIndex, rule = null, queryOverride = null, limit = 100) {
  const all = Array.isArray(moveIndex?.sortedMoves) ? moveIndex.sortedMoves : [];
  if (!all.length) return { items: [], total: 0 };
  const safeRule = rule && typeof rule === "object" ? rule : createEmptyMoveRule();
  const maxItems = Math.max(1, Math.trunc(Number(limit) || 100));
  const q = String(queryOverride ?? safeRule.moveQuery ?? "").trim().toLowerCase();

  const pool = [];
  for (let i = 0; i < all.length; i++) {
    const mv = all[i];
    if (doesMoveMatchConstraints(mv, safeRule)) pool.push(mv);
  }

  if (!q) {
    pool.sort(
      (a, b) =>
        (b.power > 0 ? b.power : 95) - (a.power > 0 ? a.power : 95) ||
        a.name_zh.localeCompare(b.name_zh, "zh-Hans-CN") ||
        a.key.localeCompare(b.key)
    );
    return { items: pool.slice(0, maxItems), total: pool.length };
  }

  const scored = [];
  for (let i = 0; i < pool.length; i++) {
    const mv = pool[i];
    const nameLow = mv.name_zh.toLowerCase();
    const keyLow = mv.key.toLowerCase();
    const keySpaced = keyLow.replace(/-/g, " ");
    const typeZh = (TYPE_LABELS_ZH[mv.type] || "").toLowerCase();
    const stZh = (MOVE_STATUS_SHORT_ZH[mv.status] || "").toLowerCase();

    let tier = -1;
    if (nameLow === q || keyLow === q || keySpaced === q) tier = 0;
    else if (nameLow.startsWith(q)) tier = 1;
    else if (nameLow.includes(q)) tier = 2;
    else if (
      keyLow.includes(q) ||
      keySpaced.includes(q) ||
      (typeZh && typeZh.includes(q)) ||
      (stZh && stZh.includes(q))
    ) {
      tier = 3;
    }
    if (tier >= 0) scored.push({ mv, tier });
  }

  scored.sort(
    (a, b) =>
      a.tier - b.tier ||
      (b.mv.power > 0 ? b.mv.power : 95) - (a.mv.power > 0 ? a.mv.power : 95) ||
      a.mv.name_zh.localeCompare(b.mv.name_zh, "zh-Hans-CN") ||
      a.mv.key.localeCompare(b.mv.key)
  );
  return { items: scored.slice(0, maxItems).map((x) => x.mv), total: scored.length };
}

export function evaluateLearnsetAgainstMoveRules(learnset, rules, moveIndex, options = {}) {
  const activeRules = (Array.isArray(rules) ? rules : []).filter(isMoveRuleActive);
  if (!activeRules.length) {
    return { matched: true, matchedItems: [], requiredLevel: 0, needsLevelUpTo: 0 };
  }
  const currentLevel = clampInt(options.currentLevel ?? 100, 1, 100, 100);
  const currentLevelOnly = Boolean(options.currentLevelOnly);
  const levelCap = currentLevelOnly ? currentLevel : 100;

  const safeLearn = Array.isArray(learnset) ? learnset : [];
  const unionMap = new Map();
  let requiredLevel = 0;

  for (const rule of activeRules) {
    let ruleMinLv = Infinity;
    let ruleHit = false;
    for (let i = 0; i < safeLearn.length; i++) {
      const item = safeLearn[i];
      if (!doesMoveMatchRule(item, rule, moveIndex, levelCap)) continue;
      ruleHit = true;
      if (item.level < ruleMinLv) ruleMinLv = item.level;
      if (!unionMap.has(item.key)) unionMap.set(item.key, item);
    }
    if (!ruleHit) {
      return { matched: false, matchedItems: [], requiredLevel: 0, needsLevelUpTo: 0 };
    }
    if (ruleMinLv > requiredLevel) requiredLevel = ruleMinLv;
  }

  const matchedItems = [...unionMap.values()].sort(
    (a, b) => a.level - b.level || b.move.power - a.move.power || a.key.localeCompare(b.key)
  );
  const needsLevelUpTo = !currentLevelOnly && requiredLevel > currentLevel ? requiredLevel : 0;
  return { matched: true, matchedItems, requiredLevel, needsLevelUpTo };
}

export function formatMoveChipHtml(item, { currentLevel = 100, compact = false } = {}) {
  const mv = item?.move;
  if (!mv) return "";
  const lv = Number(item.level || 1);
  const isFuture = lv > currentLevel;
  const metaParts = [];
  if (mv.power > 0) {
    metaParts.push(compact ? `${mv.power}` : `威${mv.power}`);
  } else {
    metaParts.push("变化");
  }
  if (mv.status) {
    const stZh = MOVE_STATUS_SHORT_ZH[mv.status] || mv.status;
    metaParts.push(mv.status_chance > 0 ? `${stZh}${mv.status_chance}%` : stZh);
  }
  const lvTag = isFuture ? `<span class="mv-chip-lv is-future">Lv.${lv}可学</span>` : `<span class="mv-chip-lv">Lv.${lv}</span>`;
  return `<span class="matched-move-chip type-${esc(mv.type)}${isFuture ? " is-future" : ""}" title="${esc(`Lv.${lv} ${mv.name_zh} · ${TYPE_LABELS_ZH[mv.type] || mv.type} · ${MOVE_CAT_LABELS_ZH[mv.cat] || mv.cat}${mv.power > 0 ? ` · 威力 ${mv.power}` : ""}${mv.acc > 0 ? ` · 命中 ${mv.acc}%` : ""}${mv.status ? ` · ${MOVE_STATUS_SHORT_ZH[mv.status] || mv.status} ${mv.status_chance}%` : ""}`)}">${lvTag}<span class="mv-chip-name">${esc(mv.name_zh)}</span><span class="mv-chip-meta">${esc(metaParts.join(" · "))}</span></span>`;
}

export function ensureActiveMovesDatalist() {
  return null;
}

const installedAcRoots = new WeakSet();
const installedDocOutsideClick = new WeakSet();

function closeSingleMovePopover(wrap) {
  if (!wrap) return;
  const pop = wrap.querySelector(".mf-ac-popover");
  const inp = wrap.querySelector(".mf-move-input");
  if (pop) {
    pop.hidden = true;
    for (const opt of pop.querySelectorAll(".mf-ac-item.is-active")) {
      opt.classList.remove("is-active");
      opt.setAttribute("aria-selected", "false");
    }
  }
  if (inp) {
    inp.setAttribute("aria-expanded", "false");
    inp.removeAttribute("aria-activedescendant");
  }
}

export function closeOpenMoveAutocompletes(scopeRoot) {
  const root = scopeRoot || (typeof document !== "undefined" ? document : null);
  if (!root?.querySelectorAll) return;
  for (const pop of root.querySelectorAll(".mf-ac-popover:not([hidden])")) {
    closeSingleMovePopover(pop.closest(".mf-move-wrap"));
  }
}

function renderMoveAcPopoverContent(pop, scope, idx, moveIndex, rule, queryText) {
  const { items, total } = getSuggestedMovesForRule(moveIndex, rule, queryText, 100);
  if (!items.length) {
    pop.innerHTML = `<div class="mf-ac-empty">当前属性/威力/异常条件下无匹配招式</div>`;
    return;
  }
  const hdrText =
    total > items.length
      ? `可选招式 ${total} 个（显示前 ${items.length} 个，输入文字继续筛选）`
      : `可选招式 ${total} 个`;
  const listHtml = items
    .map((mv, i) => {
      const catZh = MOVE_CAT_LABELS_ZH[mv.cat] || mv.cat;
      const pwrTxt = mv.power > 0 ? `威${mv.power}` : "变化";
      const accTxt = mv.acc > 0 ? `命${mv.acc}%` : "";
      const stTxt = mv.status
        ? `${MOVE_STATUS_SHORT_ZH[mv.status] || mv.status}${mv.status_chance > 0 ? `${mv.status_chance}%` : ""}`
        : "";
      const metaTxt = [catZh, pwrTxt, accTxt, stTxt].filter(Boolean).join(" · ");
      const typeZh = TYPE_LABELS_ZH[mv.type] || mv.type;
      return `<div class="mf-ac-item" role="option" id="mf-ac-opt-${esc(scope)}-${idx}-${i}" aria-selected="false" data-mf-pick-move="${esc(mv.name_zh)}"><span class="type-badge type-${esc(mv.type)} mf-ac-type">${esc(typeZh)}</span><span class="mf-ac-name">${esc(mv.name_zh)}</span><span class="mf-ac-meta">${esc(metaTxt)}</span></div>`;
    })
    .join("");
  pop.innerHTML = `<div class="mf-ac-hdr">${esc(hdrText)}</div>${listHtml}`;
}

export function installMoveFilterAutocomplete(
  rootEl,
  { getMoveIndex, getRulesForScope, onPickMove } = {}
) {
  if (!rootEl || installedAcRoots.has(rootEl)) return;
  installedAcRoots.add(rootEl);

  const doc = rootEl.ownerDocument || (typeof document !== "undefined" ? document : null);
  if (doc && !installedDocOutsideClick.has(doc)) {
    installedDocOutsideClick.add(doc);
    doc.addEventListener("pointerdown", (ev) => {
      if (ev.target?.closest?.(".mf-move-wrap")) return;
      closeOpenMoveAutocompletes(doc);
    });
  }

  const openForInput = (input) => {
    const wrap = input?.closest?.(".mf-move-wrap");
    const pop = wrap?.querySelector?.(".mf-ac-popover");
    if (!wrap || !pop) return;
    const scope = input.getAttribute("data-mf-scope") || "default";
    const idx = Number(input.getAttribute("data-mf-idx"));
    const moveIndex = typeof getMoveIndex === "function" ? getMoveIndex() : null;
    if (!moveIndex?.sortedMoves?.length) return;
    const rules = typeof getRulesForScope === "function" ? getRulesForScope(scope) : [];
    const baseRule = Array.isArray(rules) && rules[idx] ? rules[idx] : createEmptyMoveRule();
    const clearBtn = wrap.querySelector(".mf-move-clear-btn");
    if (clearBtn) clearBtn.hidden = !input.value.trim();

    if (doc) {
      for (const otherPop of doc.querySelectorAll(".mf-ac-popover:not([hidden])")) {
        if (otherPop !== pop) closeSingleMovePopover(otherPop.closest(".mf-move-wrap"));
      }
    }
    renderMoveAcPopoverContent(pop, scope, idx, moveIndex, { ...baseRule, moveQuery: input.value }, input.value);
    pop.hidden = false;
    input.setAttribute("aria-expanded", "true");
    input.removeAttribute("aria-activedescendant");
  };

  const applyPick = (wrap, moveName) => {
    const input = wrap?.querySelector?.(".mf-move-input");
    if (!input) return;
    const scope = input.getAttribute("data-mf-scope") || "default";
    const idx = Number(input.getAttribute("data-mf-idx"));
    input.value = moveName;
    const clearBtn = wrap.querySelector(".mf-move-clear-btn");
    if (clearBtn) clearBtn.hidden = !moveName.trim();
    closeSingleMovePopover(wrap);
    if (typeof onPickMove === "function") {
      onPickMove(idx, moveName, scope, input);
    }
  };

  rootEl.addEventListener("focusin", (ev) => {
    const inp = ev.target?.closest?.(".mf-move-input");
    if (inp) openForInput(inp);
  });

  rootEl.addEventListener("mousedown", (ev) => {
    if (ev.target?.closest?.(".mf-ac-popover") && (ev.button === undefined || ev.button === 0)) {
      ev.preventDefault();
    }
  });

  rootEl.addEventListener("click", (ev) => {
    const pickOpt = ev.target?.closest?.("[data-mf-pick-move]");
    if (pickOpt) {
      applyPick(pickOpt.closest(".mf-move-wrap"), pickOpt.getAttribute("data-mf-pick-move") || "");
      return;
    }

    const clearBtn = ev.target?.closest?.("[data-mf-clear-q]");
    if (clearBtn) {
      const wrap = clearBtn.closest(".mf-move-wrap");
      const input = wrap?.querySelector?.(".mf-move-input");
      if (!wrap || !input) return;
      applyPick(wrap, "");
      input.focus({ preventScroll: true });
      const pop = wrap.querySelector(".mf-ac-popover");
      if (pop?.hidden) openForInput(input);
      return;
    }

    const inp = ev.target?.closest?.(".mf-move-input");
    if (inp) {
      const pop = inp.closest(".mf-move-wrap")?.querySelector?.(".mf-ac-popover");
      if (!pop || pop.hidden) openForInput(inp);
    }
  });

  rootEl.addEventListener("input", (ev) => {
    const inp = ev.target?.closest?.(".mf-move-input");
    if (!inp) return;
    const clearBtn = inp.closest(".mf-move-wrap")?.querySelector(".mf-move-clear-btn");
    if (clearBtn) clearBtn.hidden = !inp.value.trim();
    if (ev.isComposing) return;
    openForInput(inp);
  });

  rootEl.addEventListener("compositionend", (ev) => {
    const inp = ev.target?.closest?.(".mf-move-input");
    if (inp) openForInput(inp);
  });

  rootEl.addEventListener("keydown", (ev) => {
    const inp = ev.target?.closest?.(".mf-move-input");
    if (!inp) return;
    const wrap = inp.closest(".mf-move-wrap");
    const pop = wrap?.querySelector?.(".mf-ac-popover");
    if (!wrap || !pop) return;

    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      ev.preventDefault();
      if (pop.hidden) openForInput(inp);
      const opts = [...pop.querySelectorAll(".mf-ac-item")];
      if (!opts.length) return;
      const curIdx = opts.findIndex((o) => o.classList.contains("is-active"));
      const delta = ev.key === "ArrowDown" ? 1 : -1;
      const nextIdx =
        curIdx < 0
          ? delta > 0
            ? 0
            : opts.length - 1
          : (curIdx + delta + opts.length) % opts.length;
      opts.forEach((o, i) => {
        const active = i === nextIdx;
        o.classList.toggle("is-active", active);
        o.setAttribute("aria-selected", active ? "true" : "false");
      });
      const nextOpt = opts[nextIdx];
      inp.setAttribute("aria-activedescendant", nextOpt.id);
      nextOpt.scrollIntoView?.({ block: "nearest" });
      return;
    }

    if (ev.key === "Enter" && !ev.isComposing) {
      if (!pop.hidden) {
        const activeOpt = pop.querySelector(".mf-ac-item.is-active");
        if (activeOpt) {
          ev.preventDefault();
          ev.stopPropagation();
          applyPick(wrap, activeOpt.getAttribute("data-mf-pick-move") || "");
        } else {
          ev.preventDefault();
          closeSingleMovePopover(wrap);
        }
      }
      return;
    }

    if (ev.key === "Escape" && !pop.hidden) {
      if (doc) doc._mfAcEscTs = performance.now();
      ev.preventDefault();
      ev.stopPropagation();
      closeSingleMovePopover(wrap);
    }
  });

  rootEl.addEventListener("focusout", (ev) => {
    const wrap = ev.target?.closest?.(".mf-move-wrap");
    if (!wrap) return;
    if (ev.relatedTarget && wrap.contains(ev.relatedTarget)) return;
    closeSingleMovePopover(wrap);
  });
}

export function renderMoveFilterHeaderInnerHtml(rawRules, options = {}) {
  const rules = normalizeMoveRules(rawRules, { preserveEmpty: true });
  const scope = String(options.scope || "default");
  const showCurLevelToggle = Boolean(options.showCurLevelToggle);
  const curLevelOnly = Boolean(options.curLevelOnly);
  const activeCount = countActiveMoveRules(rules);
  const canAdd = rules.length < MAX_MOVE_RULES;
  return `
    <span class="mf-title">按技能搜索${activeCount > 0 ? ` <span class="badge">${activeCount}</span>` : ""}</span>
    <div class="mf-header-ops">
      ${showCurLevelToggle ? `<label class="filter-chip mf-cur-lv-chip" title="勾选后仅匹配 BOX 个体当前等级已习得的招式；不勾选则按 Lv.100 全可学招式匹配并提示升级等级"><input type="checkbox" data-mf-cur-lv="1" data-mf-scope="${esc(scope)}"${curLevelOnly ? " checked" : ""}><span>仅限当前等级已习得</span></label>` : ""}
      ${canAdd ? `<button type="button" class="btn btn-xs btn-outline" data-mf-add="1" data-mf-scope="${esc(scope)}">+ 再加一条</button>` : ""}
      ${activeCount > 0 || rules.length > 1 ? `<button type="button" class="btn btn-xs btn-outline" data-mf-clear="1" data-mf-scope="${esc(scope)}">清空技能条件</button>` : ""}
    </div>
  `;
}

export function syncMoveFilterHeaderDom(containerEl, rawRules, options = {}) {
  const hdr = containerEl?.querySelector?.("[data-mf-hdr]") || containerEl?.querySelector?.(".mf-header");
  if (!hdr) return;
  hdr.innerHTML = renderMoveFilterHeaderInnerHtml(rawRules, options);
}

export function renderMoveFilterControlsHtml(rawRules, options = {}) {
  const rules = normalizeMoveRules(rawRules, { preserveEmpty: true });
  const scope = String(options.scope || "default");

  const rowsHtml = rules
    .map((rule, idx) => {
      const delBtn =
        rules.length > 1
          ? `<button type="button" class="btn btn-xs btn-outline mf-del-btn" data-mf-del="${idx}" data-mf-scope="${esc(scope)}" title="删除此条技能条件" aria-label="删除技能条件 ${idx + 1}">×</button>`
          : "";
      return `
        <div class="mf-rule-row" data-mf-row="${idx}">
          ${rules.length > 1 ? `<span class="mf-rule-idx" aria-hidden="true">${idx === 0 ? "招式" : "且"}</span>` : ""}
          <div class="mf-move-wrap">
            <input
              type="text"
              class="mf-move-input"
              placeholder="搜索或点选招式（如 地震 / 电磁波）"
              value="${esc(rule.moveQuery)}"
              data-mf-field="moveQuery"
              data-mf-idx="${idx}"
              data-mf-scope="${esc(scope)}"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded="false"
              aria-controls="mf-ac-list-${esc(scope)}-${idx}"
              aria-label="条件 ${idx + 1} 特定招式名"
              autocomplete="off"
              autocorrect="off"
              autocapitalize="none"
              spellcheck="false"
            >
            <button
              type="button"
              class="mf-move-clear-btn"
              data-mf-clear-q="${idx}"
              data-mf-scope="${esc(scope)}"
              aria-label="清空招式名"
              title="清空招式名"
              ${rule.moveQuery ? "" : "hidden"}
            >×</button>
            <div
              class="mf-ac-popover"
              id="mf-ac-list-${esc(scope)}-${idx}"
              role="listbox"
              aria-label="匹配招式列表"
              hidden
            ></div>
          </div>
          <select data-mf-field="type" data-mf-idx="${idx}" data-mf-scope="${esc(scope)}" aria-label="条件 ${idx + 1} 招式属性">
            <option value="">不限属性</option>
            ${ALL_TYPES.map((t) => `<option value="${t}"${rule.type === t ? " selected" : ""}>${esc(TYPE_LABELS_ZH[t] || t)}</option>`).join("")}
          </select>
          <select data-mf-field="cat" data-mf-idx="${idx}" data-mf-scope="${esc(scope)}" aria-label="条件 ${idx + 1} 招式分类">
            <option value="">不限分类</option>
            ${Object.entries(MOVE_CAT_LABELS_ZH)
              .map(([k, lbl]) => `<option value="${k}"${rule.cat === k ? " selected" : ""}>${esc(lbl)}</option>`)
              .join("")}
          </select>
          <select data-mf-field="status" data-mf-idx="${idx}" data-mf-scope="${esc(scope)}" aria-label="条件 ${idx + 1} 异常状态">
            ${MOVE_STATUS_OPTIONS.map((o) => `<option value="${o.value}"${rule.status === o.value ? " selected" : ""}>${esc(o.label)}</option>`).join("")}
          </select>
          <div class="mf-power-pair" role="group" aria-label="条件 ${idx + 1} 威力区间">
            <input
              type="text"
              size="4"
              inputmode="numeric"
              pattern="[0-9]*"
              maxlength="3"
              autocomplete="off"
              placeholder="最小威力"
              value="${esc(rule.minPower)}"
              data-mf-field="minPower"
              data-mf-idx="${idx}"
              data-mf-scope="${esc(scope)}"
              aria-label="条件 ${idx + 1} 最小威力"
            >
            <span class="mf-power-sep" aria-hidden="true">–</span>
            <input
              type="text"
              size="4"
              inputmode="numeric"
              pattern="[0-9]*"
              maxlength="3"
              autocomplete="off"
              placeholder="最大威力"
              value="${esc(rule.maxPower)}"
              data-mf-field="maxPower"
              data-mf-idx="${idx}"
              data-mf-scope="${esc(scope)}"
              aria-label="条件 ${idx + 1} 最大威力"
            >
          </div>
          ${delBtn}
        </div>
      `;
    })
    .join("");

  return `
    <div class="mf-header" data-mf-hdr="${esc(scope)}">
      ${renderMoveFilterHeaderInnerHtml(rules, options)}
    </div>
    <div class="mf-rules-list">${rowsHtml}</div>
    <p class="mf-hint">仅含实战有效招式（有效伤害招与 15 个可触发异常的变化技），威力为实际生效威力；单行内条件匹配同一枚招式，多行之间取「且」。</p>
  `;
}
