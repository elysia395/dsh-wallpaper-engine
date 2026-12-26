# Troubleshooting

> **中文**: [`../TROUBLESHOOTING.md`](../TROUBLESHOOTING.md)（与本文同源：改一处请同步另一处）


## "I changed the plugin and nothing happens at all" — separate the **client half** from the **host half** first

This one is specifically for "I changed the code, refreshed the page, and the behaviour is byte-for-byte
the same" (measured in practice: a large-scene first-frame-timeout fix looked like it had no effect, when
in fact the **host half had never reloaded**). The two halves load in completely different ways:

| Half | Where it comes from | When it takes effect |
|---|---|---|
| Client half (`lib/client.js` / `src/**`) | The host serves the **built artifact** as a static asset to the page | **Refreshing the page** is enough (the `client-boot` build marker in diagnostics changes) |
| Host half (`lib/index.js` / `lib/routes/**`) | `apply(ctx)` runs **once** when the DSH process starts, then lives in memory | You **must restart that host** (the official `DeepSeek Harness` and the community `DSH Desktop` are **two separate processes**, each loading its own copy) |

Four on-the-spot checks (all on local 127.0.0.1; any one of them settles it):

```powershell
# 1) Only a new host has this route: 200 = new code running, 404 = the host is old
curl.exe -s -o NUL -w "%{http_code}`n" "http://127.0.0.1:<GUI port>/wallpaper-engine/scene-payload-progress?token=x"
# 2) Only a new host's inventory has scenePkgBytes (the large-package first-frame budget scales by it)
(Invoke-WebRequest "http://127.0.0.1:<GUI port>/wallpaper-engine/inventory").Content | Select-String scenePkgBytes
# 3) Timestamp comparison: build-stamp.at is when the CURRENT host ran apply; earlier than the source mtime => the host did not reload
Get-Content "$env:USERPROFILE\.dsh-wallpaper-engine\build-stamp.json"
Get-Item  <repo root>\lib\index.js | Select-Object LastWriteTime
# 4) Process start time: the host process started before you edited the file => it holds the old module in memory
Get-Process 'DeepSeek Harness','DSH Desktop' | Select-Object ProcessName,Id,StartTime
```

Two easy misreadings, while we are here:

- **The plugin directory is usually a junction** (`~/.dsh/profiles/<profile>/node_modules/dsh-plugin-wallpaper-engine → the workspace`),
  so "the file is already new" does **not** mean "memory is new" — what matters is the **load moment**, not the file contents.
- **The panel line "live render failed (…) fell back automatically" comes from persisted failure memory**
  (`settings.sceneLiveFailures` in `config.json`) and says nothing about whether a frame was produced *this* time.
  After a pipeline change (new bundle / the host starting to expose a scene media origin) the client **invalidates it once**
  (see [`CHANGELOG.md`](./CHANGELOG.md)); on older versions you must toggle "scene live render" off and on to clear it.

### Install failure: `ERR_PNPM_UNEXPECTED_VIRTUAL_STORE`

`dsh plugin --profile web add ...` forwards the command to **pnpm**. If you see this error:

```text
[ERR_PNPM_UNEXPECTED_VIRTUAL_STORE] Unexpected virtual store location
dsh: pnpm failed in profile directory C:\Users\xxx\.dsh-desktop\profiles\web
```

**This is not a problem with the plugin itself** (any plugin would fail the same way) — the pnpm
dependency state of that profile directory has gone stale. pnpm stores the virtual-store path
(an absolute path) in `node_modules\.modules.yaml`; if the profile directory was **moved / copied /
restored from a backup**, or the pnpm version / `virtual-store-dir` config changed, the recorded path
no longer matches, so pnpm refuses to install anything into that profile.

**Fix (Windows PowerShell):**

```powershell
# 1) Quit the DSH desktop app first
# 2) Remove the profile's dependency directory (only node_modules — config / installed plugin names are kept)
Remove-Item "$env:USERPROFILE\.dsh-desktop\profiles\web\node_modules" -Recurse -Force
# 3) Reinstall this plugin
dsh plugin --profile web add dsh-plugin-wallpaper-engine
```

> Deleting just `node_modules\.modules.yaml` also works (pnpm recreates it and continues); removing
> the whole `node_modules` is more thorough. If `.dsh-desktop` is touched by OneDrive / cloud sync /
> migration tools, add it to the sync exclusion list to avoid a recurrence.

### Install failure: `ERR_PNPM_GIT_DEP_PREPARE_NOT_ALLOWED`

```text
[ERR_PNPM_GIT_DEP_PREPARE_NOT_ALLOWED] ... The git-hosted package "dsh-plugin-wallpaper-engine@0.6.8"
needs to execute build scripts but is not in the "allowBuilds" allowlist.
```

**You used a `github:` install form** (e.g. `dsh plugin --profile web add github:elysia395/dsh-wallpaper-engine`).
The client artifact `lib/client.js` is **not committed**, and no build script runs at install
time (pnpm 11 blocks build scripts of git-hosted packages by default for supply-chain safety) — so a
`github:` direct install ships no client half and is not supported. Use the **npm package name**
instead (the published tarball is built at packaging time; no compile-time build is needed):

```sh
dsh plugin --profile web add dsh-plugin-wallpaper-engine
```

> If your plugin hub (dsh-plugin-hub) generated a `github:` command, upgrade it to the **latest version** — the
> new version auto-resolves the npm package name and switches to the npm channel.

### Install failure: `generation peer validation failed: @deepseek-ai/dsh-client-runtime does not resolve`

> Only affects **plugin 1.5.5 and earlier**. Those versions declared
> `@deepseek-ai/dsh-client-runtime` under `peerDependencies` even though it was marked
> optional. DSH 0.3 no longer ships that package, and the desktop pre-install peer check is
> package-level and ignores optional, so it rejects the update. Newer versions remove it
> from `peerDependencies` / `peerDependenciesMeta`; upgrade the plugin — this error does
> not require a DSH upgrade or downgrade.

```text
generation-install: installed in 436ms
generation-install: generation peer validation failed: @deepseek-ai/dsh-client-runtime does not resolve from the installation closure
```

**The current plugin's only install version gate is `engines.dsh`** (the runtime does not
use the package above). Take the current range from the manifest (check with
`node -e "console.log(require('./package.json').engines)"`) and compare `dsh --version`
against it. The real incompatibility is a kernel below the `engines.dsh` floor (e.g. an old
DSH Desktop / the `0.1.x` line). This is not a network / mirror / pnpm-state problem.

**If `engines.dsh` is not satisfied: upgrade the host first, then install** (both steps):

```sh
# 1) Bring the DSH kernel to the engines.dsh floor (updating the official desktop app
#    to the latest is enough). Self-check: `dsh --version` is within engines.dsh
dsh --version
# 2) Install again
dsh plugin --profile web add dsh-plugin-wallpaper-engine
```

> "The desktop app says v0.10.0" is the **app's own** version number, not the bundled **DSH core**
> version — the verdict comes from `dsh --version`, compared against `engines.dsh` in `package.json`;
> if it is below the floor, upgrade the kernel first.

### Symptom → where to look first

| Symptom | Check first |
|---|---|
| The panel shows 「宿主里没有字体集路由…」「宿主里没有本机字体路由…」 or 「宿主返回 404 / 405」 | The host is stale: **host-side code loads once at startup**, so a page refresh only swaps the client bundle. **Restart DSH** (`dsh web` again, or quit and reopen the desktop app). Two self-checks: ① `~/.dsh-wallpaper-engine/build-stamp.json`'s `at` must be later than `lib/index.js`'s mtime; ② search `diag/http.jsonl` for `fontsets` / `system-fonts` — **zero hits** means the request never reached the plugin (a bare status code can only come from another layer) |
| A locally installed font picked in 「默认字体 / 终端字体」 makes **no visible difference at all** (special characters are still boxes) | First read that row's status note: 「已略过 N 个本浏览器取不到的字体名」 means some names were filtered out — **a family name listed by the OS is not necessarily one the browser can match** (`Apple Color Emoji` / `Symbol` / `Zapf Dingbats` / `Apple Braille` are system-reserved, and `苹方-繁` / `黑体-繁` are another spelling of the same font). For TC/HK variants pick the **canonical** name (`PingFang TC` / `Heiti TC` are both there). If individual **characters** are still boxes after picking a matchable name, **no installed font covers that code point** (another font will not help) — paste the characters and we can locate it (Nerd Font icons have one separate cause: the font uses v3 code points while the content carries v2 ones) |
| The sidebar's 「控制台 / 终端面板」 font will not change (icons are still boxes) | That panel is `dsh-ssh`'s **xterm**, whose font **only comes from options** and cannot be changed by ordinary CSS rules — we deliver through the `--dsh-ssh-terminal-font` hook it leaves for skins (the 「终端字体」 row covers both terminals: the terminal block in the conversation and this panel). Self-checks: ① after refreshing the page, **reopen the terminal panel once** (it re-resolves the font when constructed / remounted); ② if `terminalFontFamily` is set in `dsh-ssh`'s own settings, **that value wins** — clear it so our hook takes effect; ③ open DevTools and check whether `body` carries `--dsh-ssh-terminal-font` (missing means the font customisation master switch is off, or that row is set to 「跟随」) |
| A font I know (e.g. `PingFang SC` / `Heiti SC` / `Songti SC`) is missing from the dropdown; only Chinese names like 「苹方-简」 appear | On macOS **one font has two names**: `system_profiler` gives the localised name and the plugin's second leg (CoreText) gives the canonical English name, and both go into the list — try the English name (the native dropdown jumps by first letter: typing `Pin` lands on `PingFang SC`). If the English name really is absent, the CoreText leg (`osascript`) is probably blocked or missing; click 「重新扫描」 once and report `source` from `~/.dsh-wallpaper-engine/system-fonts.json` (normally `system_profiler+coretext`; only `system_profiler` means the second leg did not run) |
| The 「默认字体 / 终端字体」 dropdown has no local fonts (only the built-in ones) | Three causes, and the panel speaks to each: ① 「正在读取本机字体…」 = the first scan is still running (on macOS it walks every font, **seconds to tens of seconds**; afterwards it uses the cache); ② 「本机字体读不到：…」 = follow that sentence (usually the "host did not remount" row above); ③ only built-in family keys with **no note at all** = the system really yielded none. Cause ① has a second stage: once the list arrives the row says 「正在校验本机字体…」 for a moment while the browser checks which family names it can actually resolve — that check runs in small slices (issue #496: it used to run synchronously while rendering and froze the whole window), so it shows all names first and narrows them when it finishes. After installing a new font click 「重新扫描」 on that row (**skips the cache** — no need to wait for expiry) |
| The local-font list says it was 「按文件名推测的」 (guessed from file names) | All three authoritative sources (macOS `system_profiler` / Windows PowerShell / Linux `fc-list`) failed, so it fell back to **deriving names from font file names**. The list works, but names may carry a weight suffix (e.g. 「STHeiti Light」) — fix the availability of the tool in the row above and click 「重新扫描」 to get the authoritative family names |
| The settings panel suddenly goes blank / the whole UI whites out | Search the client-exception trace first: `client-error` (the message plus the first three stack frames, all in one diagnostics line). One known class is **React #31** (an array of objects rendered as a child) — the `client-error` text points straight at the line |
| After confirming something (a delete / hide) the wallpaper stays paused and inputs stop responding | A native `confirm` hands focus to its own window, so with "pause on window blur" the wallpaper stops; the modal also blocks the render thread, and the `focus` event on dismissal is not guaranteed to arrive (on older builds only a reload recovered). The occlusion decision is re-checked on a low-frequency timer (`OCCLUSION_RECHECK_MS` in `lib/client.js`) and logs an `occlusion-recheck` line (a lost event heals itself), and deleting a font set uses an in-panel confirmation. On older builds, click the window or switch away and back |
| The wallpaper picker is empty | Wallpaper Engine installed with at least one wallpaper; restart `dsh web` (see [`../../README.beginner.md`](../../README.beginner.md), FAQ 1 — Chinese only) |
| A solid white flash (light grey under the default dimming) when minimizing / restoring the window, and a white taskbar thumbnail | What shows through is the **window base plate**. **Current behaviour**: while a wallpaper is active the root element carries an opaque wallpaper representative colour (picture dominant colour → author scheme colour, `--we-wallpaper-underlay`), so a dropped layer degrades to a tone-matched solid instead of a white flash; becoming visible again also triggers a two-frame re-composite nudge. If it is **still pure white** (no tone at all), the window submitted **no frame at all** at that moment — that is the shell's base plate (the win32 `BrowserWindow` sets no transparent `backgroundColor`) and cannot be changed from the plugin side; please attach the `onscreen` line from the diagnostics |
| Video wallpaper is black / frozen | The card's play button and message: 「播放」 means it is not actually playing — click to retry; an "cannot decode" hint means re-export as **H.264** MP4 |
| A Web (HTML) wallpaper shows nothing but the page background | Web wallpapers render **live** by default (the renderer page loads `/scene-live/` and pulls sub-resources via `/scene-files/<token>/…`). **Refresh the page first**; if it is still blank, restart `dsh web` once (the host route is registered when the plugin loads). To rule the live path out, turn off 「网页实时渲染」 under **Playback → Effects** and check the **compatibility path** (`/wallpaper-engine/media/<token>` — the plain-iframe fallback loading the same entry HTML). On either path, check DevTools → Network: sub-resources should be 200 — report the failing request path if you see 404/403 |
| A web wallpaper turned black / 403 after picking an adapter target | The manual pick in 「System → Advanced → 适配」 **wins over detection**: picking 「原生浏览器」 while running in a desktop client that enforces the capability-header fence makes the web payload switch to the app origin and get rejected with `403`. Switch back to 「自动检测」 (or any desktop target) to recover; the section's status line states what was detected and warns directly when the pick contradicts it |
| A custom upload is not visible | Tick this wallpaper's rating in the **content rating** filter above the grid (uploads without a rating count as Everyone) |
| Scene wallpaper shows a still image | **It should not by default** — scene wallpapers are rendered **live** by WebWallGL (particles / scripts / parallax all animate). First check whether 「场景实时渲染」 under **Playback → Effects** was turned off, and whether a failure reason (first-frame timeout / runtime stall) is shown under that switch: re-enabling it clears the failure memory and retries. Only when live rendering is unavailable does it fall back to the chain (author-embedded MP4 → live capture → custom frame → empty state; before the first frame it shows the **author's preview**, so there is no black screen); browsers without WebGL2 **always** take that chain (a **loose `scene.json` directory does not** — it renders live too) — there, use 「出图来源」 to pick another frame source or import a 「自定义画面」 (see [`HOW-IT-WORKS.md`](./HOW-IT-WORKS.md)) |
| Scene / web wallpaper is black, and after the watchdog budget runs out it falls back to a static frame (or just the poster) | That is the live renderer's **watchdog degrading**: no first frame ⇒ it degrades (and decides, by cause, whether the failure is remembered — see below). Check that the file is readable and the GPU driver works (WebGL2 is required); re-enabling 「场景实时渲染」/「网页实时渲染」 clears the memory and retries. **The first-frame budget is computed from the package size** (`liveFirstFrameBudget()`: base + `scenePkgBytes` ÷ throughput floor, capped by a hard ceiling; constants and formula in `LIVE_FIRST_FRAME_*` / `LIVE_PAYLOAD_FLOOR_BPS` in `lib/client.js`), and **time never counts while payload bytes are still arriving** (the host payload ledger `GET /wallpaper-engine/scene-payload-progress?token=…`, polled by the client heartbeat) — so "a huge package downloading slowly" is no longer misjudged as "cannot render". **When the first frame really does not arrive there are three cases**: ① the ledger says "transferred but not completed" (stalled download / starved by another instance) ⇒ only a **session-local** soft failure, never the failure memory shared by all windows, and it retries after a cooldown (cooldown and retry cap: `LIVE_TRANSFER_RETRY_*`); ② the renderer explicitly reports a load failure (the `liveFail · reason=load … error=…` diagnostic, such as `scene.pkg` `Failed to fetch` after a DSH restart moved the media origin) ⇒ likewise only a session-local soft failure; each automatic retry first refreshes `sceneMediaBase` from inventory so a stale port is never persisted across restarts; ③ the renderer genuinely never produces a frame **and this window has whole-package completion evidence** ⇒ only then is the failure written to disk as a first-frame timeout for that wallpaper; a **runtime stall (no frames while it should be playing) is likewise only a session-local soft failure**, retried after a cooldown. **Current behaviour**: the extraction/compositing chain is not in this repo — the host **only serves a frame that already exists** (otherwise an honest 404 empty state; it neither generates nor prewarms anything) — and the client's pre-first-frame poster takes **live-captured frame → the author's preview → the theme colour**, so **even a wallpaper that never captures a frame is not black before the first frame**. If you still see nothing but a flat colour for a long time, **not even the author's preview** could be read (no preview in the project, or a read failure) — please attach the diagnostics lines |
| A large scene wallpaper (`scene.pkg` of hundreds of MB) repeatedly hits 「首帧超时」, yet the same wallpaper shows up quickly in another window | Classic **starved payload**. Three self-checks: ① are **multiple DSH windows / tabs** open at the same time — each is an independent client instance building its own renderer page (hidden / unplayed instances no longer pull the payload; only the visible one does); ② under 「高级 → 适配」, does `GET /wallpaper-engine/media-origin` **return an address** — the scene payload must use the separate media origin (it is much faster than the app origin, which may not answer for a long time); ③ the `载荷=` field of the `liveFail` line in the diagnostics file: `"served":0,"completed":0` = not a single byte arrived (the transfer never started), `served>0` with `completed=0` = transferred but not finished (starved). Send both lines and we can locate it |
| The frame-rate cap does nothing | It needs ffmpeg (the encoder prefers NVENC, falling back to libx264 software encoding without an NVIDIA GPU); with no ffmpeg at all the feature disables itself (see 「Limitations」 in `../../README.en.md`). The ffmpeg download source and the transcode timeout are tunable via environment variables (see "Frame-rate cap and the media bridge" below) |
| A mid-grey / light slab appears to the right of the conversation area once the right sidebar is closed | The right-panel container keeps its width and only hides its children, while the plugin's frosted background applies to that container in every state (guarded by `verify-host-paint-scope`); workaround: turn off the 「侧栏液态玻璃」 master switch, or drag that session's right-sidebar width to 0 |
| Settings revert after a restart | Settings live in a host-side file (see "Where are my settings stored?" below) — check `~/.dsh-wallpaper-engine/config.json` is writable and that you did not roll back to an older version. Also: a host log line reading 「settings PUT 丢弃了白名单外的键」 means the client's and host's field lists have drifted — please report that line |
| The desktop update fails on "Install and restart" with "did not complete graceful task teardown" | Plugin-side long-lived handles keep the host from exiting: disable the plugin before updating (see "Desktop auto-update fails" below) |

### Terminal output: problems only by default

Host output has three levels whose names are the logger method names:

| Level | Criterion | Shown on the terminal by default |
|---|---|---|
| `error` | breaks the **plugin / DSH / system** (a core capability fails to start, data or processes are damaged, the user must act) | ✅ |
| `warn` | an abnormal condition that **affects what you see** (degradation, fallback, a fence rejection, first-frame timeout, retry, rejected request) | ✅ |
| `info` | everything else (diagnostic detail, per-frame stats, runtime information, the log-side trace of a success) | ❌ |

**Only the first two levels are shown by default** — so "the wallpaper goes black" is silent on the
terminal, while the on-disk record keeps being written. To see the detail (per-texture lines,
heartbeats, the autosize gate, preparation probes…):

```powershell
# Windows PowerShell (this launch only)
$env:DSH_WE_LOG_LEVEL = "info"; dsh web
```

```sh
# macOS / Linux
DSH_WE_LOG_LEVEL=info dsh web
```

Accepted values are `error` / `warn` / `info` (default `warn`; anything else falls back to it).

The **on-disk** channel is still the first place to look (it is unaffected by the terminal gate and
survives the terminal closing):

- `~/.dsh-wallpaper-engine/diag/http.jsonl` — request records, path fences, renderer and client
  reports; at the cap it rotates to `http.jsonl.1` (one generation only, so the directory has a hard cap;
  threshold and line shape are in the `lib/diag-trace.js` file header);
- `GET http://127.0.0.1:<port>/wallpaper-engine/diag-log` — the last batch of renderer / client reports (ring cap and window: see `lib/routes/diag.js`).

Success notices ("wallpaper media origin listening", "scene wallpaper ready") travel on a **separate
channel**: one terminal line, `[wallpaper-engine] … ✔` — the **same prefix as the log lines**, with the
`✔` merely marking "this is a success, not a problem". Not through the logger, without a level, and not
written to disk. It only appears when **stdout is a terminal** — the DSH Desktop host is started by
Electron over a pipe, so `isTTY` is false and Desktop stays quiet by default. To see notices on Desktop,
opt in:

```powershell
$env:DSH_WE_NOTICE = "1"   # set before launching DSH; "0" silences it permanently (including the warn for a failed delivery)
```

---

## Desktop auto-update fails: "did not complete graceful task teardown"

Clicking "Install and restart" fails with:

```text
desktop update: Host did not complete graceful task teardown
(exit null, signal SIGTERM, shutdown acknowledged true, graceful deadline exceeded true)
```

**Why**: the desktop updater needs the host process to exit cleanly first. The plugin keeps a few long-lived resources inside the host process (the media-origin HTTP server and its keep-alive connections, transcoding child processes); any one of them still holding keeps the host past its 10-second graceful-exit window, so the installer gives up on this update.

**The plugin-attributable part is handled**: the media-origin HTTP server and its connections are `unref()`-ed and no longer keep the process alive. The rest lives in the host's `DesktopHost.stop()` shutdown path and cannot be changed here.

**Workaround (measured)**: disable the plugin before updating and re-enable it afterwards.

1. Settings → plugin manager → Wallpaper Engine → **disable**
2. Run the desktop update again
3. Re-enable the plugin once the update is done

**How to confirm it is this one**: the error contains `graceful deadline exceeded true` *and* the same update succeeds first try with the plugin disabled — both together mean it is this, not network or signing.

**Related**: plugin-side residue is handled; the remainder is the host shutdown path.

---

## Workshop downloads: accelerators, certificates and the supply chain

With a "Steam accelerator" such as Watt Toolkit, traffic is intercepted by a local MITM proxy: its root certificate is only installed in the Windows certificate store, while Node trusts just the bundled CAs — outbound requests then fail with `fetch failed` (the real reason hides in the outer error's `cause.code`). Before going online the plugin **loads the system root certificates** (`tls.setDefaultCACertificates('system')`), so normally nothing needs configuring.

| Env var | Purpose | Default / values | When it takes effect |
| --- | --- | --- | --- |
| `DSH_WE_SYSTEM_CA=0` | Turn the system-CA load off (for judging "is this a certificate-adaptation problem?") | Loaded by default; only the literal `0` disables it, any other value loads as usual | Read once on the first outbound request and remembered; changing it later needs a host restart |
| `DSH_WE_NET_TIMEOUT_MS` | Per-request outbound timeout: the browse page uses the value, the details page is fixed at 2× | 30000 (browse 30 s / details 60 s) | Read once when the host starts |
| `DSH_DEPOTDL_PATH` | Use an existing local DepotDownloader, skipping the download / install (first in the detection order; a path that does not exist counts as unset and detection continues in the normal order) | unset | Re-read on every detection (the detection result is cached for 60 s) |
| `DSH_WE_PASSWORD_POLICY` | Steam password persistence policy: `auto` / `never` / `memory-only` (see below) | `auto`; any other value is treated as `auto` | Read once when the host starts |
| `DSH_WE_QR_TTL_MS` | Lifetime of a single in-panel login QR code (DD restarts the clock every time it issues a new code; the "terminal-window QR" fallback has its own fixed 5-minute cap and ignores this) | 75000 (75 s) | Read once when the host starts |

**How the millisecond variables are parsed** (`DSH_WE_NET_TIMEOUT_MS`, `DSH_WE_QR_TTL_MS`, and `DSH_WE_TRANSCODE_TIMEOUT_MS` below): the source evaluates `Number(…) || default` — `0`, an empty string and non-numeric input all fall back to the default; **a negative number is taken as-is** (it will most likely time out / expire immediately), so do not set one.

**"Failed to fetch Workshop details: request timeout", or the list works but has no subscriber counts / tags**: the details endpoint (`api.steampowered.com` POST) occasionally hangs behind an accelerator. The plugin retries once and then **degrades** to the id / title / preview image from the browse page (the result carries `degraded: true`) instead of failing the whole search. If the retry still does not go through, temporarily disable the accelerator and search again.

**Installing DepotDownloader fails with "install package checksum mismatch"**: the plugin verifies the zip against the sha256 registered in `lib/depotdl.js`. A mismatch means upstream re-uploaded the same version asset (or the download path was replaced) — **do not bypass it**: check the [upstream release](https://github.com/SteamRE/DepotDownloader/releases) assets first, then update that table.

**Credentials**: the Steam account name and password live in `<plugin data dir>/workshop-credentials.json`; 0600 on POSIX, and on Windows `icacls` additionally drops inheritance and grants only the current user. The password **never enters a child-process command line** (DD reads it from stdin) and is never sent back to the front end.

**Password persistence policy (`DSH_WE_PASSWORD_POLICY`)**: the plugin has no setting for this — this environment variable is the **only** switch that decides whether the password is written to disk. It is read once when the host starts (`PASSWORD_POLICY` in `lib/download-manager.js`), so **you must restart the host** after changing it; values are case-insensitive and any other value (including an empty string) is treated as `auto`.

- `auto` (default): when the system capability is available the password is stored encrypted — DPAPI on Windows (current-user scope), Keychain on macOS, Secret Service on Linux — and the ciphertext goes into that credentials file; **when encryption is unavailable the password is dropped outright** (only the account name and the token flag are kept, and you must type it again next time); it never falls back to plaintext.
- `memory-only`: the password is **not written to disk**; it is remembered inside the host process only (the host feeds it to DD at download time) and is gone after a host restart or once you clear the account.
- `never`: the password is **neither written to disk nor kept in memory**. While DD's refresh token is still there, downloads stay password-free as usual; once the token expires and DD asks for the password again the host has nothing to feed it, so the task fails and tells you to scan again or type the password. ⚠️ Once enabled, **the first credentials read clears** any password saved earlier (ciphertext / legacy plaintext on disk plus the system keychain entry) — this is irreversible, see the boundaries below.

Three boundaries (all as per the source):

- `never` / `memory-only` **neither read from disk nor decrypt**: only `auto` calls the system capability to decrypt the password in the credentials file (`never` / `memory-only` do not even invoke `unprotectSecret`), so a ciphertext or legacy plaintext already on disk is never decrypted for use.
- `never` additionally **actively clears** the password saved on disk (ciphertext and legacy plaintext) plus the matching macOS Keychain / Linux Secret Service entry **on the credentials-read path**, and logs a warning. This is an **irreversible** destructive action that can happen inside a `/credentials` poll; afterwards `passwordSaved=false` and the panel shows the "No password is stored on this machine — you will be asked for it again when downloading" hint. If you do not want existing on-disk passwords touched, do not use `never` (`memory-only` ignores them without deleting).
- It does not cover DepotDownloader's own login state: after a successful QR or password login, DD writes a **refresh token** into its isolated storage (`<plugin data dir>/depotdl-home`, and on Windows also `%LOCALAPPDATA%\IsolatedStorage`). A token is not a password, but whoever has it can download without one.

**Login messages, by type**: `Steam account or password is incorrect` (InvalidPassword) / `Steam temporarily refused the login (rate limited)` (AccountLoginDeniedThrottle, RateLimitExceeded — wait 30–60 minutes or switch to QR) / `QR code expired (FileNotFound)` / `signed in but unable to persist the session (.NET IsolatedStorage)`. On failure the tail of DD's raw output lands in `<plugin data dir>/workshop-dd-debug.log` (rotated at 200KB) for troubleshooting.

---

## Wallpaper library suddenly empty / download tool shows "not installed" (Windows data-directory permissions)

**Symptoms**: the plugin lists no `up-*` entries (downloaded / custom uploads), the Workshop download tool shows as not installed and uploads error out; yet the files are still in `%USERPROFILE%\.dsh-wallpaper-engine\uploads`, and `config.json` and the settings are intact.

**Cause (already fixed)**: saving Steam credentials used to run `icacls <data dir> /inheritance:r /grant:r <user>:F` on the **entire data directory**. The root became current-user-only and the grant carried no `(OI)(CI)` ⇒ `uploads` / `depotdownloader` / `cache` / `thumbs` … all lost their inherited access, and the host got `EPERM` reading its own directory (both the inventory scan and tool detection treat such failures as "nothing there"). **No files were lost.**

**Recovery** (folder permissions only, file contents untouched; admin PowerShell):

```powershell
$root = "$env:USERPROFILE\.dsh-wallpaper-engine"
takeown /F "$root" /A
icacls "$root" /grant "$env:USERNAME:(OI)(CI)F" /C
Get-ChildItem -LiteralPath $root -Directory | ForEach-Object {
  takeown /F $_.FullName /A
  icacls $_.FullName /grant "$env:USERNAME:(OI)(CI)F" /C
}
```

Refresh the panel (or restart DSH) and the downloaded wallpapers and the download tool come back. **Until you upgrade to a build containing this fix and restart DSH, do not save Steam credentials again**, or the same place will be tightened once more.

## High CPU/GPU while the wallpaper panel is open, or slow first thumbnails

While the panel is open, the video wallpaper's canvas drawing drops to 15fps (the eco tier in
`src/client/media-frame.js`): the panel covers most of the wallpaper, the slowdown is barely noticeable,
and closing the panel returns to 30fps immediately. Thumbnails are generated on demand plus **background
serial warming** — the tail of an inventory rescan pre-generates them; a real request from the panel always
jumps the queue, and an already-warm round neither regenerates nor waits out the breathing gap.

Four environment variables tune it (all `DSH_WE_`-prefixed; the first three are read once when the host
starts, `DSH_WE_PREVIEW_WARM` is re-read on every call):

| Environment variable | What it does | Default |
| --- | --- | --- |
| `DSH_WE_PREVIEW_CONCURRENCY` | Concurrent thumbnail generation gate (clamped to 1–8) | 1 |
| `DSH_WE_PREVIEW_WARM=0` | Turn background thumbnail warming off | on |
| `DSH_WE_PREVIEW_WARM_GAP_MS` | Breathing gap after each **generated** thumbnail (0–5000 ms) | 100 |
| `DSH_WE_PREVIEW_WARM_MAX` | Per-round entry cap (0 = no cap; default follows the inventory) | 0 |
| `DSH_WE_PREVIEW_FALLBACK_ORIGINAL=1` | Serve the original image when thumbnail generation fails (off by default: 404, card stays empty) | off |

To clear a cold cache faster, raise `DSH_WE_PREVIEW_CONCURRENCY` to 4–8 (the default of 1 keeps cold-scroll CPU spikes under 50%, at the cost of a slower first batch); to keep the background away from
ffmpeg entirely, set `DSH_WE_PREVIEW_WARM=0`. Thumbnails live in `<plugin data dir>/thumbs`; deleting that
directory only means they are generated again next time.

## Frame-rate cap and the media bridge: ffmpeg provisioning, transcode timeout and debug switches

The frame-rate cap re-encodes the video on the host side (AV1/NVENC first, falling back to libx264 software encoding without an NVIDIA GPU), and the feature disables itself when no ffmpeg can be obtained; the media bridge (Now Playing / system audio spectrum) starts **lazily** — the middleware is only launched the first time a data route such as `/media-status` is hit. Four environment variables live on these two paths:

| Env var | Purpose | Default / values | When it takes effect |
| --- | --- | --- | --- |
| `DSH_WE_FFMPEG_URL` | Download source for the ffmpeg binary (self-hosted mirror / intranet) | unset = the two built-in sources (npmmirror and GitHub) race in parallel and the first success wins; once set, **only** that one URL is used | Re-read every time a download is actually started; no host restart needed |
| `DSH_WE_TRANSCODE_TIMEOUT_MS` | Hard deadline for one transcode job (all encoder attempts of that job share this one budget) | 900000 (15 min) | Read once when the host starts |
| `DSH_WE_MEDIA_DEBUG=1` | Media-bridge debugging: adds `--verbose` to the middleware child process and forwards its stderr into the host log at `info` level (`中间件: …`) | off; only the literal `1` counts | `--verbose` applies the **next time the child process is started** (host restart / restart after a middleware crash / being woken after an idle stop); the stderr forwarding takes effect immediately |
| `DSH_WE_MEDIA_NO_AUDIO=1` | The media bridge fetches metadata only and never touches system audio capture (no "audio recording" permission prompt) | off; only the literal `1` counts | Re-read on every request, but the backend starts only once ⇒ what counts is the value at the **first media-route request**; changing it later needs a host restart |

**ffmpeg download source**: the value is a **complete URL pointing at the binary file itself** (the plugin does not append a file name). It is only read when a download is really needed — the resolution order is `DSH_WE_FFMPEG` (an explicit executable) → `ffmpeg/ffmpeg(.exe)` next to the plugin → the cache at `<plugin data dir>/ffmpeg/ffmpeg(.exe)` (downloaded only when it is missing or its digest does not match) → system PATH. So when `DSH_WE_FFMPEG` is set, or a cached binary that passes verification already exists, this variable is never read; **delete the cached ffmpeg before switching mirrors**. Whichever source is used, the bytes must match the pinned sha256 of the ffmpeg-static `b6.0` asset for this platform (plus a size ≥ 20 MB and a PE / ELF / Mach-O magic header); a mismatch aborts before anything is executed, and a single source times out after 5 minutes. When every source fails, the reason (URL + error) shows up in the transcode route's 502 detail (`download: …`), after which it falls back to the `ffmpeg` on system PATH; if that fails too you are back to "no ffmpeg ⇒ the frame-rate cap disables itself and the client keeps playing the original file".

**Transcode timeout**: the budget is **per job**, not per encoder attempt (the AV1/NVENC → H.264/NVENC → libx264 tiers share one budget); waiting for the concurrency gate (at most 2 jobs transcoding at once) does **not** consume it — the clock starts when encoding actually begins. On timeout the child is killed, the route answers 502 and the client falls back to the original file. For the parsing rules see "How the millisecond variables are parsed" above.

**Media-bridge debugging**: what `DSH_WE_MEDIA_DEBUG=1` forwards into the host log is `info` level — hidden on the terminal by default (see "Terminal output: problems only by default" above), so use it together with `DSH_WE_LOG_LEVEL=info`; each stderr chunk is truncated to 400 characters.

**Turning system audio capture off**: with `DSH_WE_MEDIA_NO_AUDIO=1` the middleware is started with `--no-audio` and does not subscribe to spectrum events, so `/audio-spectrum` reports `running: false` and the client **does not install the audio bridge** — scene wallpapers keep using their built-in simulated source / in-package audio analysis instead of being fed a screen of zeros; Now Playing and cover art keep working. When the settings have both `audioSource=off` and `mediaIntegration=false` the backend is never started at all, and this variable has nothing to act on.

## Known behaviour boundaries (**not bugs**, but very easy to report as bugs)

All of these are the unavoidable price of one trade-off: **keep the old picture rather than show the base
colour** (plus how far the glass solid base reaches). They are listed here so that a "looks stuck / flashed
for a moment / why is this not see-through" symptom has an explanation.
The criteria are below; readings are in the matching `docs/CHANGELOG.md` entries.

### After switching to a wallpaper: "nothing happened" and the old wallpaper stays

The layer content gate only reveals when the new layer **really has a picture**, or when that level reports a
failure. If the media request **hangs** (neither succeeds nor fails), the new layer keeps waiting and the old
wallpaper stays on screen — what the user sees is "I clicked and nothing happened, and the settings show a
different wallpaper than the screen".

**Current state**: the video channel has a **bounded** fallback — it re-checks every `VIDEO_POSTER_BUDGET_MS`
(see `src/wallpaper/video-layer.js`) and only reveals when something is really on screen; at `VIDEO_STALL_GIVE_UP_MS`
with still no picture it **keeps the old wallpaper** and writes one `video-stall` warn to the diagnostic
archive. **"Release to the theme colour / base colour on timeout" was explicitly rejected** — that is exactly
the shape of the solid-colour bug (the gate releasing while `readyState = 0` ⇒ the user stares at a full block
of base colour for a second or two).

### The first wallpaper after a page load shows a short stretch of base colour

There is **no old layer to hold** at that moment, so the gate is not armed at all ⇒ the base colour is on
screen until the first frame arrives. On that "first wallpaper" path `loadedmetadata` arrives quickly, so the
stretch is short.

**Current state (not done)**: the stretch is still there; the candidate fix (give video wallpapers a **real
still frame** as their face, reusing the existing frame-extraction path) is logged in
[`wip/UNIMPLEMENTED.md`](../wip/UNIMPLEMENTED.md).

### Switching to a "web wallpaper (legacy link)" shows a short white / empty stretch

The gate recognises `iframe.we-live-iframe` via `we-live-on`; a bare `iframe.we-iframe` falls into the
"don't gate" bucket.

**Current state (not done)**: the legacy link can still briefly flash white / empty; the iframe element's own
`load` / `error` fire even cross-origin (`prepareWebProbe` already uses them) — wiring those two signals into the
gate's signal table is logged in [`wip/UNIMPLEMENTED.md`](../wip/UNIMPLEMENTED.md).

### Under glass, third-party overlays without a stable anchor are still translucent

"Opaque base for third-party dialogs" (`floaterSolidBase`, on by default) recognises overlays through **stable
anchors**. The surfaces below carry none of them, so under glass they show the "translucent and frost-free"
look (base alpha ≈ 0.65, `backdrop-filter: none`) and whatever is behind them shows straight through:

- framework-layer containers parented directly to `body` (overlays / drawers / custom menus drawn by
  third-party plugins);
- sticky headers and floating toolbars — persistent overlays with no dialog semantics;
- third-party containers that carry neither a `role` nor one of the existing solid-base rules.

**What we do: only trust stable anchors, never guess class names.** Matching on class names bakes third-party
internals into this plugin — it silently stops working the day they rename a class, and it hits unrelated
panels that happen to share the name. There are three anchor paths (all gated by the same `floaterSolidBase`
switch):

1. **ARIA surfaces**: `role="dialog"` / `role="alertdialog"` and `aria-modal="true"` (covers overlays that put
   dialog semantics on `aria-modal` without a `role`);
2. **User declaration**: add the overlay's CSS selector to "Extra frost targets" (`extraGlassSelectors`) — if
   the surface can **only fall back to native** under glass (e.g. `position: static`, so it cannot be glassed
   safely), the runtime tags it with `data-we-solid-base` and the glass CSS then gives it a solid base
   (`--we-readability-base` + no `backdrop-filter`);
3. **Plugin-provided anchor**: a third-party plugin's root node can carry `data-we-solid-base` directly as a
   stable anchor (this plugin only trusts anchors, never the other side's class names or internals); host
   dialogs keep using the native fallback via `data-we-host-dialog`.

**Boundaries**: all of the above apply only while "Give third-party plugin dialogs a solid base" is on (default
on); turning it off returns every overlay (ARIA dialogs included) to the host's native translucent look. Anchors
are written and restored in pairs — removing the selector, the surface becoming glassable again, a row-level
toggle remount, or dispose all clear it, so no residue is left. Undeclared surfaces without an anchor stay as
they are (the cost of not guessing); workarounds:

- turn off "Give third-party plugin dialogs a solid base" ⇒ every overlay goes back to the host's native
  translucent look;
- if an overlay merely "has no frost" rather than "too see-through to read", add its selector to "Extra frost
  targets" — that adds the blur channel, **not** a solid base.
