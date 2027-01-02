# Upgrading

> **中文**: [`UPGRADING.md`](../UPGRADING.md) (same source: update both)
>
> This guide only covers what to do before and after an upgrade: what each release changed is in
> [`CHANGELOG.md`](./CHANGELOG.md), rendering / caching internals in [`HOW-IT-WORKS.md`](./HOW-IT-WORKS.md),
> and install failures in [`TROUBLESHOOTING.md`](./TROUBLESHOOTING.md).

## Supported range

- **Kernel**: DSH 0.1, 0.2, 0.3 and 0.4 lines. The 0.1 line is supported from `0.1.0-rc.2`; spot-tested through `0.1.7-rc.2` (`0.1.3-alpha.2` was not verified — its `fs-ext` native build needs the VS C++ workload); the 0.4 line starts at `0.4.0-alpha.1`; 0.5 / 1.0 are explicitly unsupported and rejected by the install gate. **The exact floor is always `engines.dsh` in `package.json`**; this guide does not copy version numbers.
- **Node.js**: `>= 22.12.0` (`engines.node`).
- No bundled pet or Electron; the official pet is a separate plugin.
- Data lives in `~/.dsh-wallpaper-engine/` (`C:\Users\<you>\.dsh-wallpaper-engine\` on Windows); the directory layout is described in [`HOW-IT-WORKS.md`](./HOW-IT-WORKS.md).

## Before upgrading

1. **Close the host completely** (tray / background processes too).
2. **Back up the data directory**, at least: `config.json`, `secret` (the wallpaper-token key since 1.5.4), `fontsets/`, `glass-presets/`; uploads and cache as needed.
3. **Old users: disable / remove the bundled pet** (`dsh-we-pet-builtin`) first; the official pet must be installed separately (a build with `petApi7340`). The installer does not remove old profile dependencies or data.

## Upgrade steps

1. **Raise the kernel**: bring DSH to the `engines.dsh` floor — on the desktop app check the top bar → version info, or download from [GitHub Releases](https://github.com/anywhere-labs/dsh-desktop/releases).
2. **Update the plugin**: `dsh plugin --profile web add dsh-plugin-wallpaper-engine` (use `desktop` instead of `web` on the desktop app), or click update in the plugin market.
3. **Update other plugins too**: old plugins may fail to load on a new kernel; `dsh-better-sidebar` has no version requirement but should be current.
4. **After restart, check**: Settings opens, the rope dock is visible, wallpapers render.

> Source installs bypass npm: close the host, update the whole checkout, then rerun the installer from the [README quick start](../../README.en.md).

## What changes after upgrading

> **New optional "Whale startup animation" (off by default)**: upgrades and older archives without the `bootAnimationEnabled` key stay **off** — the animation never starts just because you upgraded, and neither appearance nor full-profile presets import or export the preference. To use it, turn on "Play on startup" and pick a style under Settings / sidebar → Extensions → Whale startup animation; while "Play on startup" is off, the style, thumbnail and preview controls stay hidden and return when it is turned back on. Disabling the `wallpaper-engine-boot-animation` row or uninstalling the plugin removes the playback layer, settings card and asset routes.

> **Windows idle-detection security boundary change (upgrading to a build with #650)**: from this release onward, Windows system idle detection is **explicit opt-in**. It is **off** by default for both fresh installs and upgrades (missing key `idleProbeEnabled` resolves to `false`; the old default `pauseOnIdle: true` from existing archives is never treated as consent, and the key is never imported or exported by appearance presets).
> - What stops happening by default: since 1.5.4 introduced "Pause when away", its default `pauseOnIdle` caused clients after upgrade to request `/idle`, making the host start a resident `powershell.exe` (running `Add-Type` C# compilation) and invoke `powercfg`. Until explicit opt-in, none of this runs. The host `/idle` route itself also reads persisted settings and short-circuits to `idleSec: -1, offSec: -1` when not opted in, so direct GET requests, older clients and other windows cannot start PowerShell or `powercfg` either.
> - How to restore idle-away pause: probing and pausing happen only when `idleProbeEnabled`, "Auto-pause" (`autoPauseEnabled`) and "Pause when away" (`pauseOnIdle`) are **all** on. Explicitly enable **"Enable Windows idle detection (uses PowerShell)"** in **Playback → Play & Power saver → Pause conditions** (shown only on Windows). While the probe is not authorized, the "Pause when away" switch is disabled with a hint to enable detection first.
> - Security warning and reset semantics: enabling starts `powershell.exe` and compiles C# code via `Add-Type` (compiled once, then kept resident for reads), which corporate antivirus / EDR may block or flag. Tab-level reset only returns this switch to **off** and can never turn consent on; applying appearance presets that do not contain the key leaves your current authorization unchanged. Non-Windows platforms do not use this system probe and are unchanged.

| Release | In one line | Details |
|---|---|---|
| 1.5.6 | Skin-theme coexistence; independent Settings-scrim blur switch; WebWallGL 3.5.1 fixes live rendering and restores all three SceneScript modes; automatic recovery from load failures; switches / defaults and DSH 0.3 updates cleaned up | [`CHANGELOG.md`](./CHANGELOG.md) §1.5.6 |
| 1.5.5 | DSH 0.1–0.4 support; three battery modes (saver does not pause); default Background playback mode; seasonal atmosphere and roof pets; richer Workshop downloads; WebWallGL 3.5; optional page-occlusion frame reduction and per-model avatars | [`CHANGELOG.md`](./CHANGELOG.md) §1.5.5 |
| 1.5.4 | DSH 0.3 installs; rope dock and perf floaters restored; wallpaper token is now HMAC (**back up `secret`**); preview failures return 404; idle-away pause; conversation bottom clipping | [`CHANGELOG.md`](./CHANGELOG.md) §1.5.4 |
| 1.5.3 | Three glass brightness tiers; new factory presets; video pauses while Settings is open; original quality becomes opt-in | [`CHANGELOG.md`](./CHANGELOG.md) §1.5.3 |
| 1.5.2 | Four-section Appearance rework; "theme follows wallpaper" removed; `application` wallpapers hidden | [`CHANGELOG.md`](./CHANGELOG.md) §1.5.2 |
| 1.5.0 | Workshop (Steam QR login, DepotDownloader auto-install); delete your own wallpapers | [`CHANGELOG.md`](./CHANGELOG.md) §1.5.0 |

### 1.5.6: what changes after upgrading

- **Don't take over the theme while a skin is active (#632, on by default)**: when a third-party skin such as `dsh-client-ui-skin-center` exposes `html[data-dsh-skin]` (or an existing skin-yield state is active), the plugin pauses writes to Theme mode, Theme presets, Theme base and Global UI colors and restores the host theme from before its takeover; when the skin leaves or the switch is turned off, the saved theme choice resumes. The switch is under Appearance → Glass corners → Surface glass → Advanced & compatibility. While a skin is active, you can turn coexistence back on there in light or dark mode. Automatic system colour changes preserve your saved theme choice. Without a third-party skin, behaviour matches 1.5.5; the existing wallpaper and glass skin yield is unchanged.
- **Independent Settings-scrim blur switch (#629, off by default)**: off (default) removes only the host scrim blur while Settings is open; explicitly on makes that scrim follow global Blur. Neither state changes global `--we-blur`, scrim darkness or the settings window's own blur. "Mask strength" is finally named "Dialog scrim strength" and gains the subtitle "The dark or gray scrim behind dialogs such as Settings"; it controls the darkness of all host dialog scrims, not only Settings. If "disable inner-shell backdrop blur while live wallpapers play" (`liveShellBlurYield`) is also on, the explicit Settings-scrim blur choice decides the scrim blur; the old performance switch still removes the shell backdrop and the settings window's own `::before` blur.
- **WebWallGL 3.5.1 (#633)**: 1.5.5 actually shipped 3.5.0; this release moves to an exact `3.5.1` pin. It restores the base MDL fragment shader to 3.4.0's shadow-free baseline and compiles the shadow shader lazily; if that shader fails it falls back to shadow-free rendering, and controlled recovery after context loss turns shadows off. This fixes some Puppet scenes on Windows that failed with `MDL shader link failed` and lost the WebGL context, and restores the Fully trusted / Run isolated / Off SceneScript modes. Compatibility-first `trusted` remains the default, and per-wallpaper `sceneScriptTrust` / `scriptTrust` wiring is unchanged; a Windows live check recovered a scene's first frame, while other scenes and the forced shadow-failure branch were not individually reproduced.
- **Scene load failures recover automatically (#631)**: the renderer exposes assembly / load errors to the scene and web watchdogs for next-tick detection; explicit load failures become session-local soft failures with bounded automatic retries, never persistent first-frame timeouts. Retries refresh inventory, and `inventorySignature` includes `sceneMediaBase`, so a media-origin port change rebuilds against the new address. Switching wallpapers, reopening real-time rendering or starting a new round invalidates old timers and late responses. Switch away and select the wallpaper again to retry manually. Diagnostic build `d9` invalidates old failure memories once on first load; no manual memory reset is needed.
- **Load-shedding switch default**: `liveShellBlurYield` changes from on to off by default, so fresh installs no longer drop the scrim / settings-window frosting merely by opening Settings; configs that explicitly stored `true` stay `true`. The auto-pause master and per-source switches, `liveGlassBlurYield` and scene anti-aliasing keep their defaults.
- **Transparent settings window no longer changes the scrim**: when on, it removes only the settings window's own glass background and leaves the host scrim alone. Users who relied on the old switch to clear the scrim too will see it again; to clear it as well, set "Dialog scrim strength" to 0 and keep "Blur the Settings scrim" off. "Transparent settings cards", "Transparent settings window" and "Blur the Settings scrim" now live under Appearance → Glass corners → Surface glass → Other surfaces → Settings: all show in Follow and Custom, and Custom also keeps the Settings window's own transparency / blur controls. Off hides "Transparent settings window" while keeping the independently effective cards switch and scrim blur; the sidebar's single-zone view is wired too. The "Dialog scrim strength" slider stays under Advanced & compatibility. Saved values remain effective.
- **Settings polish and compatibility**: "lower the scene frame rate automatically for covered panels" now lives under Playback & power saving and still follows the Auto-pause master switch. Inner mode intentionally hides Workbench per-zone glass with its Window frame / right-sidebar cards and keeps only Other surfaces; outer-mode preferences are not rewritten. Switches now use the controlled `role=switch` contract and missing-key fallback has one source in `DEFAULTS`; global Reset is renamed "Reset preset settings" and leaves wallpapers, playback mode, battery policy, Workshop download settings and imported assets untouched. The obsolete optional `@deepseek-ai/dsh-client-runtime` peer is removed, so the plugin manager's missing-package check no longer rejects DSH 0.3 desktop updates; DSH 0.1–0.4 remain supported.

### 1.5.5: what changes after upgrading

- **DSH support expands to 0.1–0.4**: this release newly admits the DSH 0.1 line (from `0.1.0-rc.2`, spot-tested through `0.1.7-rc.2`) and DSH 0.4 (from `0.4.0-alpha.1`); 0.5 / 1.0 remain explicitly blocked. On 0.4 the fresh-profile race where the host's asynchronous `dark` preference pulled the glass theme back is fixed; older hosts need not upgrade.
- **Battery policy has three states**: legacy `pauseOnBattery` booleans migrate automatically (`true`→`pause`, `false`→`off`), and the default stays `off`, so existing users see no behaviour change. `saver` only caps the live scene / web render target at 30 fps on battery: it does not pause, change the saved FPS setting or re-encode video, and it restores on AC; `pause` remains under the Auto-pause master switch, while `saver` is independent of it. Appearance presets neither import nor export this key.
- **Background is the default playback mode**: `playbackMode=background` injects no mouse pointer and captures no system audio (wallpapers that need pointer interaction or system-audio spectrum must switch to Interactive); pack BGM and simulated spectrum keep working.
- **Power-saving switch defaults**: the inner-theme "disable inner-shell backdrop blur while live wallpapers play" (`liveShellBlurYield`) defaults to **on** and drops the full-screen shell blur during playback and settings-window yield to save GPU. The outer-theme right-sidebar blur switch (`liveGlassBlurYield`) defaults to **off**. Auto-pause's new master and per-source switches default on; scene anti-aliasing still defaults to off and can be set to FXAA / MSAA in Playback settings.
- **Extension and package changes**: the chat mascot and right-sidebar wallpaper entry default on (Enable sidebar UI can be turned off in System); two subpackages are added, `composer-mascots` (roof pixel pets) and `seasonal` (seasonal atmosphere), and the old **`pet-link` subpackage is removed from the release set**. If an old profile still manually pins `dsh-plugin-wallpaper-engine-pet-link`, disable / remove it before restarting so the old rope and the new pets do not both show.
- **Uploads and downloads**: single-file upload limits add 1 / 4 / 16GB tiers, with full-clip frame-cap transcoding disabled on the larger tiers; Workshop gains detailed download tasks, concurrency / limit / network settings and password login (including 2FA), with the old QR flow still available.
- **Other defaults and behaviour**: wallpaper properties can load named presets saved in WE; conversation-bottom clipping stays on by default and can be disabled in Appearance; the Workshop task panel can be hidden from advanced download settings. Two optional features default **off**: "lower the scene frame rate automatically for covered panels" (`pageOcclusionEnabled`) and per-model assistant avatars (`avatarModelEnabled`). The original Linux X11 `pauseOnCovered` switch keeps its meaning and default, and the historical model attribution of already displayed messages still cannot be reconstructed after reloading a conversation.
- **SceneScript is compatibility first (WebWallGL 3.5)**: this release upgrades the engine to 3.5.0, which changes the `scriptTrust` default to `off`. For compatibility first, this plugin passes `trusted` explicitly by default — script behaviour for dynamic text / interaction after upgrading matches the previous release (and Wallpaper Engine). Use this default only for wallpaper sources you trust; if you find a security issue, change that wallpaper to Off or Run isolated. Override per wallpaper under Playback → Real-time rendering → Advanced render options → SceneScript: **Fully trusted (compatibility first, default)** = runs on the main thread and scripts get the renderer page's privileges; **Run isolated (experimental)** = restricted Worker sandbox (known compatibility gaps: dynamic text font size, pointer state, `thisScene.getLayer` / `registerAudioBuffers`, etc.); **Off (static frame only)** = scripts do not run and text stays at its snapshot / bound value. When any mode fails, the engine keeps the rendered static frame and shows diagnostics plus a panel prompt. The choice is stored locally per wallpaper ID and is not imported or exported by appearance / profile presets.

**The frame cache is rebuilt once**: live-frame cache keys carry a pipeline version (`LIVE_FRAME_KEY_VERSION` in `lib/media/frame-store.js`); any change to capture / rendering bumps it, so old artifacts miss and each scene wallpaper captures one fresh frame — **expected, not a regression**. Orphans are reclaimed after startup (`lib/media/frames-orphan-sweep.js`): at most 2 GiB per run, and the sweep is skipped entirely when sources cannot be read, so it never over-deletes.

## If something breaks

| Symptom | Where to look / how to recover |
|---|---|
| Install rejected by the version gate | Raise the kernel to the `engines.dsh` floor first. If you accept the risk, grant the exact-version exemption the host error describes — an untested host may crash or half-work; not recommended |
| Rope dock / perf floaters missing | On DSH 0.3 you need 1.5.4+ (the `createRoot` entry migration); confirm the plugin version, then check `#dsh-wallpaper-engine-rope-dock` in DevTools |
| Black screen / no wallpaper | The render-source chain and failure memory are in [`HOW-IT-WORKS.md`](./HOW-IT-WORKS.md) |
| Settings blank / frozen | Since 1.5.3 a frozen default tab is dropped and the library is shown; you can still open Settings manually |
| Low FPS / high CPU | Preview concurrency (`DSH_WE_PREVIEW_CONCURRENCY`), "original quality", live-rendering switches; see [`HOW-IT-WORKS.md`](./HOW-IT-WORKS.md) |
| Preview thumbnails empty | Without ffmpeg they return 404 by default; set `DSH_WE_PREVIEW_FALLBACK_ORIGINAL=1` for the old slow-but-works behavior |

**Rule of thumb**: raise the kernel to the floor and update the plugin; **no plugin rollback needed**.

## Compatibility and verification

- The guard chain is defined by `MANIFEST` in `test/run-guards.mjs`; the `scripts` in `package.json` are only entry points.
- The current version is `version` in `package.json`; released versions are on npm / GitHub Releases.
- Live-host baselines are recorded in `.github/harness-baseline.json`, generated by the `harness-compat` workflow.

## Older upgrade steps

Older upgrade steps (including the settings-persistence change) are in [`CHANGELOG.md`](./CHANGELOG.md) and the per-minor volumes under [`changelog/`](./changelog/).
