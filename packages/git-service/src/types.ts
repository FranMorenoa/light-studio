/**
 * `@psb/git-service` 的公共形状。
 *
 * `Result` / `Diagnostic` 是 `core-schema` 的**临时同构副本**（与 `project-io/src/types.ts`
 * 同一形状）。理由：13 包的 `exports` 都指向尚未构建的 `dist/`，仓里也没有 build 脚本与
 * project references，现在写 `import type { Result } from '@psb/core-schema'` 会让
 * `pnpm typecheck` 直接 TS2307。core-schema 落地后这两个文件都要替换成 import type，
 * **形状不得改动**（packages.md §2 G1：`Result` 只有一个源）。
 */

export type Severity = 'error' | 'warning' | 'info';

/** 诊断参数只允许标量或字符串数组（diagnostics.md §4）。 */
export type DiagnosticParam = string | number | string[];

/** `target.kind` 的封闭集，10 类（diagnostics.md §5）。 */
export type DiagnosticTargetKind =
  | 'asset'
  | 'work'
  | 'collection'
  | 'page'
  | 'module'
  | 'project'
  | 'address'
  | 'artifact'
  | 'repo'
  | 'check';

export interface DiagnosticTarget {
  kind: DiagnosticTargetKind;
  id: string;
}

/** 规则只输出 `{ code, severity, params, target }`，不拼句子（AGENTS.md 红线 3）。 */
export interface Diagnostic {
  code: string;
  severity: Severity;
  params: Record<string, DiagnosticParam>;
  target: DiagnosticTarget;
  evidence?: { path: string; range?: [number, number] };
}

/**
 * 失败必须可归因（testing.md §2.5）：`ok: false` 一定带 `diagnostics`，且每条都有 code。
 * 没有对应诊断 code 的失败（git 未安装、不是仓库、提交信息不合规）走 `GitServiceError`。
 */
export type Result<T> = { ok: true; value: T } | { ok: false; diagnostics: Diagnostic[] };

/** `git --version` 探针结果。 */
export interface GitInfo {
  /** 形如 `2.55.0.windows.5`。 */
  version: string;
  /** 实际可执行文件路径（`git --exec-path` 的同级推导或 `where git` 的结果）。 */
  path: string;
}

/** 工作区状态（`git status --porcelain=v1 --branch` 的结构化结果）。 */
export interface GitStatus {
  /** 当前分支名；游离 HEAD 时为 `null`。 */
  branch: string | null;
  ahead: number;
  behind: number;
  /** 已进索引的改动（porcelain 的 X 位不是空格）。 */
  staged: string[];
  /** 工作区未进索引的改动（porcelain 的 Y 位不是空格）。 */
  unstaged: string[];
  /** 未跟踪文件。 */
  untracked: string[];
  /** 三者都为空才是干净工作区（F-GIT-01 的判据）。 */
  clean: boolean;
}

/** `git log` 的一条记录。 */
export interface CommitEntry {
  /** 完整 40 位 sha。 */
  id: string;
  /** subject（第一行）。 */
  summary: string;
  author: string;
  /** 作者时间，ISO 8601 带时区（`%aI`）。 */
  date: string;
}

/** `git commit` 的返回值。 */
export interface CommitResult {
  id: string;
  summary: string;
}
