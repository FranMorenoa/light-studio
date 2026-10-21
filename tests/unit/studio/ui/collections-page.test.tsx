/**
 * U-：合集树（Wave 4 S4，renderToStaticMarkup + 纯函数，纯 props 驱动）。
 *
 * 任务书 S4 的验收主轴：
 * - 树：根 → 子合集缩进（treeRows 的深度与同级 order 排序），点节点显示该合集的
 *   `workIds` 作品（id 翻标题，空合集给提示）；
 * - 换父的环拦截：「自己 / 自己的后代」不进换父候选（`reparentOptions`），视图
 *   的 select 因此不可能发出成环补丁；`canReparentTo` 再兜一道；
 * - 顺序：上移 / 下移只交换相邻同级（`swapSiblings` 返回两条 order 补丁，边界
 *   返回空），视图在同级边界禁用按钮；
 * - 删除：仍有下级时失败信封顶层 `children` 翻成名称回显。
 *
 * 交互细节归 e2e（D-112），与 work-editor / library / series-editor 同款分工。
 */
import { describe, expect, it } from 'vitest';

import { createElement, renderToStaticMarkup } from '../../../../apps/studio/src/ui/testing.js';
import { CollectionsView } from '../../../../apps/studio/src/ui/features/collections/CollectionsView.js';
import type { CollectionsViewProps } from '../../../../apps/studio/src/ui/features/collections/CollectionsView.js';
import {
  canReparentTo,
  descendantIds,
  reparentOptions,
  swapSiblings,
  treeRows,
  workLabel,
} from '../../../../apps/studio/src/ui/features/collections/collections-model.js';
import type { CollectionSummaryView } from '../../../../apps/studio/src/ui/data/types.js';
import { zhCNMessages } from '../../../../apps/studio/src/ui/app/messages.js';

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

/** 选中「山野合集」的详情态：outcome / opSaving / deleteState 都渲染在详情区内。 */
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

describe('视图（选中详情 / 作品 / 状态条 / 空态）', () => {
  it('树按摊平顺序渲染；选中行亮 aria-pressed；未选中给提示', () => {
    const html = renderView(baseProps());
    const order = ['山野合集', '河岸子集', '溪流子集', '街拍合集'].map((name) =>
      html.indexOf(name),
    );
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html).not.toContain('aria-pressed="true"');
    expect(html).toContain(TEXT.detailEmpty);

    const selectedHtml = renderView(baseProps({ selectedId: CHILD_B }));
    expect(selectedHtml).toContain('aria-pressed="true"');
  });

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
    // 干净草稿：树的四处边界（A.up、B.up、C.down、D.down）+ 改名 + 换父 = 6 处禁用
    expect(clean.split('disabled').length - 1).toBe(6);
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
    // 改名与换父都有变更：只剩树的四处边界禁用
    expect(dirty.split('disabled').length - 1).toBe(4);
  });

  it('空合集列表给空态；空名称禁用「建合集」', () => {
    const empty = renderView(baseProps({ rows: [] }));
    expect(empty).toContain(TEXT.emptyTitle);
    expect(empty).toContain(TEXT.emptyDescription);

    const baseCount = renderView(baseProps()).split('disabled').length - 1;
    const noNameCount = renderView(baseProps({ createName: '  ' })).split('disabled').length - 1;
    // 空名称只多一处禁用：建合集按钮（树的四处边界照旧）。
    expect(baseCount).toBe(4);
    expect(noNameCount).toBe(baseCount + 1);
    expect(renderView(baseProps({ createName: '  ' }))).toContain(TEXT.create);
  });

  it('保存进行态 / 结局条：saving、saved、failed 各有提示（都在详情区内）', () => {
    const saving = renderView(baseProps({ ...selectedOverrides(), opSaving: true }));
    expect(saving).toContain(TEXT.saving);
    expect(saving).toContain('role="status"');

    const saved = renderView(baseProps({ ...selectedOverrides(), outcome: { kind: 'saved' } }));
    expect(saved).toContain(TEXT.saved);

    const failed = renderView(
      baseProps({
        ...selectedOverrides(),
        outcome: { kind: 'failed', errorKind: 'precondition' },
      }),
    );
    expect(failed).toContain(TEXT.saveFailed);
    expect(failed).toContain('role="alert"');
  });

  it('删除两段式：armed 给确认问句；仍有下级时 children 翻成名称回显', () => {
    const armed = renderView(
      baseProps({ ...selectedOverrides(), deleteState: { phase: 'armed' } }),
    );
    expect(armed).toContain(TEXT.deleteConfirm);
    expect(armed).toContain(TEXT.deleteConfirmYes);
    expect(armed).toContain(TEXT.deleteCancel);

    const running = renderView(
      baseProps({ ...selectedOverrides(), deleteState: { phase: 'running' } }),
    );
    expect(running).toContain(TEXT.deleting);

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

    // 被页面 follow 引用（接回收区写路径后的新拦截，ADR-0041 §2.3）：换 referenced 文案并回显引用文件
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

    const idle = renderView(baseProps(selectedOverrides()));
    expect(idle).toContain(TEXT.delete);
    expect(idle).not.toContain(TEXT.deleteConfirm);
  });
});
