/**
 * `@psb/git-service` 的公共形状。
 *
 * 契约来源：
 * - `Diagnostic` / `Severity` / `DiagnosticTarget`：docs/ARCHITECTURE.md §11.5。
 *   D-052 把跨包共享形状的唯一实现收敛到 `@psb/core-schema`，本包只 re-export，
 *   不再另立同构副本（packages.md §2 G1）。
 * - `Result`：packages.md §5.1 说 core-schema 拥有它，但 ARCHITECTURE §2 D-051 与
 *   core-schema 现行公开面都没有这个形状；两处契约不一致，先留在本包（手记 A-01）。
 */

import type { Diagnostic } from '@psb/core-schema';

export type {
  Diagnostic,
  DiagnosticParamValue as DiagnosticParam,
  DiagnosticTarget,
  DiagnosticTargetKind,
  Severity,
} from '@psb/core-schema';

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
