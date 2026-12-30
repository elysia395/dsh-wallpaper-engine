/**
 * dsh-wallpaper-engine — host half type surface.
 *
 * The host plugin contributes no public Cordis services and registers no model
 * tool. It serves 60 same-origin HTTP routes through `ctx.webServer` and unwinds
 * them on unload; `docs/ROUTE-INDEX.md` is the generated table of those routes
 * and stays authoritative for their paths and handlers.
 *
 * Exactly one of those routes leaves the machine: `GET /wallpaper-engine/star-count`
 * fetches the repository's star count from the public GitHub API (read-only, no
 * credentials, 10-minute cache plus an on-disk fallback). Everything else serves
 * local data — including `GET /wallpaper-engine/about-qr/<file>`, which hands out
 * the two contact QR codes shipped in `lib/about/` (whitelisted names only).
 *
 * `webServer` is a HARD dependency, declared by `inject` below: the Loader waits
 * for the HTTP server to mount before running this plugin, and a profile with no
 * HTTP server does not load the bundle at all. `ctx.webServer` is read directly
 * at mount time; it is never reached through `ctx.get`.
 */

import type { Context } from '@deepseek-ai/cordis';

/** URL-source bookkeeping for an imported image wallpaper (`up-*` single-file upload). */
export interface WallpaperUrlSource {
  /** `bing` = built-in daily source; `url` = user-pasted direct image URL. */
  kind: 'bing' | 'url';
  /** Original URL for `url`; today's image URL for `bing`. */
  url: string;
  /** Bing market (`zh-CN`, ...); empty for plain URLs. */
  market: string;
  /** Last successful fetch (ISO 8601), or empty. */
  lastFetchedAt: string;
  /** Last attempt, successful or not (ISO 8601), or empty. */
  lastAttemptAt: string;
  /** Last failure reason kept for the panel; empty on success. */
  lastError: string;
  /** Bing copyright / attribution text; empty for plain URLs. */
  attribution: string;
}

/** One normalized Wallpaper Engine project (or upload) as served in the inventory. */
export interface WallpaperDescriptor {
  /** Entry id: Workshop id, project folder name, or `up-*` / `up-dir-*` for uploads. */
  id: string;
  /** Display title: project.json title, uploads/.meta.json title, or the id as fallback. */
  title: string;
  /** Kind assigned by the enumerator: 'scene' | 'video' | 'web' | 'application',
   *  plus 'image' for a single-file upload or a WE picture / slideshow project. */
  type: string;
  /** Wallpaper Engine content rating from project.json (or uploads/.meta.json), or null. */
  contentrating: string | null;
  /** Image URL import record (Bing daily / user-pasted URL), or null for local entries.
   *  The image itself is a regular custom upload; this record only drives the badge,
   *  manual refresh and the once-a-day Bing refresh. */
  urlSource: WallpaperUrlSource | null;
  /** Real pixel width for image / video entries (read from the file header / MP4
   *  tkhd), or null when the format has no fixed size (scene / web) or the probe
   *  failed. The orientation filter compares width with height. */
  width: number | null;
  /** Real pixel height for image / video entries, or null (see width). */
  height: number | null;
  /** Whether the entry has playable media (video/web/image, or any single-file upload). */
  playable: boolean;
  /** Served media URL (`/wallpaper-engine/media/<token>`), or null. */
  media: string | null;
  /** Real container suffix of the media file, lower-case and without the dot (e.g. `mp4`),
   *  or null. The media URL is token-shaped and carries no extension, so the client's
   *  "the browser can play this natively" decision (skip the frame-rate-cap re-encode)
   *  has no other way to know the container. */
  mediaExt: string | null;
  /** Number of images in a picture project's slideshow (0 for every other kind, and for a
   *  single-image project). The client only builds the crossfade layer when this is ≥ 2. */
  slideCount: number;
  /** Served slideshow manifest URL (`/wallpaper-engine/slides/<token>`, token = the cover
   *  image's media token), or null when the entry is not a multi-image picture project.
   *  The response lists every image in the project directory in natural sort order. */
  slidesUrl: string | null;
  /** Slideshow interval declared by the project (`project.preset.imageswitchtimes`), in
   *  milliseconds, or null. The user setting `pictureSlideSeconds` (0 = follow this) wins. */
  slideIntervalMs: number | null;
  /** Served preview URL (`/wallpaper-engine/preview/<token>`; uploads without a
   *  preview image fall back to `/wallpaper-engine/video-preview/<token>`), or null. */
  preview: string | null;
  /** Scene static-frame URL (`/wallpaper-engine/scene-frame/<token>`), or null. */
  frameUrl: string | null;
  /** Load-time placeholder colour derived from WE's schemecolor (`rgb(r, g, b)`), or null. */
  schemeColor: string | null;
  /** Whether WebWallGL can live-render this scene (a packed pkg, not a loose scene.json). */
  sceneLive: boolean;
  /** Scene main-file token for the live renderer (`sceneLive` only), or null. */
  sceneLiveSrc: string | null;
  /** `scene.pkg` size in bytes (0 when it cannot be measured). The client scales its
   *  first-frame watchdog budget by it — the first frame cannot exist before the whole
   *  package has arrived, and measured packages reach 336 MB. */
  scenePkgBytes: number;
  /** Scene embedded-animation MP4 URL (`/wallpaper-engine/scene-video/<token>`); null
   *  until the probe confirms the pkg really carries an MP4. */
  sceneVideo: string | null;
  /** Scene packaged-audio URL (`/wallpaper-engine/scene-audio/<token>`), or null. */
  sceneAudio: string | null;
  /** Whether a user-supplied static frame replaces the extracted one. */
  hasCustomFrame: boolean;
  /** Whether the web live render applies to this entry (entry HTML present). */
  webLive: boolean;
  /** Full entry URL the web renderer loads (`/wallpaper-engine/scene-files/<token>/<name>`), or null. */
  webLiveSrc: string | null;
  /** Served project.json URL for the properties panel (`/wallpaper-engine/props/<token>`), or null. */
  propsUrl: string | null;
  /** Automatic web first-frame cache URL (`/wallpaper-engine/live-frame/<token>`), or null. */
  liveFrame: string | null;
}

/** A Wallpaper Engine playlist read from `config.json`. */
export interface PlaylistDescriptor {
  /** Stable identifier derived from the Wallpaper Engine profile and index. */
  id: string;
  /** Playlist name shown in the picker. */
  name: string;
  /** Wallpaper Engine ordering mode (`sequence` or `random`). */
  order: 'sequence' | 'random';
  /** Wallpaper Engine delay in seconds, when present. */
  delay: number | null;
  /** Inventory ids in the playlist order. */
  wallpaperIds: string[];
  /** Number of resolved entries in the playlist. */
  total: number;
  /** Number of resolved Video/Web entries. */
  portableCount: number;
  /** Number of config entries that could not be matched to the inventory. */
  unresolvedCount: number;
}

/** One folder from Wallpaper Engine's own "Installed" tree (`config.json` `general.browser.folders`). */
export interface WallpaperFolderDescriptor {
  /** Stable identifier derived from the Steam profile and the folder's name trail. */
  id: string;
  /** Folder title as shown in Wallpaper Engine. */
  name: string;
  /** Inventory ids that belong directly to this folder. */
  wallpaperIds: string[];
  /** Number of resolved entries in the folder. */
  total: number;
  /** Number of entries WE still lists but the inventory could not resolve (uninstalled / unsubscribed). */
  unresolvedCount: number;
  /**
   * Resolved ids of this folder **including every subfolder** (deduped). Selecting a parent
   * folder in the picker filters by this union: Wallpaper Engine's tree is "parent contains
   * children", so a parent that only holds subfolders must not come out empty.
   */
  deepWallpaperIds: string[];
  /** Unresolved entries of this folder **plus every subfolder**. */
  deepUnresolvedCount: number;
  /** Nested folders (Wallpaper Engine allows subfolders). */
  subfolders: WallpaperFolderDescriptor[];
}

/** Shape returned by GET /wallpaper-engine/inventory. */
export interface Inventory {
  /**
   * Absolute Wallpaper Engine **install root**, or null when not found. This is the directory
   * holding `projects/` and `config.json` — **not** wherever the executables happen to live:
   * classic builds keep `wallpaper32.exe` at the root, current builds ship it one level down in
   * `distribution\` (next to `version.json`), and the probe accepts both layouts.
   */
  installDir: string | null;
  /** Absolute upload directory (env → config.json → default); always a path. */
  uploadDir: string;
  /**
   * Absolute **cache root** in effect (env `DSH_WE_CACHE_DIR` → config.json `cacheDir` →
   * `<data dir>/cache`); always a path. Transcodes / faststart variants / scene frames /
   * video previews / media-bridge caches all live under it. Change it via
   * `POST /wallpaper-engine/cache-dir`; when an env override is set this differs from the
   * persisted value, which is how the UI knows to say "overridden by environment".
   */
  cacheDir: string;
  /** Absolute WE official-assets directory (env / config.json), or null when unset. */
  weAssetsDir: string | null;
  /** Whether `weAssetsDir` currently holds a usable `materials/` tree. */
  weAssetsAvailable: boolean;
  /**
   * Origin (scheme://host:port) of the plugin's own wallpaper media source, for the
   * live renderer's `mediaBase` when rendering a Scene. Empty string means "use the
   * application origin" — native browsers need no second listener, and a failed media
   * source must degrade rather than blank the wallpaper.
   */
  sceneMediaBase: string;
  /**
   * How many WallpaperMachine library roots exist on disk (the macOS Wallpaper Engine port).
   * Kept for legacy clients, which poll the full `/inventory` only when this is > 0. Current
   * clients use `scanSignature` and no longer gate polling on this count.
   */
  wallpaperMachineRoots: number;
  /**
   * SHA-1 signature of every inventory scan root (Steam workshop contents, local projects,
   * WallpaperMachine libraries, plus each root's `visibility.json`), as returned by
   * `GET /wallpaper-engine/inventory?probe=signature` in `{ signature }`. The client polls the
   * lightweight probe and only refetches the full inventory when this value changes.
   * Empty string only from an older host that does not emit the field.
   */
  scanSignature: string;
  /**
   * SHA-1 revision of the assembled inventory content (wallpapers, playlists, folders), returned
   * by the probe as `revision`. It complements `scanSignature`: in-place edits inside an existing
   * project do not change the scan-root signature, but do change this value after background
   * revalidation. The client refetches when either value differs from its last full inventory.
   * Empty string only from an older host that does not emit the field.
   */
  inventoryRevision: string;
  /** Total entries: installed WE wallpapers plus custom uploads. */
  total: number;
  /** Number of entries with playable media. */
  portableCount: number;
  /** All installed entries. */
  wallpapers: WallpaperDescriptor[];
  /** Saved Wallpaper Engine playlists available for scoped rotation. */
  playlists: PlaylistDescriptor[];
  /**
   * Wallpaper Engine's own "Installed" folders (read-only mirror of `config.json`
   * `general.browser.folders`). Empty array when the user never created a folder.
   */
  folders: WallpaperFolderDescriptor[];
}

/** The host plugin hard-depends on the webserver service (`webServer`). */
export declare const inject: string[];

/** Registers every route on `ctx.webServer`; the returned disposer unwinds them on unload. */
export declare function apply(ctx: Context): () => void;

/** The plugin object form of the same two exports (`export default { inject, apply }`). */
declare const plugin: { inject: string[]; apply: typeof apply };
export default plugin;

/**
 * Lower-case container suffix of a path, without the dot (`''` when there is none).
 *
 * Re-exported from `lib/fs-paths.js` (the single source; the kernel and the facade share it).
 * The media URL is token-shaped and carries no extension, so the browser half needs
 * `WallpaperDescriptor.mediaExt` to decide "can the browser play this natively".
 */
export declare function extOf(p: string): string;

/** Where a component row's browser-visible surface is rendered: file + symbol. */
export interface ComponentVisibilitySite {
  /** Repository-relative source file (e.g. `src/panel-tabs.js`). */
  file: string;
  /** Exported symbol inside that file (e.g. `renderAboutTab`). */
  symbol: string;
}

/**
 * Component row name → the browser-side render sites that must disappear when the row
 * is disabled (`ADR-0013 D3②`). The host half owns this declaration; the browser half
 * holds only the gate (`COMPONENT_GATE`), and `test/verify-component-visibility.mjs`
 * reconciles the two sides. `wallpaper` (P-D phase 1; formerly `media-bridge`) is deliberately
 * absent (no browser surface).
 */
export declare const COMPONENT_VISIBILITY: Record<string, ComponentVisibilitySite[]>;

/** `{ file, symbol }` of the browser-side gate — the single implementation of the visibility decision. */
export declare const COMPONENT_GATE: { file: string; symbol: string };

/**
 * "Load by component" entry point (the component rows in `cordis.patch.yml` reach the
 * same implementations through their own `apply`). `component` is the sub-path segment
 * of the row name (`'about-notice'` / `'mascot-avatar'` / `'wallpaper'`); unknown
 * names throw. Returns the implementation's disposer.
 */
export declare function applyComponent(
  root: Context,
  rawConfig: unknown,
  component: string,
): () => void;
