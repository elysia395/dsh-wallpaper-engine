# Upgrading

> **中文**: [`../UPGRADING.md`](../UPGRADING.md)（与本文同源：改一处请同步另一处）


### Current version requirements

The suite requires **Node.js >=22.12.0 and DSH 0.2/0.3 (including 0.2.0-rc.1+ and 0.3.0-rc.1+)** and no longer contains a bundled pet or Electron. DSH 0.1 is outside the supported range. **Version floors are governed by `engines` in `package.json`** (`engines.node` / `engines.dsh`).

Close the host, update the entire checkout, and rerun the [source installer](../../README.en.md#quick-start). Registry package-name commands cannot fetch unpublished changes. The npm channel only applies after all nine release packages have been published.

Disable the old built-in pet bundle before upgrading. The installer does not delete old profile dependencies or data. Remove `dsh-we-pet-builtin` explicitly through the target host's package manager. Install an official pet build with `petApi7340` and the public control APIs separately; restore old file patches from backups or reinstall the official package. Wallpaper remains usable without a pet.

Older upgrade steps are in [`CHANGELOG.md`](./CHANGELOG.md); installation and upgrade of the current version follow only the requirements above.

### The correct update order

1. **Bring the DSH kernel to the `engines.dsh` floor in `package.json` first** (currently the DSH 0.2/0.3 kernel, including 0.2.0-rc.1+ and 0.3.0-rc.1+): on the official desktop (DeepSeek Harness) check for updates via the top-bar version info, or grab the installer from [GitHub Releases](https://github.com/anywhere-labs/dsh-desktop/releases);
2. **Then update this plugin**: `dsh plugin --profile web add dsh-plugin-wallpaper-engine` (or click update in the plugin market);
3. **dsh-better-sidebar has no version requirement**: if installed, bringing it to the latest (`dsh plugin --profile web add dsh-better-sidebar@latest`) is still a good idea.

> 💡 Also update your **other DSH plugins at the same time**: older plugins may fail to load outright on
> the new kernel (an old dsh-better-sidebar was observed misbehaving due to API changes).

### If anything breaks after updating

Bringing the kernel to the `engines.dsh` floor and dsh-better-sidebar to the latest restores everything —
**no plugin rollback needed**.

### Update notice

The plugin shows a one-time in-app notice per release; missing it is harmless.

### 1.5.4: what changes after upgrading

- **DSH 0.3 installs**: `engines.dsh` accepts the 0.2/0.3 lines; 0.3.0-rc.1 is no longer rejected by the install gate. 0.4/1.0 remain explicitly blocked instead of being allowed untested.
- **DSH 0.2 is unaffected**: the React peer accepts both 18 and 19, covering React 18.3.1 on 0.2.0-rc.1 and React 19 on 0.3.
- **Rope dock and performance floaters are restored**: DSH 0.3 moved `createRoot` to `react-dom/client`; wallpaper layers, glass, the right-bar tab and Settings all passed live regression.
- **Web wallpapers no longer start black**: the real first frame is cached and theme sampling can run; pure DOM/CSS pages still report that no frame can be captured.
- **Web wallpapers share the frame panel**: live preview, recapture, clear, frame source and custom frames now match scene wallpapers; clear-versus-in-flight-capture races are fixed.
- **Wallpaper tokens are now unguessable hashes (back up the data directory)**: the `/scene-files` token moves from `base64url(path)` to an HMAC under `<data dir>/secret`, so no web page can enumerate, read or write local wallpapers. The first start after upgrading migrates the old `userProps` and `web-storage` keys; **include `<data dir>/secret` in your backups** — losing it only breaks key association for old properties / web state (data is not deleted).
- **Thumbnail failures now return 404**: on machines without ffmpeg, cards stay empty instead of falling back to the original image (one 43 MP decode ≈173 MB RGBA). Set `DSH_WE_PREVIEW_FALLBACK_ORIGINAL=1` for the old "slower but usable" behaviour; cold-cache thumbnails run one at a time by default (`DSH_WE_PREVIEW_CONCURRENCY` scales it).
- **Desktop-shell idle yield (Windows only)**: a new `GET /idle` stops live rendering, video and scene BGM at the power plan's display-off threshold or on lock, and resumes on return. Not enabled on non-Windows (`supported:false`); on the standalone Node host `locked` is always false, so locking waits for the idle threshold.
- **Conversation bottom cut**: with a wallpaper active, the message flow's bottom edge is clipped above the composer top (`clip-path`); it is restored when scrolled to the bottom or when the wallpaper is off. This replaces the host gradient that the wallpaper makes transparent.
- **Web-wallpaper state survives restarts**: layout / favourites in `localStorage` are persisted by the host under `<data dir>/web-storage/`; the strict sandbox is unchanged and `sessionStorage` stays per session.

### 1.5.3: what changes after upgrading

- **Glass tone for old presets and saves**: presets exported before 1.5.2 without a `glassScheme` key read as "follow appearance"; v8-and-earlier stored blobs that carry a version get `auto` from the migration. Anything that spells out dark / light is untouched, and new users keep dark glass. The three options live under Appearance → Theme mode → Advanced.
- **One factory preset was swapped**: "For light wallpapers" replaces "Readability first" (the factory set stays at eight), and "翠色晨纱(beta新外观)" is renamed "翠色晨纱"; anyone who applied the old one keeps their settings.
- **The default settings tab may change**: if a tab ever froze, it is no longer restored on the next launch — the picker falls back to the wallpaper library (clicking it manually still works).
- **Video wallpapers pause while the settings window is open**: playback resumes the moment it closes; image / web / scene wallpapers keep playing but the full-screen mask drops to `blur(2px)`.
- **Theme bases take over the glass tint**: with a non-"pure official" base the "glass colour" row becomes disabled; saved values are kept and restored when switching back to "pure official".
- **Workshop download history keeps only the latest 50** finished / failed tasks (running / queued tasks are untouched).
- **New switches, off by default**: transparent settings cards (`glassSettingsCardsClear`), transparent settings-window background (`glassSettingsWindowClear`), code-block banner native surface / no stick (`codeBannerNative` / `codeBannerUnstick`). The Beta bottom status strip (`glassBetaStatusDock`) is on by default and only applies with Beta inner-rounded glass.
- **Raw scene quality is an explicit opt-in**: the default `auto` is byte-identical to before; choosing raw quality costs real frames at 4K under software rendering (the reporter measured ~14fps).

### 1.5.2: what changes after upgrading

- **Appearance entries are reorganised**: the Appearance tab (settings page and sidebar) now has four sections (Theme colours / Glass corners / Typography / Beta); glass becomes a standalone theme, and Beta adds single-layer inner-rounded glass plus six theme bases.
- **"Theme follows wallpaper" is removed**: its old setting key no longer has an effect; the glass theme is restored idempotently after the host settings load.
- **Entries are locked, values preserved**: in light/dark mode the glass-corner and Beta entries cannot be opened; in glass mode the conversation veil is locked; with Beta on the theme-mode card is fenced. Switching back restores the previous values.
- **Default changes**: the thinking indicator is on by default (turn it off to restore the DSH native indicator); assistant reply bubble is off by default; conversation veil defaults to 0.
- **`application` wallpapers are no longer listed**: part of the security hardening; untrusted wallpaper packs are rejected before install, and uploads check the real file type.
- **Beta needs a recent Electron / Chromium** (`color-mix`, `:has`, SVG `<mask>`); older hosts may not render the inner-radius / theme-base effects.

### 1.5.0: what to prepare for the Workshop

- **A Steam sign-in is required**: the first Workshop download asks you to scan a QR code (you can also scan it in a terminal window); after signing in once, later downloads skip the prompt, and the credential is stored in the plugin data directory.
- **The download tool is auto-detected / installed**: an existing DepotDownloader is used as-is (`DSH_DEPOTDL_PATH` can point at it); otherwise the plugin walks you through installing one and verifies the sha256 registered for that release — do not bypass the check on failure.
- **No need to disable accelerators**: the plugin loads the system root certificates before going online; if `fetch failed` persists, compare with `DSH_WE_SYSTEM_CA=0` to see whether it is a certificate-adaptation problem.
- **The data directory is no longer tightened**: saving Steam credentials only tightens the credential file itself and dedicated private directories, never the plugin data directory (the regression that broke those permissions never shipped in a release).

### What changes after the upgrade (frame cache / live rendering)

- **The frame cache is invalidated once**: cache keys are prefixed with a pipeline version (currently
  `LIVE_FRAME_KEY_VERSION = 'lf2'`; source of truth: `lib/media/frame-store.js`), and any change to the
  capture / live-render logic bumps it — after a bump nothing under `~/.dsh-wallpaper-engine/cache/frames/`
  hits any more, and each scene wallpaper is captured afresh. **This is expected, not a regression**. The
  same directory also holds the scene's embedded video (`sv1_*.mp4`) and packaged audio (`sa1_*`), each
  with its own prefix.
- **Stale products are reclaimed automatically on the next start**: three seconds after startup an orphan
  sweep runs (`lib/media/frames-orphan-sweep.js`). It enumerates every scene source (the Steam library and
  the storage-location directory), recomputes the cache keys and deletes only products that can **never be
  hit again** (source deleted, source mtime changed, or key-version prefix expired). The sweep is
  **conservative**:
  - if any source cannot be read (enumeration / stat failure) ⇒ **the whole round is skipped**, leaving the
    garbage rather than deleting something in use; the same applies when a Steam library or the
    storage-location directory is **offline / the drive is unplugged / temporarily unreadable**
    (cleanup is only delayed — the next round after it comes back will collect it);
  - each round has a **deletion cap** (2 GiB by default): it stops once the cap is used up and the
    remaining orphans are reclaimed on a later start, so a huge directory cannot stall startup by
    deleting tens of thousands of files at once;
  - `cache/live-frames/` (the start-up placeholder for web wallpapers) is **never touched** — its keys carry
    no mtime and it is overwritten in place, so sorting by "least recently re-captured" would delete exactly
    the copy most likely still in use;
  - files you put into `cache/frames/` yourself, and products under a future version prefix, are **left
    alone**.
- **Live rendering needs WebGL2**: after upgrading, scene / web wallpapers render live through WebWallGL by
  default (「场景实时渲染」/「网页实时渲染」, on by default). Without WebGL2, or with a broken GPU driver, once
  the renderer page's first-frame budget runs out it **degrades silently** to the
  「embedded MP4 → live capture → custom frame → empty state」 chain (before the first frame the
  **author's preview** stands in and only a missing preview leaves it honestly blank — no black screen).
  (A **loose `scene.json` directory also renders live**: the renderer judges the form from
  `project.json`'s `file` suffix, so a whole-package `scene.pkg` is no longer required.)
- **Live rendering is on by default** (`sceneLive`) — nothing to do after upgrading.

### Compatibility verification

- The live-rendering chain has offline verification (`test/verify-scene-live.mjs` and more,
  `npm run verify`).
- **Which steps the guard chain contains is governed by `MANIFEST` in `test/run-guards.mjs`** (the
  `verify` / `verify:docs` / `smoke` entries in `package.json` are only sleeves pointing at that runner;
  `package.json`'s `scripts` are not the list). This file does not enumerate them.
- **The current version is whatever `package.json`'s `version` says (published versions: see the npm
  package page / GitHub Releases).**

### Settings persistence: moved to a host-side file (v0.4.0)

**Since v0.4.0 every setting (selected wallpaper, accent, transparency, layout, rotation, hidden list,
playback speed/flip, …) lives in a host-side file instead of browser localStorage.**

- **Where**: `~/.dsh-wallpaper-engine/config.json` (the same file that stores your upload directory).
- **Why**: localStorage is isolated per "origin + port", and **DSH Desktop picks a random port on every
  start** — so each launch looked like a brand-new store and every setting reverted to default. A host-side
  file is port-independent.
- **Benefits**: restarts, port changes, cleared browser data, a different browser or a private window no
  longer lose your settings.
- **Migration**: settings previously kept in localStorage are **migrated automatically on first start**.
- **Behaviour change**: several browsers on the same machine now **share one config** (they used to be
  separate); rolling back to an older version still reads the localStorage copy, so nothing is lost.
- **Writes**: debounced automatically; a corrupt file falls back to defaults and is **never overwritten**.
