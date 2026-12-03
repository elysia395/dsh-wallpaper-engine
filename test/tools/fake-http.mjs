/**
 * fake-http.mjs — 守卫共用的**假 res**（判据工具，不是夹具）。
 *
 * 为什么收口：同一个 state = { status, headers, body: Buffer, ended } + Writable 的写法，
 * 此前在 test/ 里被逐文件抄了 14 份（其中 7 份逐 token 相同）。抄 N 份的代价不是字数，
 * 而是**契约漂移**：只要有一份把 body 改成按字符串拼，PNG / 字节判据就在那个文件里静默假红。
 *
 * 契约（改这里等于改判据，先读）：
 *   · res.__state = { status, headers, body, ended } —— 断言侧读 res.__state.* ；
 *   · body 按 **Buffer** 累积（二进制路由不能被 UTF-8 解码改写）；
 *   · end 之后 ended = true，并触发 on(finish) 注册的回调；
 *   · 只实现路由处理器真正用到的成员；多出来的行为由用例自己包一层，别往这里加语义。
 */
import { Readable, Writable } from 'node:stream';

/** 假响应：把写入累积进 __state.body 的 Writable。 */
export function fakeRes() {

  const state = { status: 200, headers: {}, body: Buffer.alloc(0), ended: false };
  const res = new Writable({
    write(chunk, enc, cb) {
      state.body = Buffer.concat([state.body, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)]);
      cb();
    },
    final(cb) { state.ended = true; cb(); },
  });
  res.setHeader = (k, v) => { state.headers[k] = v; };
  res.writeHead = (s, h) => { state.status = s; if (h) Object.assign(state.headers, h); };
  Object.defineProperty(res, 'statusCode', { get: () => state.status, set: (v) => { state.status = v; } });
  res.__state = state;
  return res;

}

/** 假请求：GET 形态（带 headers 覆写）。 */
export function fakeReq(url, headers) {

  return { url, headers: headers || {}, method: 'GET' };

}

/** 假请求：带 body 的 POST/PUT 形态（Readable + method/url/headers）。 */
export function fakeReqBody(url, method, obj) {

  const r = Readable.from([Buffer.from(JSON.stringify(obj))]);
  r.url = url;
  r.method = method;
  r.headers = { 'content-type': 'application/json' };
  return r;

}
