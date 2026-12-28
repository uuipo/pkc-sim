/**
 * 宝可梦贴图多源回退映射与离线 SVG 占位图生成模块。
 */

import { esc, formatDexBadgeCode } from "./utils.js?v=017d4c3c17";

const POKEAPI_BASE = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon";
const SHOWDOWN_BASE = "https://play.pokemonshowdown.com/sprites";
const GAME_ART_BASE = "https://pokecatch-online.app/assets/pokemon/art";
const GAME_CDN_ART_BASE = "https://pokecatch-online.pages.dev/assets/pokemon/art";

// 79 个已实装形态对应的 [PokeAPI 文件名, Showdown 标识] 映射
const FORM_SPRITE_MAP = {
  // 未知图腾 B..Z, !, ?
  20101: ["201-b", "unown-b"],
  20102: ["201-c", "unown-c"],
  20103: ["201-d", "unown-d"],
  20104: ["201-e", "unown-e"],
  20105: ["201-f", "unown-f"],
  20106: ["201-g", "unown-g"],
  20107: ["201-h", "unown-h"],
  20108: ["201-i", "unown-i"],
  20109: ["201-j", "unown-j"],
  20110: ["201-k", "unown-k"],
  20111: ["201-l", "unown-l"],
  20112: ["201-m", "unown-m"],
  20113: ["201-n", "unown-n"],
  20114: ["201-o", "unown-o"],
  20115: ["201-p", "unown-p"],
  20116: ["201-q", "unown-q"],
  20117: ["201-r", "unown-r"],
  20118: ["201-s", "unown-s"],
  20119: ["201-t", "unown-t"],
  20120: ["201-u", "unown-u"],
  20121: ["201-v", "unown-v"],
  20122: ["201-w", "unown-w"],
  20123: ["201-x", "unown-x"],
  20124: ["201-y", "unown-y"],
  20125: ["201-z", "unown-z"],
  20126: ["201-exclamation", "unown-exclamation"],
  20127: ["201-question", "unown-question"],
  // 飘浮泡泡天气形态
  35101: ["10013", "castform-sunny"],
  35102: ["10014", "castform-rainy"],
  35103: ["10015", "castform-snowy"],
  // 代欧奇希斯形态
  38601: ["10001", "deoxys-attack"],
  38602: ["10002", "deoxys-defense"],
  38603: ["10003", "deoxys-speed"],
  // 结草儿与结草贵妇蓑衣形态
  41201: ["412-sandy", "burmy-sandy"],
  41202: ["412-trash", "burmy-trash"],
  41301: ["10004", "wormadam-sandy"],
  41302: ["10005", "wormadam-trash"],
  // 无壳海兔与海兔兽东海形态
  42201: ["422-east", "shellos-east"],
  42301: ["423-east", "gastrodon-east"],
  // 洛托姆家电形态
  47901: ["10008", "rotom-heat"],
  47902: ["10009", "rotom-wash"],
  47903: ["10010", "rotom-frost"],
  47904: ["10011", "rotom-fan"],
  47905: ["10012", "rotom-mow"],
  // 骑拉帝纳起源形态 & 谢米天空形态
  48701: ["10007", "giratina-origin"],
  49201: ["10006", "shaymin-sky"],
  // 阿尔宙斯 17 石板形态
  49301: ["493-fire", "arceus-fire"],
  49302: ["493-water", "arceus-water"],
  49303: ["493-grass", "arceus-grass"],
  49304: ["493-electric", "arceus-electric"],
  49305: ["493-ice", "arceus-ice"],
  49306: ["493-fighting", "arceus-fighting"],
  49307: ["493-poison", "arceus-poison"],
  49308: ["493-ground", "arceus-ground"],
  49309: ["493-flying", "arceus-flying"],
  49310: ["493-psychic", "arceus-psychic"],
  49311: ["493-bug", "arceus-bug"],
  49312: ["493-rock", "arceus-rock"],
  49313: ["493-ghost", "arceus-ghost"],
  49314: ["493-dragon", "arceus-dragon"],
  49315: ["493-dark", "arceus-dark"],
  49316: ["493-steel", "arceus-steel"],
  49317: ["493-fairy", "arceus-fairy"],
  // 四季鹿与萌芽鹿季节形态
  58501: ["585-summer", "deerling-summer"],
  58502: ["585-autumn", "deerling-autumn"],
  58503: ["585-winter", "deerling-winter"],
  58601: ["586-summer", "sawsbuck-summer"],
  58602: ["586-autumn", "sawsbuck-autumn"],
  58603: ["586-winter", "sawsbuck-winter"],
  // 三云灵兽形态
  64101: ["10019", "tornadus-therian"],
  64201: ["10020", "thundurus-therian"],
  64501: ["10021", "landorus-therian"],
  // 暗黑酋雷姆 & 焰白酋雷姆
  64601: ["10022", "kyurem-black"],
  64602: ["10023", "kyurem-white"],
  // 美洛耶塔舞步形态
  64801: ["10018", "meloetta-pirouette"],
  // 盖诺赛克特卡带形态
  64901: ["649-douse", "genesect-douse"],
  64902: ["649-shock", "genesect-shock"],
  64903: ["649-burn", "genesect-burn"],
  64904: ["649-chill", "genesect-chill"],
};

// 70xxx 非超级派生形态的 PokeAPI + Showdown 备用贴图映射（优先仍加载游戏正面立绘）
const NON_MEGA_70K_FALLBACK = {
  71001: ["10027", "pumpkaboo-small"],
  71002: ["10028", "pumpkaboo-large"],
  71003: ["10029", "pumpkaboo-super"],
  71101: ["10030", "gourgeist-small"],
  71102: ["10031", "gourgeist-large"],
  71103: ["10032", "gourgeist-super"],
  72001: ["10086", "hoopa-unbound"],
};

function toShowdownBaseSlug(enName) {
  if (!enName) return "";
  return enName
    .toLowerCase()
    .replace(
      /-(normal|plant|altered|land|red-striped|standard|male|incarnate|ordinary|aria)$/,
      ""
    )
    .replace(/♀/g, "f")
    .replace(/♂/g, "m")
    .replace(/['’.:\s-]+/g, "")
    .replace(/é/g, "e");
}

export function makeSvgPlaceholder(id) {
  const label = id > 0 ? formatDexBadgeCode(id) : "BOT";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#232838"/><circle cx="32" cy="32" r="20" fill="none" stroke="#ffcb05" stroke-width="2" opacity="0.6"/><text x="32" y="36" text-anchor="middle" fill="#e6eaf2" font-family="system-ui,sans-serif" font-size="11" font-weight="700">${label}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * 返回宝可梦贴图的有序回退地址列表 [主地址, ...备用地址]。
 */
export function getSpriteChain(id, shiny = false, enName = "") {
  const numId = Number(id) || 0;
  if (numId <= 0) {
    return [makeSvgPlaceholder(0)];
  }
  const artDir = shiny ? "shiny/" : "";
  const gameArtStill = `${GAME_ART_BASE}/${artDir}still/${numId}.png`;
  const gameArtGif = `${GAME_ART_BASE}/${artDir}${numId}.gif`;
  const cdnArtStill = `${GAME_CDN_ART_BASE}/${artDir}still/${numId}.png`;
  const svgFallback = makeSvgPlaceholder(numId);

  if (numId >= 70000) {
    const urls = [gameArtStill, cdnArtStill, gameArtGif];
    if (shiny) {
      urls.push(`${GAME_ART_BASE}/still/${numId}.png`, `${GAME_ART_BASE}/${numId}.gif`);
    }
    const extFallback = NON_MEGA_70K_FALLBACK[numId];
    if (extFallback) {
      const [papiStem, sdSlug] = extFallback;
      const shinySub = shiny ? "shiny/" : "";
      const sdDexFolder = shiny ? "dex-shiny" : "dex";
      urls.push(
        `${POKEAPI_BASE}/${shinySub}${papiStem}.png`,
        `${SHOWDOWN_BASE}/${sdDexFolder}/${sdSlug}.png`
      );
    }
    urls.push(svgFallback);
    return urls;
  }

  const shinySub = shiny ? "shiny/" : "";
  const sdFolder = shiny ? "gen5-shiny" : "gen5";

  if (FORM_SPRITE_MAP[numId]) {
    const [papiStem, sdSlug] = FORM_SPRITE_MAP[numId];
    return [
      `${POKEAPI_BASE}/${shinySub}${papiStem}.png`,
      `${SHOWDOWN_BASE}/${sdFolder}/${sdSlug}.png`,
      gameArtStill,
      cdnArtStill,
      gameArtGif,
      svgFallback,
    ];
  }

  // 未登记的派生形态优先请求游戏正面立绘资源，避免被基础形态顶替
  if (numId > 10000 && numId < 70000) {
    const urls = [gameArtStill, cdnArtStill, gameArtGif];
    if (shiny) {
      urls.push(`${GAME_ART_BASE}/still/${numId}.png`, `${GAME_ART_BASE}/${numId}.gif`);
    }
    const baseId = Math.floor(numId / 100);
    if (baseId >= 1) {
      urls.push(`${POKEAPI_BASE}/${shinySub}${baseId}.png`);
    }
    urls.push(svgFallback);
    return urls;
  }

  const urls = [`${POKEAPI_BASE}/${shinySub}${numId}.png`];
  const slug = numId <= 649 ? toShowdownBaseSlug(enName) : "";
  if (slug) {
    urls.push(`${SHOWDOWN_BASE}/${sdFolder}/${slug}.png`);
  }
  urls.push(gameArtStill, cdnArtStill, gameArtGif, svgFallback);
  return urls;
}

/**
 * 生成带 referrerpolicy="no-referrer" 与多级回退属性的 <img> 标签字符串。
 */
export function monImgHtml(id, shiny = false, alt = "", size = 48, className = "mon-sprite", enName = "") {
  const chain = getSpriteChain(id, shiny, enName);
  const primary = chain[0];
  const rest = chain.slice(1).join("|");
  return `<img src="${esc(primary)}" data-fallbacks="${esc(rest)}" alt="${esc(alt)}" width="${size}" height="${size}" loading="lazy" decoding="async" referrerpolicy="no-referrer" class="${esc(className)}">`;
}

/**
 * 在 document 捕获阶段挂载贴图加载失败回退监听。
 */
export function installSpriteFallbackHandler(doc = document) {
  doc.addEventListener(
    "error",
    (ev) => {
      const img = ev.target;
      if (!img || img.tagName !== "IMG") return;
      const raw = img.getAttribute("data-fallbacks");
      if (!raw) return;
      const parts = raw.split("|").filter(Boolean);
      if (parts.length === 0) return;
      const nextUrl = parts.shift();
      img.setAttribute("data-fallbacks", parts.join("|"));
      img.src = nextUrl;
    },
    true
  );
}
