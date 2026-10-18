/**
 * 插槽与模块的封闭集（docs/specs/template-contract.md §6.1、§7.3）。
 *
 * 插槽是**封闭集而不是自由字符串**：自由插槽听起来灵活，实际会让「换模板保留内容」变成
 * 不可能——没人能保证两个模板的 `foo-block` 语义一致（§6.1）。新增插槽要升
 * `contractVersion`，所以这里的 10 个名字与 §6.1 的表格必须逐字一致。
 *
 * 本文件只给常量与类型，不做校验：闭集校验在 loadTemplate 的第 4/5 条里产出
 * `template.slot_unknown` / `template.module_not_accepted`（§11）。
 */

/** 10 个插槽名，顺序与 template-contract.md §6.1 的表格一致。 */
export const SLOT_NAMES = [
  'site.header',
  'site.nav',
  'page.hero',
  'page.body',
  'page.aside',
  'page.footer',
  'detail.meta',
  'detail.gallery',
  'list.item',
  'list.empty',
] as const;

/** 插槽名联合类型；`slots[].name` 与 `layouts[].*` 的合法取值。 */
export type SlotName = (typeof SLOT_NAMES)[number];

/**
 * 模板能接受的模块类型（data-model.md §6.3 的三类模块）。
 *
 * 与 `Module['type']` 同集，但不从 `ModuleSchema` 派生：模板契约只认这三个字符串，
 * 派生会在 data-model 增删模块时**静默**放宽模板契约，而模块类型是 `accepts` 的判据。
 */
export const MODULE_TYPES = ['catalog', 'section', 'gallery'] as const;

/** 模块类型联合类型；`slots[].accepts` 的合法取值。 */
export type ModuleType = (typeof MODULE_TYPES)[number];
