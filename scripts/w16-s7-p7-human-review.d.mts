/**
 * `scripts/w16-s7-p7-human-review.mjs` 的类型声明（单测从 tests 侧 import 时用）。
 * 只声明单测实际消费的面；实现变更时同步本文件。
 */

export interface P7Facts {
  designOrigin: string;
  designOriginDeclared: string;
  license: string;
  humanSourceVisual: string;
  productionAdmission: string;
}

export interface P7Rejection {
  code: string;
  reasons: string[];
  note: string;
}

export interface P7Disposition {
  decision: string;
  decidedAt: string;
  decidedBy: string;
}

export interface P7BlockPreviews {
  original: { href: string; files: string[] };
  adapted: string;
  derived: string;
}

export interface P7Object {
  id: string;
  kind: 'block' | 'image';
  label: string;
  blockStatus?: 'adapted' | 'rejected';
  category?: string;
  pageKinds?: string[];
  sourceFamily?: string;
  facts?: P7Facts;
  rejection?: P7Rejection | null;
  disposition?: P7Disposition | null;
  previews?: P7BlockPreviews | null;
  evidence?: string[];
  shas?: Record<string, string>;
  assetId?: string;
  role?: string;
  roleTitle?: string;
  aspect?: string;
  derivedSha256?: string;
  derivedBytes?: number;
  imageRel?: string;
  source?: { name: string; pngSha256: string; pngBytes: number; model: string; prompt: string };
  subjectSha: string;
}

export interface P7Baseline {
  phase: string;
  inherited: { files: number; aggregate: string };
  crossIndexSha256: string;
  objectsDigest: string;
  objects: {
    total: number;
    blocks: number;
    adapted: number;
    rejected: number;
    images: number;
  };
}

export interface P7Data {
  phase: string;
  task: string;
  batchDate: string;
  page: { dir: string; depthFromRepoRoot: number };
  counts: { total: number; blocks: number; adapted: number; rejected: number; images: number };
  baseline: P7Baseline;
  declarations: { userDeclaration: string; notClaimed: string; boundaries: string };
  source: {
    crossIndex: string;
    crossIndexSha256: string;
    reviewPage: string;
    registry: {
      path: string;
      sha256: string;
      blocks: number;
      compositions: number;
      fonts: number;
      provenanceStatus: string;
    };
  };
  objects: P7Object[];
}

export interface P7Observation {
  objectId: string;
  kind: 'block' | 'image';
  status: string;
  note: string;
  observedAt: string | null;
}

export interface P7Record {
  format: string;
  schemaVersion: number;
  createdAt: string | null;
  updatedAt: string | null;
  reviewer: string;
  baseline: P7Baseline;
  observations: P7Observation[];
  counts: Record<string, number>;
}

export interface P7ObjectRef {
  id: string;
  kind: 'block' | 'image';
}

export interface P7Expected {
  phase: string;
  baseline: P7Baseline;
  objects: P7ObjectRef[];
}

export interface P7Validation {
  ok: boolean;
  errors: { code: string; message: string; ids?: string[]; count?: number }[];
  summary: { counts: Record<string, number>; total: number } | null;
}

export interface P7ParseResult extends P7Validation {
  record: P7Record | null;
}

export interface P7Core {
  FORMAT: string;
  SCHEMA_VERSION: number;
  PHASE: string;
  STATUSES: string[];
  STATUS_LABELS: Record<string, string>;
  NOTE_MAX: number;
  REVIEWER_MAX: number;
  TOP_KEYS: string[];
  buildEmptyRecord: (objects: P7ObjectRef[], baseline: P7Baseline) => P7Record;
  countStatuses: (observations: P7Observation[]) => Record<string, number>;
  serializeRecord: (record: P7Record) => string;
  sortedRecord: (record: P7Record) => P7Record;
  validateRecord: (record: unknown, expected: P7Expected) => P7Validation;
  parseRecordText: (text: string, expected: P7Expected) => P7ParseResult;
}

export interface OutputFile {
  rel: string;
  bytes: Buffer;
}

export interface CheckFailure {
  id: string;
  detail: string;
}

export interface Checks {
  list: string[];
  failures: CheckFailure[];
  passedCount: number;
}

export interface BuildResult {
  checks: Checks;
  data: P7Data | null;
  template?: P7Record;
  coreSource: string;
  uiSource: string;
  crossIndexSha256?: string;
  objectsDigest?: string;
}

export interface BuildOutputsResult {
  pageChecks: Checks;
  outputs: OutputFile[];
}

export interface VerifyResult {
  missing: string[];
  different: string[];
  extra: string[];
}

export declare function buildReviewData(): BuildResult;
export declare function buildOutputs(built: BuildResult): BuildOutputsResult;
export declare function writeOutputs(outDir: string, outputs: OutputFile[]): number;
export declare function verifyOutputs(outDir: string, outputs: OutputFile[]): VerifyResult;
export declare function objectDigest(objects: P7Object[]): string;
export declare function blockSubjectSha(shas: Record<string, string>): string;
export declare function escapeJsonForHtml(json: string): string;

export declare const DEFAULT_OUT_DIR: string;
export declare const OUT_DIR_REL: string;
export declare const CROSS_INDEX_REL: string;
export declare const P6_DIR_REL: string;
export declare const REGISTRY_REL: string;
export declare const CORE_PATH: string;
export declare const UI_PATH: string;
export declare const INHERITED_BASELINE: { files: number; aggregate: string };
export declare const PHASE: string;
export declare const BATCH_DATE: string;
export declare const RECORD_FORMAT: string;
export declare const RECORD_SCHEMA_VERSION: number;
export declare const STATUS_LABELS: Record<string, string>;
