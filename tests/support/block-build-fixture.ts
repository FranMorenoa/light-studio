import { cp, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { AssetSchema, ProjectV2Schema } from '../../packages/core-schema/src/index.js';
import type { PageV2 } from '../../packages/core-schema/src/index.js';
import { main } from '../../packages/skill-cli/src/main.js';
import {
  readPageDocuments,
  writeTextAtomic,
  writeFrontMatter,
} from '../../packages/project-io/src/index.js';
import { copyMinimalFixture, makeDeps } from '../unit/skill-cli/helpers.js';
import { buildBlock, setupFamily } from '../unit/templates/block-helpers.js';
import { deriveOriginals } from '../visual/prepare-site.entry.js';

export const S5_INSTANCES = [
  '01JD8Q2W3X4Y5Z6A7B8C9D0F01',
  '01JD8Q2W3X4Y5Z6A7B8C9D0F02',
  '01JD8Q2W3X4Y5Z6A7B8C9D0F03',
];
export const S5_PAGE = '01JD8Q2W3X4Y5Z6A7B8C9D0E3H';
export const S5_WORK = '01JD8Q2W3X4Y5Z6A7B8C9D0E2G';
export const S5_ASSET = '01JD8Q2W3X4Y5Z6A7B8C9D0E1F';
export const S5_HTML =
  '<div class="card" id="card" aria-labelledby="label"><h2 id="label">Synthetic mechanism</h2><svg width="1" height="1"><defs><clipPath id="clip"><rect width="1" height="1"></rect></clipPath></defs><rect clip-path="url(#clip)" width="1" height="1"></rect></svg>{{#items}}<figure><img src="{{item.image}}" alt="{{item.alt}}"><figcaption>{{item.title}}</figcaption></figure>{{/items}}</div>';
export const S5_CSS =
  ':root{--tone:#222}.card{padding:20px;background:#eee;color:var(--tone)}.card img{width:40px;height:40px}.card h2{font-size:20px}@keyframes appear{from{opacity:.8}to{opacity:1}}.card{animation:appear .01s}';

export async function upgradeDirToV2(root: string): Promise<void> {
  const projectRaw = JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as {
    schemaVersion?: number;
    site: Record<string, unknown>;
    [key: string]: unknown;
  };
  const nextSite = { ...projectRaw.site };
  delete nextSite['preset'];
  nextSite['styleFamily'] = {
    id: 'legacy',
    version: '0.0.0-legacy',
    digest: '0'.repeat(64),
  };
  await writeTextAtomic(
    join(root, 'project.json'),
    `${JSON.stringify({ ...projectRaw, schemaVersion: 2, site: nextSite }, null, 2)}\n`,
  );
  const pages = await readPageDocuments(root);
  for (const page of pages) {
    if (page.kind !== 'v1') continue;
    const { modules: _ignored, ...rest } = page.value;
    void _ignored;
    const v2Page: PageV2 = {
      ...rest,
      layout: {
        mode: 'blocks',
        blocks: [],
        chrome: { navigation: 'neutral', footer: 'neutral' },
      },
    };
    await writeTextAtomic(page.path, writeFrontMatter(v2Page, page.body));
  }
}

export async function migratedFixture(name: string): Promise<string> {
  const root = await copyMinimalFixture(name);
  await upgradeDirToV2(root);
  await deriveOriginals(root);
  return root;
}

export async function savePage(root: string, page: PageV2): Promise<void> {
  await writeTextAtomic(join(root, 'content/pages', page.id + '.md'), writeFrontMatter(page, ''));
}

export async function syntheticFixture(name: string): Promise<string> {
  const root = await migratedFixture(name);
  const build = buildBlock({ id: 's5-synthetic', html: S5_HTML, css: S5_CSS });
  build.manifest.pageKinds = ['home', 'gallery', 'detail-preset'];
  build.manifest.inputs = [
    {
      name: 'content',
      type: 'works',
      required: true,
      role: 'content',
      localizable: false,
      expand: 'cover',
    },
  ];
  const family = await setupFamily({
    blocks: [{ build }],
    family: (manifest) => {
      manifest.provenance.status = 'approved';
    },
  });
  try {
    const project = ProjectV2Schema.parse(
      JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as unknown,
    );
    project.site.styleFamily = {
      id: family.family.id,
      version: family.family.version,
      digest: family.family.digest,
    };
    project.site.basePath = '/photos';
    project.site.locales = ['zh-CN', 'en'];
    project.site.footer.en = 'Local synthetic fixture';
    project.addresses.en = { ...project.addresses['zh-CN'] };
    await writeFile(join(root, 'project.json'), JSON.stringify(project));
    await cp(
      family.root,
      join(root, 'templates/style-families', family.family.id, family.family.version),
      { recursive: true },
    );
    const page = (await readPageDocuments(root)).find((document) => document.value.id === S5_PAGE);
    if (page?.kind !== 'v2') throw new Error('v2 page missing');
    const blocks = S5_INSTANCES.map((instanceId) => ({
      source: 'design' as const,
      instanceId,
      blockId: 's5-synthetic',
      blockVersion: '1.0.0',
      variantId: 'default',
      params: {},
      bindings: { content: { type: 'works' as const, workIds: [S5_WORK] } },
    }));
    await savePage(root, { ...page.value, layout: { ...page.value.layout, blocks } });
    return root;
  } finally {
    await family.cleanup();
  }
}

export async function buildFixture(root: string): Promise<void> {
  const { deps, out, err } = makeDeps(root);
  const code = await main(['build', '--root', root, '--no-commit'], deps);
  if (code !== 0) throw new Error(out.join('') + err.join(''));
}

export async function rebuildWithChangedBindings(root: string): Promise<void> {
  const second = '01JD8Q2W3X4Y5Z6A7B8C9D0F08';
  const assets = JSON.parse(await readFile(join(root, 'content/assets.json'), 'utf8')) as unknown;
  if (!Array.isArray(assets)) throw Error('asset fixture');
  const typical = JSON.parse(
    await readFile(join(process.cwd(), 'tests/fixtures/typical/content/assets.json'), 'utf8'),
  ) as unknown;
  if (!Array.isArray(typical)) throw Error('typical assets');
  const asset = AssetSchema.parse(typical[0] as unknown);
  await cp(
    join(process.cwd(), 'tests/fixtures/typical', asset.originalPath),
    join(root, asset.originalPath),
  );
  await writeTextAtomic(
    join(root, 'content/assets.json'),
    JSON.stringify([...(assets as unknown[]), asset]),
  );
  await deriveOriginals(root);
  const work = (await readFile(join(root, 'content/works', S5_WORK + '.md'), 'utf8')).replace(
    S5_ASSET,
    asset.id,
  );
  await writeTextAtomic(
    join(root, 'content/works', second + '.md'),
    work.replace(S5_WORK, second).replace('title: 第一张照片', 'title: Second binding'),
  );
  const project = ProjectV2Schema.parse(
    JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as unknown,
  );
  for (const locale of project.site.locales) project.addresses[locale]![second] = 'second';
  await writeTextAtomic(join(root, 'project.json'), JSON.stringify(project));
  const document = (await readPageDocuments(root)).find((page) => page.value.id === S5_PAGE);
  if (document?.kind !== 'v2') throw Error('page missing');
  const blocks = document.value.layout.blocks
    .map((block, index) =>
      index === 1 && block.source === 'design'
        ? { ...block, bindings: { content: { type: 'works' as const, workIds: [second] } } }
        : block,
    )
    .reverse();
  await savePage(root, { ...document.value, layout: { ...document.value.layout, blocks } });
  await buildFixture(root);
}
