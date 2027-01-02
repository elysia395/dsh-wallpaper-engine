/**
 * 合成 Steam 工坊场景包（PKGV0001，raw 未压缩条目）——测试夹具共用实现。
 *
 * 布局与真实 `scene.pkg` 的读取器一致：magic 长度、`PKGV0001`、条目数，
 * 随后逐条写入 UTF-8 路径长度 / 路径 / 偏移 / 长度，最后拼接原始条目字节。
 * 调用方只负责准备 entries（`{ path, bytes }`）和后续的 tex/scene.json 内容。
 */
export function buildScenePkg(entries) {
  const parts = [];
  const index = [];
  let offset = 0;
  for (const { path, bytes } of entries) {
    index.push({ path, offset, length: bytes.length });
    parts.push(bytes);
    offset += bytes.length;
  }
  const headerSize = 12 + 8 + index.reduce((n, e) => n + 4 + Buffer.byteLength(e.path, 'utf8') + 8, 0);
  const header = Buffer.alloc(headerSize);
  let p = 0;
  header.writeInt32LE(8, p); p += 4;
  header.write('PKGV0001', p, 'ascii'); p += 8;
  header.writeInt32LE(index.length, p); p += 4;
  for (const e of index) {
    header.writeInt32LE(Buffer.byteLength(e.path, 'utf8'), p); p += 4;
    header.write(e.path, p, 'utf8'); p += Buffer.byteLength(e.path, 'utf8');
    header.writeUInt32LE(e.offset, p); p += 4;
    header.writeUInt32LE(e.length, p); p += 4;
  }
  return Buffer.concat([header.subarray(0, p), ...parts]);
}
