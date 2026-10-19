/**
 * U-：组照编辑（Wave 4 S3，renderToStaticMarkup + 纯函数，纯 props 驱动）。
 *
 * 任务书 S3 验收的三条主轴都在这里：
 * - 建组后的编辑面：成员有序列表按顺序渲染、顺序号、封面标记；
 * - 换封面：`setCover` / `buildPatch` 只把 `coverAssetId` 变更写进补丁（顶层
 *   字段替换语义下，未改的键不覆盖），视图在封面成员上亮「封面」并给出换回
 *   「跟随首张」的出口；
 * - 移出到最后一张：`canRemoveMember` 在剩一张时为 false，视图禁用移出按钮并
 *   给提示；移出的成员是封面时封面回落「跟随首张」（不发 cover ∉ members 的补丁）。
 *
 * 输入与点击的交互归 e2e（D-112），与 work-editor / library 两页同款分工。
 */
import { describe, expect, it } from 'vitest';

import { createElement, renderToStaticMarkup } from '../../../../apps/studio/src/ui/testing.js';
import { SeriesEditorView } from '../../../../apps/studio/src/ui/features/series-editor/SeriesEditorView.js';
import type {
  DissolveState,
  SeriesEditorViewProps,
  SeriesEditorViewState,
} from '../../../../apps/studio/src/ui/features/series-editor/SeriesEditorView.js';
import {
  buildPatch,
  canRemoveMember,
  coverFollowsFirst,
  draftFromFrontmatter,
  draftFromWorkContent,
  isDirty,
  memberLabel,
  moveMember,
  removeMember,
  setCover,
} from '../../../../apps/studio/src/ui/features/series-editor/series-editor-model.js';
import type { SeriesDraft } from '../../../../apps/studio/src/ui/features/series-editor/series-editor-model.js';
import { interpolate, zhCNMessages } from '../../../../apps/studio/src/ui/app/messages.js';

const TEXT = zhCNMessages.series;

const ASSET_A = '01JCQK5M7N9P2R4T6V8W0X2ZA1';
const ASSET_B = '01JCQK5M7N9P2R4T6V8W0X2ZB2';
const ASSET_C = '01JCQK5M7N9P2R4T6V8W0X2ZC3';

const ASSETS = [
  { id: ASSET_A, title: '潮汐之间 01' },
  { id: ASSET_B, title: '潮汐之间 02' },
  { id: ASSET_C, title: '巷口' },
];

const DRAFT: SeriesDraft = {
  title: '潮汐之间',
  members: [ASSET_A, ASSET_B, ASSET_C],
  coverAssetId: null,
};

function readyState(
  overrides: Partial<Extract<SeriesEditorViewState, { status: 'ready' }>> = {},
): SeriesEditorViewState {
  return {
    status: 'ready',
    draft: DRAFT,
    saved: DRAFT,
    saving: false,
    outcome: null,
    dissolve: { phase: 'idle' },
    ...overrides,
  };
}

function baseProps(
  state: SeriesEditorViewState = readyState(),
  overrides: Partial<SeriesEditorViewProps> = {},
): SeriesEditorViewProps {
  return {
    state,
    assets: ASSETS,
    onTitleChange: () => undefined,
    onMoveMember: () => undefined,
    onSetCover: () => undefined,
    onCoverFollowsFirst: () => undefined,
    onRemoveMember: () => undefined,
    onSave: () => undefined,
    onArmDissolve: () => undefined,
    onCancelDissolve: () => undefined,
    onDissolve: () => undefined,
    ...overrides,
  };
}

function renderView(props: SeriesEditorViewProps): string {
  return renderToStaticMarkup(createElement(SeriesEditorView, props));
}

describe('建组后的编辑面（成员有序列表）', () => {
  it('成员按顺序渲染：顺序号、标题（id 翻译）、上移/下移按钮在边界禁用', () => {
    const html = renderView(baseProps());
    expect(html).toContain(TEXT.heading);
    expect(html).toContain(TEXT.membersHeading);
    expect(html).toContain('潮汐之间 01');
    expect(html).toContain('潮汐之间 02');
    expect(html).toContain('巷口');
    // 顺序号 1..3 都在
    for (const n of [1, 2, 3]) {
      expect(html).toContain(`>${n}</span>`);
    }
    expect(html).toContain(interpolate(TEXT.memberCount, { count: 3 }));
    // 第一行的上移禁用、最后一行的下移禁用；干净草稿下保存按钮也禁用 → 恰好 3 处
    expect(html.split('disabled').length - 1).toBe(3);
    expect(html).toContain(TEXT.moveUp);
    expect(html).toContain(TEXT.moveDown);
  });

  it('draftFromFrontmatter：组照读出草稿；kind 非 series 回 null（容器转 loadFailed/schema）', () => {
    expect(
      draftFromFrontmatter({ kind: 'series', title: 't', members: [ASSET_A], coverAssetId: null }),
    ).toEqual({
      title: 't',
      members: [ASSET_A],
      coverAssetId: null,
    });
    expect(draftFromFrontmatter({ kind: 'single', title: 't', assetId: ASSET_A })).toBeNull();
    // 宽容位：members 混入非字符串被滤掉、coverAssetId 非字符串按 null——
    // 有病的文件也能进编辑面去修（readWorkContent 不做 schema 校验的同款哲学）。
    expect(
      draftFromFrontmatter({ kind: 'series', members: [ASSET_A, 42], coverAssetId: 7 }),
    ).toEqual({ title: '', members: [ASSET_A], coverAssetId: null });
    expect(
      draftFromWorkContent({ id: 'w', frontmatter: { kind: 'series', members: [] }, body: '' }),
    ).toEqual({ title: '', members: [], coverAssetId: null });
  });

  it('moveMember：相邻交换；边界原样返回', () => {
    expect(moveMember(DRAFT.members, ASSET_B, 'up')).toEqual([ASSET_B, ASSET_A, ASSET_C]);
    expect(moveMember(DRAFT.members, ASSET_B, 'down')).toEqual([ASSET_A, ASSET_C, ASSET_B]);
    expect(moveMember(DRAFT.members, ASSET_A, 'up')).toEqual(DRAFT.members);
    expect(moveMember(DRAFT.members, ASSET_C, 'down')).toEqual(DRAFT.members);
  });

  it('memberLabel：素材列表有标题给标题，没有回落显示 id 原样', () => {
    expect(memberLabel(ASSETS, ASSET_A)).toBe('潮汐之间 01');
    expect(memberLabel(ASSETS, '01JCQK5M7N9P2R4T6V8W0X2ZZZ')).toBe('01JCQK5M7N9P2R4T6V8W0X2ZZZ');
  });
});

describe('换封面（保存补丁只带变更键）', () => {
  it('setCover 把封面钉到成员上；buildPatch 只含 coverAssetId', () => {
    const next = setCover(DRAFT, ASSET_C);
    expect(next.coverAssetId).toBe(ASSET_C);
    expect(isDirty(next, DRAFT)).toBe(true);
    expect(buildPatch(next, DRAFT)).toEqual({ coverAssetId: ASSET_C });
  });

  it('封面跟随首张（null）与「null → 有值」两个方向的补丁都正确', () => {
    const pinned: SeriesDraft = { ...DRAFT, coverAssetId: ASSET_A };
    expect(buildPatch(coverFollowsFirst(pinned), pinned)).toEqual({ coverAssetId: null });
    expect(buildPatch(pinned, DRAFT)).toEqual({ coverAssetId: ASSET_A });
  });

  it('视图在封面成员上亮「封面」，钉住时提供「跟随首张」出口', () => {
    const html = renderView(baseProps(readyState({ draft: { ...DRAFT, coverAssetId: ASSET_B } })));
    expect(html).toContain(TEXT.coverMark);
    expect(html).toContain(TEXT.coverFollowsFirst);
    // 未钉封面时不出现「跟随首张」按钮
    expect(renderView(baseProps())).not.toContain(TEXT.coverFollowsFirst);
  });

  it('setCover 对不在成员里的 id 原样返回（界面不发非法封面）', () => {
    expect(setCover(DRAFT, '01JCQK5M7N9P2R4T6V8W0X2ZZZ')).toBe(DRAFT);
  });
});

describe('移出到最后一张时的处理', () => {
  it('剩一张时 canRemoveMember 为 false，视图禁用移出并给提示；多张时不禁用', () => {
    expect(canRemoveMember([ASSET_A])).toBe(false);
    expect(canRemoveMember([ASSET_A, ASSET_B])).toBe(true);

    const lastOne = readyState({
      draft: { ...DRAFT, members: [ASSET_A] },
      saved: { ...DRAFT, members: [ASSET_A] },
    });
    const html = renderView(baseProps(lastOne));
    expect(html).toContain(`title="${TEXT.removeLastHint}"`);
    expect(html).toContain(TEXT.removeLastHint);
    expect(html.split('disabled').length - 1).toBeGreaterThanOrEqual(1);

    const two = renderView(
      baseProps(readyState({ draft: { ...DRAFT, members: [ASSET_A, ASSET_B] } })),
    );
    expect(two).not.toContain(TEXT.removeLastHint);
  });

  it('removeMember 移出普通成员只改 members；移出的是封面时封面回落 null（跟随首张）', () => {
    const pinned: SeriesDraft = { ...DRAFT, coverAssetId: ASSET_B };
    const plain = removeMember(DRAFT, ASSET_B);
    expect(plain.members).toEqual([ASSET_A, ASSET_C]);
    expect(plain.coverAssetId).toBeNull();

    const coverRemoved = removeMember(pinned, ASSET_B);
    expect(coverRemoved.members).toEqual([ASSET_A, ASSET_C]);
    expect(coverRemoved.coverAssetId).toBeNull();
    // 补丁同时带 members 与 coverAssetId，服务端一次落盘
    expect(buildPatch(coverRemoved, pinned)).toEqual({
      members: [ASSET_A, ASSET_C],
      coverAssetId: null,
    });
  });

  it('removeMember 对不存在的成员原样返回；isDirty 对顺序变化敏感', () => {
    expect(removeMember(DRAFT, '01JCQK5M7N9P2R4T6V8W0X2ZZZ')).toBe(DRAFT);
    const swapped: SeriesDraft = { ...DRAFT, members: [ASSET_B, ASSET_A, ASSET_C] };
    expect(isDirty(swapped, DRAFT)).toBe(true);
    expect(isDirty(DRAFT, DRAFT)).toBe(false);
  });
});

describe('保存与解散的状态条', () => {
  it('读取中 / 读取失败 / 加载完成三种局面各有状态', () => {
    const loading = renderView(baseProps({ status: 'loading' }));
    expect(loading).toContain(TEXT.loading);

    const failed = renderView(
      baseProps({
        status: 'loadFailed',
        errorKind: 'precondition',
        path: 'content/works/01JCQK5M7N9P2R4T6V8W0X2ZA1.md',
      }),
    );
    expect(failed).toContain(TEXT.loadFailed);
    expect(failed).toContain('role="alert"');
    expect(failed).toContain(
      TEXT.fileMissing.replace('{path}', 'content/works/01JCQK5M7N9P2R4T6V8W0X2ZA1.md'),
    );

    const ready = renderView(baseProps());
    expect(ready).toContain(TEXT.titleLabel);
    expect(ready).toContain(`id="series-editor-title"`);
  });

  it('保存中 / 失败 / 已保存的状态条按进行态切换；干净时保存按钮禁用', () => {
    const saving = renderView(baseProps(readyState({ saving: true })));
    expect(saving).toContain(TEXT.saving);
    expect(saving).toContain('role="status"');

    const failedSave = renderView(
      baseProps(readyState({ outcome: { kind: 'failed', errorKind: 'schema' } })),
    );
    expect(failedSave).toContain(TEXT.saveFailed);
    expect(failedSave).toContain('role="alert"');

    const saved = renderView(baseProps(readyState({ outcome: { kind: 'saved' } })));
    expect(saved).toContain(TEXT.saved);

    // 未改动：保存禁用；有未保存修改：dirty 提示出现、按钮文本仍在
    const clean = renderView(baseProps());
    expect(clean).toContain('disabled');
    const dirty = renderView(baseProps(readyState({ draft: { ...DRAFT, title: '改名' } })));
    expect(dirty).toContain(TEXT.dirty);
    expect(dirty).toContain(TEXT.save);
  });

  it('解散整组：armed 态给确认问句与确认/取消；失败带引用文件列表', () => {
    const armed = renderView(
      baseProps(readyState({ dissolve: { phase: 'armed' } satisfies DissolveState })),
    );
    expect(armed).toContain(TEXT.dissolveConfirm);
    expect(armed).toContain(TEXT.dissolveConfirmYes);
    expect(armed).toContain(TEXT.dissolveCancel);

    const running = renderView(
      baseProps(readyState({ dissolve: { phase: 'running' } satisfies DissolveState })),
    );
    expect(running).toContain(TEXT.dissolving);

    const blocked = renderView(
      baseProps(
        readyState({
          dissolve: {
            phase: 'failed',
            errorKind: 'precondition',
            paths: ['content/pages/01JCQK5M7N9P2R4T6V8W0X2ZP1.md'],
          } satisfies DissolveState,
        }),
      ),
    );
    expect(blocked).toContain(TEXT.dissolveBlocked);
    expect(blocked).toContain('content/pages/01JCQK5M7N9P2R4T6V8W0X2ZP1.md');

    const idle = renderView(baseProps());
    expect(idle).toContain(TEXT.dissolve);
    expect(idle).not.toContain(TEXT.dissolveConfirm);
  });
});
