/**
 * 测试替身共用的 React 子节点守卫。
 *
 * 假 React 必须像 React 一样拒绝非法子节点（对象不能直接作为 children）；
 * 替身若默默吞掉，组件渲染期的真实崩溃就只能在真机上发现。
 * `stubKey` 用于保留两类替身的既有判定：
 *   · 传 stubKey：对象带 `[stubKey] === true` 视为替身 React 元素；
 *   · 不传：对象带 `.type` 视为替身 React 元素。
 */
export function findBadChild(c, options = {}) {
  const { stubKey } = options;
  if (c === null || c === undefined || typeof c === 'boolean' || typeof c === 'string' || typeof c === 'number') return null;
  if (Array.isArray(c)) {
    for (const x of c) {
      const bad = findBadChild(x, options);
      if (bad) return bad;
    }
    return null;
  }
  if (typeof c === 'object' && (stubKey ? c[stubKey] === true : Boolean(c.type))) return null;
  return c;
}

export function createAssertChildren(options = {}) {
  const { keyLimit = 80 } = options;
  return function assertChildren(children) {
    for (const c of children) {
      const bad = findBadChild(c, options);
      if (bad) {
        throw new Error('React #31：无效子节点（对象不能作为子节点）: '
          + JSON.stringify(Object.keys(bad)).slice(0, keyLimit));
      }
    }
  };
}
