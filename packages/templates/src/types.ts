/**
 * 本包的公共形状（docs/architecture/packages.md §5.5）。
 *
 * 这里只放「跨模块共享」的类型；单个模块私有的入参/出参留在各自文件里，避免 types.ts
 * 变成第二个 barrel。字段的可变性与 §5.5 逐字对齐——`readonly` 数组虽然对读者更安全，
 * 但会让「按 §5.5 写的调用方」拿到不可赋值的类型。
 */
import type { Diagnostic } from '@psb/core-schema';

import type { TemplateManifest } from './manifest.js';

/**
 * 与其它内核包同构的结果类型（D-051：core-schema 不拥有 Result，各包自带别名）。
 *
 * 内联而不是从公共包导入：`ok/value` 的形状是**跨包约定**，不是某个包的实现细节；一旦有人
 * 把 Result 搬到公共包，这行别名的替换点也只有一处。
 */
export type Result<T> = { ok: true; value: T } | { ok: false; diagnostics: Diagnostic[] };

/** 一段被读入内存的样式文件（§5.5 `styles: { path, text }[]`）。 */
export interface TemplateStyle {
  /** 相对模板根的 POSIX 路径（与 `template.json` 的 `styles[]` 同形）。 */
  path: string;
  /** 文件原文；`scanStyles` 只解析它，不写回。 */
  text: string;
}

/**
 * 加载成功后的模板束（§5.5）。
 *
 * 加载期一次性把「声明 + 样式源 + 素材清单」读齐，运行期不再碰磁盘：模板目录属于用户
 * 可编辑区，中途被改会让同一份渲染结果在不同阶段不一致。
 */
export interface TemplateBundle {
  /** 模板根目录（绝对路径，已 `path.resolve`）。 */
  dir: string;
  /** 已校验通过的 `template.json`。 */
  manifest: TemplateManifest;
  /** 样式源文件，顺序与 `manifest.styles` 一致。 */
  styles: TemplateStyle[];
  /** `assets/` 下的文件，相对模板根的 POSIX 路径，已排序。 */
  assets: string[];
  /** `renderer.mjs` 原文；目录里没有该文件时字段缺席（§12 沙箱由 site-runtime 执行）。 */
  rendererScript?: string;
}

/** 一个进 `presetDigest` 的文件（§5.5 的 `{ path, bytes }`）。 */
export interface PresetFile {
  /** 相对模板根的 POSIX 路径。 */
  path: string;
  /** 文件原始字节；digest 由调用方算（本包不定哈希算法）。 */
  bytes: Uint8Array;
}

/** `scanStyles` 的解析结果：只给「发现了什么」，不做判决。 */
export interface StyleFindings {
  /** TC-08：`!important` 覆盖了布局属性的声明。 */
  importantOverrides: StyleFinding[];
  /** TC-01：写死的颜色字面量。 */
  colorLiterals: StyleFinding[];
  /** TC-03：滤镜与混合模式。 */
  photoFilters: StyleFinding[];
  /** §7.1：字号/间距用了裸 px 而非 spacing 令牌。 */
  barePixels: StyleFinding[];
  /** §7.2：`@media` 里出现的断点数值（含不在白名单里的）。 */
  breakpoints: BreakpointFinding[];
}

/** 一条样式发现；`line` 是 1 起算的行号，便于直接指到文件行。 */
export interface StyleFinding {
  /** 样式文件的相对 POSIX 路径。 */
  path: string;
  /** 行号（1 起算）。 */
  line: number;
  /** 所属选择器；`@media` 内的声明取其外层 rule 的选择器。 */
  selector: string;
  /** 声明属性名。 */
  property: string;
  /** 声明值原文。 */
  value: string;
  /** 命中的字面量；只有颜色这类「值里有具体 token」的发现才带。 */
  literal?: string;
}

/** 一条断点发现。 */
export interface BreakpointFinding {
  /** 样式文件的相对 POSIX 路径。 */
  path: string;
  /** `@media` 所在行号（1 起算）。 */
  line: number;
  /** 断点数值。 */
  breakpoint: number;
}
