import { build } from 'esbuild';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export interface ReviewAdapterBundle {
  readonly manifest: { readonly id: string; readonly version: string };
  readonly variant: { readonly id: string };
  readonly html: string;
  readonly css: string;
  readonly files: readonly {
    readonly path: string;
    readonly bytes: number;
    readonly sha256: string;
  }[];
}

export interface AdaptedReviewBlock {
  readonly html: string;
  readonly css: string;
  readonly fontStatus: string;
  readonly adaptedSha256: { readonly html: string; readonly css: string };
}

export type AdaptReviewResult =
  | { readonly ok: true; readonly value: AdaptedReviewBlock }
  | { readonly ok: false; readonly diagnostics: readonly unknown[] };

type AdapterModule = {
  readonly adaptBlock: (
    bundle: ReviewAdapterBundle,
    options: { readonly instanceId: string },
  ) => AdaptReviewResult;
  readonly BlockManifestSchema: {
    safeParse(
      input: unknown,
    ): { readonly success: true; readonly data: ReviewManifest } | { readonly success: false };
  };
  readonly validateBlockManifestStructure: (manifest: ReviewManifest) => readonly unknown[];
  readonly computeFileSha256: (bytes: Uint8Array) => string;
  readonly computeManifestDigest: (manifest: object) => string;
};

export interface ReviewManifest {
  readonly id: string;
  readonly version: string;
  readonly digest: string;
  readonly provenance: {
    readonly status: string;
    readonly archiveKey?: string;
    readonly sourceSha256?: Readonly<Record<string, string>>;
  };
  readonly variants: readonly {
    readonly id: string;
    readonly files: {
      readonly html: { readonly path: string; readonly sha256: string; readonly bytes: number };
      readonly css: { readonly path: string; readonly sha256: string; readonly bytes: number };
      readonly script?: { readonly path: string; readonly sha256: string; readonly bytes: number };
    };
  }[];
}

let adapterPromise: Promise<AdapterModule> | undefined;

export async function loadReviewRuntime(): Promise<AdapterModule> {
  adapterPromise ??= loadAdapter();
  return adapterPromise;
}

async function loadAdapter(): Promise<AdapterModule> {
  const result = await build({
    absWorkingDir: process.cwd(),
    bundle: true,
    conditions: ['@psb/source', 'node', 'import'],
    external: ['node:*'],
    format: 'cjs',
    platform: 'node',
    stdin: {
      contents: [
        "export { adaptBlock } from './packages/templates/src/adapt-block.ts';",
        "export { BlockManifestSchema, validateBlockManifestStructure } from './packages/templates/src/block-manifest.ts';",
        "export { computeFileSha256, computeManifestDigest } from './packages/templates/src/family.ts';",
      ].join('\n'),
      resolveDir: process.cwd(),
      sourcefile: 'w16-review-runtime.ts',
      loader: 'ts',
    },
    write: false,
  });
  const output = result.outputFiles[0];
  if (output === undefined) throw new Error('review adapter bundle was empty');
  const temporaryRoot = await mkdtemp(join(tmpdir(), 'psb-w16-review-'));
  const temporaryFile = join(temporaryRoot, 'adapter.cjs');
  try {
    await writeFile(temporaryFile, output.contents);
    const loaded = (await import(pathToFileURL(temporaryFile).href)) as {
      readonly default?: AdapterModule;
    } & AdapterModule;
    return loaded.default ?? loaded;
  } finally {
    await rm(temporaryRoot, { recursive: true, force: true });
  }
}

export function adaptReviewBlock(
  bundle: ReviewAdapterBundle,
  options: { readonly instanceId: string },
): Promise<AdaptReviewResult> {
  return loadReviewRuntime().then((module) => module.adaptBlock(bundle, options));
}
