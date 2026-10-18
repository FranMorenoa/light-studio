import { describe, expect, it } from 'vitest';
import { zBasePath } from '../../../packages/core-schema/src/primitives.js';
import { ProjectSchema, SiteSchema } from '../../../packages/core-schema/src/project.js';
import { pageIdA, pageIdB, projectFixture } from './fixtures.js';

// U- 用例：覆盖 docs/specs/data-model.md §6.4 的 project.json 形状。
describe('ProjectSchema', () => {
  it('接受最小合法样例', () => {
    expect(ProjectSchema.safeParse(projectFixture).success).toBe(true);
  });

  it('schemaVersion 目前只接受 1', () => {
    expect(ProjectSchema.safeParse({ ...projectFixture, schemaVersion: 2 }).success).toBe(false);
    expect(ProjectSchema.safeParse({ ...projectFixture, schemaVersion: '1' }).success).toBe(false);
  });

  it('site.locales 至少一种，且必须是基础类型允许的语言标签', () => {
    expect(
      ProjectSchema.safeParse({ ...projectFixture, site: { ...projectFixture.site, locales: [] } })
        .success,
    ).toBe(false);
    expect(
      ProjectSchema.safeParse({
        ...projectFixture,
        site: { ...projectFixture.site, locales: ['zh-cn'] },
      }).success,
    ).toBe(false);
    expect(
      ProjectSchema.safeParse({
        ...projectFixture,
        site: { ...projectFixture.site, sourceLocale: 'zh-CN' },
      }).success,
    ).toBe(true);
  });

  it('addresses 是「语言 → 实体 id → slug」两层，缺语言键合法', () => {
    expect(
      ProjectSchema.safeParse({ ...projectFixture, addresses: { zh: { [pageIdA]: 'works' } } })
        .success,
    ).toBe(true);
    expect(ProjectSchema.safeParse({ ...projectFixture, addresses: {} }).success).toBe(true);
    // 语言层键受 zLocale 约束
    expect(
      ProjectSchema.safeParse({ ...projectFixture, addresses: { 'zh-cn': { [pageIdA]: 'works' } } })
        .success,
    ).toBe(false);
    // 实体层键受 zId 约束
    expect(
      ProjectSchema.safeParse({ ...projectFixture, addresses: { zh: { bad: 'works' } } }).success,
    ).toBe(false);
  });

  it('navigation 引用不存在的页面仍通过（I-10 由校验器负责）', () => {
    expect(
      ProjectSchema.safeParse({
        ...projectFixture,
        navigation: [{ pageId: '01ARZ3NDEKTSV4RRFFQ69G5FZZ', label: { zh: 'x' }, order: 0 }],
      }).success,
    ).toBe(true);
    expect(
      ProjectSchema.safeParse({ ...projectFixture, navigation: [{ pageId: pageIdB }] }).success,
    ).toBe(false);
  });

  it('settings.params.enabled=false 合法（I-12 是渲染层规则）', () => {
    expect(
      ProjectSchema.safeParse({
        ...projectFixture,
        settings: { params: { enabled: false } },
      }).success,
    ).toBe(true);
    expect(ProjectSchema.safeParse({ ...projectFixture, settings: { params: {} } }).success).toBe(
      false,
    );
  });

  it('favicon 允许 null 或字符串', () => {
    expect(
      ProjectSchema.safeParse({
        ...projectFixture,
        site: { ...projectFixture.site, favicon: 'favicon.ico' },
      }).success,
    ).toBe(true);
    expect(
      ProjectSchema.safeParse({
        ...projectFixture,
        site: { ...projectFixture.site, favicon: null },
      }).success,
    ).toBe(true);
  });
});

// U- 用例：Site.basePath 的缺省值与边界（data-model.md §6.4、ADR-0016 / D-068）。
describe('SiteSchema.basePath', () => {
  it('缺 basePath 时默认为空串', () => {
    const withoutBasePath: Record<string, unknown> = { ...projectFixture.site };
    delete withoutBasePath['basePath'];
    expect(SiteSchema.parse(withoutBasePath).basePath).toBe('');
  });

  it('只接受空串或以 / 开头、不以 / 结尾的路径前缀', () => {
    for (const basePath of ['', '/a/b', '/p-1']) {
      expect(SiteSchema.safeParse({ ...projectFixture.site, basePath }).success).toBe(true);
    }
    for (const basePath of ['a', '/a/', '/a//b', '/a b']) {
      expect(SiteSchema.safeParse({ ...projectFixture.site, basePath }).success).toBe(false);
    }
  });
});

describe('zBasePath', () => {
  it('可直接从 primitives 导出使用', () => {
    expect(zBasePath.safeParse('').success).toBe(true);
    expect(zBasePath.safeParse('/a/b').success).toBe(true);
    expect(zBasePath.safeParse('/p-1').success).toBe(true);
    expect(zBasePath.safeParse('a').success).toBe(false);
    expect(zBasePath.safeParse('/a/').success).toBe(false);
  });
});
