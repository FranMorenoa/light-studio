/**
 * 测试端口段的单一真相（ADR-0049 / D-188；docs/dev/testing.md §4.7）。
 *
 * 2026-10-26 前三组 Playwright 端口写死：e2e 4319/4320、Studio 视觉 4321/4322、
 * 公开站预设台账 4326-4333（site-presets.ts 头注）。本机 main /
 * studio-visual-A / templates-b2 三检出共用这些端口，加上
 * `reuseExistingServer: false` 与 apps/studio 的 vite `strictPort: true`，
 * 任两会话门禁重叠即互撞（在案：docs/records/2026-10-25-cimaise-工作树手记.md:111-113、
 * 2026-10-25-cimaise-m6-换模板与内容保留.md §7 两轮门禁事件）。
 *
 * 规则（零配置、确定性）：
 * 1. 主检出判定：`git rev-parse --show-toplevel` 等于 `--git-common-dir` 的父目录
 *    （CI 的 actions/checkout 克隆、任何非链接克隆都是这种）→ 用固定基准段
 *    4319/4320/4321/4322/4326-4333，与历史行为逐字一致，主检出零变化。
 * 2. 链接工作树：`git worktree list --porcelain` 里的链接树（含自己、去裸仓库）
 *    按路径（小写、正斜杠）字典序排名，名次 r → 段基址 4520 + 12r；块内布局
 *    e2e API/UI = +0/+1、视觉 API/UI = +2/+3、预设台账 = +4…+11。
 *    保留段 4520-4559（12 口 × 3 块）容 3 棵链接树；第 4 棵起配置加载即抛错，
 *    用 PSB_TEST_PORT_BASE 显式指定段基址错开。
 * 3. 不相交：基准段（4317-4333 本机已知占用）与保留段 4520-4559 零交集；名次
 *    唯一 → 三块互斥；还没升级到本规则的旧分支树仍打 43xx 固定端口，派生段与
 *    之同样不相交（过渡期也不撞）。`reuseExistingServer: false` 口径不变：真撞上
 *    就快速失败，不误连别的项目。
 * 4. PSB_TEST_PORT_BASE=<整数段基址> 覆盖派生（占用 base…base+11，1024-65524），
 *    供保留段耗尽或工作树集合变动导致名次漂移时人工错开；主检出同样可覆盖。
 *
 * git 不可用或不在仓库里（如解包副本）→ 退回基准段，与 2026-10-26 前行为一致。
 */
import { execFileSync } from 'node:child_process';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

/** 主检出基准段：2026-10-26 前的固定值，逐字保留。 */
const MAIN_E2E_API = 4319;
const MAIN_E2E_UI = 4320;
const MAIN_VISUAL_API = 4321;
const MAIN_VISUAL_UI = 4322;
/** 公开站预设台账基址（editorial-black 起 8 套顺延到 4333）。 */
const MAIN_SITE_BASE = 4326;

/** 链接工作树保留段：4520-4559，12 端口一块共 3 块（4556-4559 为余量不分配）。 */
const SEGMENT_FIRST = 4520;
const SEGMENT_SIZE = 12;
const SEGMENT_COUNT = 3;
/** 单块内预设台账槽位数（12 − 4 个固定口）。 */
const SEGMENT_PRESET_SLOTS = SEGMENT_SIZE - 4;

/** 人工覆盖用的环境变量名（段基址，占用 base…base+11）。 */
const ENV_SEGMENT_BASE = 'PSB_TEST_PORT_BASE';

/** 一套测试端口：e2e 与视觉四个服务口 + 预设台账取口函数 + 人读的段描述。 */
export interface TestPortSet {
  readonly segment: string;
  readonly e2eApi: number;
  readonly e2eUi: number;
  readonly visualApi: number;
  readonly visualUi: number;
  /** 预设台账取口：index 从 0 起（site-presets.ts 数组序）。 */
  readonly presetPort: (index: number) => number;
  /** 预设台账容量（主检出台账历史无上限，派生段受单块 12 口约束）。 */
  readonly presetCapacity: number;
}

/** 端口段解析失败（容量耗尽 / 名次缺失 / 覆盖值非法）：配置加载即快速失败。 */
export class PortSegmentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PortSegmentError';
  }
}

const MAIN_SEGMENT: TestPortSet = {
  segment: '基准段（主检出：e2e 4319/4320、视觉 4321/4322、预设 4326-4333）',
  e2eApi: MAIN_E2E_API,
  e2eUi: MAIN_E2E_UI,
  visualApi: MAIN_VISUAL_API,
  visualUi: MAIN_VISUAL_UI,
  presetPort: (index) => MAIN_SITE_BASE + index,
  presetCapacity: Number.MAX_SAFE_INTEGER,
};

const fromSegmentBase = (base: number, segment: string): TestPortSet => ({
  segment,
  e2eApi: base,
  e2eUi: base + 1,
  visualApi: base + 2,
  visualUi: base + 3,
  presetPort: (index) => {
    if (index < 0 || index >= SEGMENT_PRESET_SLOTS) {
      throw new PortSegmentError(
        `预设台账下标 ${String(index)} 超出派生段单块容量（${String(SEGMENT_PRESET_SLOTS)} 套，` +
          `块基址 ${String(base)}）；扩容先改 tests/ports.ts 的 SEGMENT_SIZE（ADR-0049 §2.3）。`,
      );
    }
    return base + 4 + index;
  },
  presetCapacity: SEGMENT_PRESET_SLOTS,
});

/** Windows 大小写不敏感 + 分隔符统一，比较一律走这个规范化。 */
const normalizePath = (value: string): string =>
  value.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase();

const runGit = (root: string, args: string[]): string =>
  execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();

/** `git worktree list --porcelain` 的条目（路径 + 是否裸仓库）。 */
const parseWorktreeEntries = (porcelain: string): { path: string; bare: boolean }[] => {
  const entries: { path: string; bare: boolean }[] = [];
  for (const line of porcelain.split('\n')) {
    if (line.startsWith('worktree ')) {
      entries.push({ path: line.slice('worktree '.length), bare: false });
    } else if (line === 'bare' && entries.length > 0) {
      const last = entries[entries.length - 1];
      if (last !== undefined) last.bare = true;
    }
  }
  return entries;
};

interface GitIdentity {
  readonly toplevel: string;
  readonly mainRoot: string;
  readonly linkedWorktrees: string[];
}

/** 读 git 身份；git 不可用或不在仓库里返回 undefined（退回基准段）。 */
const readGitIdentity = (root: string): GitIdentity | undefined => {
  try {
    const toplevel = normalizePath(runGit(root, ['rev-parse', '--show-toplevel']));
    const commonDir = normalizePath(
      runGit(root, ['rev-parse', '--path-format=absolute', '--git-common-dir']),
    );
    if (toplevel === '' || commonDir === '') return undefined;
    const mainRoot = normalizePath(dirname(commonDir));
    const linkedWorktrees = parseWorktreeEntries(runGit(root, ['worktree', 'list', '--porcelain']))
      .filter((entry) => !entry.bare)
      .map((entry) => normalizePath(entry.path))
      .filter((path) => path !== mainRoot)
      .sort((left, right) => left.localeCompare(right, 'en'));
    return { toplevel, mainRoot, linkedWorktrees };
  } catch {
    return undefined;
  }
};

/** 解析指定仓库根的测试端口段；供验证脚本按不同检出路径分别求值。 */
export const resolveTestPortsFor = (repoRoot: string): TestPortSet => {
  const overrideText = process.env[ENV_SEGMENT_BASE];
  if (overrideText !== undefined) {
    // 全串严格整数，不用 parseInt 裸解：前缀解析会把 '4520O' / '4550.5' / '+4550'
    // 静默收作 4520 / 4550，手误值落到另一个合法段而不是快速失败——复核对齐
    // ADR-0049 §2.2-3「覆盖值非法在配置加载时即报错」。
    const base = /^\d+$/.test(overrideText) ? Number.parseInt(overrideText, 10) : Number.NaN;
    if (!Number.isInteger(base) || base < 1024 || base > 65535 - SEGMENT_SIZE + 1) {
      throw new PortSegmentError(
        `${ENV_SEGMENT_BASE}=${overrideText} 不是可用的段基址（需 1024-65524 的整数，占用 base…base+11）。`,
      );
    }
    return fromSegmentBase(base, `${ENV_SEGMENT_BASE}=${overrideText} 覆盖段`);
  }
  const identity = readGitIdentity(repoRoot);
  if (identity === undefined || identity.toplevel === identity.mainRoot) {
    return MAIN_SEGMENT;
  }
  const rank = identity.linkedWorktrees.indexOf(identity.toplevel);
  if (rank === -1) {
    throw new PortSegmentError(
      `git worktree list 里找不到本工作树 ${identity.toplevel}；拒绝猜端口（ADR-0049 §2.3）。`,
    );
  }
  if (rank >= SEGMENT_COUNT) {
    throw new PortSegmentError(
      `保留段 4520-4559（${String(SEGMENT_SIZE)} 口 × ${String(SEGMENT_COUNT)} 块）容不下第 ${String(rank + 1)} 棵链接工作树；` +
        `设 ${ENV_SEGMENT_BASE}=<段基址> 显式错开，或删减并行树（ADR-0049 §2.4）。`,
    );
  }
  const base = SEGMENT_FIRST + SEGMENT_SIZE * rank;
  return fromSegmentBase(
    base,
    `保留段第 ${String(rank + 1)} 块（${String(base)}-${String(base + SEGMENT_SIZE - 1)}，链接工作树）`,
  );
};

/** 本检出（tests/ports.ts 所在仓库根）的端口段，配置与台账从这里取值。 */
export const TEST_PORTS: TestPortSet = resolveTestPortsFor(
  dirname(dirname(fileURLToPath(import.meta.url))),
);
