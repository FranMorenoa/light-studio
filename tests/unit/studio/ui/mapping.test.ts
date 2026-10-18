/**
 * U-：Diagnostic → DiagnosisView 的映射（P-Q07：映射落在 apps/studio）。
 * 断言 code 查表插值、target 标签、evidence 透传与缺键回退。
 */
import { describe, expect, it } from 'vitest';

import { toDiagnosisViews } from '../../../../apps/studio/src/ui/data/mapping.js';
import type { AppDiagnostic } from '../../../../apps/studio/src/ui/data/types.js';

const COVER_DIAGNOSTIC: AppDiagnostic = {
  code: 'work.cover_not_in_members',
  severity: 'error',
  params: { workId: '01WORK', coverAssetId: '01ASSET' },
  target: { kind: 'work', id: '01WORK' },
  evidence: { path: 'content/works/cover.md', range: [12, 15] },
};

describe('toDiagnosisViews', () => {
  it('按 code 查表拼 message，params 原样进占位符', () => {
    const [view] = toDiagnosisViews([COVER_DIAGNOSTIC]);
    expect(view?.message).toBe('组照封面不在成员里（封面素材 01ASSET）');
    expect(view?.severity).toBe('error');
  });

  it('targetLabel = 实体名 + id（diagnostics.md §5 的 kind 清单）', () => {
    const [view] = toDiagnosisViews([COVER_DIAGNOSTIC]);
    expect(view?.targetLabel).toBe('作品 01WORK');
  });

  it('address target 显示「地址 <locale:slug>」', () => {
    const [view] = toDiagnosisViews([
      {
        code: 'address.too_long',
        severity: 'error',
        params: { slug: 'spring-collection', length: 63, max: 60 },
        target: { kind: 'address', id: 'zh-CN:spring-collection' },
      },
    ]);
    expect(view?.targetLabel).toBe('地址 zh-CN:spring-collection');
    expect(view?.message).toContain('63');
    expect(view?.message).toContain('60');
  });

  it('数组型 params 用顿号串接（M07-R05 列出全部位置）', () => {
    const [view] = toDiagnosisViews([
      {
        code: 'address.duplicate',
        severity: 'error',
        params: { locale: 'zh-CN', slug: 'home', count: 2, ids: ['01A', '01B'] },
        target: { kind: 'address', id: 'zh-CN:home' },
      },
    ]);
    expect(view?.message).toContain('01A、01B');
  });

  it('缺文案的 code 回 code 本身，不编句子', () => {
    const [view] = toDiagnosisViews([
      {
        code: 'template.contract_version_mismatch',
        severity: 'error',
        params: {},
        target: { kind: 'project', id: 'project.json' },
      },
    ]);
    expect(view?.message).toBe('template.contract_version_mismatch');
  });

  it('evidence.path 透传给 DiagnosisView；无 evidence 时省略字段', () => {
    const views = toDiagnosisViews([
      COVER_DIAGNOSTIC,
      {
        code: 'page.nav_missing_translation',
        severity: 'warning',
        params: { navIndex: 1, locale: 'en', pageId: '01PAGE' },
        target: { kind: 'project', id: 'project.json' },
      },
    ]);
    expect(views[0]?.evidencePath).toBe('content/works/cover.md');
    expect('evidencePath' in (views[1] ?? {})).toBe(false);
  });
});
