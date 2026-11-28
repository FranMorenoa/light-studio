import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { RESERVED_ADDRESSES } from '../../../packages/core-schema/src/index.js';

import {
  DIAGNOSTIC_CODES,
  LIMITS,
  RULES,
  findRule,
  graphemeCount,
  isDiagnosticCode,
  runRule,
} from '../../../packages/checks/src/index.js';
import type {
  ArtifactSnapshot,
  AssetSnapshot,
  CheckInput,
  Diagnostic,
  PageSnapshot,
  ProjectSnapshot,
  RuleDescriptor,
  RuleId,
  TemplateBundleSnapshot,
  WorkSnapshot,
} from '../../../packages/checks/src/index.js';

function project(overrides: Partial<ProjectSnapshot> = {}): ProjectSnapshot {
  return {
    schemaVersion: 1,
    site: { sourceLocale: 'zh', locales: ['zh'], preset: 'editorial-black' },
    addresses: {},
    ...overrides,
  };
}

function input(overrides: Partial<CheckInput> = {}): CheckInput {
  return {
    project: project(),
    works: [],
    pages: [],
    assets: [],
    collections: [],
    templates: { missing: [] },
    tokenNames: ['--ink', '--gold'],
    external: {},
    ...overrides,
  };
}

function rule(id: RuleId): RuleDescriptor {
  const found = findRule(id);
  if (found === undefined) {
    throw new Error(`missing rule ${id}`);
  }
  return found;
}

function run(id: RuleId, overrides: Partial<CheckInput> = {}): readonly Diagnostic[] {
  return rule(id).fn(input(overrides));
}

function codes(diagnostics: readonly Diagnostic[]): string[] {
  return diagnostics.map((diagnostic) => diagnostic.code);
}

function page(overrides: Partial<PageSnapshot> = {}): PageSnapshot {
  return { id: 'p1', kind: 'custom', parentId: null, title: 'page', modules: [], ...overrides };
}

function asset(overrides: Partial<AssetSnapshot> = {}): AssetSnapshot {
  return {
    id: 'a1',
    sha256: 'sha-a1',
    width: 100,
    height: 200,
    title: 'asset',
    originalPath: 'assets/originals/2024/01/a1.jpg',
    ...overrides,
  };
}

function bundle(overrides: Partial<TemplateBundleSnapshot> = {}): TemplateBundleSnapshot {
  return {
    directoryName: 'editorial-black',
    templateId: 'editorial-black',
    contractVersion: 1,
    slots: [
      { name: 'site.header', accepts: [] },
      { name: 'page.body', accepts: ['catalog', 'section', 'gallery'] },
    ],
    accepts: ['catalog', 'section', 'gallery'],
    layouts: [
      { kind: 'home', slots: ['page.body'] },
      { kind: 'about', slots: ['page.body'] },
      { kind: 'gallery', slots: ['page.body'] },
      { kind: 'detail-preset', slots: ['page.body'] },
      { kind: 'custom', slots: ['page.body'] },
    ],
    tokens: ['--ink'],
    styles: [{ path: 'styles/main.css', exists: true }],
    ...overrides,
  };
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
    Object.freeze(value);
  }
  return value;
}

describe('规则注册表', () => {
  it('12 条规则按 CHK-01…CHK-12 注册，引用的 code 都在现行 code 表内', () => {
    expect(RULES).toHaveLength(12);
    expect(RULES.map((descriptor) => descriptor.id)).toEqual([
      'CHK-01',
      'CHK-02',
      'CHK-03',
      'CHK-04',
      'CHK-05',
      'CHK-06',
      'CHK-07',
      'CHK-08',
      'CHK-09',
      'CHK-10',
      'CHK-11',
      'CHK-12',
    ]);
    // 检查时机只此一张表（checks.md §3 分组），`Conclusion.level` 由它而来（D-089）。
    const expectedLevels = [
      ...Array<string>(5).fill('save'),
      ...Array<string>(4).fill('relation'),
      ...Array<string>(2).fill('source'),
      'publish',
    ];
    expect(RULES.map((descriptor) => descriptor.level)).toEqual(expectedLevels);
    for (const descriptor of RULES) {
      expect(descriptor.readOnly).toBe(true);
      expect(descriptor.codes.length).toBeGreaterThan(0);
      for (const code of descriptor.codes) {
        expect(isDiagnosticCode(code), code).toBe(true);
      }
    }
  });

  it('每条规则都在只读输入上可重复执行，且不修改快照', () => {
    const frozen = deepFreeze(input());
    const first = RULES.map((descriptor) => descriptor.fn(frozen));
    const second = RULES.map((descriptor) => descriptor.fn(frozen));
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    expect(Object.isFrozen(frozen)).toBe(true);
  });

  it('runRule 返回首条诊断；规则抛错时转成 check.rule_crashed', () => {
    const ok = runRule(rule('CHK-01'), input());
    expect(ok.diagnostic).toBeNull();
    expect(ok.diagnostics).toEqual([]);
    expect(ok.readOnly).toBe(true);

    const broken: RuleDescriptor = {
      ...rule('CHK-01'),
      fn: () => {
        throw new TypeError('boom');
      },
    };
    const crashed = runRule(broken, input(), { stage: 'relation' });
    expect(crashed.diagnostic?.code).toBe('check.rule_crashed');
    expect(crashed.diagnostic?.severity).toBe('error');
    expect(crashed.diagnostics).toHaveLength(1);
    expect(crashed.diagnostic?.params).toEqual({
      ruleId: 'CHK-01',
      stage: 'relation',
      errorKind: 'TypeError',
    });
    expect(crashed.diagnostic?.target).toEqual({ kind: 'check', id: 'CHK-01' });
  });
});

describe('CHK-01 / CHK-02 / CHK-03 地址', () => {
  it('非法字符、保留字、父页前缀', () => {
    const pages = [
      page({ id: 'parent', title: 'parent' }),
      page({ id: 'child', parentId: 'parent', title: 'child' }),
    ];
    const diagnostics = run('CHK-01', {
      pages,
      project: project({
        addresses: {
          zh: { bad: 'Bad_Slug', reserved: 'works', parent: 'parent', child: 'child' },
        },
      }),
    });
    expect(diagnostics.map((diagnostic) => diagnostic.code).sort()).toEqual([
      'address.invalid_chars',
      'address.parent_prefix_mismatch',
      'address.reserved_word',
    ]);
    const invalid = diagnostics.find((diagnostic) => diagnostic.code === 'address.invalid_chars');
    expect(invalid?.params).toEqual({ locale: 'zh', entityId: 'bad', slug: 'Bad_Slug', char: 'B' });
    expect(invalid?.severity).toBe('error');
    expect(invalid?.target).toEqual({ kind: 'address', id: 'zh:Bad_Slug' });

    const reserved = diagnostics.find((diagnostic) => diagnostic.code === 'address.reserved_word');
    expect(reserved?.params).toEqual({ slug: 'works', reserved: 'works' });
    // ADR-0010 §2：canonical 保留字恰为 12 个路由词，按字面顺序逐词断言，不加不减。
    expect(RESERVED_ADDRESSES).toEqual([
      'index',
      'about',
      'works',
      'work',
      'collections',
      'collection',
      'contact',
      'journal',
      'posts',
      'home',
      'page',
      'assets',
    ]);

    const prefix = diagnostics.find(
      (diagnostic) => diagnostic.code === 'address.parent_prefix_mismatch',
    );
    expect(prefix?.params).toEqual({
      locale: 'zh',
      pageId: 'child',
      slug: 'child',
      parentSlug: 'parent',
    });
    expect(prefix?.target).toEqual({ kind: 'page', id: 'child' });
  });

  it('首页地址 index 豁免保留字，作品/自建页仍拦（D-085）', () => {
    const home = run('CHK-01', {
      pages: [page({ id: 'home', kind: 'home' })],
      project: project({ addresses: { zh: { home: 'index' } } }),
    });
    expect(home).toEqual([]);

    const custom = run('CHK-01', {
      pages: [page({ id: 'custom', kind: 'custom' })],
      project: project({ addresses: { zh: { custom: 'index' } } }),
    });
    expect(codes(custom)).toEqual(['address.reserved_word']);
  });

  it('父页缺该语言地址时跳过前缀检查', () => {
    const diagnostics = run('CHK-01', {
      pages: [page({ id: 'child', parentId: 'parent' })],
      project: project({ addresses: { zh: { child: 'child' } } }),
    });
    expect(diagnostics).toEqual([]);
  });

  it('地址长度按字素簇计数，61 超过 60', () => {
    const slug = 'a'.repeat(61);
    const diagnostics = run('CHK-02', { project: project({ addresses: { zh: { w1: slug } } }) });
    expect(codes(diagnostics)).toEqual(['address.too_long']);
    expect(diagnostics[0]?.params).toEqual({ slug, length: 61, max: LIMITS.slugMaxGraphemes });
    expect(graphemeCount('😀'.repeat(61))).toBe(61);
    expect(
      run('CHK-02', { project: project({ addresses: { zh: { w1: 'a'.repeat(60) } } }) }),
    ).toEqual([]);
  });

  it('同语言重复才报，跨语言同名不报', () => {
    const diagnostics = run('CHK-03', {
      project: project({ addresses: { zh: { w2: 'same', w1: 'same' }, en: { w1: 'same' } } }),
    });
    expect(codes(diagnostics)).toEqual(['address.duplicate']);
    expect(diagnostics[0]?.params).toEqual({
      locale: 'zh',
      slug: 'same',
      count: 2,
      ids: 'w1,w2',
    });
  });
});

describe('CHK-04 / CHK-05 标题与单幅复用', () => {
  it('四类实体的标题超过 20 字素', () => {
    const long = '字'.repeat(21);
    const diagnostics = run('CHK-04', {
      works: [{ id: 'w1', kind: 'single', title: long, assetId: 'a1' }],
      assets: [asset({ title: long })],
      collections: [{ id: 'c1', parentId: null, name: long }],
      pages: [page({ title: long })],
    });
    expect(codes(diagnostics)).toEqual([
      'work.title_too_long',
      'work.title_too_long',
      'work.title_too_long',
      'work.title_too_long',
    ]);
    expect(diagnostics.map((diagnostic) => diagnostic.params.entityKind)).toEqual([
      'work',
      'asset',
      'collection',
      'page',
    ]);
    expect(diagnostics[0]?.params).toMatchObject({ entityId: 'w1', length: 21, max: 20 });
  });

  it('同一 assetId 被两个单幅作品引用', () => {
    const diagnostics = run('CHK-05', {
      works: [
        { id: 'w1', kind: 'single', title: 'w1', assetId: 'a1' },
        { id: 'w2', kind: 'single', title: 'w2', assetId: 'a1' },
        { id: 'w3', kind: 'series', title: 'w3', members: ['a1'], coverAssetId: null },
      ],
    });
    expect(codes(diagnostics)).toEqual(['work.single_asset_conflict']);
    expect(diagnostics[0]?.params).toEqual({ assetId: 'a1', count: 2, workIds: 'w1,w2' });
  });
});

describe('CHK-06 原图与哈希', () => {
  it('缺失 / 不可读 / 哈希不符', () => {
    const diagnostics = run('CHK-06', {
      assets: [
        asset({ id: 'a1', file: { exists: false } }),
        asset({ id: 'a2', file: { exists: true, readable: false } }),
        asset({ id: 'a3', sha256: 'expected-a3', file: { exists: true, sha256: 'actual-a3' } }),
      ],
    });
    expect(codes(diagnostics)).toEqual([
      'media.missing_original',
      'media.missing_original',
      'media.sha256_mismatch',
    ]);
    expect(diagnostics[0]?.params).toEqual({
      assetId: 'a1',
      path: 'assets/originals/2024/01/a1.jpg',
      reason: 'not_found',
    });
    expect(diagnostics[1]?.params).toMatchObject({ assetId: 'a2', reason: 'unreadable' });
    expect(diagnostics[2]?.params).toEqual({
      assetId: 'a3',
      expected: 'expected-a3',
      actual: 'actual-a3',
    });
  });

  it('尺寸与拍摄参数全等但哈希不同才提示疑似重复', () => {
    const exif = { capturedAt: '2024-01-01T00:00:00Z', camera: 'X100' };
    const diagnostics = run('CHK-06', {
      assets: [
        asset({ id: 'a1', sha256: 'sha1', width: 10, height: 20, exif }),
        asset({ id: 'a2', sha256: 'sha2', width: 10, height: 20, exif }),
        asset({ id: 'a3', sha256: 'sha3', width: 30, height: 40 }),
        asset({ id: 'a4', sha256: 'sha4', width: 30, height: 40 }),
      ],
    });
    expect(codes(diagnostics)).toEqual(['media.duplicate_suspected']);
    expect(diagnostics[0]?.severity).toBe('info');
    expect(diagnostics[0]?.params).toEqual({
      assetId: 'a1',
      candidateId: 'a2',
      width: 10,
      height: 20,
    });
  });
});

describe('CHK-07 删除前引用', () => {
  it('素材仍被单幅 / 成员 / 封面 / 现场备注引用', () => {
    const works: WorkSnapshot[] = [
      { id: 'w1', kind: 'single', title: 'w1', assetId: 'a1' },
      { id: 'w2', kind: 'series', title: 'w2', members: ['a1'], coverAssetId: null },
      { id: 'w3', kind: 'series', title: 'w3', members: ['a1'], coverAssetId: 'a1' },
      {
        id: 'w4',
        kind: 'series',
        title: 'w4',
        members: ['a2'],
        coverAssetId: null,
        sceneNotes: { a1: 'front light' },
      },
    ];
    const diagnostics = run('CHK-07', { works, deletion: { kind: 'asset', id: 'a1' } });
    expect(codes(diagnostics)).toEqual(['media.delete_blocked_by_reference']);
    expect(diagnostics[0]?.params).toEqual({ assetId: 'a1', count: 4, ids: 'w1,w2,w3,w4' });
  });

  it('合集仍被 follow 引用或仍有子合集', () => {
    const diagnostics = run('CHK-07', {
      pages: [
        page({
          modules: [
            { type: 'gallery', title: 'g', source: { mode: 'follow', collectionId: 'c1' } },
            { type: 'section', title: 's', source: { mode: 'fixed', workIds: [] } },
          ],
        }),
      ],
      collections: [
        { id: 'c1', parentId: null, name: 'c1' },
        { id: 'c2', parentId: 'c1', name: 'c2' },
      ],
      deletion: { kind: 'collection', id: 'c1' },
    });
    expect(codes(diagnostics).sort()).toEqual([
      'collection.delete_blocked_by_page',
      'collection.has_children',
    ]);
    const children = diagnostics.find(
      (diagnostic) => diagnostic.code === 'collection.has_children',
    );
    expect(children?.params).toEqual({ collectionId: 'c1', count: 1, ids: 'c2' });
  });
});

describe('CHK-08 作品引用完整', () => {
  it('缺失 asset、封面不在成员内、组照单成员', () => {
    const diagnostics = run('CHK-08', {
      assets: [asset({ id: 'a1' }), asset({ id: 'a2' })],
      works: [
        { id: 'w1', kind: 'single', title: 'w1', assetId: 'ghost' },
        { id: 'w2', kind: 'series', title: 'w2', members: ['a1', 'ghost'], coverAssetId: 'a2' },
        { id: 'w3', kind: 'series', title: 'w3', members: ['a1'], coverAssetId: null },
        {
          id: 'w4',
          kind: 'series',
          title: 'w4',
          members: ['a1'],
          coverAssetId: null,
          sceneNotes: { ghost2: 'note' },
        },
      ],
    });
    expect(codes(diagnostics).sort()).toEqual([
      'work.cover_not_in_members',
      'work.missing_asset',
      'work.missing_asset',
      'work.missing_asset',
      'work.series_single_member',
      'work.series_single_member',
    ]);
    const fields = diagnostics
      .filter((diagnostic) => diagnostic.code === 'work.missing_asset')
      .map((diagnostic) => diagnostic.params.field)
      .sort();
    expect(fields).toEqual(['assetId', 'members', 'sceneNotes']);
    const cover = diagnostics.find((diagnostic) => diagnostic.code === 'work.cover_not_in_members');
    expect(cover?.params).toEqual({ workId: 'w2', coverAssetId: 'a2' });
  });

  it('封面在成员内但素材缺失时只报一次', () => {
    const diagnostics = run('CHK-08', {
      works: [{ id: 'w1', kind: 'series', title: 'w1', members: ['ghost'], coverAssetId: 'ghost' }],
    });
    expect(codes(diagnostics).sort()).toEqual(['work.missing_asset', 'work.series_single_member']);
    expect(
      diagnostics.find((diagnostic) => diagnostic.code === 'work.missing_asset')?.params,
    ).toEqual({ workId: 'w1', assetId: 'ghost', field: 'members' });
  });
});

describe('CHK-09 页面引用', () => {
  it('follow 目标、detail-preset 唯一、目录目标缺失', () => {
    const diagnostics = run('CHK-09', {
      pages: [
        page({
          id: 'p1',
          modules: [
            { type: 'gallery', title: 'g', source: { mode: 'follow', collectionId: 'nope' } },
            {
              type: 'catalog',
              entries: [
                { title: 'ok', target: { kind: 'page', pageId: 'p2' } },
                { title: 'gone', target: { kind: 'missing' } },
              ],
            },
          ],
        }),
        page({ id: 'p2' }),
        page({ id: 'd1', kind: 'detail-preset' }),
        page({ id: 'd2', kind: 'detail-preset' }),
      ],
    });
    expect(codes(diagnostics).sort()).toEqual([
      'page.catalog_target_missing',
      'page.detail_preset_multiple',
      'page.module_follow_missing',
    ]);
    const follow = diagnostics.find(
      (diagnostic) => diagnostic.code === 'page.module_follow_missing',
    );
    expect(follow?.params).toEqual({ pageId: 'p1', moduleIndex: 0, collectionId: 'nope' });
    expect(follow?.target).toEqual({ kind: 'module', id: 'p1#0' });
    const preset = diagnostics.find(
      (diagnostic) => diagnostic.code === 'page.detail_preset_multiple',
    );
    expect(preset?.params).toEqual({ count: 2, ids: 'd1,d2' });
    const catalog = diagnostics.find(
      (diagnostic) => diagnostic.code === 'page.catalog_target_missing',
    );
    expect(catalog?.severity).toBe('warning');
    expect(catalog?.params).toEqual({
      pageId: 'p1',
      moduleIndex: 1,
      entryIndex: 1,
      entryTitle: 'gone',
    });
  });

  it('导航缺页面与缺翻译', () => {
    const diagnostics = run('CHK-09', {
      pages: [page({ id: 'p1' })],
      project: project({
        site: { sourceLocale: 'zh', locales: ['zh', 'en'], preset: 'editorial-black' },
        addresses: { zh: { p1: 'home' } },
        navigation: [{ pageId: 'ghost' }, { pageId: 'p1' }],
      }),
    });
    expect(codes(diagnostics).sort()).toEqual([
      'page.nav_missing_page',
      'page.nav_missing_translation',
    ]);
    const missingPage = diagnostics.find(
      (diagnostic) => diagnostic.code === 'page.nav_missing_page',
    );
    expect(missingPage?.params).toEqual({ navIndex: 0, pageId: 'ghost' });
    const missingTranslation = diagnostics.find(
      (diagnostic) => diagnostic.code === 'page.nav_missing_translation',
    );
    expect(missingTranslation?.params).toEqual({ navIndex: 1, locale: 'en', pageId: 'p1' });
  });
});

function chk10(overrides: Partial<CheckInput> = {}): readonly Diagnostic[] {
  return run('CHK-10', { templates: bundle(), ...overrides });
}

describe('CHK-10 项目与模板契约', () => {
  it('schema 过高时短路，只报一条', () => {
    const diagnostics = chk10({
      project: project({ schemaVersion: 2, supportedSchemaVersion: 1 }),
      templates: { missing: [] },
    });
    expect(codes(diagnostics)).toEqual(['project.schema_too_new']);
    expect(diagnostics[0]?.params).toEqual({ found: 2, supported: 1 });
  });

  it('未声明的 locale 只提示，预设缺失拦下模板检查', () => {
    const locale = chk10({
      project: project({ observedLocales: [{ locale: 'fr', path: 'content/works/fr' }] }),
    });
    expect(codes(locale)).toEqual(['project.locale_not_declared']);
    expect(locale[0]?.severity).toBe('warning');
    expect(locale[0]?.params).toEqual({ locale: 'fr', declared: 'zh', path: 'content/works/fr' });

    const preset = chk10({
      project: project({ presetState: { exists: false, hasManifest: false } }),
    });
    expect(codes(preset)).toEqual(['project.preset_missing']);
    expect(preset[0]?.params).toEqual({
      preset: 'editorial-black',
      path: 'templates/editorial-black',
    });
  });

  it('合法模板无诊断；读不到模板时原样带回 loadTemplate 的诊断', () => {
    expect(chk10()).toEqual([]);
    const missing = chk10({ templates: { missing: [] } });
    expect(missing).toEqual([]);
  });

  it('插槽封闭集先于后续步骤，遇 error 即停', () => {
    const diagnostics = chk10({
      templates: bundle({
        slots: [{ name: 'bogus', accepts: [] }],
        layouts: [],
        tokens: ['--nope'],
      }),
    });
    expect(codes(diagnostics)).toEqual(['template.slot_unknown']);
    expect(diagnostics[0]?.params).toEqual({
      templateId: 'editorial-black',
      slot: 'bogus',
      location: 'slots[0].name',
    });
  });

  it('模板 id、契约版本、layouts 覆盖五类 kind', () => {
    const duplicate = chk10({ templates: bundle({ directoryName: 'other-dir' }) });
    expect(codes(duplicate)).toEqual(['template.duplicate_id']);
    expect(duplicate[0]?.params).toEqual({
      templateId: 'editorial-black',
      directoryName: 'other-dir',
    });

    const mismatch = chk10({ renderContractVersion: 2 });
    expect(codes(mismatch)).toEqual(['template.contract_mismatch']);
    expect(mismatch[0]?.params).toEqual({
      templateId: 'editorial-black',
      found: 1,
      supported: 2,
    });

    const layouts = chk10({
      templates: bundle({
        layouts: [{ kind: 'home' }, { kind: 'about' }, { kind: 'gallery' }, { kind: 'custom' }].map(
          (layout) => ({ ...layout, slots: ['page.body'] }),
        ),
      }),
    });
    expect(codes(layouts)).toEqual(['template.missing_layout']);
    expect(layouts[0]?.params).toEqual({
      templateId: 'editorial-black',
      pageKind: 'detail-preset',
    });
  });

  it('accepts 只含三类模块', () => {
    const diagnostics = chk10({
      templates: bundle({
        slots: [{ name: 'page.body', accepts: ['widget'] }],
      }),
    });
    expect(codes(diagnostics)).toEqual(['template.module_not_accepted']);
    expect(diagnostics[0]?.params).toEqual({
      templateId: 'editorial-black',
      slot: 'page.body',
      moduleType: 'widget',
      pageId: '',
    });
  });

  it('layout 引用未声明的插槽', () => {
    const diagnostics = chk10({
      templates: bundle({
        layouts: ['home', 'about', 'gallery', 'detail-preset', 'custom'].map((kind) => ({
          kind,
          slots: [kind === 'home' ? 'page.hero' : 'page.body'],
        })),
      }),
    });
    expect(codes(diagnostics)).toEqual(['template.slot_unknown']);
    expect(diagnostics[0]?.params).toEqual({
      templateId: 'editorial-black',
      slot: 'page.hero',
      location: 'layouts.home.slots[0]',
    });
  });

  it('令牌、样式文件与未被引用的样式', () => {
    const token = chk10({ templates: bundle({ tokens: ['--nope'] }) });
    expect(codes(token)).toEqual(['template.token_unknown']);
    expect(token[0]?.params).toEqual({ templateId: 'editorial-black', token: '--nope' });

    const styles = chk10({
      templates: bundle({
        styles: [{ path: 'styles/gone.css', exists: false }],
        styleFindings: { unreferencedStyles: ['styles/orphan.css'] },
      }),
    });
    expect(codes(styles)).toEqual(['template.style_missing', 'template.style_missing']);
    expect(styles.map((diagnostic) => diagnostic.params.path)).toEqual([
      'styles/gone.css',
      'styles/orphan.css',
    ]);
  });

  it('样式 warning 与断点 error 同时产出，参数来自扫描事实', () => {
    const diagnostics = chk10({
      templates: bundle({
        styleFindings: {
          importantOverrides: [{ selector: '.poster', property: 'display' }],
          totalBytes: LIMITS.styleBudgetBytes + 1,
          colorLiterals: [{ path: 'styles/main.css', line: 12, literal: '#ddc28e' }],
          breakpoints: [{ path: 'styles/main.css', breakpoint: 999 }],
        },
      }),
    });
    expect(codes(diagnostics)).toEqual([
      'template.important_override',
      'template.style_budget',
      'template.color_literal',
      'template.breakpoint_unknown',
    ]);
    expect(diagnostics[0]?.severity).toBe('warning');
    expect(diagnostics[3]?.severity).toBe('error');
    expect(diagnostics[3]?.params).toEqual({
      templateId: 'editorial-black',
      path: 'styles/main.css',
      breakpoint: '999',
    });
  });

  it('渲染期超时与越权', () => {
    const diagnostics = chk10({
      templates: bundle({
        rendererFindings: {
          timeouts: [{ ms: 5000, scope: 'page' }],
          escapes: [{ capability: 'fs' }],
        },
      }),
    });
    expect(codes(diagnostics)).toEqual(['template.renderer_timeout', 'template.renderer_escape']);
    expect(diagnostics[0]?.params).toEqual({
      templateId: 'editorial-black',
      ms: 5000,
      scope: 'page',
    });
    expect(diagnostics[1]?.params).toEqual({ templateId: 'editorial-black', capability: 'fs' });
  });
});

describe('CHK-11 写入前置门', () => {
  it('没有持锁事实时不产诊断', () => {
    expect(run('CHK-11')).toEqual([]);
  });

  it('持锁事实转成 git.lock_conflict', () => {
    const diagnostics = run('CHK-11', {
      external: { lock: { lockPath: '.lock', pid: 4321, holder: 'studio' } },
    });
    expect(codes(diagnostics)).toEqual(['git.lock_conflict']);
    expect(diagnostics[0]?.params).toEqual({ lockPath: '.lock', pid: 4321, holder: 'studio' });
    expect(diagnostics[0]?.target).toEqual({ kind: 'repo', id: 'git' });
  });
});

function artifact(overrides: Partial<ArtifactSnapshot> = {}): ArtifactSnapshot {
  return {
    locale: 'zh',
    files: [],
    pages: [],
    assets: [],
    sitemapLocs: [],
    ...overrides,
  };
}

describe('CHK-12 产物可发布性', () => {
  it('没有产物事实时不产诊断', () => {
    expect(run('CHK-12')).toEqual([]);
  });

  it('产物文件哈希与记录不符', () => {
    const diagnostics = run('CHK-12', {
      artifact: artifact({
        files: [{ path: 'dist/zh/index.html', exists: true, sha256: 'actual' }],
        pages: [
          {
            path: 'dist/zh/index.html',
            pageId: 'p1',
            slug: 'home',
            address: '/zh/',
            indexable: true,
            sha256: 'expected',
            links: [],
          },
        ],
      }),
    });
    expect(codes(diagnostics)).toEqual(['build.asset_hash_mismatch']);
    expect(diagnostics[0]?.params).toEqual({
      path: 'dist/zh/index.html',
      expected: 'expected',
      actual: 'actual',
    });
    expect(diagnostics[0]?.target).toEqual({ kind: 'artifact', id: 'dist/zh/index.html' });
  });

  it('相对路径与 basePath 绝对路径混用', () => {
    const diagnostics = run('CHK-12', {
      artifact: artifact({
        pages: [
          {
            path: 'dist/zh/index.html',
            pageId: 'p1',
            slug: 'home',
            address: '/zh/',
            indexable: true,
            links: ['/about/', 'about/', 'https://example.com/x', '#frag'],
          },
        ],
      }),
    });
    expect(codes(diagnostics)).toEqual(['build.link_policy_mixed']);
    expect(diagnostics[0]?.params).toEqual({ path: 'dist/zh', count: 1, kind: 'mixed' });
  });

  it('绝对链接越过 basePath', () => {
    const diagnostics = run('CHK-12', {
      artifact: artifact({
        basePath: '/sub',
        pages: [
          {
            path: 'dist/zh/index.html',
            pageId: 'p1',
            slug: 'home',
            address: '/sub/zh/',
            indexable: true,
            links: ['/sub/about/', '/other/'],
          },
        ],
      }),
    });
    expect(diagnostics[0]?.params).toEqual({ path: 'dist/zh', count: 1, kind: 'absolute' });
  });

  it('撤回页出现在 sitemap、或别名页仍可跳转', () => {
    const diagnostics = run('CHK-12', {
      artifact: artifact({
        sitemapLocs: ['/zh/old/'],
        history: [
          {
            pageId: 'p1',
            slug: 'old',
            address: '/zh/old/',
            indexable: false,
            hasMetaRefresh: true,
            hasJsRedirect: false,
            withdrawn: true,
            internalHrefs: [],
          },
        ],
      }),
    });
    expect(codes(diagnostics)).toEqual(['build.withdrawn_in_sitemap']);
    expect(diagnostics[0]?.params).toEqual({
      pageId: 'p1',
      slug: 'old',
      reason: 'meta_refresh',
    });
    expect(diagnostics[0]?.target).toEqual({ kind: 'artifact', id: 'dist/zh/sitemap.xml' });
  });

  it('五个 scope 变化即 stale，manifestPath 有默认值', () => {
    const diagnostics = run('CHK-12', {
      artifact: artifact({
        currentScopes: { content: 'a', assets: 'b', theme: 'c', renderer: 'd' },
        manifestScopes: { content: 'a', assets: 'x', theme: 'c', renderer: 'y' },
      }),
    });
    expect(codes(diagnostics)).toEqual(['build.stale']);
    expect(diagnostics[0]?.severity).toBe('warning');
    expect(diagnostics[0]?.params).toEqual({
      scopes: 'assets,renderer',
      manifestPath: 'dist/zh/site-manifest.json',
    });
  });

  it('scope 全等时不报 stale', () => {
    const scopes = { content: 'a', assets: 'b', theme: 'c', renderer: 'd' };
    expect(
      run('CHK-12', { artifact: artifact({ currentScopes: scopes, manifestScopes: scopes }) }),
    ).toEqual([]);
  });
});

describe('包边界与纯函数约束', () => {
  it('源码不含 process.argv / process.exit / process.stdout，也不 import validation', () => {
    const source = readFileSync(
      new URL('../../../packages/checks/src/index.ts', import.meta.url),
      'utf8',
    );
    expect(source).not.toMatch(/process\.(argv|exit|stdout)/u);
    expect(source).not.toMatch(/@psb\/validation/u);
    expect(source).not.toMatch(/from ['"]node:/u);
  });

  it('规则引用的 code 全部来自现行 code 表', () => {
    const registered = new Set(DIAGNOSTIC_CODES.map((spec) => spec.code));
    for (const descriptor of RULES) {
      for (const code of descriptor.codes) {
        expect(registered.has(code), code).toBe(true);
      }
    }
  });
});
