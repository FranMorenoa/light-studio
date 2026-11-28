/**
 * w16-s7-p6-asset-review.mjs 的类型声明（脚本本体是 .mjs，根 tsconfig 无 allowJs；
 * 单测从 tests 侧 import 时靠这份声明过 NodeNext 的类型检查，同 check-skill-commands 先例）。
 */

export interface ReviewCheck {
  readonly id: string;
  readonly pass: boolean;
  readonly detail: string;
}

export interface ReviewChecks {
  readonly list: readonly ReviewCheck[];
  readonly failures: readonly ReviewCheck[];
  readonly passedCount: number;
}

export interface ReviewBlockEntry {
  readonly blockId: string;
  readonly partition: string;
  readonly category: string;
  readonly sourceFamily: string;
  readonly pageKinds: readonly string[];
  readonly status: 'adapted' | 'rejected';
  readonly source: {
    readonly archive: string;
    readonly archiveManifest: string;
    readonly draft: string;
    readonly adaptedDir?: string;
  };
  readonly shas: {
    readonly archiveHtml: string;
    readonly archiveCss: string;
    readonly draftDigest: string;
    readonly adaptedHtml?: string;
    readonly adaptedCss?: string;
    readonly derivedHtml?: string;
    readonly derivedCss?: string;
    readonly derivedPreviewPage?: string;
  };
  readonly previews: {
    readonly original:
      | { readonly kind: 'sandbox-iframe'; readonly safe: true; readonly files: readonly string[] }
      | {
          readonly kind: 'not-previewable';
          readonly safe: false;
          readonly reason: readonly string[];
          readonly files: readonly string[];
        }
      | null;
    readonly adapted: string | null;
    readonly derived: string | null;
    readonly derivedPreviewPage: string | null;
  };
  readonly rejection: {
    readonly code: string;
    readonly reasons: readonly string[];
    readonly diagnostics: readonly { readonly code: string; readonly reason: string | null }[];
    readonly record: string;
  } | null;
  readonly disposition?: {
    readonly decision: string;
    readonly decidedAt: string;
    readonly decidedBy: string;
  };
}

export interface ReviewImageEntry {
  readonly name: string;
  readonly bucket: string;
  readonly aspect: string;
  readonly role: string;
  readonly derivedSha256: string;
  readonly sampleImage: string;
  readonly source: Record<string, unknown>;
}

export interface ReviewIndex {
  readonly schemaVersion: number;
  readonly phase: string;
  readonly batchDate: string;
  readonly totals: {
    readonly blocks: number;
    readonly adapted: number;
    readonly rejected: number;
    readonly images: number;
    readonly selected: number;
    readonly notSelected: number;
  };
  readonly registry: {
    readonly provenanceStatus: string | null;
    readonly blocks: number;
    readonly compositions: number;
    readonly fonts: number;
    readonly sha256: string;
  };
  readonly rejectionDisposition: {
    readonly decision: string;
    readonly decidedAt: string;
    readonly decidedBy: string;
    readonly scope: string;
    readonly note: string;
    readonly reopenConditions: readonly string[];
    readonly effects: readonly string[];
  };
  readonly blocks: readonly ReviewBlockEntry[];
  readonly images: {
    readonly selected: readonly ReviewImageEntry[];
    readonly notSelected: readonly {
      readonly name: string;
      readonly status: string;
      readonly source: Record<string, unknown>;
    }[];
  };
  readonly verification: {
    readonly checksTotal: number;
    readonly checksPassed: number;
    readonly checksFailed: number;
    readonly failures: readonly string[];
  };
}

export interface ReviewOutput {
  readonly rel: string;
  readonly bytes: Buffer;
}

export function buildReviewIndex(): {
  readonly index: ReviewIndex;
  readonly checks: ReviewChecks;
};

export function computeOutputs(index: ReviewIndex): readonly ReviewOutput[];

export function verifyOutputs(
  outDir: string,
  outputs: readonly ReviewOutput[],
): { missing: string[]; different: string[]; extra: string[] };

export function writeOutputs(outDir: string, outputs: readonly ReviewOutput[]): number;

export function renderHtml(index: ReviewIndex): string;

export function classifyOriginalPreview(
  archiveHtmlText: string,
  archiveCssText: string,
): readonly string[];

export function canonicalJson(value: unknown): string;

export function computeManifestDigest(manifest: object): string;

export const DEFAULT_OUT_DIR: string;
export const OUT_DIR_REL: string;
export const BATCH_DATE: string;
export const REJECTION_DISPOSITION: {
  readonly decision: string;
  readonly decidedAt: string;
  readonly decidedBy: string;
  readonly scope: string;
  readonly note: string;
  readonly reopenConditions: readonly string[];
  readonly effects: readonly string[];
};
