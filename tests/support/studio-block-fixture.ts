import { cp, mkdir, rm, writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ProjectV2Schema, type PageComposition } from '../../packages/core-schema/src/index.js';
import {
  readPageDocuments,
  writeFrontMatter,
  writeProjectV2,
  writeTextAtomic,
} from '../../packages/project-io/src/index.js';
import { computeManifestDigest } from '../../packages/templates/src/index.js';
import { buildBlock, setupFamily, FAMILY_ID } from '../unit/templates/block-helpers.js';
import { syntheticFixture, S5_PAGE, S5_HTML, S5_CSS } from './block-build-fixture.js';

export const S6_PAGE = S5_PAGE;
export const S6_COMPOSITION = '01JD8Q2W3X4Y5Z6A7B8C9DF001';

/**
 * W16 预览点字用例专用：两块各带一个必填文字位与一个可隐藏的选填文字位，
 * 脚本把解析后的 inputs 写回 DOM，才能验证「点预览文字 → 聚焦输入框」。
 */
const S6_HTML = S5_HTML.replace(
  '<h2 id="label">Synthetic mechanism</h2>',
  '<h2 id="label">Synthetic mechanism</h2><p id="subtitle">静态副标题</p>',
);

export async function prepareStudioBlocks(): Promise<void> {
  const root = await syntheticFixture('s6-editor-source');
  const target = join(process.cwd(), 'tests/.tmp/e2e-block-editor');
  const familyTarget = join(process.cwd(), 'tests/.tmp/e2e-block-families');
  const hero = buildBlock({ id: 's6-hero', html: S6_HTML, css: S5_CSS });
  hero.manifest.name = { 'zh-CN': '开场板块' };
  hero.manifest.inputs = [
    {
      name: 'content',
      type: 'works',
      required: true,
      role: 'content',
      localizable: false,
      expand: 'cover',
    },
    { name: 'copy', type: 'text', required: true, role: 'content', localizable: true },
    { name: 'subtitle', type: 'text', required: false, role: 'decoration', localizable: true },
  ];
  hero.manifest.variants[0]!.paramsSchema = {
    type: 'object',
    properties: { size: { type: 'integer', minimum: 1, maximum: 5, default: 2 } },
    additionalProperties: false,
  };
  const gallery = buildBlock({ id: 's6-gallery', html: S6_HTML, css: S5_CSS });
  gallery.manifest.name = { 'zh-CN': '作品板块' };
  gallery.manifest.inputs = structuredClone(hero.manifest.inputs);
  const recipe: PageComposition = {
    schemaVersion: 1,
    id: S6_COMPOSITION,
    version: '1.0.0',
    styleFamilyId: FAMILY_ID,
    name: { 'zh-CN': '测试双板块' },
    preview: '',
    pageKinds: ['home'],
    entries: ['s6-hero', 's6-gallery'].map((id, index) => ({
      key: 'entry-' + index,
      blockId: id,
      blockVersion: '1.0.0',
      variantId: 'default',
      params: id === 's6-hero' ? { size: 2 } : {},
      bindingSlots: {
        content: { type: 'works', required: true },
        copy: { type: 'text', required: true },
        subtitle: { type: 'text', required: false },
      },
    })),
    chrome: { navigation: 'neutral', footer: 'neutral' },
  };
  const family = await setupFamily({
    blocks: [{ build: hero }, { build: gallery }],
    family: (manifest) => {
      manifest.provenance.status = 'approved';
      recipe.styleFamilyId = manifest.id;
      manifest.compositions.push({
        id: recipe.id,
        version: recipe.version,
        digest: computeManifestDigest(recipe),
      });
    },
    extraFiles: { ['compositions/' + recipe.id + '.json']: JSON.stringify(recipe) },
  });
  try {
    const project = ProjectV2Schema.parse(
      JSON.parse(await readFile(join(root, 'project.json'), 'utf8')),
    );
    project.site.styleFamily = {
      id: family.family.id,
      version: family.family.version,
      digest: family.family.digest,
    };
    await writeProjectV2(root, project);
    const page = (await readPageDocuments(root)).find((entry) => entry.value.id === S6_PAGE);
    if (page?.kind !== 'v2') throw Error('fixture page missing');
    await writeTextAtomic(
      join(root, 'content/pages', S6_PAGE + '.md'),
      writeFrontMatter(
        {
          ...page.value,
          layout: {
            mode: 'blocks',
            blocks: [],
            chrome: { navigation: 'neutral', footer: 'neutral' },
          },
        },
        '',
      ),
    );
    await rm(target, { recursive: true, force: true });
    await rm(familyTarget, { recursive: true, force: true });
    await mkdir(familyTarget, { recursive: true });
    await cp(root, target, { recursive: true });
    await cp(family.root, join(familyTarget, family.family.id), { recursive: true });
    await writeFile(join(target, '.gitignore'), '.studio/\n.lock\n.preview/\nchecks/\n');
  } finally {
    await family.cleanup();
  }
}
