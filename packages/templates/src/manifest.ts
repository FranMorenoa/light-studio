/**
 * `template.json` 的 schema（docs/specs/template-contract.md §4）。
 *
 * 字段严格照 §4，不自创、不省略：`template.json` 是模板对运行时唯一的声明，多一个字段
 * 就意味着多一条只有起草人知道的约定。未知字段用 `strictObject` 直接判错——宽松解析会让
 * 拼错的 `requird` 静默失效，排查成本远高于一次加载失败。
 */
import { PageKindSchema, zLocalized } from '@psb/core-schema';
import { z } from 'zod';

/**
 * templateId 的格式（§2）：小写字母 + 连字符，≤40 字符。
 *
 * 不允许数字、下划线、点：这些字符在 Windows 上大小写不敏感、在 URL 与目录名里含义不同，
 * 一旦混进 id，「目录名 == templateId」这条校验的语义会随平台漂移。
 */
export const TEMPLATE_ID_PATTERN = /^[a-z]+(?:-[a-z]+)*$/;

/** templateId 的长度上限（§2）。 */
export const TEMPLATE_ID_MAX_LENGTH = 40;

/**
 * 单个插槽的声明（§4 `slots[]`）。
 *
 * `accepts` 只在模块类型闭集内取值，`required` 是**模板方声明**而不是页面方要求：
 * 未声明为 required 的插槽允许整站为空（§6.2）。
 */
const SlotDeclarationSchema = z.strictObject({
  /** 插槽名；只允许 §6.1 的 10 个（第 4 条校验会再核一遍闭集与重复）。 */
  name: z.string().min(1),
  /** 该插槽接受的模块类型，可多选；空数组表示「只能放静态内容」（§6.2）。 */
  accepts: z.array(z.string().min(1)),
  /** 是否必填：required 插槽必须被至少一种 layout 用到（第 8 条校验）。 */
  required: z.boolean(),
});

/**
 * 令牌白名单（§4 `tokens`）。
 *
 * `allowed` 是 ui-tokens 的 36 个令牌名子集，模板只能引用这些；`defaults` 把令牌映射到
 * 模板自带的默认值，只用于**预览**，运行时仍以用户主题为准（§7.1）。
 */
const TemplateTokensSchema = z.strictObject({
  /** 允许使用的令牌名（第 9 条校验比对 ui-tokens 的 TOKEN_NAMES）。 */
  allowed: z.array(z.string().min(1)),
  /** 令牌默认值，键是令牌名、值是 CSS 值字符串。 */
  defaults: z.record(z.string(), z.string()).optional(),
});

/**
 * `template.json` 的 schema。
 *
 * `layouts` 的键直接用 core-schema 的 `PageKindSchema`：五类页面 kind 的权威在
 * data-model.md，在这里重抄一遍字面量就等于制造第二份真源（AGENTS.md §3.2）。
 */
const templateManifestSchema = z.strictObject({
  /** 模板 id；必须与所在目录名一致（第 2 条校验）。 */
  templateId: z.string().min(1),
  /** 模板版本，semver；同 id 只能一个版本在用（§2）。 */
  version: z.string().min(1),
  /** 模板契约版本；必须等于调用方传入的 renderContractVersion（第 3 条校验）。 */
  contractVersion: z.number().int(),
  /** 最低运行时版本（可选）。 */
  minRuntime: z.string().min(1).optional(),
  /** 中文名与英文名（§4 `name` 是 Localized）。 */
  name: zLocalized(z.string().min(1)),
  /** 插槽声明。 */
  slots: z.array(SlotDeclarationSchema),
  /**
   * 页面 kind → 用到的插槽名列表。
   *
   * 用 `partialRecord` 而不是 `record`：五类 kind 是否**齐全**由第 6 条校验判（缺一类要报
   * `template.missing_layout`，而不是在 schema 层就变成 `invalid_json`）；五类之外的键仍然
   * 被拒——那才是真的拼错了字段名。
   */
  layouts: z.partialRecord(PageKindSchema, z.array(z.string().min(1))),
  /** 令牌白名单。 */
  tokens: TemplateTokensSchema,
  /** 相对模板根的样式文件列表（第 10 条校验逐个读书）。 */
  styles: z.array(z.string().min(1)),
});

/** `template.json` 的形状；由 schema 推导，避免类型与校验漂移。 */
export type TemplateManifest = z.infer<typeof templateManifestSchema>;

/** 单个插槽声明。 */
export type SlotDeclaration = TemplateManifest['slots'][number];

/** 令牌白名单。 */
export type TemplateTokens = TemplateManifest['tokens'];

/**
 * `template.json` 的 schema 导出（packages.md §5.5 要求的 `z.ZodType<TemplateManifest>`）。
 *
 * 用 `z.ZodType<...>` 注解而不是 `ZodObject<...>`：调用方只应依赖「能 parse、能给出
 * TemplateManifest」，内部是 object 还是 refine 之后的结果不属于公开面。
 */
export const TemplateManifestSchema: z.ZodType<TemplateManifest> = templateManifestSchema;
