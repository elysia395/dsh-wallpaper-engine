# How it works

> **中文**: [`../HOW-IT-WORKS.md`](../HOW-IT-WORKS.md)（与本文同源：改一处请同步另一处）
>
> This document covers **user-visible behaviour** (why a wallpaper renders the way it does, and what
> happens when it fails). **Code structure** is in [`CODE-STRUCTURE.md`](../CODE-STRUCTURE.md);
> **why it was designed that way** is in [`adr/`](../adr/). It deliberately **carries no drifting
> numbers** — counts, sizes and timeout thresholds point at the implementation or give a way to
> recompute them (see [`adr/0017`](../adr/0017-code-is-truth-docs-reference-source.md) D1).

### The default form for scene / web wallpapers: WebWallGL live rendering

**Scene and web wallpapers render live by default** (setting `sceneLive`, UI labels 「场景实时渲染」 /
「网页实时渲染」, on by default) — the renderer is the **engine from the npm dependency `webwallgl`** (version pinned in `package.json`) plus
the in-repo adapter page under `lib/webwallgl/` (`index.html` + `renderer.js`); engine files are served at
runtime straight from `node_modules/webwallgl` (under `engine/`), and the page is mounted by the host with `/wallpaper-engine/scene-live/` as its base (asset
references resolve under that prefix); the wallpaper's own files (`scene.pkg` / web project files) are
served through `/wallpaper-engine/scene-files/`. For web wallpapers the host injects the WE API shim
(extracted at runtime from the package's ESM bundle: the entry and its statically imported `chunks/`) and the `project.json` property seed into the returned HTML — under the
strict sandbox the renderer page cannot reach into the wallpaper iframe, so the shim must ride along
with the document.

- **When live rendering is skipped**: the wallpaper switch is off; the wallpaper is in **persistent
  failure memory** (first-frame timeout with whole-package completion evidence in this window); or
  this session has a **soft failure** waiting for auto-retry (unfinished payload, renderer load
  failure, or **no frames for a sustained run** at runtime — the heartbeat ticks once per second,
  auto-`resume()`s once at `LIVE_STALL_TICKS` ticks as a self-rescue, and only declares `stall` at
  twice that). It then falls back to the **out-figure
  chain** below (which is allowed to come up honestly empty).
  ⚠️ **A loose `scene.json` directory is not a reason to skip live rendering**:
  WebWallGL supports the loose form natively — the site root is identical for both forms and the
  renderer decides from `project.json`'s `file` suffix, so the host only has to answer "is this a scene".
  **The first-frame timeout is not a fixed wall clock**: the first
  frame **cannot exist before the whole package has arrived**, so the budget is computed from the
  **package size** by `liveFirstFrameBudget()` (`src/live-layer/watch.js`) and carries a ceiling; and the host
  keeps a **payload ledger**
  (`GET /wallpaper-engine/scene-payload-progress?token=…`, see [`ROUTE-INDEX.md`](../ROUTE-INDEX.md))
  that resets the clock every tick while bytes are still arriving — "still downloading" is no longer
  read as "cannot render". **Hidden / non-playing instances never pull the payload at all** (the
  iframe gets its `src` late, and going to the background swaps it for `about:blank`, which aborts the
  in-flight request): such an instance cannot produce frames anyway (Chromium freezes rAF of hidden
  pages) and it would otherwise compete for bandwidth and decoders with the instance that *is* visible.
  **When there really is no first frame, the cause decides the bookkeeping**: the ledger saying
  "transferred but never completed", or the renderer explicitly reporting a load failure (such as
  `Failed to fetch` from a stale media-origin port after a restart) ⇒ only a **session-local** soft
  failure (never the shared failure memory every window reads), with an automatic retry after a
  cooldown and a bounded number of attempts (`LIVE_TRANSFER_RETRY_DELAY_MS` /
  `LIVE_TRANSFER_RETRY_LIMIT` in `src/live-layer/watch.js`). Each retry refreshes inventory first,
  so a moved media origin reaches the new layer through `sceneMediaBase`. Only a first-frame timeout
  with whole-package completion evidence in this window is persisted to failure memory; a runtime
  stall or loss of heartbeat is a session-local soft failure only.
- **Out-figure sources (the one authoritative order; code in `packages/media-bridge/lib/routes/scene-frame.js`)**:
  ① live-render iframe → ② the author-embedded MP4 (`sceneVideo`) → ③ **live-captured frame**
  (`<key>_gpu.png`, PUT back by the live page once the first frame lands) → ④ **custom frame** (a
  screenshot the user imported) → ⑤ **empty state** (404 with a machine-readable reason).
  **No black screen before the first frame**: the placeholder still is chosen as **live-captured frame →
  the author's packaged project preview → the theme colour** (`buildLivePoster`) — on a wallpaper's
  **first** activation the captured frame does not exist yet (this live session has to backfill it), so
  the author's preview stands in and is displaced the moment the live first frame lands. It is only a
  placeholder and is **never treated as "this wallpaper's out-figure"**.
  `?v=4` forces the custom frame and is **exempt** from the captured frame (an explicit pin is never
  displaced by a capture); `?v=1/2/3` are retired and clamped to 0.
- **Why there is no CPU fallback image**: any "guessed" picture shares one flaw — it can
  **"succeed" by producing a poor image**: bypassing the quality gate, caching a blurry frame, and
  turning a decidable fact ("this wallpaper has no usable picture") into something that looks like a
  normal frame, so the user sees "the wallpaper is blurry" instead of "it has no picture". The
  server-side contract is therefore **either a real picture or an honest blank** (the status row names
  the reason).
  ⚠️ **That ruling governs the server-side "out-figure"**: `/scene-frame` never produces a guessed
  image. The client's **pre-first-frame / empty-frame placeholder** still uses the **author's packaged
  preview** (the author's own image, not one this plugin synthesised) — it only holds until the live
  first frame or a user-imported custom frame appears.
- **Frame rate**: 「实时渲染帧率」 (15 / 30 / 60 fps) is passed through the iframe query.
- Guards: `test/verify-scene-live.mjs` (live chain), `test/verify-scene.mjs` (out-figure chain + cache).

### Scene rendering: how it works

Scenes are rendered live by the bundled **WebWallGL engine** (the engine itself comes from the npm dependency `webwallgl`; `lib/webwallgl/` holds only this repo's adapter page — see above; it parses
`scene.pkg` / loose `scene.json` itself and replays the object tree, textures, particles and shaders,
preferring the GPU and falling back to software): in WebGL2 it renders every image layer in real time
(shader effects such as waterwaves / waterripple translated from HLSL and executed on the GPU), puppet
skeletal models, particle systems and text objects, and runs the scene's own SceneScript — mouse
movement drives parallax / cursor interaction, and packaged audio (BGM / SFX) plays under the shared
volume / audio-switch settings and drives the audio-reactive effects.

The scene card's **type** badge in the picker reads 「场景」; `/scene-live` + `/scene-files` are its data
plane. The host contract is just two things: **feed the scene files to the render page on demand**, and
**keep the frame it captures** (③ above).

**Playback mode (`playbackMode`, default `background`)**: the switch under Playback & power saving gates only
two costly inputs — window-level pointer injection (only `interactive` attaches capture listeners and pushes
`pushPointer` into the render page) and host system-audio capture (only `interactive` starts the capture
child process / ffmpeg / Swift tap; in `background`, `/audio-spectrum` always reports `running: false` and
the client installs no audio bridge or audio permission prompt). Audio packaged inside scene / web
wallpapers and the renderer's synthetic spectrum do not use host capture and keep working in background
mode; Now Playing metadata still syncs at 1 Hz. Switching takes effect live: the client immediately
attaches/detaches pointer listeners and restarts media sync, while host `supervisor.setAudio` really restarts
the child process (adding/removing `--no-audio` and the `spectrum` subscription) and `legacy.setAudio`
stops/starts its capture process. The key is excluded from appearance-preset import/export
(`PROFILE_PRESET_KEYS`), and missing or invalid values in old configs fall back to `background`.

### Web wallpapers: implementation details & known limits

**Web wallpapers** go through WebWallGL too: the host injects the **WE API shim**
(`wallpaperRegisterAudioListener` / `wallpaperPropertyListener` / media listeners, taken from the
`webwallgl` package, injected into the entry HTML by `/scene-files`) and hands the page to the renderer — so
workshop web wallpapers that depend on the WE API (audio visualizers, property-driven and
pointer-tracking pages) actually run instead of rendering blank or erroring. **Security**: the wallpaper
iframe is forced into `sandbox="allow-scripts"` (strict sandbox) so the third-party HTML can never
inherit the DSH origin (it cannot call host APIs or read host storage as the app). Cross-origin control
and pointer injection go through the renderer page's `postMessage` channel. On load failure or a stalled
runtime the wallpaper is remembered and degrades to the legacy plain iframe (no WE API).

**Clean canvases for layered images**: the host adds `crossorigin="anonymous"` to the `<img>` /
`<video>` tags the **parser** creates in the entry HTML (the ones an author writes literally, not the
ones JS builds), and only for references **relative to the entry directory** — root-relative,
protocol-relative, scheme-qualified and mixed-`srcset` references are left alone, because those hosts
do not guarantee a CORS header and adding one would stop that layer from loading at all. The wallpaper
document is an opaque origin: without the attribute the image arrives as a no-cors response, the canvas
is tainted, and the wallpaper's `texImage2D` upload throws `SecurityError` — layered art, parallax and
video-texture wallpapers drop to a static frame while the one layer that uploads no external texture
keeps moving. JS-created `new Image()` elements are armed separately by the injected shim; this rewrite
does **not** depend on that shim and applies even when it is unavailable. Criteria and boundaries live
in `withMediaCrossOrigin` in `lib/serve.js`.

> **Payload origin (separate media origin)**: a web wallpaper's entry HTML plus all of its subresources,
> and a scene wallpaper's `scene.pkg`, are served by a **dedicated loopback media origin** the host opens
> itself (`GET /wallpaper-engine/media-origin`) — *not* by the plugin's HTTP routes (the app origin stays
> the fallback). Why: plugin routes sit behind a capability-header fence that a strict-sandbox iframe can
> never carry, so the wallpaper entry would always answer `403`; the media origin bypasses the fence and
> also keeps third-party HTML off the host origin. Scene payloads additionally gain **speed** (large
> packages cannot fit the first-frame budget) and `scene.pkg` carries an `ETag` so rebuilds can `304`.
> It starts **lazily**: only when the library holds a web wallpaper or a live-renderable scene. The full
> device-form and fallback rules live in the header comments of `lib/serve.js` and `lib/media/`.
> **Frame cap and "it still stutters"**: the wallpaper's rAF cap is implemented by **frame skipping** —
> every vsync is kept so the delivered frame stays phase-aligned with the display and only every n-th
> frame reaches the page (a `setTimeout`-based cap yields 17/33/50 ms jitter, which looks worse). While
> live, a `live-fps` line is written to the diagnostics file every 5 s: `ui=` whole-page fps, `web=` the
> wallpaper's own fps, `rnd=` renderer-page fps, `cap=` the current cap. If it still feels heavy, that
> line tells you whether the wallpaper itself is slow (`web` low) or the whole page is (`ui` low too —
> e.g. the sidebar's `backdrop-filter` re-sampling the wallpaper every frame; try lowering the blur to
> confirm).

**Persisting the wallpaper's own state (Web Storage)**: under the strict sandbox the iframe is an opaque
origin, so the browser denies `localStorage`; the injected WE shim can only fall back to an **in-memory**
object, which means the layout / immersion / wardrobe / favourites a wallpaper remembers for itself resets
on every reopen (or layer rebuild). The host therefore provides a **controlled persistence channel**:
an injected bridge **synchronously** seeds `localStorage` from the snapshot for that
wallpaper directory (the `/scene-files/<token>/` token), and later writes go through the **same document
origin** as `POST …/__we-storage` into `<plugin data dir>/web-storage/<token>.json` (key count / key
length / value length / serialized total bytes are all capped; an over-limit snapshot is rejected
wholesale, and writes are throttled per token at 20/s → `429`).
**Sandbox semantics are unchanged** (still `allow-scripts`, no `allow-same-origin`); only `localStorage` is
persisted, `sessionStorage` remains session-only in memory. When the host rejects a write (over-limit or
throttled) the bridge logs one warning in the wallpaper console instead of failing silently. Mechanism and
limits live in the header comments of `lib/web-storage-store.js` and `lib/web-storage-shim.js`.

> **Known limits**: author `fetch`/`XHR` carries `Origin: null` under the opaque origin (the host answers
> with `Access-Control-Allow-Origin: *`, so ordinary resources load); `wallpaperMediaIntegration` (system
> Now Playing / cover art) **is** supplied by the host; CSS `:hover` interaction driven by the browser's
> own hit-test cannot be triggered by external pointer injection (as documented upstream).

### Host / client split

- **Host half**: locate the Steam root (`DSH_WE_STEAM_ROOT` override → registry → common install dirs → WSL
  `/mnt`), read the libraries from `libraryfolders.vdf`, recognise the install root by its **marker files**
  (`wallpaper32.exe` / `wallpaper64.exe`, or `version.json` under the newer `distribution/`), then enumerate
  `projects/defaultprojects`, `projects/myprojects` and `steamapps/workshop/content/431960/*`.
  Rows, components, route families and the subpackage contract are in
  [`CODE-STRUCTURE.md`](../CODE-STRUCTURE.md) §1–§3; the authoritative route list is
  [`ROUTE-INDEX.md`](../ROUTE-INDEX.md) (this page does not hand-write paths or counts).
- **Client half**: fetches the inventory and renders the selected wallpaper into a fixed layer *behind* the
  three app columns; registers the first-level settings page **「壁纸引擎」** with tabs (library / appearance /
  playback / system / extensions / about); 「选择壁纸」 is an in-panel drill-in view.
  - Page-wide glass is **decoupled** from the wallpaper: the `data-we-glass-page` anchor is mounted by the
    glass row; a wallpaper is only one possible **backdrop source**.
  - 「左侧栏液态玻璃」 is off by default: off = a transparent hole, on = the same glass recipe for that column.
  - The **extensions** tab is a module container: **click & trail** (`packages/fx`) and **3D depth**
    (`packages/parallax`) are independent islands — what they draw lives in their module headers;
    `parallaxPlugin` (follow other plugins' front-end element groups) is **off by default**.
  - The about tab's two QR codes are packaged PNGs (`lib/about/`); the star count is fetched by the host
    (GitHub API, cached).
  - The quick playback panel **shares the same renderers** as the settings page; the sidebar form draws
    only the simplified configuration (presets and per-surface tuning stay in settings).
### Font sets: where a whole look lives

Font customisation works in **sets** — one look is one **file**, not a pile of settings keys:

- **Two layers, user layer wins**: a shipped set under `lib/fontsets/<id>.json` (read-only) and a user copy
  under `<pluginDataDir>/fontsets/<id>.json`. Editing a shipped set is **copy-on-write**; deleting the user
  copy restores the shipped one — there is no separate reset command.
- **Switching has one write primitive**: `POST …/activate` moves the pointer, and the client must read the
  value back and adopt it; "in use" means **the value still matches what was adopted**.
- **Import / export**: export uses a host response header plus an ordinary link; import is pre-checked
  against the file's `$schema` with a concrete reason on failure.

Endpoint families, key sources and failure semantics are in
[`CODE-STRUCTURE.md`](../CODE-STRUCTURE.md) §3.3 / §7; the decision record is
[`adr/0011`](../adr/0011-preset-full-snapshot.md).
### The installed-font list: ask the OS, then cache it

The dropdowns add **fonts installed on this machine** by **asking the operating system** (on macOS two legs
in parallel — `system_profiler` localized names and CoreText canonical names, unioned; Windows
`InstalledFontCollection`; Linux `fc-list`); when none answers, names are derived from font file names and
honestly marked as a guess. One scan is expensive ⇒ two cache layers, stale values served first with a
background rescan, plus a "Rescan" button; **nothing is scanned at startup**.

⚠️ **A name the system lists is not necessarily a name the browser can match** (system-reserved faces,
alternate spellings). The panel probes each name in this browser, skips the dead ones and **says how many
were skipped**. Invariants live in `packages/fonts/lib/routes/system-fonts.js` and `src/settings/system-fonts.js`
file headers; the decision and its costs are in [ADR-0009](../adr/0009-system-fonts-from-the-os.md).
### Captured-frame geometry & the empty-frame gate

A captured frame is "the composition of the renderer viewport at capture time"; a frame captured in
**another window / an older session** gets cropped a second time by CSS `object-fit: cover`. The host
attaches `X-WE-GPU-W/H/AR` to `HEAD /scene-frame/<token>` (read from the PNG IHDR, pure header), and the
client compares it with the current viewport: a relative difference > 2 % or unknown geometry ⇒
**capture → content gate → clear the slot → PUT** (clearing after capturing: a failed capture that left an
empty slot would fall back to a CPU frame, worse than keeping an old-composition frame). The still is
re-mounted in place with a `gpu-frame-stale` / `gpu-frame-recaptured` diagnostics line, so old frames heal
on the next mount / rotation.

A byte-size threshold is unreliable (a black 1080p PNG is already ≈ 44 KB), so before storing, the canvas
is downsampled and its brightness distribution inspected: near-black or almost no contrast means "nothing
rendered yet" and the capture is abandoned, plus a resolution-scaled size floor.

**When a capture is unsatisfactory**: Settings → Effects → Picture → 「实时帧」 offers a **thumbnail
preview**, **「重新截」** and **「清除 GPU 帧」** (= `DELETE /wallpaper-engine/scene-frame-cache/<token>`).
This row is **not gated on the live-rendering switch**, and 「自定义画面」 is always shown; only
「出图来源」 hides while live rendering is effective.

Sampling and thresholds are constants in `src/live-layer/watch.js`; the implementation lives in the header comments of `lib/serve.js` / `lib/mp4-vfs.js`.
### Occlusion pause: the verdict does **not** come from events alone

Occlusion / minimize, window blur and the battery policy's “pause” option are auto-pause sources decided
in `occlusionReason()` in `src/client.js`, then applied to video play/pause through `emit()` → `syncLayers()`.
The battery policy's value set, default and exclusion from appearance presets live in
`KINDS.pauseOnBattery` and `PRESET_EXCLUDED_KEYS` in `lib/settings-schema.js`: its “power saver” option
only caps the live-rendering frame rate without pausing (it is independent of the automatic-pause master
switch). `batterySaverActive()` and `applyLiveGuardFps()` in `src/live-layer/watch.js` apply it at
runtime — sharing the single `setSceneFps` write point and de-duplication ledger with the UI-stall
throttle, taking the stricter cap when both apply, without entering `layerWantKey` in
`src/live-layer.js`, changing the persisted user FPS setting, or calling `setRenderDpr` (which remounts
the scene). Reconnecting power restores the configured FPS automatically.

Automatic-pause detection driven only by `visibilitychange` / `blur` / `focus` events has a hole
caused by **native modals**: `window.confirm` / `alert` hand focus to their own window, and the `focus`
event on the way back **is not guaranteed to arrive**. The verdict would then rest permanently on "not
visible", i.e. a wallpaper that never resumes. The host therefore runs an **idempotent timer poll as a
second leg**: if the page is the visible document and its `visibilityState` says so, the verdict goes
back to "playing" even when no event ever arrived — and while the occlusion pause is in force the poll
interval is deliberately short so a missed resume is corrected within a beat rather than after minutes.

- The minimize / switch tab, window focus loss and battery-policy controls are defaults in
  `lib/settings-schema.js` — **the panel is the source of truth for their current values**, this document
  does not copy them.
- 「窗口失焦时暂停」 is **only offered when the adapter target is a plain browser**: a desktop shell keeps
  the wallpaper visible while unfocused, so pausing on blur would freeze a picture the user can still see.
  The stored value is not deleted when the target changes — switching back re-enables it.
- On a hit, video wallpapers **stop decoding outright** (not merely throttled by the browser: the decoder
  goes idle), and a live scene stops its render loop. Coming back to the foreground / plugging in resumes
  automatically — except a wallpaper the user paused by hand, which is never auto-resumed.

### Canvas underlay: colour source order (what remains of "theme follows the wallpaper")

Automatic "theme follows the wallpaper" switching is gone: the `themeFollow` setting key, switch and
host-theme write path no longer exist. The colour helpers in `src/theme-follow.js` remain only for
`src/live-layer/underlay.js` to compute the root `--we-wallpaper-underlay` (canvas underlay) colour:
**a sampled frame colour wins; the author / panel scheme colour is the fallback**, and the variable is
removed when neither exists. See the header of `src/live-layer/underlay.js` for the two sources and
precedence; `src/theme-follow.js` does not read `selection.themeFollow`, subscribe to `theme`, or write
the host theme.
### Optional lens refraction and pointer light (experimental)

Appearance → Glass UI → **Lens refraction and pointer light (experimental)** adds rounded refraction, narrow rim highlights and a light that follows the pointer beyond the surface edge. Off by default; turn it off if compositing or scrolling gets slow. Reduced-motion preferences disable the pointer light.

The main setting is `glassOptics`; expand **Refraction and pointer light by area** to choose per surface. A surface switched off keeps its basic glass and stops receiving its own displacement map and pointer-light updates. The choices are stored as disabled overrides in `glassOpticsSurfaces` and travel with glass reset and appearance presets; older settings without overrides use every eligible surface while optics is on.

The glass child owns the runtime and releases observers, timers, CSSOM rules, decoration leaves and SVG filters when disabled, unloaded, yielding to a skin or falling back to software rendering. It adds no network diagnostics. The toggle is disabled in software-rendering mode; on lower-tier GPUs the panel shows a load warning and asks for a manual per-device opt-in, kept in local storage so an imported preset cannot enable it on a device that never opted in. Unknown renderer names take the ordinary default-off path.

Existing material tint and blur stay in place. Short single-line code uses a clearer lens profile on an independent background leaf (glyphs are neither filtered nor duplicated); wrapped inline code keeps the native line boxes and gets no rectangular backdrop over neighbouring prose. Nested surfaces and explicit native-preserve regions are excluded.

Maps are shared by geometry and kept in a bounded cache (the cap lives in `packages/glass/src/glass-optics.js`); surfaces near a scrollport edge are prepared ahead of view across frames; nested scroll refreshes only affected surfaces; pointer-only frames reuse cached rectangles and update coordinates through CSSOM; refraction stays on while scrolling. Dense inline code and animated wallpapers still pay backdrop compositing cost.

```sh
node test/verify-glass-optics.mjs
node test/verify-glass-optics-browser.mjs   # needs Chromium / Chrome / Edge; output in .artifacts/glass-optics/
```

The browser test builds an isolated profile and synthetic content and checks carriers, wrapping fallback, native-preserve, dynamic content, visibility, lifecycle cleanup, injected allocation failure, steady pointer movement and refraction-layer alignment during nested scroll. A computed filter URL does not prove visible refraction — inspect it by eye. The comparison image contrasts the earlier local profile with the new compact one; it is not a comparison against a released build and contains no user wallpaper or chat content.

![Earlier local profile and clearer small lenses](../glass-optics-comparison.png)
### Coexistence: glass surfaces vs. other UI plugins

#### Ownership Boundaries

Wallpaper and glass remain independent. Turning wallpaper off does not disable glass. The skin-centre marker `html[data-dsh-skin]` still makes the wallpaper layer and the whole glass family yield, then restore after the skin leaves. The theme layer has a separate default-on switch, "Don't take over the theme while a skin is active" (`skinThemeCoexist`): while a skin is on stage or in the yield state it pauses Theme mode, Theme presets, Theme base, Global UI colors and their token writes, restores the host theme that the plugin had replaced, and resumes when the switch is turned off or the skin leaves. With no skin marker and no yield state, theme writes are unchanged from the previous release.

While a wallpaper is active, the two page-let-through tokens (`--dsw-alias-bg-base`, `--dsw-specific-sidebar-fill`) are declared with author `!important` (`src/styles/base.js`, the `body[data-we-wallpaper]` and dark-theme blocks). This is a **cross-plugin contract**, not defensive coding: DSH's theme API lets a plugin (DS Bot's Bot mode, for example) colour the host through `ctx.theme.overrideTokens`, and the host writes the composed tokens as **inline styles** on `<body>`; a normal author declaration always loses to an inline one, so the wallpaper layer stays hidden behind the opaque page base (the "another plugin covers the wallpaper" class). The `!important` only applies inside the wallpaper gate; with no wallpaper this plugin declares nothing and the host's inline values apply unchanged — a one-way takeover that reads and writes no other plugin's state. A third-party panel that needs its own backing should paint its own surface background or use `data-we-surface-preserve` instead of rewriting these two page-background tokens.

The **page-level background-layer token mapping** (`--dsw-alias-bg-layer-1/2/3`, `--dsw-alias-button-elevated-fill`, `--dsw-alias-bg-overlay`, …) applies on `body[data-we-glass-page]` to the **whole page**: the host's own sidebar buttons, right-panel tab strip and settings-window cards all read that family, so scoping it to the chat flow alone makes those surfaces fall back to the host's solid fills. Every mapping still carries the readability floor (`--we-readability-floor`), so it is not unbounded transparency. Frost and backing plates for the settings window, sidebars and declared surfaces are still claimed per surface by the shared ownership runtime; unknown third-party panels keep their own background declarations, button semantics, syntax colours and terminal ANSI colours.

| Surface | Adaptation | Fallback |
|---|---|---|
| Native sidebars | Geometry-checked decorative leaves behind the page | Native background; no ancestor positioning or layer escalation |
| Settings window | Unused `::before` in an existing positioned stacking context | Native if blur, an occupied pseudo-element or unsafe structure prevents adaptation |
| Right-sidebar CodeMirror / xterm | Known canvases inside the expanded native sidebar | Ownership removed on native policy, preserve or sidebar close |
| Declared third-party surfaces | Explicit declaration and carrier safety checks | No guessing for undeclared or unsafe content |
| Extra selectors | Frost in an unused pseudo-element within an existing context | No new context or forced content-background removal |

Outer host-shell wallpaper transparency is separate from glass adaptation. These boundaries are not certification of every third-party plugin.

#### Per-Surface Fallback

**Glass compatibility** in appearance settings offers **Automatic** and **Keep native** for each surface. `glassSurfacePolicy` controls adaptation eligibility; existing inherited/custom `glassMode` parameters keep their meaning. Missing policies mean automatic. Policies participate in settings and profile preset persistence, import and export.

Surface IDs: `left-sidebar`, `right-sidebar`, `settings-window`, `content`, `declared`, `extra`. The advanced list shows ownership records as `id / mode / reason`, without collecting plugin text or arbitrary styles. It is a panel-render snapshot, not compatibility certification.

This is not a global glass-off switch. Chat, title-bar and other independent gates are outside this table. See [ADR-0010](../adr/0010-glass-off-revisit-four-states.md).

#### Author Declarations

```html
<section data-we-surface="v1" style="position:relative;z-index:1">
  <div data-we-surface-layout>Layout allowed to lose its background</div>
  <div data-we-surface-preserve>Content that must stay native</div>
</section>
```

- `data-we-surface="v1"` requests adaptation, not guaranteed ownership. Do not add a stacking context to shared ancestors merely for glass; the example assumes this positioning already exists.
- `data-we-surface-layout` permits background removal inside an owned declared surface, without crossing nested ownership boundaries.
- `data-we-surface-preserve` opts a node and descendants out, taking precedence over built-in adapters and extra selectors.
- Runtime attributes such as `data-we-surface-runtime` and `data-we-layout-runtime` are private. Third-party plugins must not set or depend on them.

No third-party nodes are moved, no third-party z-index is changed, and no top-layer escalation is used. While an external modal is visible, WE's rope, repository panel, update notice and automatic introduction hide. Ordinary non-modal `role="dialog"` does not trigger yielding.

#### Troubleshooting

| Symptom | Check |
|---|---|
| A surface stays opaque | Inspect policy and reason; preserving unknown content can be intentional fallback. |
| Extra frost does not appear | Check existing positioning, non-auto z-index, blur, occupied `::before` and preserve. |
| A popup is covered or fixed content moves | Compare geometry and actual hit targets with WE disabled. Inspect transform, filter, contain and stacking ancestors, rather than raising z-index. |
| A plate survives sidebar collapse | Record sidebar mode, policy and reason; closing should revoke ownership and decorative leaves. |
| Glass does not restore after a skin leaves | Allow yield observation to settle; include versions, reproduction and diagnostics if it persists. |

#### Verification and Limits

`node test/verify-glass-runtime-browser.mjs` runs actual bundle CSS and runtime in isolated Chromium. It checks themes, narrow screens, hit testing, focus, fixed geometry, pixels, fallback and cleanup. Set `WE_TEST_BROWSER` to an executable when necessary. A missing browser fails rather than silently skipping. This regression is in `npm run verify`.

Host-structure fixtures do not replace testing each real third-party window, prove a native crash fix, or establish long-term stability. Untested platforms and independent-review status must be reported separately.

Further reading: [surface ownership](../adr/0015-glass-surface-ownership.md), [token ledger](../TOKEN-CONTRACT.md), [troubleshooting](../TROUBLESHOOTING.md).

#### Disabling the glass row: sidebars stay transparent, the rest returns native

Since `packages/glass` ([ADR-0016](../adr/0016-glass-subpackage.md)), glass is a **standalone plugin row** (`wallpaper-engine-glass`) that can be disabled on its own in the plugin manager:

- **Row enabled** (default): byte-for-byte the same look as previous versions — including better-sidebar colouring from `--dsw-alias-bg-layer-1` (the glass token mapping still applies).
- **Row disabled**: the glass stylesheet and behavior layer leave together, so no `data-we-glass-*` gates are written ⇒ every glass recipe stops applying and the host returns to its native theme. **The left/right sidebar bodies stay transparent (the wallpaper shows through)**; the left-sidebar glass switch still only means transparent ⇄ glass. better-sidebar / parallax / official pet integration are unaffected (they read the host's native token values — which is what the host shows with no glass anyway); the wallpaper-domain let-through rules (canvas base / host clearing) stay in the main package, so wallpapers keep working when the glass row is disabled.
- **Main row disabled**: the glass row parks with the service plane ([ADR-0014](../adr/0014-subpackage-contract.md) S7.2) and the whole family leaves together.

**Disabling / re-enabling the row while the host is running takes effect immediately, with no host restart**: a desktop host's row toggle does not reload an already-loaded page, so the glass bundle carries its own observation channel — it probes `GET <base>/glass-row-state` every 3 seconds (paused while the page is hidden, immediate on becoming visible), and **the route's existence = the row is enabled** (row disabled ⇒ the host prunes that row's fiber ⇒ 404). On a 404 the browser half removes its glass stylesheet, runs the behaviour layer's `disposeGlassLayer()` (every `data-we-glass-*` gate and `--we-*` variable unwound), stops rendering the settings section and empties the surface status projection; re-enabling restores everything as it was (stylesheet re-injected + `sync` re-run). So after a disable **the sidebar bodies stay transparent and the rest of the UI returns to the host's native look**. A single failed probe keeps the current state, so a network hiccup never flips the look.

### Client-side errors also leave a trace (`client-error`)

A failure that only happens in someone's browser leaves nothing behind on the host — so the client installs two listeners (`error` / `unhandledrejection`) and writes the exception's message and the **first three lines of its stack** into the same diagnostics channel (`[we-live …] client-error · …`, level `error`, unregistered with the fiber). The tag is `client-error`: when diagnosing, run `Select-String 'client-error' diag/http.jsonl` first — with the stack you can go straight to the line.

### Workshop: from search to a wallpaper on disk

The Workshop is the library's second entry point: the host proxies Steam, downloads are handed to DepotDownloader, and the client only renders and queues.

- **Search** (`lib/workshop.js`): after Steam's 2025 redesign the browse page is SSR HTML only, so it scrapes id / title / preview image and the embedded total by anchors, then batches `GetPublishedFileDetails` for tags, type and subscriber counts (≤30 ids per call). Tag semantics are **OR inside a group, AND across groups**; since Steam only supports strict AND, intra-group unions are split into several queries and merged. A detail timeout is retried once; if it still fails, the result degrades to browse-page fields with `degraded: true` rather than failing the search.
- **Network**: before going online the plugin loads the system root certificates (`tls.setDefaultCACertificates('system')`), so local MITM proxies such as Steam accelerators no longer produce `fetch failed`; `DSH_WE_SYSTEM_CA=0` turns that off for comparison.
- **Download tool** (`lib/depotdl.js`): detects a local DepotDownloader first (`DSH_DEPOTDL_PATH` can point at one), installs only when missing, verifies the package against a registered sha256 per release, and remembers the channel used (direct / mainland mirror) for a later "repair tool".
- **Tasks** (`lib/download-manager.js`): download / cancel / retry / remove all go through one task table, and progress is polled per task; once on disk the entry carries `own: true`, and deletion only accepts those (directory name, location and `project.json` all checked) — WE-library wallpapers get no request at all.
- **Credentials**: Steam sign-in runs through DepotDownloader's QR session; the password stays in the host data directory (0600 on POSIX / ACL on Windows) and never enters a child-process command line or the front end.

### Tests

`npm run verify` (client / transcode / playback control / scene / scene-live among others) plus
`npm run smoke` (rotation, live-frame backfill and identity, font-set loading, …); `npm run verify:all` =
build + both suites + the soft tier. **How many entries each chain has is not written here** — the source
of truth is the `MANIFEST` in `test/run-guards.mjs`; hard-coding a number makes it drift.
