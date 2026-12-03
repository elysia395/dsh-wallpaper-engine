/**
 * fresh-dir.mjs — 「清空并新建一个目录」的唯一实现（判据工具，不是夹具）。
 *
 * 为什么值得一个文件：这个两步（rm -rf 后 mkdir -p）在 test/ 里出现了 30 次、分布在 27 个文件。
 * 它看着琐碎，但有两个真会出错的点：**force: true 不能少**（目录不存在时不该抛）与**顺序不能反**
 * （先 mkdir 再 rm 等于没建）。抄 N 份就多 N 个漏掉 force 的机会。
 *
 * 不做的：不接管目录的命名与生命周期 —— 各夹具的布局不同（ISO / TMP / DATA_DIR / 镜像目录…），
 * 那是设计问题，不是这个函数能决定的。这里只保证"同一个目录被清空并重建"这一步一模一样。
 */
import { mkdirSync, rmSync } from 'node:fs';

/** 清空并重建 dir（幂等；目录不存在也成功）。返回 dir 便于链式写。 */
export function freshDir(dir) {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  return dir;
}
