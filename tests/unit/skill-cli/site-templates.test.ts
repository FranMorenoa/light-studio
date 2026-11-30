import { cp, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, it } from 'vitest';

import { assignTopic, deleteWork } from '../../../apps/studio/src/server/content.js';
import { checkExportedSite } from '../../../packages/skill-cli/src/commands/export-check.js';
import { applyImport, completePublicVariants } from '../../../apps/studio/src/server/import.js';
import {
  readFrontMatter,
  readPageDocuments,
  readProjectDocument,
  withProjectLock,
  writeFrontMatter,
} from '../../../packages/project-io/src/index.js';
import { main } from '../../../packages/skill-cli/src/main.js';
import { freshDir, makeDeps, REPO_ROOT, TYPICAL_FIXTURE } from './helpers.js';

const templateRoot = join(REPO_ROOT, 'apps', 'site-runtime', 'style-families');
const paper = join(templateRoot, 'folio-paper');
const gallery = join(templateRoot, 'folio-gallery');

it.each([
  { approvedCount: 0, roots: [] },
  { approvedCount: 1, roots: [paper] },
  { approvedCount: 2, roots: [paper, gallery] },
])(
  'defaults to an editable blank site with $approvedCount approved families',
  async ({ roots }) => {
    const root = await freshDir('default-blank-template');
    const { deps, out, err } = makeDeps(root, { productionStyleFamilyRoots: roots });
    const args = ['init', '--root', root, '--name', '默认空白站', '--no-commit'];
    expect(await main(args, deps), out.join('') + err.join('')).toBe(0);

    const pages = await readPageDocuments(root);
    expect(pages.map((page) => page.value.kind)).toEqual(['home']);
    const [home] = pages;
    if (home?.kind !== 'v2') throw new Error('missing editable v2 home');
    const projectPath = join(root, 'project.json');
    const before = await readFile(projectPath, 'utf8');
    expect(await readProjectDocument(root)).toMatchObject({
      ok: true,
      value: {
        kind: 'v2',
        value: {
          site: { styleFamily: null },
          navigation: [],
          addresses: { zh: { [home.value.id]: 'index' } },
        },
      },
    });
    const title = '编辑后的摄影首页';
    const edited = writeFrontMatter({ ...home.value, title }, '');
    await writeFile(home.path, edited);
    expect(await main(args, deps), out.join('') + err.join('')).toBe(0);
    expect(JSON.parse(out.at(-1) ?? '')).toMatchObject({ value: { noop: true, created: [] } });
    expect(await readFile(projectPath, 'utf8')).toBe(before);
    expect(await readFile(home.path, 'utf8')).toBe(edited);
    expect((await readPageDocuments(root)).map((page) => page.value.title)).toEqual([title]);
    expect(
      await main(['build', '--root', root, '--no-commit'], deps),
      out.join('') + err.join(''),
    ).toBe(0);
    expect(await readFile(join(root, 'dist', 'zh', 'index.html'), 'utf8')).toContain(title);
  },
);

it('builds a blank site with zero approved resources', async () => {
  const root = await freshDir('blank-template');
  const { deps, out, err } = makeDeps(root, { productionStyleFamilyRoots: [] });
  expect(
    await main(
      ['init', '--root', root, '--name', '空白', '--site-template', 'blank', '--no-commit'],
      deps,
    ),
    out.join('') + err.join(''),
  ).toBe(0);
  expect(await readProjectDocument(root)).toMatchObject({
    ok: true,
    value: { kind: 'v2', value: { site: { styleFamily: null } } },
  });
  expect((await readPageDocuments(root)).map((page) => page.value.kind)).toEqual(['home']);
  expect(
    await main(['build', '--root', root, '--no-commit'], deps),
    out.join('') + err.join(''),
  ).toBe(0);
  expect(await readFile(join(root, 'dist', 'zh', 'index.html'), 'utf8')).toContain('<main');
  expect(await main(['verify', '--root', root], deps), out.at(-1)).toBe(0);
  expect(await main(['publish', '--root', root, '--no-commit'], deps), out.at(-1)).toBe(0);
  const recordPath = join(root, 'dist', 'zh', 'publish-record.json');
  const first = JSON.parse(await readFile(recordPath, 'utf8')) as { publishId: string };
  expect(first).toMatchObject({ previousPublishId: null, excluded: [] });
  expect(await main(['publish', '--root', root, '--no-commit'], deps), out.at(-1)).toBe(0);
  expect(JSON.parse(await readFile(recordPath, 'utf8'))).toMatchObject({
    previousPublishId: first.publishId,
  });
});

it('rejects unavailable resources before writing and retries with a single set of references', async () => {
  const root = await freshDir('portfolio-template');
  const args = [
    'init',
    '--root',
    root,
    '--name',
    '照片',
    '--site-template',
    'photography-portfolio',
    '--no-commit',
  ];
  const { deps: incomplete } = makeDeps(root, { productionStyleFamilyRoots: [paper] });
  expect(await main(args, incomplete)).not.toBe(0);
  expect(await readdir(root)).toEqual([]);

  const { deps, out, err } = makeDeps(root, { productionStyleFamilyRoots: [paper, gallery] });
  expect(await main(args, deps), out.join('') + err.join('')).toBe(0);
  const projectPath = join(root, 'project.json');
  const savedProject = await readFile(projectPath, 'utf8');
  expect(await main(['init', '--root', root, '--name', '照片', '--no-commit'], deps)).toBe(0);
  expect(JSON.parse(out.at(-1) ?? '')).toMatchObject({ value: { noop: true, created: [] } });
  expect(await readFile(projectPath, 'utf8')).toBe(savedProject);
  expect(await main(args, deps), out.join('') + err.join('')).toBe(0);
  const pages = await readPageDocuments(root);
  expect(pages.map((page) => page.value.kind).sort()).toEqual([
    'about',
    'detail-preset',
    'gallery',
    'gallery',
    'home',
  ]);
  const project = await readProjectDocument(root);
  expect(project.ok && project.value.kind === 'v2' && project.value.value.navigation).toHaveLength(
    3,
  );
  expect(
    JSON.parse(await readFile(join(root, 'content', 'collections.json'), 'utf8')),
  ).toHaveLength(2);
  expect(
    await main(['build', '--root', root, '--no-commit'], deps),
    out.join('') + err.join(''),
  ).toBe(0);
  const html = await readFile(join(root, 'dist', 'zh', 'index.html'), 'utf8');
  expect(html).toContain('street/index.html');
  expect(html).toContain('landscape/index.html');
  expect(html).toContain('about-contact/index.html');
  const aboutHtml = await readFile(join(root, 'dist', 'zh', 'about-contact', 'index.html'), 'utf8');
  expect(aboutHtml).toContain('关于作者');
  expect(aboutHtml).toContain('个人肖像');
  expect(aboutHtml).toContain('联系与预约');
  expect(aboutHtml.match(/class="tier"/g)).toHaveLength(2);
  const exportCheck = await checkExportedSite(
    { cwd: root, deps, json: true },
    { global: { root, waitSeconds: 0, noCommit: true, quiet: true } },
  );
  expect(exportCheck.value).toMatchObject({ status: 'ok', findings: [] });
  const beforeDeletion = await readFile(join(root, 'content', 'collections.json'), 'utf8');
  const collections = JSON.parse(beforeDeletion) as { id: string }[];
  const first = collections[0];
  if (first === undefined) throw new Error('missing fixture collection');
  expect(
    await main(
      ['content', 'collection', 'delete', '--root', root, '--id', first.id, '--no-commit'],
      deps,
    ),
  ).not.toBe(0);
  expect(out.join('') + err.join('')).toContain('"collection.delete_blocked_by_page"');
  expect(await readFile(join(root, 'content', 'collections.json'), 'utf8')).toBe(beforeDeletion);
});

it('keeps topic membership and published links consistent through lock, bad reference, withdrawal, and deletion', async () => {
  const root = await freshDir('portfolio-topic-lifecycle');
  const photos = await freshDir('portfolio-topic-photos');
  await cp(
    join(
      TYPICAL_FIXTURE,
      'assets',
      'originals',
      '017f106070fc52d36283942ca5215e72bbf52dc864e8916fd84b39fbdb29fe07.png',
    ),
    join(photos, 'Topic sample.png'),
  );
  const { deps, out, err } = makeDeps(root, {
    productionStyleFamilyRoots: [
      join(templateRoot, 'folio-paper'),
      join(templateRoot, 'folio-gallery'),
    ],
  });
  const init = [
    'init',
    '--root',
    root,
    '--name',
    '照片',
    '--site-template',
    'photography-portfolio',
  ];
  expect(await main(init, deps), out.at(-1) ?? err.at(-1)).toBe(0);
  const writes: string[] = [];
  const studioDeps = {
    ...deps,
    onFilesWritten: (paths: readonly string[]) => writes.push(...paths),
  };
  const imported = await applyImport(
    root,
    { directory: photos, files: ['Topic sample.png'] },
    studioDeps,
  );
  if (!imported.ok) throw new Error(JSON.stringify(imported));
  expect(await completePublicVariants(root, imported.value.imported)).toEqual({
    completed: 1,
    failed: 0,
  });
  writes.length = 0;
  const index = join(root, 'content', 'collections.json');
  const projectPath = join(root, 'project.json');
  const originalIndex = await readFile(index, 'utf8');
  const originalProject = await readFile(projectPath, 'utf8');
  const [topic] = JSON.parse(originalIndex) as { id: string }[];
  const [asset] = imported.value.imported;
  if (topic === undefined || asset === undefined)
    throw new Error('missing topic or imported fixture');
  const selection = { collectionId: topic.id, mode: 'single' as const, ids: [asset.assetId] };
  const missingId = '01ZZZZZZZZZZZZZZZZZZZZZZZZ';
  const locked = await withProjectLock(root, { appVersion: deps.appVersion }, () =>
    assignTopic(root, selection, studioDeps),
  );
  expect(locked).toMatchObject({ ok: true, value: { ok: false, errorKind: 'locked' } });
  expect(await assignTopic(root, { ...selection, ids: [missingId] }, studioDeps)).toMatchObject({
    ok: false,
    precondition: { reason: 'not-found' },
  });
  expect(writes).toEqual([]);
  expect(await readFile(index, 'utf8')).toBe(originalIndex);
  expect(await readFile(projectPath, 'utf8')).toBe(originalProject);

  const assigned = await assignTopic(root, selection, studioDeps);
  expect(assigned.ok).toBe(true);
  if (!assigned.ok) throw new Error(JSON.stringify(assigned));
  const [workId] = assigned.value.workIds;
  if (workId === undefined) throw new Error('missing new work');
  expect(await assignTopic(root, selection, studioDeps)).toEqual(assigned);
  const dist = join(root, 'dist', 'zh');
  const street = join(dist, 'street', 'index.html');
  const landscape = join(dist, 'landscape', 'index.html');
  const project = await readProjectDocument(root);
  const slug =
    project.ok && project.value.kind === 'v2' ? project.value.value.addresses.zh?.[workId] : null;
  if (!slug) throw new Error('missing assigned work address');
  const workUrl = `${slug}/index.html`;
  const publish = () => main(['publish', '--root', root, '--no-commit'], deps);
  expect(await publish(), out.at(-1) ?? err.at(-1)).toBe(0);
  const withWork = await readFile(street, 'utf8');
  expect(withWork).toContain(workUrl);
  expect(await readFile(landscape, 'utf8')).not.toContain(workUrl);

  const originalPhoto = join(root, asset.originalPath);
  const photoBytes = await readFile(originalPhoto);
  const changedPhoto = Buffer.from(photoBytes);
  changedPhoto[changedPhoto.length - 1] = 0;
  if (changedPhoto.equals(photoBytes)) changedPhoto[changedPhoto.length - 1] = 1;
  await writeFile(originalPhoto, changedPhoto);
  expect(await publish()).toBe(1);
  expect(out.at(-1)).toContain('"media.sha256_mismatch"');
  expect(await readFile(street, 'utf8')).toBe(withWork);
  await writeFile(originalPhoto, photoBytes);

  const pages = await readPageDocuments(root);
  const page = pages.find((entry) => entry.kind === 'v2' && entry.value.title === '街头');
  if (page?.kind !== 'v2') throw new Error('missing topic page');
  await writeFile(page.path, page.rawText.replaceAll(topic.id, missingId));
  expect(await publish()).not.toBe(0);
  expect(await readFile(street, 'utf8')).toBe(withWork);
  await writeFile(page.path, page.rawText);

  const workPath = join(root, 'content', 'works', `${workId}.md`);
  const frontmatter = readFrontMatter(await readFile(workPath, 'utf8')) as Record<string, unknown>;
  await writeFile(workPath, writeFrontMatter({ ...frontmatter, withdrawn: true }, ''));
  expect(
    await assignTopic(root, { ...selection, mode: 'works', ids: [workId] }, studioDeps),
  ).toMatchObject({
    ok: false,
    precondition: { reason: 'not-found' },
  });
  expect(await publish(), out.at(-1) ?? err.at(-1)).toBe(0);
  expect(await readFile(street, 'utf8')).not.toContain(workUrl);
  expect(await readFile(join(dist, workUrl), 'utf8')).toContain('已撤下');
  expect(await deleteWork(root, workId, studioDeps)).toMatchObject({ ok: true });
  const collections = JSON.parse(await readFile(index, 'utf8')) as {
    id: string;
    workIds: string[];
  }[];
  expect(collections.find((entry) => entry.id === topic.id)?.workIds).toEqual([]);
  expect(await publish(), out.at(-1) ?? err.at(-1)).toBe(0);
  expect(await main(['verify', '--root', root], deps), out.at(-1) ?? err.at(-1)).toBe(0);
});
