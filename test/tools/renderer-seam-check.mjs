/**
 * 渲染器接缝纪律：搬出去的渲染器只经 ctx 取外界、不得直接读写 selection / emit，
 * 也不得改写 ctx 别名或模块级状态。
 *
 * 从 test/verify-client.mjs 原样搬出（仅调整相对路径深度与顶层函数包装）；
 * 判据、文件清单与负对照保持不变。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripComments } from './js-text.mjs';
import { scopeText } from './src-scope.mjs';

export function runRendererSeamChecks() {
  // ── P3-11 阶段 2/3：搬出去的渲染器都只经 ctx（不写 selection / 不自发通知）──────
  // 两次搬迁的契约同口径：模态框 → `src/picker/picker-modal.js`（那 11 处原本内联改 `selection.*`
  // 的箭头都成了 ctx 里的具名回调，动作体留在组件里）；属性面板 → `src/picker/picker-props-panel.js`
  // （面板状态与「改一个属性」的动作同样留在组件里，渲染器只拿值 + 回调）。
  // 判据只有这一处：数"越过接缝直呼"的次数 —— **按代码判**（先剥注释，否则这些文件的头注
  // 自己提到这两个词就会被误伤）。
  {
    // 唯一判据。剥注释走共享的字符串感知实现（test/tools/js-text.mjs），与
    // scripts/build-client.mjs 的"浏览器安全"扫描同口径。
    const seamCrossings = (text) => {
      const code = stripComments(text);
      return {
        selection: (code.match(/(^|[^.\w$])selection\b/g) || []).length,
        notify: (code.match(/\bemit\s*\(/g) || []).length,
        readsCtx: /\}\s*=\s*ctx;/.test(code),
      };
    };
    // 每条都带一个**非空转锚点**：那串必须在文件里真的存在，否则"零次越界"只是扫了个空文件。
    const RENDERERS = [
      { file: '../../src/picker/picker-modal.js', user: '库视图',
        anchor: ['function renderPickerModal(ctx)', 'we-picker__modal-head'] },
      { file: '../../src/picker/picker-props-panel.js', user: '属性面板',
        anchor: ['function renderPickerPropsPanel(ctx)', 'we-picker__props-row'] },
      // P4-15：`panel-tabs.js` 此前**不在**这张表里 —— 它用的是上面那条更弱的判据（只数
      // `selection.` 字面量），于是三类越界全都漏过去了：直接 `emit()`、写模块状态
      //（`propsPanelOpen = !propsPanelOpen`）、改 ctx 别名的子对象（`editing.name = …`）。
      // 同一批"搬出去的渲染器"必须**同一条口径**，否则接缝纪律只对其中两个文件成立。
      { file: '../../src/panel-tabs.js', family: 'src/panel-tabs', user: '页签',
        anchor: ['function renderWallpaperTab(ctx)', 'function renderAppearanceTab(ctx)',
          'function renderEffectsTab(ctx)', 'function renderAdvancedTab(ctx)',
          'function renderExtensionsTab(ctx)'] },
      // P-D S3a：「自定义壁纸」节搬进了 packages/media-bridge 的浏览器半边 ⇒ 同一条接缝纪律必须
      // 对包内文件成立（否则"搬出去"等于把这条判据的射程悄悄缩小，正是刀4 那次的教训）。
      { file: '../../packages/media-bridge/src/wallpaper-uploads-section.js', user: '壁纸库自定义壁纸节',
        anchor: ['function renderWallpaperUploadsSection(ctx) {', 'we-picker__uploads-list'] },
      // P-D S3b：切换过场 / 自动轮播两节也搬进包内 ⇒ 同一条接缝纪律必须对包内文件成立。
      { file: '../../packages/media-bridge/src/wallpaper-transition-section.js', user: '壁纸库切换过场节',
        anchor: ['function renderWallpaperTransitionSection(ctx) {', 'we-picker__seg'] },
      { file: '../../packages/media-bridge/src/wallpaper-rotation-section.js', user: '壁纸库自动轮播节',
        anchor: ['function renderWallpaperRotationSection(ctx) {', 'we-picker__rotation-interval'] },
      // P-D S3c：第一节「当前壁纸」也搬进包内（四节全出户）⇒ 同一条接缝纪律必须对包内文件成立。
      { file: '../../packages/media-bridge/src/wallpaper-current-section.js', user: '壁纸库当前壁纸节',
        anchor: ['function renderWallpaperCurrentSection(ctx) {', 'we-picker__current-actions'] },
      // P-D S3d：播放配置两节（倍速/帧率上限、适配/翻转）搬进包内 ⇒ 同一条接缝纪律必须对包内文件成立。
      { file: '../../packages/media-bridge/src/playback-rate-section.js', user: '播放页倍速/帧率上限节',
        anchor: ['function renderEffectsPlaybackSection(ctx) {', 'we-picker__prog-track'] },
      { file: '../../packages/media-bridge/src/wallpaper-fit-section.js', user: '播放页适配/翻转节',
        anchor: ['function renderEffectsFitSection(ctx) {', 'weT("水平翻转")'] },
    ];
    for (const r of RENDERERS) {
      // 刀4：`family` 条目按构建序扫**族并集**（节渲染器搬出去了，单文件读法会漏掉它们）。
      const src = r.family ? scopeText(r.family) : readFileSync(new URL(r.file, import.meta.url), 'utf8');
      const got = seamCrossings(src);
      assert.ok(r.anchor.every((a) => src.includes(a)),
        r.file + ' 必须真的含有' + r.user + '渲染器（否则下面的零次判据是空转）');
      assert.ok(got.readsCtx, r.user + '渲染器必须从 `ctx` 解构取外界（唯一入参）');
      assert.equal(got.selection, 0, r.user + '渲染器不得直接读写 selection（当前 ' + got.selection + ' 处）');
      assert.equal(got.notify, 0, r.user + '渲染器不得自己发通知（当前 ' + got.notify + ' 处）');
    }
    // 负对照：把**变异输入**喂进同一条判据 —— 两种越界各一例，且正常文本不得被误伤。
    const planted = seamCrossings('const onX = () => { selection.modalView = "normal"; emit(); };');
    assert.equal(planted.selection, 1, '负对照：直写 selection 必须被判出');
    assert.equal(planted.notify, 1, '负对照：自己发通知必须被判出');
    assert.equal(seamCrossings('  // 契约：不写 selection、不自己发通知\n  const a = 1;\n').selection, 0,
      '负对照：注释里提到这两个词不得被误伤（注释先剥掉）');
    assert.equal(seamCrossings('function f(ctx) { const { sel } = ctx; return sel; }').readsCtx, true,
      '正对照：从 ctx 解构的文本必须被认出来');
    assert.equal(seamCrossings('function f() { const { sel } = ctx; return sel; }').readsCtx, true,
      '正对照：解构本身被判据认作"经 ctx 取外界"（判据盯的是解构形态）');

    // ── P4-15：渲染器不得**改写**经 ctx 拿到的东西 / 模块级状态 ──────────────────
    // 这一类 `seamCrossings` **看不见**：它数的是 `selection` 与 `emit(`，而实测的越界形态是
    //   · `propsPanelOpen = !propsPanelOpen` —— 裸标识符的**模块级**状态（连 `selection` 都不含）；
    //   · `editing.name = …` —— `editing` 是 `selection.editing` 的 **ctx 别名**（同样不含 `selection.`）。
    // 两条都躲过了旧判据，却正是"渲染器成了状态的写入方"这件事本身。
    const MUTABLE_ALIASES = ['editing', 'sel', 'current', 'group', 'groups', 'fontSet',
      'propsPanelOpen', 'pickerFocusPending', 'pickerOpener', 'selection'];
    const MUTATORS = ['push', 'pop', 'splice', 'shift', 'unshift', 'sort', 'reverse'];
    /** 返回被**改写**的别名名单（只认赋值与原地变更，不认读取 —— 读取是渲染器的本分）。 */
    const aliasMutations = (text) => {
      const code = stripComments(text);
      const hits = [];
      for (const a of MUTABLE_ALIASES) {
        const head = '(^|[^.\\w$])' + a;
        const forms = [
          head + '\\s*(?:=[^=]|\\+=|-=|\\+\\+|--)',                                  // a = … / a += … / a++
          head + '(?:\\.\\w+)+\\s*=[^=]',                                            // a.b = …
          head + '(?:\\.\\w+)*\\.(?:' + MUTATORS.join('|') + ')\\s*\\(',             // a.push( / a.b.splice(
        ];
        if (forms.some((f) => new RegExp(f, 'm').test(code))) hits.push(a);
      }
      return hits;
    };
    for (const r of RENDERERS) {
      // 刀4：`family` 条目按构建序扫**族并集**（节渲染器搬出去了，单文件读法会漏掉它们）。
      const src = r.family ? scopeText(r.family) : readFileSync(new URL(r.file, import.meta.url), 'utf8');
      const muts = aliasMutations(src);
      assert.equal(muts.length, 0,
        r.user + '渲染器不得改写 ctx 别名 / 模块状态（命中 ' + muts.join(', ') + '）');
    }
    // 负对照：三类真实越界各一例必须被判出；纯读取与注释提及不得被误伤。
    assert.deepEqual(aliasMutations('const f = (ctx) => { propsPanelOpen = !propsPanelOpen; };'), ['propsPanelOpen'],
      '负对照：写模块级状态必须被判出');
    assert.deepEqual(aliasMutations('const f = (ctx) => { editing.name = e.target.value; };'), ['editing'],
      '负对照：改 ctx 别名的子对象必须被判出');
    assert.deepEqual(aliasMutations('const f = (ctx) => { group.wallpaperIds.push(id); };'), ['group'],
      '负对照：原地变更数组必须被判出');
    assert.deepEqual(aliasMutations('const f = (ctx) => { return sel.flip ? groups.map(g => g.name) : editing.name; };'), [],
      '负对照：纯读取（含成员访问与 map）不得被误伤');
    assert.deepEqual(aliasMutations('// propsPanelOpen = x; editing.name = y;\nconst a = 1;'), [],
      '负对照：注释里提到这些形态不得被误伤（注释先剥掉）');
  }
}
