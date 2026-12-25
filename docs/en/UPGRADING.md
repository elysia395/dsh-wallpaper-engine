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

| Release | In one line | Details |
|---|---|---|
| 1.5.5 | DSH 0.1–0.4 support; three battery modes (saver does not pause); default Background playback mode; seasonal atmosphere and roof pets; richer Workshop downloads; WebWallGL 3.5; optional page-occlusion frame reduction and per-model avatars | [`CHANGELOG.md`](./CHANGELOG.md) §1.5.5 |
| 1.5.4 | DSH 0.3 installs; rope dock and perf floaters restored; wallpaper token is now HMAC (**back up `secret`**); preview failures return 404; idle-away pause; conversation bottom clipping | [`CHANGELOG.md`](./CHANGELOG.md) §1.5.4 |
| 1.5.3 | Three glass brightness tiers; new factory presets; video pauses while Settings is open; original quality becomes opt-in | [`CHANGELOG.md`](./CHANGELOG.md) §1.5.3 |
| 1.5.2 | Four-section Appearance rework; "theme follows wallpaper" removed; `application` wallpapers hidden | [`CHANGELOG.md`](./CHANGELOG.md) §1.5.2 |
| 1.5.0 | Workshop (Steam QR login, DepotDownloader auto-install); delete your own wallpapers | [`CHANGELOG.md`](./CHANGELOG.md) §1.5.0 |

### 1.5.5: what changes after upgrading

> **WebWallGL 3.5.1 update note (2026-12-25, #633)**: WebWallGL 3.5.0's MDL shadow shader made Puppet scenes fail with `MDL shader link failed` and lose the WebGL context on Windows. 3.5.1 restores the shadow-free MDL baseline, makes the shadow shader compile lazily, and falls back to shadow-free rendering or disables shadows after a failure / context loss. This branch now pins `3.5.1`, and the Off / Isolated SceneScript trust modes below are available again.

- **DSH support expands to 0.1–0.4**: this release newly admits the DSH 0.1 line (from `0.1.0-rc.2`, spot-tested through `0.1.7-rc.2`) and DSH 0.4 (from `0.4.0-alpha.1`); 0.5 / 1.0 remain explicitly blocked. On 0.4 the fresh-profile race where the host's asynchronous `dark` preference pulled the glass theme back is fixed; older hosts need not upgrade.
- **Battery policy has three states**: legacy `pauseOnBattery` booleans migrate automatically (`true`→`pause`, `false`→`off`), and the default stays `off`, so existing users see no behaviour change. `saver` only caps the live scene / web render target at 30 fps on battery: it does not pause, change the saved FPS setting or re-encode video, and it restores on AC; `pause` remains under the Auto-pause master switch, while `saver` is independent of it. Appearance presets neither import nor export this key.
- **Background is the default playback mode**: `playbackMode=background` injects no mouse pointer and captures no system audio (wallpapers that need pointer interaction or system-audio spectrum must switch to Interactive); pack BGM and simulated spectrum keep working.
- **Power-saving switch defaults**: the inner-theme "disable inner-shell backdrop blur while live wallpapers play" (`liveShellBlurYield`) defaults to **off**; when enabled it drops the full-screen shell blur during playback and settings-window yield to save GPU. The outer-theme right-sidebar blur switch (`liveGlassBlurYield`) defaults to **off**. Auto-pause's new master and per-source switches default on; scene anti-aliasing still defaults to off and can be set to FXAA / MSAA in Playback settings.
- **Extension and package changes**: the chat mascot and right-sidebar wallpaper entry default on (Enable sidebar UI can be turned off in System); two subpackages are added, `composer-mascots` (roof pixel pets) and `seasonal` (seasonal atmosphere), and the old **`pet-link` subpackage is removed from the release set**. If an old profile still manually pins `dsh-plugin-wallpaper-engine-pet-link`, disable / remove it before restarting so the old rope and the new pets do not both show.
- **Uploads and downloads**: single-file upload limits add 1 / 4 / 16GB tiers, with full-clip frame-cap transcoding disabled on the larger tiers; Workshop gains detailed download tasks, concurrency / limit / network settings and password login (including 2FA), with the old QR flow still available.
- **Other defaults and behaviour**: wallpaper properties can load named presets saved in WE; conversation-bottom clipping stays on by default and can be disabled in Appearance; the Workshop task panel can be hidden from advanced download settings. Two optional features default **off**: "lower the scene frame rate automatically for covered panels" (`pageOcclusionEnabled`) and per-model assistant avatars (`avatarModelEnabled`). The original Linux X11 `pauseOnCovered` switch keeps its meaning and default, and the historical model attribution of already displayed messages still cannot be reconstructed after reloading a conversation.
- **SceneScript is compatibility first (WebWallGL 3.5)**: this release upgrades the engine to 3.5.1 (originally 3.5.0 in 1.5.5, then the unreleased branch moved to the 3.5.1 fix for its MDL regression), which changes the `scriptTrust` default to `off`. For compatibility first, this plugin passes `trusted` explicitly by default — script behaviour for dynamic text / interaction after upgrading matches the previous release (and Wallpaper Engine). Use this default only for wallpaper sources you trust; if you find a security issue, change that wallpaper to Off or Run isolated. Override per wallpaper under Playback → Real-time rendering → Advanced render options → SceneScript: **Fully trusted (compatibility first, default)** = runs on the main thread and scripts get the renderer page's privileges; **Run isolated (experimental)** = restricted Worker sandbox (known compatibility gaps: dynamic text font size, pointer state, `thisScene.getLayer` / `registerAudioBuffers`, etc.); **Off (static frame only)** = scripts do not run and text stays at its snapshot / bound value. When any mode fails, the engine keeps the rendered static frame and shows diagnostics plus a panel prompt. The choice is stored locally per wallpaper ID and is not imported or exported by appearance / profile presets.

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
