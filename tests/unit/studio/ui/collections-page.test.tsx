/**
 * U-：合集树（Wave 4 S4 + B1 S3-D 视觉，renderToStaticMarkup + 纯函数，纯 props 驱动）。
 *
 * 任务书 S3 的验收主轴：
 * - 骨架构图：PageHeader + 1.5fr/1fr 双栏（树 / 详情），树卡片页脚内嵌建合集；
 * - 树：根 → 子合集缩进（treeRows 的深度与同级 order 排序），选中行金边
 *   （data-selected / aria-pressed），点节点显示该合集的 `workIds` 作品（id 翻
 *   标题，空合集给提示）；
 * - 换父的环拦截：「自己 / 自己的后代」不进换父候选（`reparentOptions`），视图
 *   的 select 因此不可能发出成环补丁；`canReparentTo` 再兜一道；
 * - 顺序：上移 / 下移只交换相邻同级（`swapSiblings` 返回两条 order 补丁，边界
 *   返回空），视图在同级边界禁用按钮；
 * - 删除：危险按钮打开 ConfirmDialog（Portal 不进 SSR，所以这里只断言触发按钮
 *   的禁用态）；仍有下级 / 被页面引用时失败信封的 `children` / `paths` 在详情区
 *   翻成名称与路径回显。
 *
 * 交互细节归 e2e（D-112），与 work-editor / library / series-editor 同款分工。
 */
import { describe, expect, it } from 'vitest';

import { createElement, renderToStaticMarkup } from '../../../../apps/studio/src/ui/testing.js';
import {
  CollectionsPage,
  TopicAssignmentPanel,
} from '../../../../apps/studio/src/ui/features/collections/CollectionsPage.js';
import { CollectionsView } from '../../../../apps/studio/src/ui/features/collections/CollectionsView.js';
import type { CollectionsViewProps } from '../../../../apps/studio/src/ui/features/collections/CollectionsView.js';
import {
  canReparentTo,
  defaultSelectedCollectionId,
  descendantIds,
  reparentOptions,
  swapSiblings,
  treeRows,
  workLabel,
} from '../../../../apps/studio/src/ui/features/collections/collections-model.js';
import type {
  AssetSummaryView,
  CollectionSummaryView,
  WorkSummaryView,
} from '../../../../apps/studio/src/ui/data/types.js';
import { StudioClientContext } from '../../../../apps/studio/src/ui/data/context.js';
import { errorKindLabels, zhCNMessages } from '../../../../apps/studio/src/ui/app/messages.js';
import { createClientFixture } from './client-fixture.js';
import { withImageStore } from './image-store-fixture.js';

const TEXT = zhCNMessages.collections;

const ROOT_A = '01JCQK5M7N9P2R4T6V8W0X2ZA1';
const CHILD_B = '01JCQK5M7N9P2R4T6V8W0X2ZB2';
const CHILD_C = '01JCQK5M7N9P2R4T6V8W0X2ZC3';
const ROOT_D = '01JCQK5M7N9P2R4T6V8W0X2ZD4';
const WORK_1 = '01JCQK5M7N9P2R4T6V8W0X2ZW1';
const WORK_2 = '01JCQK5M7N9P2R4T6V8W0X2ZW2';
const WORK_3 = '01JCQK5M7N9P2R4T6V8W0X2ZW3';

const COLLECTIONS: readonly CollectionSummaryView[] = [
  {
    id: ROOT_A,
    parentId: null,
    name: '山野合集',
    order: 0,
    memberCount: 2,
    workIds: [WORK_1, WORK_2],
  },
  { id: CHILD_B, parentId: ROOT_A, name: '河岸子集', order: 0, memberCount: 0, workIds: [] },
  { id: CHILD_C, parentId: ROOT_A, name: '溪流子集', order: 1, memberCount: 1, workIds: [WORK_3] },
  { id: ROOT_D, parentId: null, name: '街拍合集', order: 1, memberCount: 0, workIds: [] },
];

const WORKS = [
  { id: WORK_1, title: '山径八帧' },
  { id: WORK_2, title: '旷野独帧' },
  { id: WORK_3, title: '溪涧长曝' },
];

function baseProps(overrides: Partial<CollectionsViewProps> = {}): CollectionsViewProps {
  return {
    rows: treeRows(COLLECTIONS),
    works: WORKS,
    selectedId: null,
    onSelect: () => undefined,
    createName: '新合集',
    onCreateNameChange: () => undefined,
    createParentId: '',
    onCreateParentChange: () => undefined,
    createParentOptions: COLLECTIONS.map((collection) => ({
      id: collection.id,
      name: collection.name,
    })),
    onCreate: () => undefined,
    creating: false,
    createError: null,
    selected: null,
    renameDraft: '',
    onRenameDraftChange: () => undefined,
    onRename: () => undefined,
    reparentDraft: '',
    onReparentDraftChange: () => undefined,
    reparentOptions: [],
    onReparent: () => undefined,
    onMove: () => undefined,
    opSaving: false,
    outcome: null,
    deleteState: { phase: 'idle' },
    onArmDelete: () => undefined,
    onCancelDelete: () => undefined,
    onDelete: () => undefined,
    ...overrides,
  };
}

function renderView(props: CollectionsViewProps): string {
  return renderToStaticMarkup(createElement(CollectionsView, props));
}

/** 选中「山野合集」的详情态：outcome / opSaving / deleteState 都渲染在详情卡片内。 */
function selectedOverrides(): Partial<CollectionsViewProps> {
  return {
    selectedId: ROOT_A,
    selected: {
      id: ROOT_A,
      name: '山野合集',
      parentId: null,
      parentName: null,
      workIds: [WORK_1],
    },
    renameDraft: '山野合集',
    reparentDraft: '',
    createParentOptions: [],
  };
}

/** 取带某个 data-psb 钩子的开标签（断言 disabled 等属性用，避免全局计数脆弱）。 */
function tagsWithHook(html: string, hook: string): readonly string[] {
  return [...html.matchAll(new RegExp(`<[^>]*data-psb="${hook}"[^>]*>`, 'g'))].map(
    (match) => match[0],
  );
}

function isDisabled(html: string, hook: string): boolean {
  return tagsWithHook(html, hook).some((tag) => tag.includes('disabled'));
}

describe('树（treeRows：同级按 order、子级缩进、上移下移按相邻可用）', () => {
  it('摊平顺序 = 父在前子在后、同级按 order 升序；深度 = 距根层数', () => {
    const rows = treeRows(COLLECTIONS);
    expect(rows.map((row) => row.collection.id)).toEqual([ROOT_A, CHILD_B, CHILD_C, ROOT_D]);
    expect(rows.map((row) => row.depth)).toEqual([0, 1, 1, 0]);
  });

  it('上移/下移可用性来自同级内的位置：首行无上移、末行无下移', () => {
    const rows = treeRows(COLLECTIONS);
    // B、C 是 A 的两个孩子：B 无上移、C 无下移；A、D 各是所在同级的唯一+首行。
    expect(rows.map((row) => [row.canMoveUp, row.canMoveDown])).toEqual([
      [false, true],
      [false, true],
      [true, false],
      [true, false],
    ]);
  });

  it('孤儿（parentId 指向不存在的合集）按根级追加，树不断臂', () => {
    const orphan: CollectionSummaryView = {
      id: ROOT_D,
      parentId: '01JCQK5M7N9P2R4T6V8W0X2ZZZ',
      name: '街拍合集',
      order: 1,
      memberCount: 0,
      workIds: [],
    };
    const rows = treeRows([
      COLLECTIONS[0] as CollectionSummaryView,
      COLLECTIONS[1] as CollectionSummaryView,
      orphan,
    ]);
    expect(rows.map((row) => row.collection.id)).toEqual([ROOT_A, CHILD_B, ROOT_D]);
    expect(rows[2]?.depth).toBe(0);
  });

  it('父子成环时不死循环：环上的合集按根级各挂一次', () => {
    const x: CollectionSummaryView = {
      id: ROOT_A,
      parentId: CHILD_B,
      name: '山野合集',
      order: 0,
      memberCount: 2,
      workIds: [],
    };
    const y: CollectionSummaryView = {
      id: CHILD_B,
      parentId: ROOT_A,
      name: '河岸子集',
      order: 0,
      memberCount: 0,
      workIds: [],
    };
    const rows = treeRows([x, y]);
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.depth === 0)).toBe(true);
  });
});

describe('换父的环拦截（reparentOptions / canReparentTo）', () => {
  it('候选 = 除自己与自己后代之外的全部合集（按树行顺序）', () => {
    expect(reparentOptions(COLLECTIONS, ROOT_A)).toEqual([{ id: ROOT_D, name: '街拍合集' }]);
    // B 的后代为空（C 是兄弟不是孩子）：候选含 A、C、D。
    expect(reparentOptions(COLLECTIONS, CHILD_B)).toEqual([
      { id: ROOT_A, name: '山野合集' },
      { id: CHILD_C, name: '溪流子集' },
      { id: ROOT_D, name: '街拍合集' },
    ]);
  });

  it('canReparentTo：自己与自己的后代为 false，根级与旁支为 true', () => {
    expect(canReparentTo(COLLECTIONS, ROOT_A, null)).toBe(true);
    expect(canReparentTo(COLLECTIONS, ROOT_A, ROOT_A)).toBe(false);
    expect(canReparentTo(COLLECTIONS, ROOT_A, CHILD_C)).toBe(false);
    expect(canReparentTo(COLLECTIONS, CHILD_B, ROOT_A)).toBe(true);
    expect(canReparentTo(COLLECTIONS, CHILD_B, ROOT_D)).toBe(true);
    // 候选里没有的 id（不存在/非 ULID）也拦住：容器不会发出这种补丁。
    expect(canReparentTo(COLLECTIONS, CHILD_B, '01JCQK5M7N9P2R4T6V8W0XZZZ')).toBe(false);
  });

  it('descendantIds：不含自己，含全部直接与间接下级', () => {
    expect(descendantIds(COLLECTIONS, ROOT_A)).toEqual(new Set([CHILD_B, CHILD_C]));
    expect(descendantIds(COLLECTIONS, CHILD_C)).toEqual(new Set([]));
  });

  it('视图的换父下拉只含候选（选中山野合集时河岸/溪流不进 options）', () => {
    const html = renderView(
      baseProps({
        ...selectedOverrides(),
        reparentOptions: reparentOptions(COLLECTIONS, ROOT_A),
      }),
    );
    expect(html).not.toContain(`<option value="${CHILD_B}"`);
    expect(html).not.toContain(`<option value="${CHILD_C}"`);
    expect(html).toContain(`<option value="${ROOT_D}"`);
    expect(html).toContain(TEXT.reparentHint);
  });
});

describe('顺序（swapSiblings：只与相邻同级交换）', () => {
  it('相邻交换返回两条 order 补丁；边界返回空数组', () => {
    expect(swapSiblings(COLLECTIONS, CHILD_B, 'down')).toEqual([
      { id: CHILD_B, order: 1 },
      { id: CHILD_C, order: 0 },
    ]);
    expect(swapSiblings(COLLECTIONS, CHILD_C, 'up')).toEqual([
      { id: CHILD_C, order: 0 },
      { id: CHILD_B, order: 1 },
    ]);
    expect(swapSiblings(COLLECTIONS, CHILD_B, 'up')).toEqual([]);
    expect(swapSiblings(COLLECTIONS, CHILD_C, 'down')).toEqual([]);
    expect(swapSiblings(COLLECTIONS, ROOT_D, 'down')).toEqual([]);
    expect(swapSiblings(COLLECTIONS, ROOT_A, 'up')).toEqual([]);
    expect(swapSiblings(COLLECTIONS, '01JCQK5M7N9P2R4T6V8W0XZZZ', 'up')).toEqual([]);
  });
});

describe('视图骨架（页头 / 双栏 / 树卡片内嵌建合集）', () => {
  it('PageHeader + 1.5fr/1fr 双栏 + 两张卡片；建合集在树卡片页脚', () => {
    const html = renderView(baseProps());
    expect(html).toContain('data-psb="page-header"');
    expect(html).toContain(TEXT.heading);
    expect(html).toContain('共 4 个合集');
    expect(html).toContain('data-psb="collections-grid"');
    expect(html.split('data-psb="surface-card"').length - 1).toBe(2);
    // 树在页脚前、建合集表单在详情之前（双栏顺序：树卡片 → 详情卡片）。
    expect(html.indexOf('data-psb="collection-tree"')).toBeLessThan(
      html.indexOf('data-psb="collection-create"'),
    );
    expect(html.indexOf('data-psb="collection-create"')).toBeLessThan(
      html.indexOf(TEXT.detailEmpty),
    );
    expect(html).toContain(TEXT.detailEmpty);
  });

  it('树按摊平顺序渲染；深度落在 data-depth；选中行金边标记唯一', () => {
    const html = renderView(baseProps({ selectedId: CHILD_B }));
    const order = ['山野合集', '河岸子集', '溪流子集', '街拍合集'].map((name) =>
      html.indexOf(name),
    );
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);

    const rows = tagsWithHook(html, 'collection-row');
    expect(rows).toHaveLength(4);
    expect(rows.map((row) => /data-depth="(\d+)"/.exec(row)?.[1])).toEqual(['0', '1', '1', '0']);
    expect(rows.filter((row) => row.includes('data-selected="true"'))).toHaveLength(1);
    expect(html.split('aria-pressed="true"').length - 1).toBe(1);

    const unselected = renderView(baseProps());
    expect(unselected).not.toContain('data-selected="true"');
  });

  it('树的同级边界禁用：首行无上移、末行无下移（逐行按钩子断言）', () => {
    const html = renderView(baseProps());
    expect(tagsWithHook(html, 'collection-up').map((tag) => tag.includes('disabled'))).toEqual([
      true,
      true,
      false,
      false,
    ]);
    expect(tagsWithHook(html, 'collection-down').map((tag) => tag.includes('disabled'))).toEqual([
      false,
      false,
      true,
      true,
    ]);
  });

  it('空合集列表给空态；建合集表单仍在（空名称禁用提交）', () => {
    const empty = renderView(baseProps({ rows: [], createName: '' }));
    expect(empty).toContain(TEXT.emptyTitle);
    expect(empty).toContain(TEXT.emptyDescription);
    expect(empty).toContain('data-psb="collection-create"');
    expect(empty).toContain('共 0 个合集');
    expect(isDisabled(empty, 'collection-create')).toBe(true);

    const named = renderView(baseProps());
    expect(isDisabled(named, 'collection-create')).toBe(false);
    expect(isDisabled(renderView(baseProps({ createName: '  ' })), 'collection-create')).toBe(true);
    expect(isDisabled(renderView(baseProps({ creating: true })), 'collection-create')).toBe(true);
  });

  it('建合集表单有根级 / 各合集候选；失败给 InlineAlert', () => {
    const html = renderView(baseProps());
    expect(html).toContain(`>${TEXT.parentRoot}</option>`);
    expect(html).toContain(`<option value="${ROOT_A}">山野合集</option>`);
    expect(html).toContain(TEXT.createHeading);

    const failed = renderView(baseProps({ createError: 'precondition' }));
    expect(failed).toContain(TEXT.createFailed);
    expect(failed).toContain(errorKindLabels.precondition);
    expect(failed).toContain('role="alert"');
  });
});

describe('视图（选中详情 / 作品 / 状态条 / 删除）', () => {
  it('选中合集：workIds 翻作品标题；空合集给「还没有作品」提示', () => {
    const mountain = renderView(
      baseProps({
        selectedId: ROOT_A,
        selected: {
          id: ROOT_A,
          name: '山野合集',
          parentId: null,
          parentName: null,
          workIds: [WORK_1, WORK_2],
        },
        createParentOptions: [],
      }),
    );
    expect(mountain).toContain(TEXT.worksHeading);
    expect(mountain).toContain('山径八帧');
    expect(mountain).toContain('旷野独帧');
    expect(mountain).not.toContain(TEXT.worksEmpty);
    expect(mountain).toContain(TEXT.parentRoot);

    const riverside = renderView(
      baseProps({
        selectedId: CHILD_B,
        selected: {
          id: CHILD_B,
          name: '河岸子集',
          parentId: ROOT_A,
          parentName: '山野合集',
          workIds: [],
        },
        createParentOptions: [],
      }),
    );
    expect(riverside).toContain(TEXT.worksEmpty);
    expect(riverside).toContain(`${TEXT.parentLabel}：山野合集`);
  });

  it('workLabel：works 列表有标题给标题，没有回落显示 id 原样', () => {
    expect(workLabel(WORKS, WORK_1)).toBe('山径八帧');
    expect(workLabel(WORKS, '01JCQK5M7N9P2R4T6V8W0XZZZ')).toBe('01JCQK5M7N9P2R4T6V8W0XZZZ');
  });

  it('改名/换父按钮按草稿态禁用；干净草稿下两处都禁用、改过后可用', () => {
    const selected = {
      id: ROOT_A,
      name: '山野合集',
      parentId: null,
      parentName: null,
      workIds: [WORK_1],
    };
    const clean = renderView(
      baseProps({
        selectedId: ROOT_A,
        selected,
        renameDraft: '山野合集',
        reparentDraft: '',
        createParentOptions: [],
      }),
    );
    expect(isDisabled(clean, 'collection-rename')).toBe(true);
    expect(isDisabled(clean, 'collection-reparent')).toBe(true);
    expect(clean).toContain(TEXT.rename);
    expect(clean).toContain(TEXT.reparent);

    const dirty = renderView(
      baseProps({
        selectedId: ROOT_A,
        selected,
        renameDraft: '山野（改）',
        reparentDraft: ROOT_D,
        createParentOptions: [],
      }),
    );
    expect(isDisabled(dirty, 'collection-rename')).toBe(false);
    expect(isDisabled(dirty, 'collection-reparent')).toBe(false);
  });

  it('保存进行态 / 结局条：saving、saved、failed 各有提示', () => {
    const saving = renderView(baseProps({ ...selectedOverrides(), opSaving: true }));
    expect(saving).toContain(TEXT.saving);
    expect(saving).toContain('role="status"');
    expect(isDisabled(saving, 'collection-rename')).toBe(true);

    const saved = renderView(baseProps({ ...selectedOverrides(), outcome: { kind: 'saved' } }));
    expect(saved).toContain(TEXT.saved);

    const failed = renderView(
      baseProps({
        ...selectedOverrides(),
        outcome: { kind: 'failed', errorKind: 'precondition' },
      }),
    );
    expect(failed).toContain(TEXT.saveFailed);
    expect(failed).toContain(errorKindLabels.precondition);
    expect(failed).toContain('role="alert"');
  });

  it('删除：idle 可点；armed / running 触发按钮禁用（确认框走 Portal，不进 SSR）', () => {
    const idle = renderView(baseProps(selectedOverrides()));
    expect(idle).toContain(TEXT.delete);
    expect(isDisabled(idle, 'collection-delete')).toBe(false);
    expect(idle).not.toContain(TEXT.deleteConfirm);
    expect(idle).not.toContain('data-psb="confirm-dialog"');

    const armed = renderView(
      baseProps({ ...selectedOverrides(), deleteState: { phase: 'armed' } }),
    );
    expect(isDisabled(armed, 'collection-delete')).toBe(true);
    expect(armed).not.toContain(TEXT.deleteConfirm);

    const running = renderView(
      baseProps({ ...selectedOverrides(), deleteState: { phase: 'running' } }),
    );
    expect(isDisabled(running, 'collection-delete')).toBe(true);
  });

  it('删除被拦：仍有下级时 children 翻成名称回显，给取消入口', () => {
    const blocked = renderView(
      baseProps({
        ...selectedOverrides(),
        deleteState: {
          phase: 'failed',
          errorKind: 'precondition',
          children: [CHILD_B, CHILD_C],
        },
      }),
    );
    expect(blocked).toContain(TEXT.deleteBlocked);
    expect(blocked).toContain(TEXT.deleteChildren.replace('{names}', '河岸子集、溪流子集'));
    expect(blocked).toContain('data-psb="collection-delete-cancel"');
    expect(blocked).toContain('role="alert"');
  });

  it('删除被页面 follow 引用：换 referenced 文案并回显引用文件', () => {
    const blockedByPage = renderView(
      baseProps({
        ...selectedOverrides(),
        deleteState: {
          phase: 'failed',
          errorKind: 'precondition',
          paths: ['content/pages/p2.md'],
        },
      }),
    );
    expect(blockedByPage).toContain(TEXT.deleteBlockedReferenced);
    expect(blockedByPage).toContain(
      TEXT.deleteReferencedPaths.replace('{paths}', 'content/pages/p2.md'),
    );
    expect(blockedByPage).not.toContain(TEXT.deleteBlocked);
  });
});

describe('CollectionsPage 默认首项选中与缩略图网格加入合集', () => {
  it('defaultSelectedCollectionId：有合集时自动选中树首项，空集合返回 null', () => {
    expect(defaultSelectedCollectionId(COLLECTIONS)).toBe(ROOT_A);
    expect(defaultSelectedCollectionId([])).toBeNull();
  });

  it('CollectionsPage 容器初渲即默认选中首个合集，不再出现右半屏空洞', () => {
    const fullWorks: readonly WorkSummaryView[] = [
      { id: WORK_1, kind: 'series', title: '山径八帧', badge: 'idle', coverAssetId: null },
      { id: WORK_2, kind: 'single', title: '旷野独帧', badge: 'idle', coverAssetId: null },
    ];
    const assets: readonly AssetSummaryView[] = [
      {
        id: '01JCQK5M7N9P2R4T6V8W0X2ZA9',
        path: 'assets/originals/a9.jpg',
        mime: 'image/jpeg',
        width: 1200,
        height: 800,
        sha256: 'a'.repeat(64),
        title: '山径 09',
      },
    ];
    const html = renderToStaticMarkup(
      withImageStore(
        createElement(
          StudioClientContext.Provider,
          { value: createClientFixture() },
          createElement(CollectionsPage, {
            collections: COLLECTIONS,
            works: fullWorks,
            assets,
          }),
        ),
      ),
    );
    expect(html).toContain('data-psb="collection-detail"');
    expect(html).not.toContain(TEXT.detailEmpty);
    expect(html).toContain('data-selected="true"');
    expect(html).toContain('data-psb="collection-assignment-grid"');
  });

  it('TopicAssignmentPanel：缩略图网格展示「已归类」标记', () => {
    const assetId = '01JCQK5M7N9P2R4T6V8W0X2ZA9';
    const fullWorks: readonly WorkSummaryView[] = [
      { id: WORK_1, kind: 'single', title: '山径八帧', badge: 'idle', coverAssetId: assetId },
      { id: WORK_2, kind: 'single', title: '旷野独帧', badge: 'idle', coverAssetId: null },
    ];
    const assets: readonly AssetSummaryView[] = [
      {
        id: assetId,
        path: 'assets/originals/a9.jpg',
        mime: 'image/jpeg',
        width: 1200,
        height: 800,
        sha256: 'a'.repeat(64),
        title: '山径 09',
      },
    ];
    const html = renderToStaticMarkup(
      withImageStore(
        createElement(
          StudioClientContext.Provider,
          { value: createClientFixture() },
          createElement(TopicAssignmentPanel, {
            collectionId: ROOT_A,
            assignedWorkIds: [WORK_1],
            assets,
            works: fullWorks,
          }),
        ),
      ),
    );
    expect(html).toContain('data-psb="collection-assignment-card"');
    expect(html).toContain('data-psb="collection-assigned-badge"');
    expect(html).toContain('已归类');
  });
});
