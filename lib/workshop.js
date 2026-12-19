/**
 * workshop.js — Steam 创意工坊（Wallpaper Engine，appid 431960）搜索后端（宿主半边）。
 *
 * 参考 WallpaperEM 的 `src-tauri/src/steam/{browse,details}.rs` 与 `workshop.rs`，用 Node 重写
 * （本项目是纯 Node 宿主，不能搬 Rust）。只搬**协议语义**：
 *   1. 浏览页是 SSR HTML：锚点 `sharedfiles/filedetails/?id=<id>` 抓 id / 预览图 / 标题，
 *      内嵌 SSR 状态 `total_count" : <n>` 抓总数。Steam 2025 改版后 `format=json` 已移除，
 *      所以**只能**抓 HTML（见 browse.rs 头注释）。
 *   2. 标签/类型/订阅数走 `ISteamRemoteStorage/GetPublishedFileDetails` 批量 JSON 接口
 *      （一次 ≤30 个 id），比逐条抓详情页省得多（details.rs）。
 *   3. 标签组语义：**组内并集（OR）、组间交集（AND）**。Steam 原生只支持严格 AND，所以
 *      组内 OR 只能拆成多次独立查询再合并去重（workshop.rs 的 combos_of / search_union）。
 *
 * 不变量：
 *   · 本模块**纯读网络**、零 DOM、零路由：路由族 `lib/routes/workshop.js` 只调这里；
 *     抓取实现可注入（`fetchImpl`），便于离线单测（见本文件末的 buildBrowseUrl 一族纯函数）。
 *   · 网络失败一律抛带人话的 Error；调用点（路由）负责转成 HTTP 4xx/5xx。
 *   · 结果形状对齐参考 `WorkshopSearchResult`：{ items, total, page, pageSize, hasMore, truncated? }。
 *   · 浏览器/宿主无关的纯函数（buildBrowseUrl / resolveGroups / combosOf / inferTypeFromTags /
 *     sortItems / normalizeParams）都**导出**，供单测与路由共用同一份实现。
 */

import tls from 'node:tls';

const BROWSE_URL = 'https://steamcommunity.com/workshop/browse/';
const DETAILS_URL = 'https://api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails/v1/';
const APP_ID = '431960';

/** Steam 工坊 SSR 页固定每页 30 条（numperpage 实测被忽略，传什么都返回 30）。 */
const PAGE_SIZE = 30;
/** 标签组合数上限：组间笛卡尔积超过它即截断（同时是并发查询数上限）。 */
const MAX_COMBOS = 16;
/** 并集查询的页码上限：组合数 × 页数 随页码线性增长，封顶防深翻页打爆 Steam。 */
const MAX_UNION_PAGE = 20;
/** Steam 翻页 cursor 页码上限（后端同款口径）。 */
const MAX_PAGE = 1000;
/** 详情接口一次最多 30 个 id。 */
const DETAILS_BATCH = 30;
/**
 * 出网超时。只对真实 fetch 生效（注入 fetchImpl 的离线夹具不受影响）。
 * 经加速器/代理转发时偶发单条请求卡住：浏览页 30s、详情 60s，`DSH_WE_NET_TIMEOUT_MS` 可整体覆盖。
 */
const FETCH_TIMEOUT_MS = Number(process.env.DSH_WE_NET_TIMEOUT_MS) || 30000;
const DETAILS_TIMEOUT_MS = FETCH_TIMEOUT_MS * 2;

// 类型入口（type 参数）→ Steam 标签名。与参考 TYPE_TAG 一致。
const TYPE_TAG = {
  video: 'Video',
  scene: 'Scene',
  web: 'Web',
  gif: 'GIF',
  application: 'Application',
};

// ── 纯函数：参数归一 ───────────────────────────────────────────────────────

function strOr(v) {
  return typeof v === 'string' ? v : (v == null ? '' : String(v));
}

function cleanTags(arr) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (const t of arr) {
    const s = strOr(t).trim();
    if (s && out.indexOf(s) === -1) out.push(s);
  }
  return out;
}

/**
 * 把外部（路由 query / body）参数归一成稳定形状。缺省值集中这一处，
 * 保证缓存键与真正发出去的请求同源。
 */
function normalizeParams(input) {
  const p = input && typeof input === 'object' ? input : {};
  const rawGroups = Array.isArray(p.tagGroups) ? p.tagGroups : [];
  const tagGroups = rawGroups
    .map((g) => cleanTags(g))
    .filter((g) => g.length > 0);
  // 旧协议：平面 tags（严格 AND）—— 每个标签自成一组。两者都支持。
  const flatTags = cleanTags(p.tags);
  return {
    query: strOr(p.query).trim(),
    type: strOr(p.type).trim(),
    tagGroups,
    tags: flatTags,
    excludedTags: cleanTags(p.excludedTags),
    sort: strOr(p.sort).trim() || 'trend',
    days: Number.isFinite(Number(p.days)) && Number(p.days) > 0 ? Number(p.days) : null,
    page: Math.min(MAX_PAGE, Math.max(1, Number(p.page) || 1)),
  };
}

/** 把归一参数折成「标签组 + 排除标签」：type 入口自成一组，与标签面板同集去重。 */
function resolveGroups(params) {
  const groups = [];
  const t = params.type;
  if (t && t !== 'unknown' && TYPE_TAG[t]) {
    groups.push([TYPE_TAG[t]]);
  }
  for (const g of params.tagGroups) {
    if (groups.some((e) => e.length === g.length && e.every((x, i) => x === g[i]))) continue;
    groups.push(g.slice());
  }
  // 旧协议平面 tags：每个标签自成一组（AND），与已有单标签组去重。
  for (const tag of params.tags) {
    if (!groups.some((g) => g.length === 1 && g[0] === tag)) groups.push([tag]);
  }
  const excluded = params.excludedTags.slice();
  return { groups, excluded };
}

/**
 * 标签组 → 查询组合（组间笛卡尔积，每个组合 = 每组取一个标签的 AND）。
 * 空条件得到一个空组合（不约束）。超上限截断并返回 truncated=true。
 */
function combosOf(groups) {
  let combos = [[]];
  let truncated = false;
  for (const g of groups) {
    const next = [];
    for (const prefix of combos) {
      for (const tag of g) next.push(prefix.concat([tag]));
    }
    combos = next;
    if (combos.length > MAX_COMBOS) {
      combos = combos.slice(0, MAX_COMBOS);
      truncated = true;
      break;
    }
  }
  return { combos, truncated };
}

// ── 纯函数：URL 拼装（离线可测）──────────────────────────────────────────────

function encode(v) {
  return encodeURIComponent(String(v));
}

/**
 * 拼装工坊浏览 URL。抽成纯函数是为了能离线断言参数格式（端口自 browse.rs 同名测试）。
 * 只传 browsesort：实测 actualsort 完全无效；days 只对 trend 生效。
 */
function buildBrowseUrl(q) {
  const sort = q.sort || 'trend';
  const page = q.page || 1;
  let url = `${BROWSE_URL}?appid=${APP_ID}&section=readytouseitems&browsesort=${encode(sort)}&p=${page}`;
  if (q.query) url += `&searchtext=${encode(q.query)}`;
  for (const t of q.requiredTags || []) url += `&requiredtags[]=${encode(t)}`;
  for (const t of q.excludedTags || []) url += `&excludedtags[]=${encode(t)}`;
  if (q.days && sort === 'trend') url += `&days=${q.days}`;
  return url;
}

// ── 纯函数：HTML 解析（SSR）─────────────────────────────────────────────────

function decodeEntities(s) {
  return String(s)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'");
}

/**
 * 从浏览页 HTML 解析条目（id/预览图/标题）与总数。正则与参考 browse.rs 同源：
 *   锚点比数据块稳定 ⇒ 用 `sharedfiles/filedetails/?id=<id>` 锚点取 id / 图 / 标题；
 *   总数从内嵌 SSR 状态 `total_count" : <n>` 提取（多层转义，宽松正则）。
 */
function parseBrowseHtml(html) {
  const src = String(html || '');
  const idImgRe = /sharedfiles\/filedetails\/\?id=(\d+)"[^>]*>\s*<img src="([^"]+)"/g;
  const titleRe = /sharedfiles\/filedetails\/\?id=(\d+)">([^<]+)<\/a>/g;
  const imgById = new Map();
  const titleById = new Map();
  let m;
  while ((m = idImgRe.exec(src))) imgById.set(m[1], decodeEntities(m[2]));
  while ((m = titleRe.exec(src))) titleById.set(m[1], decodeEntities(m[2]));
  const items = [];
  const seen = new Set();
  // 上一轮 `while` 已把 idImgRe 的 lastIndex 走到底，这里重置后再按出现顺序取条目。
  idImgRe.lastIndex = 0;
  while ((m = idImgRe.exec(src))) {
    const id = m[1];
    if (seen.has(id)) continue;
    seen.add(id);
    items.push({
      id,
      title: titleById.get(id) || '未命名',
      previewUrl: imgById.get(id) || '',
    });
  }
  // total_count 可能多层转义：total_count\\\":33952 或 total_count" : 33952。
  const totalMatch = /total_count\\*"\s*:\s*(\d+)/.exec(src);
  const total = totalMatch ? parseInt(totalMatch[1], 10) || 0 : 0;
  return { items, total, hasMore: items.length >= PAGE_SIZE };
}

// ── 纯函数：类型推断 / 排序（详情标签 → 类型）─────────────────────────────────

function inferTypeFromTags(tags) {
  for (const t of tags || []) {
    const l = String(t).toLowerCase();
    if (l === 'video') return 'video';
    if (l === 'scene') return 'scene';
    if (l === 'web') return 'web';
    if (l === 'gif') return 'gif';
    if (l === 'application') return 'application';
  }
  return 'unknown';
}

/**
 * 本地二次排序。Steam SSR 只对 trend / totaluniquesubscribers 真正服务端排序，
 * 其余在本地按元数据补：totaluniquesubscribers / totalfavorited / timecreated。
 */
function sortItems(items, sort) {
  const arr = items.slice();
  if (sort === 'totaluniquesubscribers') {
    arr.sort((a, b) => (b.subscriptions || 0) - (a.subscriptions || 0));
  } else if (sort === 'totalfavorited') {
    arr.sort((a, b) => (b.favorited || 0) - (a.favorited || 0));
  } else if (sort === 'timecreated' || sort === 'mostrecent') {
    arr.sort((a, b) => (b.timeCreated || 0) - (a.timeCreated || 0));
  }
  return arr;
}

/** 这条条目是否命中（任一组合 = 组内并集；排除标签命中任一即排除；type 直接比）。 */
function itemMatches(item, { combos, excluded, type }) {
  if (type && type !== '' && type !== 'unknown' && item.type !== type) return false;
  const tags = item.tags || [];
  if (excluded.some((t) => tags.includes(t))) return false;
  // combos 里任一组合的全部标签都被条目命中即算匹配；空组合（[]）恒匹配。
  return combos.some((combo) => combo.every((t) => tags.includes(t)));
}

// ── 网络层 ─────────────────────────────────────────────────────────────────

const DEFAULT_HEADERS = {
  // Steam SSR 对浏览器 UA 才返回完整页面；默认 UA 会给精简页（实测）。
  'User-Agent': 'Mozilla/5.0 (compatible; DSH-WallpaperEngine/1.0)',
  'Accept-Language': 'en-US,en;q=0.9',
};

/**
 * undici 的 `TypeError: fetch failed` 本身没有信息量，根因在 `cause.code`。本机最常见的成因是
 * TLS 中间人（Watt Toolkit / Steam++ 这类加速器会替换证书）：Node 自带 CA 不认它 ⇒
 * `UNABLE_TO_VERIFY_LEAF_SIGNATURE`。这里把 cause 展开成用户照着做就能解决的一句话。
 */
function describeFetchError(e) {
  if (e && (e.name === 'AbortError' || (e.cause && e.cause.name === 'TimeoutError'))) {
    return '请求超时（本地加速器/代理可能没转发这条请求，或网络抖动；会自动重试一次，仍失败可临时关掉加速器）';
  }
  const code = (e && e.cause && (e.cause.code || e.cause.message)) || '';
  if (!code) return String((e && e.message) || e);
  if (/UNABLE_TO_VERIFY_LEAF_SIGNATURE|SELF_SIGNED_CERT_IN_CHAIN|CERT_HAS_EXPIRED|ERR_TLS_CERT_ALTNAME_INVALID/.test(code)) {
    return 'TLS 证书校验失败（' + code + '）——本机代理/加速器的根证书未被 Node 信任；'
      + '请在加速器里放行 Steam 域名，或给 DSH 设置 NODE_EXTRA_CA_CERTS';
  }
  return '网络请求失败（' + code + '）';
}

/** 只给真实 fetch 加超时：注入的 fetchImpl 保持原调用形状（离线夹具的断言依赖参数）。 */
function timeoutOpt(fetchImpl, ms) {
  if (typeof fetchImpl === 'function') return {};
  try {
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
      return { signal: AbortSignal.timeout(Number(ms) > 0 ? ms : FETCH_TIMEOUT_MS) };
    }
  } catch { /* ignore */ }
  return {};
}

/** 同一条请求最多试两次：AbortError / 网络层 TypeError 视为可重试（加速器偶发不转发单条请求）。 */
async function fetchWithRetry(doFetch, url, init, { what, timeoutMs, fetchImpl }) {
  let lastErr;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      return await doFetch(url, { ...(init || {}), ...timeoutOpt(fetchImpl, timeoutMs) });
    } catch (e) {
      lastErr = e;
      const retriable = !!e && (e.name === 'AbortError' || e.name === 'TypeError');
      if (!retriable || attempt === 2) break;
      await new Promise((resolve) => { setTimeout(resolve, 400); });
    }
  }
  throw new Error(what + '：' + describeFetchError(lastErr), { cause: lastErr });
}

/**
 * 让本进程的出网信任**系统证书库**（Windows / macOS 的 keychain）。
 *
 * 为什么：Watt Toolkit / Steam++ 这类加速器会替换 TLS 证书（根证书装在系统库里），Node 自带
 * CA 不认它 ⇒ 宿主侧所有 fetch 都是 `fetch failed` / `UNABLE_TO_VERIFY_LEAF_SIGNATURE`。
 * Node ≥22.15 的 `tls.setDefaultCACertificates` 允许**运行时**把系统根证书并入默认 CA：
 * 不用重启、不用 `NODE_EXTRA_CA_CERTS`、也不放宽校验（只是把系统信任链也算进来）。
 * 旧运行时静默跳过（行为与改动前一致）；`DSH_WE_SYSTEM_CA=0` 可显式关掉。
 */
let systemCAResult = null;
function ensureSystemCA() {
  if (systemCAResult !== null) return systemCAResult;
  if (process.env.DSH_WE_SYSTEM_CA === '0') { systemCAResult = false; return false; }
  try {
    if (typeof tls.getCACertificates !== 'function' || typeof tls.setDefaultCACertificates !== 'function') {
      systemCAResult = false; return false;
    }
    const sys = tls.getCACertificates('system');
    if (!Array.isArray(sys) || sys.length === 0) { systemCAResult = false; return false; }
    const base = tls.getCACertificates('default');
    const seen = new Set(base);
    tls.setDefaultCACertificates(base.concat(sys.filter((c) => !seen.has(c))));
    systemCAResult = true;
  } catch { systemCAResult = false; }
  return systemCAResult;
}

function makeFetch(fetchImpl) {
  if (typeof fetchImpl === 'function') return fetchImpl;
  if (typeof fetch === 'function') return fetch;
  throw new Error('当前 Node 运行时没有全局 fetch，无法访问 Steam');
}

async function fetchText(fetchImpl, url) {
  ensureSystemCA();
  const doFetch = makeFetch(fetchImpl);
  const resp = await fetchWithRetry(doFetch, url, { headers: DEFAULT_HEADERS }, {
    what: '访问 Steam 失败', timeoutMs: FETCH_TIMEOUT_MS, fetchImpl,
  });
  if (!resp || !resp.ok) {
    const status = resp && resp.status;
    throw new Error(`访问 Steam 失败（HTTP ${status || '未知'}）`);
  }
  return resp.text();
}

/** 批量取条目详情（tags / 类型 / 订阅数 / 收藏 / 时间 / 大小 / 作者）。 */
async function fetchDetails(fetchImpl, ids) {
  const out = new Map();
  if (!ids.length) return out;
  ensureSystemCA();
  const doFetch = makeFetch(fetchImpl);
  for (let i = 0; i < ids.length; i += DETAILS_BATCH) {
    const batch = ids.slice(i, i + DETAILS_BATCH);
    const form = new URLSearchParams();
    form.set('itemcount', String(batch.length));
    batch.forEach((id, k) => form.set(`publishedfileids[${k}]`, id));
    const resp = await fetchWithRetry(doFetch, DETAILS_URL, {
      method: 'POST',
      headers: { ...DEFAULT_HEADERS, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    }, { what: '获取工坊详情失败', timeoutMs: DETAILS_TIMEOUT_MS, fetchImpl });
    if (!resp || !resp.ok) {
      const status = resp && resp.status;
      throw new Error(`获取工坊详情失败（HTTP ${status || '未知'}）`);
    }
    const data = await resp.json();
    const list = (data && data.response && data.response.publishedfiledetails) || [];
    for (const d of list) {
      if (!d || Number(d.result) !== 1) continue;
      const id = String(d.publishedfileid);
      const tags = Array.isArray(d.tags)
        ? d.tags.map((t) => (t && t.tag) || '').filter(Boolean)
        : [];
      out.set(id, {
        id,
        title: d.title || '未命名',
        description: d.description || '',
        previewUrl: d.preview_url || '',
        fileUrl: d.file_url || undefined,
        fileSize: d.file_size != null ? Number(d.file_size) || 0 : undefined,
        creator: d.creator != null ? String(d.creator) : undefined,
        tags,
        type: inferTypeFromTags(tags),
        subscriptions: d.subscriptions != null ? Number(d.subscriptions) : undefined,
        favorited: d.favorited != null ? Number(d.favorited) : undefined,
        timeCreated: d.time_created != null ? Number(d.time_created) : undefined,
        timeUpdated: d.time_updated != null ? Number(d.time_updated) : undefined,
      });
    }
  }
  return out;
}

// ── 工厂：带 TTL 缓存的搜索服务 ──────────────────────────────────────────────

/**
 * createWorkshopService({ fetchImpl, ttlMs }) → {
 *   search(params) → WorkshopSearchResult,
 *   detail(id) → WorkshopItem | null,
 * }
 *
 * 缓存是**套件内状态**（跨请求），语义只省重复网络：键 = 归一参数的稳定 JSON。
 */
function createWorkshopService(opts) {
  const o = opts || {};
  const fetchImpl = o.fetchImpl;
  const ttlMs = Number.isFinite(o.ttlMs) ? o.ttlMs : 5 * 60 * 1000;
  // 降级结果（详情接口失败 ⇒ tags 空、type 退化成 unknown）只给一个**短** TTL：
  // 一次网络抖动 / 加速器丢包不该让整页条目退化成"类型未知"并卡满 5 分钟 ——
  // 这期间客户端按类型/标签筛选会全部漏空，用户以为库坏了。
  // 短 TTL 仍保留：同一瞬间的重复请求（面板重渲染、连点）不该把上游打爆。
  const degradedTtlMs = Number.isFinite(o.degradedTtlMs) ? o.degradedTtlMs : 10 * 1000;
  const cache = new Map(); // key -> { at, value, ttl }

  function cacheGet(key) {
    const hit = cache.get(key);
    if (!hit) return null;
    if (Date.now() - hit.at > hit.ttl) { cache.delete(key); return null; }
    return hit.value;
  }
  function cacheSet(key, value) {
    const ttl = value && value.degraded === true ? degradedTtlMs : ttlMs;
    cache.set(key, { at: Date.now(), value, ttl });
    if (cache.size > 300) {
      for (const [k, v] of cache) { if (Date.now() - v.at > v.ttl) cache.delete(k); }
    }
  }

  /** 抓一页原始条目（id/图/标题）并补齐详情。 */
  async function fetchPage(params, requiredTags, pageNo) {
    const url = buildBrowseUrl({
      query: params.query,
      sort: params.sort,
      page: pageNo,
      requiredTags,
      excludedTags: params.excludedTags,
      days: params.days,
    });
    // union 为了得到前 N 页并集，会反复读取同一个 combo 的前缀页；页级缓存让
    // 「加载更多」只补新页，而不是第 k 页每次把 1..k 全重抓一遍。
    const pageKey = 'page:' + url;
    const pageHit = cacheGet(pageKey);
    if (pageHit) return pageHit;
    const html = await fetchText(fetchImpl, url);
    const raw = parseBrowseHtml(html);
    // 详情是**增强**（tags / 订阅 / 收藏）：拿不到就退回 HTML 里的 id/图/标题，别让整次搜索失败。
    let details = new Map();
    let degraded = false;
    try {
      details = await fetchDetails(fetchImpl, raw.items.map((i) => i.id));
    } catch { degraded = true; }
    const items = raw.items.map((r) => {
      const d = details.get(r.id);
      // 详情缺失时退回 HTML 里的 id/图/标题（tags 空 ⇒ 类型 unknown）。
      return d
        ? { ...d, title: d.title || r.title, previewUrl: d.previewUrl || r.previewUrl }
        : { id: r.id, title: r.title, previewUrl: r.previewUrl, tags: [], type: 'unknown' };
    });
    const page = { items, total: raw.total, hasMore: raw.hasMore, degraded };
    cacheSet(pageKey, page);
    return page;
  }

  async function search(input) {
    const params = normalizeParams(input);
    const { groups, excluded } = resolveGroups(params);
    const { combos, truncated } = combosOf(groups);
    const union = combos.length > 1;
    // union 后端最多翻到 MAX_UNION_PAGE；缓存键和实际抓取都用夹后的页号，
    // 超过上限的请求复用末页结果但返回空页 + hasMore=false，终止客户端「加载更多」。
    const capped = union && params.page > MAX_UNION_PAGE;
    const fetchParams = capped ? { ...params, page: MAX_UNION_PAGE } : params;
    const key = 'search:' + JSON.stringify(fetchParams);
    let result = cacheGet(key);
    if (!result) {
      if (union) result = await searchUnion(fetchParams, combos, excluded, truncated);
      else result = await searchSingle(params, combos[0] || [], excluded);
      cacheSet(key, result);
    }
    if (capped) return { ...result, items: [], page: params.page, hasMore: false };
    return result;
  }

  async function searchSingle(params, requiredTags, excluded) {
    const raw = await fetchPage(params, requiredTags, params.page);
    let items = raw.items.filter((it) => itemMatches(it, {
      combos: [requiredTags], excluded, type: params.type,
    }));
    items = sortItems(items, params.sort);
    const hasMore = raw.total > 0
      ? params.page < MAX_PAGE && params.page * PAGE_SIZE < raw.total
      : raw.hasMore;
    return {
      items,
      total: raw.total,
      page: params.page,
      pageSize: PAGE_SIZE,
      hasMore: hasMore && raw.items.length > 0,
      truncated: false,
      degraded: raw.degraded === true,
    };
  }

  async function searchUnion(params, combos, excluded, truncated) {
    const page = Math.min(MAX_UNION_PAGE, Math.max(1, params.page));
    const perCombo = await Promise.all(combos.map(async (combo) => {
      let items = [];
      let total = 0;
      let more = false;
      let degraded = false;
      for (let pg = 1; pg <= page; pg += 1) {
        const raw = await fetchPage(params, combo, pg);
        if (pg === 1) total = raw.total;
        degraded = degraded || raw.degraded === true;
        more = raw.total > 0 ? pg * PAGE_SIZE < raw.total : raw.hasMore;
        items = items.concat(raw.items);
        if (raw.items.length === 0) break;
      }
      return { items, total, more, degraded };
    }));

    const merged = [];
    const seen = new Set();
    let total = 0;
    let anyMore = false;
    let anyDegraded = false;
    for (const r of perCombo) {
      total += r.total;
      anyMore = anyMore || r.more;
      anyDegraded = anyDegraded || r.degraded === true;
      for (const it of r.items) {
        if (seen.has(it.id)) continue;
        seen.add(it.id);
        merged.push(it);
      }
    }

    // 组内并集：命中任一组合即保留；排除标签照旧。
    let items = merged.filter((it) => itemMatches(it, { combos, excluded, type: params.type }));
    items = sortItems(items, params.sort);

    const start = (page - 1) * PAGE_SIZE;
    const hasMore = anyMore || items.length > start + PAGE_SIZE;
    const paged = items.slice(start, start + PAGE_SIZE);
    return {
      items: paged,
      total,
      page,
      pageSize: PAGE_SIZE,
      hasMore,
      truncated,
      degraded: anyDegraded,
    };
  }

  async function detail(id) {
    const key = 'detail:' + String(id);
    const cached = cacheGet(key);
    if (cached) return cached;
    const map = await fetchDetails(fetchImpl, [String(id)]);
    const item = map.get(String(id)) || null;
    if (item) cacheSet(key, item);
    return item;
  }

  return { search, detail };
}

export {
  APP_ID,
  PAGE_SIZE,
  MAX_COMBOS,
  MAX_UNION_PAGE,
  TYPE_TAG,
  normalizeParams,
  resolveGroups,
  combosOf,
  buildBrowseUrl,
  parseBrowseHtml,
  inferTypeFromTags,
  sortItems,
  itemMatches,
  createWorkshopService,
  describeFetchError,
  ensureSystemCA,
};
