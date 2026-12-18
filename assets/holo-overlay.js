/* 全息闪卡悬浮浮层：拦截闪卡链接，在当前页上方浮现 3D 闪卡（可拖转 / 翻面 / Esc 关闭） */
(function () {
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  var veil = null, frame = null, lastFocus = null;
  function ensure() {
    if (veil) return;
    veil = document.createElement("div");
    veil.className = "holo-veil";
    veil.hidden = true;
    veil.setAttribute("role", "dialog");
    veil.setAttribute("aria-modal", "true");
    veil.setAttribute("aria-label", "全息闪卡（可拖动旋转，可翻面）");
    veil.innerHTML =
      '<div class="holo-halo" aria-hidden="true"></div>' +
      '<div class="holo-floor" aria-hidden="true"></div>' +
      '<div class="holo-frame"></div>' +
      '<button type="button" class="holo-close" aria-label="关闭全息闪卡" title="关闭 (Esc)">✕</button>';
    document.body.appendChild(veil);
    frame = veil.querySelector(".holo-frame");
    veil.addEventListener("click", function (e) {
      if (e.target === veil || e.target.classList.contains("holo-halo") || e.target.classList.contains("holo-floor")) close();
    });
    veil.querySelector(".holo-close").addEventListener("click", close);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && veil && !veil.hidden) close();
    });
    window.addEventListener("message", function (e) {
      if (e.data && e.data.type === "holo-close") close();
    });
  }
  function lockScroll(lock) {
    var de = document.documentElement;
    if (lock) {
      var sbw = window.innerWidth - de.clientWidth;
      if (sbw > 0) document.body.style.paddingRight = sbw + "px";
      de.classList.add("holo-lock");
    } else {
      de.classList.remove("holo-lock");
      document.body.style.paddingRight = "";
    }
  }
  function open(href, fromEl) {
    ensure();
    lastFocus = document.activeElement;
    veil.hidden = false;
    lockScroll(true);
    var ox = "50%", oy = "50%";
    if (fromEl && fromEl.getBoundingClientRect) {
      var r = fromEl.getBoundingClientRect();
      if (r.width) {
        ox = (((r.left + r.width / 2) / window.innerWidth) * 100).toFixed(1) + "%";
        oy = (((r.top + r.height / 2) / window.innerHeight) * 100).toFixed(1) + "%";
      }
    }
    veil.style.setProperty("--ox", ox);
    veil.style.setProperty("--oy", oy);
    frame.innerHTML = "";
    var iframe = document.createElement("iframe");
    iframe.className = "holo-iframe";
    iframe.title = "3D 全息闪卡：拖动旋转，点击翻面";
    iframe.setAttribute("allowtransparency", "true");
    iframe.src = href + (href.indexOf("?") >= 0 ? "&" : "?") + "embed=1";
    frame.appendChild(iframe);
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { veil.classList.add("on"); });
    });
    try { veil.querySelector(".holo-close").focus({ preventScroll: true }); } catch (e) {}
  }
  function close() {
    if (!veil || veil.hidden) return;
    veil.classList.remove("on");
    lockScroll(false);
    var finish = function () {
      if (!veil) return;
      veil.hidden = true;
      frame.innerHTML = "";
    };
    if (reduce.matches) finish(); else setTimeout(finish, 320);
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus({ preventScroll: true }); } catch (e) {} }
  }
  document.addEventListener("click", function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var t = e.target;
    var a = t && t.closest ? t.closest('a[href*="/cards/"], a[href^="cards/"]') : null;
    if (!a) return;
    if (a.target === "_blank" || a.dataset.holoFull === "1") return;
    var href = a.getAttribute("href");
    if (!href || href.indexOf("#") >= 0) return;
    if (!/^(\.\.\/|\/)?cards\//.test(href)) return;
    e.preventDefault();
    open(href, a);
  });
})();
