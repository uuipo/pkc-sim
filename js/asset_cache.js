/**
 * 版本化静态资源本地缓存（Cache Storage）与流式 WASM 编译辅助模块。
 */

export const ASSET_CACHE_NAME = "pokecatch-static-assets-v1";

function resolveAbsoluteUrl(url) {
  const raw = url instanceof URL ? url.href : String(url ?? "");
  const base =
    typeof globalThis.location?.href === "string" && globalThis.location.href
      ? globalThis.location.href
      : "http://localhost/";
  return new URL(raw, base);
}

async function sweepStaleVersionEntries(cache, parsedUrl, versionTag) {
  if (!cache || typeof cache.keys !== "function" || typeof cache.delete !== "function") {
    return;
  }
  const targetOriginPath = `${parsedUrl.origin}${parsedUrl.pathname}`;
  try {
    const keys = await cache.keys();
    await Promise.all(
      keys.map((req) => {
        try {
          const reqUrl = new URL(typeof req === "string" ? req : req.url);
          if (
            `${reqUrl.origin}${reqUrl.pathname}` === targetOriginPath &&
            reqUrl.searchParams.get("v") !== versionTag
          ) {
            return cache.delete(req);
          }
        } catch {
          // 忽略异常缓存键
        }
        return undefined;
      })
    );
  } catch {
    // 忽略清理失败
  }
}

/**
 * 读取静态资源：
 * - 若 <head> 引导脚本已发起对应地址的预加载，优先消费该 Promise 避免重复请求；
 * - 仅在 URL 携带非空 `?v=` 版本戳且环境支持 Cache Storage 时启用本地持久化缓存，
 *   并在写入新版本后自动淘汰同一路径下的旧 `?v=` 条目；
 * - 本地开发（无 `?v=`）或 Cache Storage 异常时直接回退原生 fetch。
 */
export async function fetchVersionedAsset(url, init = undefined, options = undefined) {
  const parsedUrl = resolveAbsoluteUrl(url);
  const preloadMap = globalThis.__POKECATCH_PRELOAD__;
  if (preloadMap instanceof Map && preloadMap.has(parsedUrl.href)) {
    const preloadedPromise = preloadMap.get(parsedUrl.href);
    preloadMap.delete(parsedUrl.href);
    return preloadedPromise;
  }

  const fetchFn = options?.fetch ?? globalThis.fetch;
  const cacheApi = options?.caches ?? globalThis.caches;
  const versionTag = parsedUrl.searchParams.get("v");

  if (!versionTag || !cacheApi || typeof cacheApi.open !== "function") {
    return fetchFn(url, init);
  }

  let cache = null;
  try {
    cache = await cacheApi.open(ASSET_CACHE_NAME);
    const cached = await cache.match(parsedUrl.href);
    if (cached && cached.ok) {
      return cached;
    }
  } catch {
    cache = null;
  }

  const res = await fetchFn(url, init);
  if (cache && res && res.ok && res.status === 200) {
    try {
      const copy = res.clone();
      const cacheTask = Promise.resolve(cache.put(parsedUrl.href, copy))
        .then(() => sweepStaleVersionEntries(cache, parsedUrl, versionTag))
        .catch(() => {
          // 忽略配额不足或私有模式写入限制
        });
      void cacheTask;
    } catch {
      // 忽略克隆或缓存异常
    }
  }
  return res;
}

/**
 * 优先使用 WebAssembly.compileStreaming 流式编译模块；
 * 当环境不支持或响应头缺少 application/wasm 时，复用同一次响应字节回退 compile。
 */
export async function compileWasmResponse(url, { fetchInit, cacheOptions } = {}) {
  if (typeof WebAssembly === "undefined") {
    return null;
  }
  const res = await fetchVersionedAsset(url, fetchInit, cacheOptions);
  if (!res || !res.ok) {
    return null;
  }

  if (typeof WebAssembly.compileStreaming === "function") {
    let cloneForStreaming = null;
    try {
      cloneForStreaming = res.clone();
    } catch {
      cloneForStreaming = null;
    }
    if (cloneForStreaming) {
      try {
        return await WebAssembly.compileStreaming(cloneForStreaming);
      } catch {
        // 响应头非 application/wasm 或流式编译失败时复用原响应字节回退
      }
    }
  }

  const buf = await res.arrayBuffer();
  return WebAssembly.compile(buf);
}
