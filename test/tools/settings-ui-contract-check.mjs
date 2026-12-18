/**
 * 设置页静态 UI 契约：#491 玻璃底色锁定行、壁纸卡片角标容器。
 *
 * 从 `test/verify-client.mjs` 原样搬出；两条检查只读源码，不依赖内存 DSH 夹具。
 * 拆成两个入口是为了保留 verify-client 中与相邻检查的执行顺序。
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

export function runGlassColorLockChecks() {
  const check = (ok, message) => assert.ok(ok, message);
  const appSrc = readFileSync(new URL("../../packages/glass/src/glass-panel.js", import.meta.url), "utf8");
  check(appSrc.includes('const glassColorLocked = innerRoundOn && globalBaseId !== "pure";'),
    "#491：锁定判据必须同时要求内圆开启与非纯基底");
  check(appSrc.includes('"aria-disabled": glassColorLocked ? "true" : undefined'),
    "#491：锁定行必须暴露 aria-disabled");
  check(appSrc.includes("disabled: glassColorLocked,"),
    "#491：锁定态控件必须 disabled");
  assert.equal((appSrc.match(/!glassColorLocked && onGlassColor\(/g) || []).length, 4,
    "#491：两个取色 pill 的 onPick/onReset 共 4 处都必须在锁定态短路（不改已存参数）");
  check(appSrc.includes("已由主题基底接管") && appSrc.includes("we-beta-lock-badge"),
    "#491：锁定行必须给出「已由主题基底接管」的原因");
}

export function runWallpaperCardTagChecks() {
  const check = (ok, message) => assert.ok(ok, message);
  const panelCss = readFileSync(new URL("../../src/styles/panel.js", import.meta.url), "utf8");
  const quickCss = readFileSync(new URL("../../src/styles/quick.js", import.meta.url), "utf8");
  const qpSrc = readFileSync(new URL("../../src/ui/quick-panel.js", import.meta.url), "utf8");
  check(panelCss.includes(".we-picker__card-tags")
    && panelCss.includes(".we-picker__card-tags > .we-picker__card-type")
    && panelCss.includes(".we-picker__card-tags > .we-picker__card-source")
    && panelCss.includes("position: static;"),
    "设置页壁纸卡片必须提供横向并排角标容器（.we-picker__card-tags）");
  check(quickCss.includes(".we-qp__card-tags")
    && quickCss.includes(".we-qp__card-tags > .we-qp__card-type")
    && quickCss.includes(".we-qp__card-tags > .we-qp__card-source")
    && qpSrc.includes("we-qp__card-tags"),
    "快捷面板壁纸卡片必须提供横向并排角标容器（.we-qp__card-tags）");
  check(panelCss.includes("rgba(18, 22, 30, 0.84)") && quickCss.includes("rgba(18, 22, 30, 0.84)"),
    "类型角标必须带显式边框与深色半透底衬，避免黑色封面下背景消失");
  console.log("壁纸卡片角标横向布局与样式契约: ok");
}
