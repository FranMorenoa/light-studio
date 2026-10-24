/**
 * 换模板 → 构建 → 产物断言（B2 S5；任务书 §3 S5 的 e2e 新增条）。
 *
 * 与 `studio-smoke.spec.ts` 里 Wave 5 的换版用例分工：那边断的是 Studio 界面
 * （选预设 → 四块变更预览 → 确认 → 提示重建），这边断的是**换版之后的构建产物**：
 * full-frame ↔ editorial-black 互换各构建一次，产物包含五版式页面（home /
 * gallery / about / custom / detail-preset）且关键 `data-slot` 钩子在。
 * B2 T2 起新增预设（editorial-ivory / editorial-mono / B2 U2 的
 * editorial-archival）各构建一次，由末尾的
 * 轻量断言覆盖：五版式页齐全 + 两套令牌锚点互斥。
 *
 * 夹具由 `prepare-swap-site.mjs` 在 beforeAll 里准备（不挂 webServer 命令链：
 * 本夹具不与 Studio 服务共享目录，也不抢 `.studio/session.json`）。换版动作
 * 按产品语义只写 `site.preset` 一个字段（`apps/studio/src/server/template.ts`
 * 头注三条边界之 2），构建走 `prepare-site.entry.ts` 的 `runBuild`（Studio
 * 构建同款函数）。断言全部读盘上的产物 HTML，不起浏览器页面。
 *
 * 模板样式的锚点：模板 CSS 的令牌消费互斥——full-frame 只消费 `--media`，
 * editorial-black 只消费 `--gold`（各自 styles 文件 grep 实证），head 里的
 * `<style>` 内联了模板全文，用它能钉住「产物用的是哪套模板」。T2 的两个新预设
 * 同法：editorial-ivory 消费 `--gold` 不消费 `--media`，editorial-mono 去金
 * （全套 CSS 零 `var(--gold)`）、以 `--media` 作图片底板（template-contract.md
 * §7.1 该令牌的批准用途）——两两互斥。
 *
 * 时长（testing.md §10 预算口径）：beforeAll 五次构建（B2 U2 起，S5 时为两次；
 * prepare-swap-site.mjs 全程实测 2.4s wall——单 Vite 会话内五次 buildSite）；断言
 * 本身纯读文件，不增加可感知时长。
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

const SWAP_DIR = join(process.cwd(), 'tests', '.tmp', 'e2e-swap');
const FF_DIR = join(SWAP_DIR, 'dist-fullframe', 'zh-CN');
const EB_DIR = join(SWAP_DIR, 'dist-editorial', 'zh-CN');

/** B2 T2 两个新预设的产物目录与样式锚点（互斥对：ivory↔--gold、mono↔--media）。
 * B2 U2 增 editorial-archival：锚点 var(--raised)（.tpl-frame 装裱框面层与
 * detail.meta 规格面板消费 background-color: var(--raised)），他套锚点取
 * var(--radius)（cascade 的卡框锚点，暗档全套零圆角令牌消费）；互斥残差：
 * editorial-black / editorial-ivory 的 CSS 同样是「含 --raised ∧ 不含 --radius」
 * 签名——23 令牌集合内只有一个全局自由令牌（--radius）的必然结果，与既有
 * ivory↔black 共用（gold ∧ ¬media）签名的先例同构；本对（archival ↔ cascade）
 * 仍两两严格互斥。 */
const NEW_PRESET_DISTS = [
  {
    id: 'editorial-ivory',
    dir: join(SWAP_DIR, 'dist-editorial-ivory', 'zh-CN'),
    anchor: 'var(--gold)',
    other: 'var(--media)',
  },
  {
    id: 'editorial-mono',
    dir: join(SWAP_DIR, 'dist-editorial-mono', 'zh-CN'),
    anchor: 'var(--media)',
    other: 'var(--gold)',
  },
  {
    id: 'editorial-archival',
    dir: join(SWAP_DIR, 'dist-editorial-archival', 'zh-CN'),
    anchor: 'var(--raised)',
    other: 'var(--radius)',
  },
] as const;

/** 五版式 × 两模板的关键 data-slot 钩子（实测自两套产物的真实输出）。 */
const FIVE_LAYOUT_PAGES = [
  {
    layout: 'home',
    file: 'index.html',
    slots: ['site.header', 'page.hero', 'page.body', 'page.footer'],
  },
  {
    layout: 'gallery',
    file: 'portfolio/index.html',
    slots: ['site.header', 'page.body', 'page.aside', 'page.footer'],
  },
  {
    layout: 'about',
    file: 'studio/index.html',
    slots: ['site.header', 'page.body', 'page.footer'],
  },
  {
    layout: 'custom',
    file: 'notes/index.html',
    slots: ['site.header', 'page.body', 'page.footer'],
  },
  {
    // detail-preset 版式：detail.meta 只在 editorial-black 的 layouts 里声明
    // （full-frame 夹具级模板不挂它）；detail.gallery 因数据面缺口 G-1 两边都不输出。
    layout: 'detail-preset',
    file: 'series-ridge/index.html',
    slots: ['site.header', 'page.footer'],
    editorialOnlySlots: ['detail.meta'],
  },
] as const;

const readPage = (dir: string, file: string): string => {
  const path = join(dir, file);
  expect(existsSync(path), `产物存在：${path}`).toBe(true);
  return readFileSync(path, 'utf8');
};

/** 剥掉内联模板 CSS 再做类名计数（<style> 里的选择器会污染全文计数）。 */
const stripStyles = (html: string): string => html.replace(/<style[\s\S]*?<\/style>/gi, ' ');

test.beforeAll(() => {
  execFileSync('node', ['tests/e2e/prepare-swap-site.mjs'], {
    cwd: process.cwd(),
    stdio: 'inherit',
    timeout: 600_000,
  });
});

test('full-frame 产物：五版式页面齐全、钩子在、head 是 full-frame 样式', () => {
  for (const target of FIVE_LAYOUT_PAGES) {
    const html = readPage(FF_DIR, target.file);
    for (const slot of target.slots) {
      expect(html, `${target.layout} 版式含 data-slot="${slot}"`).toContain(`data-slot="${slot}"`);
    }
    expect(html, 'head 内联样式消费 --media（full-frame 独有）').toContain('var(--media)');
    expect(html, '不含 --gold（那是 editorial-black 的令牌）').not.toContain('var(--gold)');
  }
});

test('换到 editorial-black 重建：五版式页面齐全、detail.meta 上产物、空态唯一占位', () => {
  for (const target of FIVE_LAYOUT_PAGES) {
    const html = readPage(EB_DIR, target.file);
    for (const slot of [
      ...target.slots,
      ...('editorialOnlySlots' in target ? target.editorialOnlySlots : []),
    ]) {
      expect(html, `${target.layout} 版式含 data-slot="${slot}"`).toContain(`data-slot="${slot}"`);
    }
    expect(html, 'head 内联样式消费 --gold（editorial-black 独有）').toContain('var(--gold)');
    expect(html, '不含 --media（那是 full-frame 的令牌）').not.toContain('var(--media)');
  }

  // 换版不丢参数：series-ridge 的两条 customFields 参数行随 detail.meta 一起上产物。
  const detail = stripStyles(readPage(EB_DIR, 'series-ridge/index.html'));
  const metaBlock = /<div[^>]*data-slot="detail\.meta"[\s\S]*?<\/div>/.exec(detail)?.[0] ?? '';
  expect(
    metaBlock.match(/class="[^"]*tpl-caption[^"]*"/g) ?? [],
    'detail.meta 参数行恰 2 条',
  ).toHaveLength(2);

  // 空态唯一占位（list.empty 语义）：gallery 空态页零 .tpl-item；gallery 版式挂
  // aside 且无目录模块 → body 与 aside 各 1 个 .tpl-empty，全文恰 2。
  const emptyGallery = stripStyles(readPage(EB_DIR, 'gallery-empty/index.html'));
  expect((emptyGallery.match(/class="[^"]*tpl-item[^"]*"/g) ?? []).length, '零假卡片').toBe(0);
  expect(
    (emptyGallery.match(/class="[^"]*tpl-empty[^"]*"/g) ?? []).length,
    '空态占位恰 2（body+aside）',
  ).toBe(2);
});

test('换到新预设重建：五版式页齐全、令牌锚点互斥（B2 T2 / B2 U2）', () => {
  for (const preset of NEW_PRESET_DISTS) {
    for (const target of FIVE_LAYOUT_PAGES) {
      const html = readPage(preset.dir, target.file);
      for (const slot of [
        ...target.slots,
        ...('editorialOnlySlots' in target ? target.editorialOnlySlots : []),
      ]) {
        expect(html, `${preset.id} 的 ${target.layout} 版式含 data-slot="${slot}"`).toContain(
          `data-slot="${slot}"`,
        );
      }
      expect(html, `${preset.id} head 消费自有锚点 ${preset.anchor}`).toContain(preset.anchor);
      expect(html, `${preset.id} head 不含他套锚点 ${preset.other}`).not.toContain(preset.other);
    }
  }
});
