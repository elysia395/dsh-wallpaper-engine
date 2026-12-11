/**
 * web-storage-shim.js — 注入网页壁纸文档的**持久化 Web Storage 桥**（issue #528）。
 *
 * 宿主在 `/scene-files` 的 HTML 分支里、紧接 WE shim 之后注入本模块生成的脚本：
 *   · 把宿主持久化的快照写成 `window.__weStorageSeed = { localStorage: {…} }`；
 *   · 用快照**同步**装配一个 `window.localStorage`（首帧读就命中，不会先读空再跳变）；
 *   · 写操作（`setItem` / `removeItem` / `clear`）先改内存、再经**同一文档源的**
 *     `POST …/__we-storage` 通道异步落盘（200ms 合并 + `pagehide`/隐藏时冲刷）；
 *   · 宿主回非 2xx（超限 / 限速 / 写盘失败）时**控制台告警一次**：失败是静默的，
 *     不给信号的话壁纸作者只会看到"重启后状态没了"。
 *
 * 为什么是本模块（而不是改 webwallgl 的 shim 正文）：shim 正文是 npm 包里
 * `const shimSource = \`…\`;` 的压缩产物，正则手术既脆又会被形态守卫误判。这里改成
 * **在 shim 之后覆盖 `window.localStorage`**（shim 装的是内存版；可配置属性可被再次定义），
 * 不改第三方字节、也不碰 `allow-scripts` 沙箱。
 *
 * 安全边界：
 *   · 通道只连**文档自己的媒体源**：URL 取 `window.__weSiteRoot + "__we-storage"`（绝对路径，
 *     绕开壁纸可能的 `<base href>` 外部重定向），host 侧按 token 校验并限长，不放宽沙箱；
 *   · 只覆写 `localStorage`；`sessionStorage` 保持 shim 的会话内存语义（不跨重启）；
 *   · 请求体用 `text/plain`（CORS 简单请求，无预检、`keepalive` 在卸载时更可靠）。
 *
 * 生成物不含反引号插值残留；`injectEntryHtml` 会再做一次 `</script` 转义。
 */

/** 保留子路径（相对壁纸站点根）：`/scene-files/<token>/__we-storage`。 */
export const WEB_STORAGE_SUBPATH = '__we-storage';

/**
 * 生成注入脚本正文：先写种子，再装持久化 `localStorage`。返回值由调用方包进
 * `<script data-we-storage="host">…</script>` 并做 `</script` 转义。
 * @param {Record<string, string>} seed 该壁纸已持久化的 localStorage 快照
 * @returns {string}
 */
export function webStorageBootstrapSource(seed) {
  // 种子先序列化并转义 U+2028/U+2029（JSON.stringify 不转义它们在旧 JS 字符串里会断行）。
  const seedJson = JSON.stringify({ localStorage: seed && typeof seed === 'object' ? seed : {} })
    // 防御性转义：值由壁纸自己写，可能含 `<` / `>`。JSON 语法里它们只出现在字符串内，
    // 逐个换成 \u003c / \u003e 既不改变解析结果，又让 `</script` / `<!--` 无法在 HTML
    // 脚本上下文中被误解（配合调用点的 `</script` 兜底转义）。
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  const subpath = JSON.stringify(WEB_STORAGE_SUBPATH);
  return `window.__weStorageSeed=${seedJson};(function(){try{`
    + `var w=window;var seed=w.__weStorageSeed&&typeof w.__weStorageSeed==="object"?w.__weStorageSeed:{};`
    + `var data=Object.create(null);var seedData=seed.localStorage&&typeof seed.localStorage==="object"?seed.localStorage:{};`
    + `for(var sk in seedData){if(Object.prototype.hasOwnProperty.call(seedData,sk)){try{data[sk]=String(seedData[sk]);}catch(e){}}}`
    + `function has(k){return Object.prototype.hasOwnProperty.call(data,k);}`
    + `var pending=false,timer=null,warned=false;`
    + `function snapshot(){var o=Object.create(null);for(var k in data){if(has(k))o[k]=data[k];}return o;}`
    + `function flush(){timer=null;if(!pending)return;pending=false;try{`
    + `var root=w.__weSiteRoot;if(typeof root!=="string"||root.charAt(0)!=="/"){return;}`
    + `var url=root+${subpath};var body=JSON.stringify({storage:snapshot()});`
    + `if(typeof w.fetch==="function"){try{w.fetch(url,{method:"POST",headers:{"Content-Type":"text/plain;charset=UTF-8"},body:body,credentials:"omit",keepalive:true}).then(function(r){if(r&&r.ok===false&&!warned){warned=true;try{if(w.console&&w.console.warn)w.console.warn("[we-storage] 宿主拒绝了这次写入（HTTP "+r.status+"），本次状态不会跨重启保存");}catch(e){}}}).catch(function(){});}catch(e){}}`
    + `}catch(e){}}`
    + `function schedule(){pending=true;if(timer!==null)return;try{timer=w.setTimeout(flush,200);}catch(e){flush();}}`
    + `var base={};`
    + `Object.defineProperty(base,"getItem",{configurable:true,enumerable:false,writable:true,value:function(key){key=String(key);return has(key)?data[key]:null;}});`
    + `Object.defineProperty(base,"setItem",{configurable:true,enumerable:false,writable:true,value:function(key,val){key=String(key);data[key]=String(val);schedule();}});`
    + `Object.defineProperty(base,"removeItem",{configurable:true,enumerable:false,writable:true,value:function(key){key=String(key);if(has(key)){delete data[key];schedule();}}});`
    + `Object.defineProperty(base,"clear",{configurable:true,enumerable:false,writable:true,value:function(){data=Object.create(null);schedule();}});`
    + `Object.defineProperty(base,"key",{configurable:true,enumerable:false,writable:true,value:function(i){var ks=Object.keys(data);var n=Number(i)||0;return n>=0&&n<ks.length?ks[n]:null;}});`
    + `Object.defineProperty(base,"length",{configurable:true,enumerable:false,get:function(){return Object.keys(data).length;}});`
    + `var store=base;if(typeof Proxy==="function"){store=new Proxy(base,{`
    + `get:function(t,p){if(typeof p!=="string"||p in t){return t[p];}return has(p)?data[p]:undefined;},`
    + `set:function(t,p,v){if(typeof p!=="string"||p in t){t[p]=v;return true;}data[p]=String(v);schedule();return true;},`
    + `has:function(t,p){return (typeof p==="string"&&has(p))||(p in t);},`
    + `deleteProperty:function(t,p){if(typeof p==="string"&&has(p)){delete data[p];schedule();return true;}delete t[p];return true;},`
    + `ownKeys:function(){return Object.keys(data);},`
    + `getOwnPropertyDescriptor:function(t,p){if(typeof p==="string"&&has(p)){return {configurable:true,enumerable:true,writable:true,value:data[p]};}return Object.getOwnPropertyDescriptor(t,p);}`
    + `});}`
    + `try{Object.defineProperty(w,"localStorage",{configurable:true,enumerable:true,get:function(){return store;}});}catch(e){}`
    + `try{w.addEventListener("pagehide",flush);}catch(e){}`
    + `try{if(w.document&&w.document.addEventListener){w.document.addEventListener("visibilitychange",function(){try{if(w.document.visibilityState==="hidden"){flush();}}catch(e){}});}}catch(e){}`
    + `}catch(e){}})();`;
}
