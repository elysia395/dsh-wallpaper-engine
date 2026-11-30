#!/usr/bin/env node
/**
 * QR 终端窗口引导器：在真实控制台里跑 DepotDownloader，并把原始输出同时写日志。
 *
 * 两个坑都在这处理：
 *  1. 宿主直接 \`start\` 出去拿不到输出，读不到 \`Success! ... -username X\`；
 *  2. 接管道时 DD 没有控制台，方块按本机代码页输出（中文 Windows = GBK，方块是
 *     A8 80），把它当 UTF-8 丢给控制台就是满屏 ����。
 *
 * 做法：原始字节照旧写日志（宿主据此解析账号名）；控制台输出按**行**解码：
 * UTF-8 严格优先，失败退回 GBK（覆盖 A8 80 / A1 F6 等），再退回 OEM 单字节。
 *
 * 用法：node qr-console-runner.cjs <dd-bin> <log-file> <dd args...>
 */
'use strict';

const { spawn } = require('node:child_process');
const fs = require('node:fs');

const [bin, logPath, ...ddArgs] = process.argv.slice(2);
if (!bin || !logPath) {
  process.stderr.write('usage: qr-console-runner <depotdownloader> <log-file> [args...]\n');
  process.exit(2);
}

let log = null;
try { log = fs.openSync(logPath, 'w'); } catch { log = null; }

const utf8 = new TextDecoder('utf-8', { fatal: true });
const gbk = new TextDecoder('gbk');

/** 一行字节 → 控制台字符串。 */
function decodeLine(bytes) {
  try { return utf8.decode(bytes); } catch { /* 不是 UTF-8 */ }
  try {
    const t = gbk.decode(bytes);
    if (!t.includes('\uFFFD')) return t;
  } catch { /* 没有 GBK 解码器 */ }
  let out = '';
  for (const b of bytes) {
    if (b === 0xDB) out += '█';
    else if (b === 0xB2) out += '▓';
    else if (b === 0xB1) out += '▒';
    else if (b === 0xB0) out += '░';
    else if (b < 0x80) out += String.fromCharCode(b);
  }
  return out;
}

let pending = Buffer.alloc(0);
function drain(final) {
  let idx;
  while ((idx = pending.indexOf(0x0A)) !== -1) {
    const line = pending.subarray(0, idx);
    pending = Buffer.from(pending.subarray(idx + 1));
    try { process.stdout.write(decodeLine(line) + '\n'); } catch { /* 控制台可能已关闭 */ }
  }
  if (final && pending.length) {
    try { process.stdout.write(decodeLine(pending) + '\n'); } catch { /* ignore */ }
    pending = Buffer.alloc(0);
  }
}

function forward(chunk) {
  if (log != null) { try { fs.writeSync(log, chunk); } catch { /* 忽略写日志失败 */ } }
  pending = pending.length ? Buffer.concat([pending, chunk]) : chunk;
  drain(false);
}

const child = spawn(bin, ddArgs, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: false });
child.stdout.on('data', forward);
child.stderr.on('data', forward);
child.on('error', (e) => {
  process.stderr.write('启动 DepotDownloader 失败：' + e.message + '\n');
  process.exit(1);
});
child.on('exit', (code) => {
  drain(true);
  if (log != null) { try { fs.closeSync(log); } catch { /* ignore */ } }
  process.exit(typeof code === 'number' ? code : 1);
});
