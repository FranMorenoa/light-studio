import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { SiteManifestV2Schema } from '../../packages/core-schema/src/index.js';
import { resolvePageBlocks } from '../../packages/compose/src/index.js';
import { createBlockSourceSnapshot } from '../../packages/compose/src/index.js';
import { sha256Hex } from '../../packages/media/src/index.js';
import { loadBlockSource } from '../../packages/skill-cli/src/block-source.js';
import { planBlockLocale } from '../../packages/skill-cli/src/commands/block-build.js';
import { writeLocale } from '../../packages/skill-cli/src/commands/build-shared.js';
import { BLOCK_ENHANCEMENT_SOURCE } from '../../packages/site-runtime/src/block-enhancement.js';
export const ENHANCEMENT_RUNTIME_PATH =
  'assets/' + sha256Hex(new TextEncoder().encode(BLOCK_ENHANCEMENT_SOURCE)) + '.mjs';
import type { BlockRenderBundle } from '../../packages/site-runtime/src/index.js';
import { loadReviewContracts, loadReviewedBlock } from '../unit/compose/s4-batch-support.js';
import { makeDeps } from '../unit/skill-cli/helpers.js';
import {
  syntheticFixture,
  buildFixture,
  S5_INSTANCES,
  S5_PAGE,
  S5_WORK,
} from './block-build-fixture.js';

export type BrowserBuildMode = 'synthetic' | 'enhanced' | 'review' | 'states';
export const TEST_ENHANCEMENT =
  'globalThis.s5Loads=(globalThis.s5Loads||0)+1;export function init({root,inputs,signal,reducedMotion}){globalThis.s5Inits=(globalThis.s5Inits||0)+1;if(!inputs.content)throw Error("inputs missing");if(root.id.endsWith("F01")){root.replaceChildren();root.hidden=true;throw Error("sync");}if(root.id.endsWith("F02"))return Promise.reject(Error("async"));root.dataset.testReady=String(!signal.aborted);root.dataset.motion=String(reducedMotion);return ()=>{globalThis.s5Cleaned=(globalThis.s5Cleaned||0)+1;};}';

export async function prepareBrowserBuild(name: string, mode: BrowserBuildMode) {
  const root = await syntheticFixture(name);
  if (mode === 'synthetic') {
    await buildFixture(root);
    return { root, directory: join(root, 'dist') };
  }
  const loaded = await loadBlockSource(root, { toolVersion: '0.0.0-test' });
  if (!loaded.ok) throw new Error('load fixture');
  let source = loaded.snapshot;
  let bundles: readonly BlockRenderBundle[] = loaded.bundles;
  if (mode === 'enhanced') {
    const bytes = await readFile(join(process.cwd(), 'tests/support/s5-test.ttf'));
    const font = {
      path: 'assets/' + sha256Hex(bytes) + '.ttf',
      kind: 'font' as const,
      bytes,
      sha256: sha256Hex(bytes),
    };
    bundles = bundles.map((bundle) => ({
      ...bundle,
      bundle: {
        ...bundle.bundle,
        script: TEST_ENHANCEMENT,
        css:
          bundle.bundle.css +
          '@font-face{font-family:"S5 Test";src:url("./test.ttf")} .card::after{content:"A";font-family:"S5 Test"}',
      },
      files: { './test.ttf': font },
      enhancement: {
        source: TEST_ENHANCEMENT,
        sha256: sha256Hex(new TextEncoder().encode(TEST_ENHANCEMENT)),
        admission: 'test-only' as const,
        motion: false,
      },
    }));
  } else if (mode === 'states') {
    await buildFixture(root);
    const previous = SiteManifestV2Schema.parse(
      JSON.parse(await readFile(join(root, 'dist/zh-CN/site-manifest.json'), 'utf8')) as unknown,
    );
    const original = source.pages.find((page) => page.id === S5_PAGE)!;
    const base = original.layout.blocks[0]!;
    if (base.source !== 'design') throw Error('synthetic design required');
    const resource = {
      ...source.resources[0]!,
      contentRequirements: {
        content: {
          minItems: 2,
          preferredItems: 2,
          maxItems: 3,
          insufficient: 'neutral-insufficient' as const,
        },
      },
    };
    const short = {
      ...original,
      id: '01JD8Q2W3X4Y5Z6A7B8C9D0F10',
      layout: { ...original.layout, blocks: [base] },
    };
    const digest = '';
    const pages = [
      { ...original, layout: { ...original.layout, blocks: [] } },
      short,
      {
        ...short,
        id: '01JD8Q2W3X4Y5Z6A7B8C9D0F11',
        layout: {
          ...short.layout,
          blocks: [{ ...base, bindings: { content: { type: 'works' as const, workIds: [] } } }],
        },
      },
      {
        ...short,
        id: '01JD8Q2W3X4Y5Z6A7B8C9D0F12',
        layout: {
          ...short.layout,
          blocks: [
            {
              ...base,
              fallbacks: {
                content: { mode: 'neutral-insufficient' as const, acknowledgedDigest: digest },
              },
            },
          ],
        },
      },
      { ...short, id: '01JD8Q2W3X4Y5Z6A7B8C9D0F13', withdrawn: true },
      {
        ...short,
        id: '01JD8Q2W3X4Y5Z6A7B8C9D0F14',
        layout: { ...short.layout, blocks: [{ ...base, blockId: 'missing' }] },
      },
    ];
    const addresses = {
      ...source.project.addresses['zh-CN'],
      [S5_PAGE]: 'new',
      '01JD8Q2W3X4Y5Z6A7B8C9D0F10': 'short',
      '01JD8Q2W3X4Y5Z6A7B8C9D0F11': 'zero',
      '01JD8Q2W3X4Y5Z6A7B8C9D0F12': 'confirmed',
      '01JD8Q2W3X4Y5Z6A7B8C9D0F13': 'withdrawn',
      '01JD8Q2W3X4Y5Z6A7B8C9D0F14': 'invalid',
    };
    source = createBlockSourceSnapshot({
      ...source,
      pages,
      resources: [resource],
      project: {
        ...source.project,
        addresses: { ...source.project.addresses, 'zh-CN': addresses },
      },
    });
    const confirmed = source.pages.find((page) => page.id === '01JD8Q2W3X4Y5Z6A7B8C9D0F12')!;
    const acknowledgedDigest = resolvePageBlocks(confirmed, source, {
      locale: 'zh-CN',
      purpose: 'review',
      sha256Hex,
    }).blocks[0]!.inputs['content']!.acknowledgementDigest;
    source = createBlockSourceSnapshot({
      ...source,
      pages: source.pages.map((page) =>
        page.id === confirmed.id
          ? {
              ...page,
              layout: {
                ...page.layout,
                blocks: [
                  {
                    ...base,
                    fallbacks: {
                      content: { mode: 'neutral-insufficient' as const, acknowledgedDigest },
                    },
                  },
                ],
              },
            }
          : page,
      ),
    });
    const { deps } = makeDeps(root);
    const ctx = { cwd: root, deps, json: true };
    const planned = planBlockLocale(ctx, {
      snapshot: source,
      bundles,
      locale: 'zh-CN',
      buildId: '01JD8Q2W3X4Y5Z6A7B8C9D0F09',
      purpose: 'review',
      previousManifest: previous,
      verifySourceSnapshot: () => Promise.resolve(true),
    });
    if (!planned.ok) throw Error(JSON.stringify(planned));
    const written = await writeLocale(ctx, {
      root,
      distRoot: join(root, 'dist'),
      stamp: 's5-states',
      plan: planned.value,
      assetFiles: source.assetFiles ?? {},
      preview: true,
      quiet: true,
    });
    if (!written.ok) throw Error(JSON.stringify(written));
    return { root, directory: join(root, 'dist/.preview') };
  } else {
    const contract = (await loadReviewContracts()).find((item) => item.blockId === 'fp-new-25');
    if (!contract) throw new Error('review contract');
    const reviewed = await loadReviewedBlock(contract);
    const bindingName = reviewed.resource.inputs.find((item) => item.role === 'content')?.name;
    if (!bindingName) throw new Error('review content');
    source = createBlockSourceSnapshot({
      ...source,
      project: {
        ...source.project,
        site: {
          ...source.project.site,
          styleFamily: {
            id: reviewed.resource.styleFamilyId,
            version: reviewed.resource.familyVersion,
            digest: 'a'.repeat(64),
          },
        },
      },
      resources: [reviewed.resource],
      pages: source.pages.map((page) =>
        page.id === S5_PAGE
          ? {
              ...page,
              kind: 'detail-preset' as const,
              layout: {
                ...page.layout,
                blocks: [
                  {
                    source: 'design' as const,
                    instanceId: S5_INSTANCES[0]!,
                    blockId: reviewed.resource.blockId,
                    blockVersion: reviewed.resource.blockVersion,
                    variantId: reviewed.resource.variantId,
                    params: {},
                    bindings: {
                      [bindingName]: { type: 'current-work' as const, fields: ['members'] },
                    },
                  },
                ],
              },
            }
          : page,
      ),
    });
    bundles = [{ resource: reviewed.resource, bundle: reviewed.bundle }];
  }
  const { deps } = makeDeps(root);
  const ctx = { cwd: root, deps, json: true };
  const planned = planBlockLocale(ctx, {
    snapshot: source,
    bundles,
    locale: 'zh-CN',
    buildId: '01JD8Q2W3X4Y5Z6A7B8C9D0F09',
    purpose: 'review',
    verifySourceSnapshot: () => Promise.resolve(true),
  });
  if (!planned.ok) throw new Error(JSON.stringify(planned));
  if (
    mode === 'review' &&
    !planned.value.rendered.some((page) => page.html.includes('data-psb-instance'))
  )
    throw new Error(
      'review detail missing ' +
        JSON.stringify(planned.value.rendered.map((page) => page.path)) +
        ' ' +
        S5_WORK,
    );
  const written = await writeLocale(ctx, {
    root,
    distRoot: join(root, 'dist'),
    stamp: 's5-review',
    plan: planned.value,
    assetFiles: source.assetFiles ?? {},
    preview: true,
    quiet: true,
  });
  if (!written.ok) throw new Error(JSON.stringify(written));
  return { root, directory: join(root, 'dist/.preview') };
}

export { rebuildWithChangedBindings } from './block-build-fixture.js';
