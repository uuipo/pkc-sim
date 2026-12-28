/**
 * URL Hash (#s=...) 配置状态编码与解码模块。
 */

export const DEFAULT_SHARE_FILTERS = Object.freeze({
  starter_id: 0,
  exclude_casino: true,
  exclude_expensive: true,
  exclude_daily: false,
  no_weather: false,
  no_season_locked: false,
  no_tide_locked: false,
  exclude_underground: false,
  exclude_phenom: false,
  exclude_quest_static: false,
  no_night: false,
  no_day: false,
});

function toBase64Url(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(b64) {
  const norm = b64.replace(/-/g, "+").replace(/_/g, "/");
  const pad = norm.length % 4 ? "=".repeat(4 - (norm.length % 4)) : "";
  const bin = atob(norm + pad);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function isPlainObject(val) {
  return Boolean(val) && typeof val === "object" && !Array.isArray(val);
}

function valuesEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== "object") {
    return false;
  }
  return JSON.stringify(a) === JSON.stringify(b);
}

function resolveShareDefaults(defaults) {
  if (!isPlainObject(defaults)) {
    return { defaultModeConfig: {}, defaultFilters: DEFAULT_SHARE_FILTERS };
  }
  if ("modeConfig" in defaults || "filters" in defaults) {
    return {
      defaultModeConfig: isPlainObject(defaults.modeConfig) ? defaults.modeConfig : {},
      defaultFilters: {
        ...DEFAULT_SHARE_FILTERS,
        ...(isPlainObject(defaults.filters) ? defaults.filters : {}),
      },
    };
  }
  return {
    defaultModeConfig: defaults,
    defaultFilters: DEFAULT_SHARE_FILTERS,
  };
}

export function encodeShareState(state, defaults = null) {
  const { defaultModeConfig, defaultFilters } = resolveShareDefaults(defaults);
  const srcCfg = isPlainObject(state?.modeConfig) ? state.modeConfig : {};
  const srcFlt = isPlainObject(state?.filters) ? state.filters : {};

  const cfgDiff = {};
  for (const [k, v] of Object.entries(srcCfg)) {
    if (v === undefined) continue;
    if (!(k in defaultModeConfig) || !valuesEqual(v, defaultModeConfig[k])) {
      cfgDiff[k] = v;
    }
  }

  const fltDiff = {};
  for (const [k, v] of Object.entries(srcFlt)) {
    if (v === undefined) continue;
    if (!(k in defaultFilters) || !valuesEqual(v, defaultFilters[k])) {
      fltDiff[k] = v;
    }
  }

  const payload = {
    v: 2,
    m: typeof state?.mode === "string" && state.mode ? state.mode : "progression",
  };
  if (typeof state?.tab === "string" && state.tab && state.tab !== "progression") {
    payload.t = state.tab;
  }
  if (
    state?.tab === "stage" &&
    (state?.view === "box" || state?.view === "public")
  ) {
    payload.vw = state.view;
  }
  if (typeof state?.tier === "string" && state.tier) {
    payload.tr = state.tier;
  }
  if (Object.keys(cfgDiff).length > 0) {
    payload.cfg = cfgDiff;
  }
  if (Object.keys(fltDiff).length > 0) {
    payload.flt = fltDiff;
  }
  return `#s=${toBase64Url(JSON.stringify(payload))}`;
}

export function normalizeLegacyTierAlias(rawTier) {
  if (rawTier === "low" || rawTier === "f2p") return "low";
  if (rawTier === "high" || rawTier === "endgame") return "high";
  if (rawTier === "mid" || rawTier === "luxury") return "mid";
  return "";
}

export function decodeShareState(
  hash = typeof location !== "undefined" ? location.hash : "",
  defaults = null
) {
  if (typeof hash !== "string" || !hash.startsWith("#s=")) return null;
  try {
    const raw = fromBase64Url(hash.slice(3));
    const parsed = JSON.parse(raw);
    if (!isPlainObject(parsed)) return null;

    const { defaultModeConfig, defaultFilters } = resolveShareDefaults(defaults);
    const rawCfg = isPlainObject(parsed.cfg) ? parsed.cfg : {};
    const rawFlt = isPlainObject(parsed.flt) ? parsed.flt : {};

    const modeConfig = {};
    for (const [k, v] of Object.entries(defaultModeConfig)) {
      if (v !== undefined) modeConfig[k] = v;
    }
    for (const [k, v] of Object.entries(rawCfg)) {
      if (v !== undefined) modeConfig[k] = v;
    }

    const filters = { ...defaultFilters };
    for (const [k, v] of Object.entries(rawFlt)) {
      if (v !== undefined) filters[k] = v;
    }

    let mode = typeof parsed.m === "string" && parsed.m ? parsed.m : "progression";
    const rawTab = typeof parsed.t === "string" ? parsed.t : "";
    let tab = "";
    let view = parsed.vw === "box" || parsed.vw === "public" ? parsed.vw : "";
    let openBoxModal = false;

    // 兼容旧版子模式键映射
    if (mode === "story_single") {
      mode = "story";
      modeConfig.storyKind = "single";
      if (!view) view = "box";
    } else if (mode === "story_gauntlet") {
      mode = "story";
      modeConfig.storyKind = rawCfg.storyKind || rawCfg.gauntletKind || modeConfig.gauntletKind || "pre_gym";
      if (!view) view = "box";
    } else if (mode === "box_manager") {
      mode = "league_elite";
      tab = "stage";
      view = "box";
      openBoxModal = true;
    } else if (
      mode === "raid" &&
      (rawCfg.raidSubMode === "mega_zone" || rawCfg.raidSubMode === "mega_chapter")
    ) {
      mode = "mega_raid";
      modeConfig.megaSubMode = rawCfg.raidSubMode;
    }

    if (rawCfg.raidSubMode === "fete15" || modeConfig.raidSubMode === "fete15") {
      modeConfig.raidSubMode = "shiny";
    }
    if (rawCfg.towerSubMode === "single" || modeConfig.towerSubMode === "single") {
      modeConfig.towerSubMode = "climb";
    }

    // 兼容旧版顶栏 tab=recommend / tab=custom 映射
    if (!tab && rawTab) {
      if (rawTab === "progression") {
        tab = "progression";
      } else if (rawTab === "recommend") {
        tab = "stage";
        if (!view) view = mode === "story" || mode === "tower" ? "box" : "public";
      } else if (rawTab === "custom") {
        tab = "stage";
        if (!view) view = "box";
      } else if (rawTab === "stage") {
        tab = "stage";
      }
    }
    if (view && (mode === "story" || mode === "tower")) {
      view = "box";
    }

    const out = {
      mode,
      modeConfig,
      filters,
    };
    if (tab) {
      out.tab = tab;
    }
    if (view) {
      out.view = view;
    }
    if (openBoxModal) {
      out.openBoxModal = true;
    }
    const normTier = normalizeLegacyTierAlias(parsed.tr || rawCfg.tier || "");
    if (normTier) {
      out.tier = normTier;
    }
    return out;
  } catch {
    return null;
  }
}
