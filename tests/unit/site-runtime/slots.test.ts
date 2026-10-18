import { describe, expect, it } from 'vitest';

import type { Module } from '../../../packages/core-schema/src/index.js';
import type { TemplateManifest } from '../../../packages/templates/src/index.js';
import { fillSlots } from '../../../packages/site-runtime/src/index.js';

import { failureCodes, failureParams } from '../templates/helpers.js';
import {
  catalogModule,
  composedPage,
  galleryModule,
  sectionModule,
  templateBundle,
  templateManifest,
} from './fixtures.js';

function bundleWith(layouts: TemplateManifest['layouts'], slots?: TemplateManifest['slots']) {
  return templateBundle({
    manifest: templateManifest(slots === undefined ? { layouts } : { layouts, slots }),
  });
}

function moduleTypes(modules: Module[]): string[] {
  return modules.map((module) => module.type);
}

describe('fillSlots / §6.2 顺序与归属', () => {
  it('按版式顺序建档，模块进第一个 accepts 命中的插槽', () => {
    const page = composedPage({
      modules: [sectionModule(), catalogModule(), galleryModule(), catalogModule()],
    });
    const bundle = bundleWith({ home: ['site.header', 'page.body', 'page.aside', 'page.footer'] }, [
      { name: 'site.header', accepts: [], required: true },
      { name: 'page.body', accepts: ['catalog'], required: true },
      { name: 'page.aside', accepts: ['catalog'], required: false },
      { name: 'page.footer', accepts: [], required: true },
    ]);

    const result = fillSlots(bundle, page);

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value.map((assignment) => assignment.slot)).toEqual([
      'site.header',
      'page.body',
      'page.aside',
      'page.footer',
    ]);
    // page.body 在 page.aside 之前且同样接受 catalog → 两个 catalog 都归 body。
    expect(result.value.map((assignment) => assignment.modules.length)).toEqual([0, 2, 0, 0]);
    expect(moduleTypes(result.value[1]?.modules ?? [])).toEqual(['catalog', 'catalog']);
  });

  it('版式里先出现的插槽优先（aside 放在 body 前就归 aside）', () => {
    const page = composedPage({ modules: [catalogModule()] });
    const bundle = bundleWith({ home: ['page.aside', 'page.body'] });

    const result = fillSlots(bundle, page);

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value[0]?.modules).toHaveLength(1);
    expect(result.value[1]?.modules).toHaveLength(0);
  });

  it('没有模块时每个插槽仍是空数组（D-070：版式结构不因内容为空消失）', () => {
    const page = composedPage({ modules: [], moduleData: [] });
    const bundle = bundleWith({ home: ['site.header', 'page.hero', 'page.body', 'page.footer'] });

    const result = fillSlots(bundle, page);

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value).toHaveLength(4);
    expect(result.value.every((assignment) => assignment.modules.length === 0)).toBe(true);
  });

  it('模块按原顺序进入插槽，不被插槽重排（§6.2）', () => {
    const first = catalogModule();
    const second = catalogModule();
    const page = composedPage({ modules: [first, second] });
    const bundle = bundleWith({ home: ['page.body'] });

    const result = fillSlots(bundle, page);

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value[0]?.modules[0]).toBe(first);
    expect(result.value[0]?.modules[1]).toBe(second);
  });
});

describe('fillSlots / 版式与插槽的失败面', () => {
  it('版式缺失 → template.missing_layout，target 是页面', () => {
    const page = composedPage({ layout: 'custom' });
    const bundle = bundleWith({ home: ['page.body'] });

    const result = fillSlots(bundle, page);

    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(failureCodes(result)).toEqual(['template.missing_layout']);
    expect(failureParams(result)[0]).toMatchObject({
      templateId: 'test-preset',
      pageKind: 'custom',
    });
    expect(result.diagnostics[0]?.target).toEqual({ kind: 'page', id: 'page-home' });
  });

  it('版式里出现未声明插槽 → template.slot_unknown（location=slot-not-declared）', () => {
    const bundle = bundleWith({ home: ['site.header', 'list.item', 'page.footer'] }, [
      { name: 'site.header', accepts: [], required: true },
      { name: 'page.footer', accepts: [], required: true },
    ]);

    const result = fillSlots(bundle, composedPage());

    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(failureCodes(result)).toEqual(['template.slot_unknown']);
    expect(failureParams(result)[0]).toMatchObject({
      slot: 'list.item',
      location: 'slot-not-declared',
    });
  });

  it('版式里的插槽不在 §6.1 封闭集 → template.slot_unknown（location=layout-not-in-closed-set）', () => {
    const bundle = bundleWith({ home: ['page.sidebar'] });

    const result = fillSlots(bundle, composedPage());

    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(failureParams(result)[0]).toMatchObject({
      slot: 'page.sidebar',
      location: 'layout-not-in-closed-set',
    });
  });

  it('版式里同名插槽重复 → template.slot_unknown（location=layout-duplicate）', () => {
    const bundle = bundleWith({ home: ['page.body', 'page.body'] });

    const result = fillSlots(bundle, composedPage());

    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(failureParams(result)[0]).toMatchObject({
      slot: 'page.body',
      location: 'layout-duplicate',
    });
  });
});
