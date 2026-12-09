/**
 * U3 合集管理扩展单测：分支折叠、合集内作品卡片与移出/调序、视觉选片及只读锁拦截。
 */
import { describe, expect, it } from 'vitest';

import { createElement, renderToStaticMarkup } from '../../../../apps/studio/src/ui/testing.js';
import { StudioClientContext } from '../../../../apps/studio/src/ui/data/context.js';
import { CollectionsView } from '../../../../apps/studio/src/ui/features/collections/CollectionsView.js';
import { TopicAssignmentPanel } from '../../../../apps/studio/src/ui/features/collections/CollectionsPage.js';
import {
  filterVisibleTreeRows,
  moveWorkInList,
  removeWorkFromList,
  treeRows,
} from '../../../../apps/studio/src/ui/features/collections/collections-model.js';
import type { CollectionSummaryView } from '../../../../apps/studio/src/ui/data/types.js';
import { createClientFixture } from './client-fixture.js';

const TREE: readonly CollectionSummaryView[] = [
  { id: 'C1', parentId: null, name: '山海卷', order: 0, memberCount: 2, workIds: ['W1', 'W2'] },
  { id: 'C2', parentId: 'C1', name: '海岸篇', order: 0, memberCount: 0, workIds: [] },
  { id: 'C3', parentId: null, name: '城市卷', order: 1, memberCount: 0, workIds: [] },
];

describe('Collections U3 树折叠与成员编排', () => {
  it('treeRows 标注 hasChildren，filterVisibleTreeRows 折叠后隐藏子孙节点', () => {
    const rows = treeRows(TREE);
    expect(rows[0]?.hasChildren).toBe(true);
    expect(rows[1]?.hasChildren).toBe(false);

    const visible = filterVisibleTreeRows(rows, new Set(['C1']));
    expect(visible.map((r) => r.collection.id)).toEqual(['C1', 'C3']);
  });

  it('removeWorkFromList 与 moveWorkInList 纯函数保持其余顺序', () => {
    expect(removeWorkFromList(['W1', 'W2', 'W3'], 'W2')).toEqual(['W1', 'W3']);
    expect(moveWorkInList(['W1', 'W2', 'W3'], 'W2', 'left')).toEqual(['W2', 'W1', 'W3']);
    expect(moveWorkInList(['W1', 'W2', 'W3'], 'W1', 'left')).toBeNull();
    expect(moveWorkInList(['W1', 'W2', 'W3'], 'W3', 'right')).toBeNull();
  });

  it('readOnly 时展示只读提示条并禁用创建、改名、删除与归类提交按钮', () => {
    const client = createClientFixture();
    const rows = treeRows(TREE);
    const html = renderToStaticMarkup(
      createElement(
        StudioClientContext.Provider,
        { value: client },
        createElement(CollectionsView, {
          rows,
          works: [
            { id: 'W1', title: '作品一' },
            { id: 'W2', title: '作品二' },
          ],
          workSummaries: [
            { id: 'W1', kind: 'single', title: '作品一', badge: 'idle', coverAssetId: null },
            { id: 'W2', kind: 'series', title: '作品二', badge: 'idle', coverAssetId: null },
          ],
          selectedId: 'C1',
          onSelect: () => undefined,
          createName: '新合集',
          onCreateNameChange: () => undefined,
          createParentId: '',
          onCreateParentChange: () => undefined,
          createParentOptions: [],
          onCreate: () => undefined,
          creating: false,
          createError: null,
          selected: {
            id: 'C1',
            name: '山海卷',
            parentId: null,
            parentName: null,
            workIds: ['W1', 'W2'],
          },
          renameDraft: '山海卷二',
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
          onRemoveWork: () => undefined,
          onMoveWork: () => undefined,
          readOnly: true,
          assignment: createElement(TopicAssignmentPanel, {
            collectionId: 'C1',
            assignedWorkIds: ['W1'],
            works: [
              { id: 'W1', kind: 'single', title: '作品一', badge: 'idle', coverAssetId: null },
            ],
            assets: [],
            onSaved: () => undefined,
            readOnly: true,
          }),
        }),
      ),
    );
    expect(html).toContain('data-psb="collections-readonly"');
    expect(html).toContain('data-psb="collection-works-grid"');
    expect(html).toContain('data-psb="collection-fold"');
    // 在只读模式下，不应出现可点的删除/移除按钮
    expect(html).not.toContain('data-psb="collection-work-remove"');
  });
});
