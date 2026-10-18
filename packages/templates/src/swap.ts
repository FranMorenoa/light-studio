/**
 * 换版式前的三条检查（docs/specs/template-contract.md §10.1）。
 *
 * 换模板不是「换一套 CSS」：插槽是封闭集，但**页面用到的插槽组合**和**内容里的模块类型**
 * 是用户数据。三条检查回答同一个问题——「切过去之后，会不会有内容没地方放」。
 *
 * 三条都只查「新模板接不住旧内容」，不查「旧模板没有的东西」：多出来的插槽只会是空白区域，
 * 不是数据丢失（§10.2 明确允许空插槽渲染为空）。
 */
import type { PageKind } from '@psb/core-schema';

import { diagnostic } from './diagnostics.js';
import type { ModuleType } from './slots.js';
import type { Result, TemplateBundle } from './types.js';

/** 本站已经用掉的东西：页面 kind 与模块类型（§5.5 `used` 的形状）。 */
export interface SwapUsage {
  /** 站点现有页面的 kind（来自 project.json，不在这里重算）。 */
  kinds: PageKind[];
  /** 站点现有内容的模块类型。 */
  moduleTypes: ModuleType[];
}

/**
 * 检查从 `current` 切到 `next` 是否安全。
 *
 * `current` 只用于第 1 条（契约版本必须同版）：跨契约版本切换等于迁移，不在本函数职责内。
 */
export function checkSwapCompatibility(
  current: TemplateBundle,
  next: TemplateBundle,
  used: SwapUsage,
): Result<void> {
  const templateId = next.manifest.templateId;
  const target = { kind: 'artifact', id: 'template.json' } as const;

  // 第 1 条：新模板的 contractVersion 必须被支持（这里用当前模板的版本代表运行时支持版本）。
  if (next.manifest.contractVersion !== current.manifest.contractVersion) {
    return {
      ok: false,
      diagnostics: [
        diagnostic({
          code: 'template.contract_mismatch',
          severity: 'error',
          params: {
            templateId,
            found: next.manifest.contractVersion,
            supported: current.manifest.contractVersion,
          },
          target,
        }),
      ],
    };
  }

  // 第 2 条：新模板的 layouts 覆盖本站实际用到的每一种页面 kind。
  const missingKinds = used.kinds.filter((kind) => !Object.hasOwn(next.manifest.layouts, kind));
  if (missingKinds.length > 0) {
    return {
      ok: false,
      diagnostics: missingKinds.map((pageKind) =>
        diagnostic({
          code: 'template.missing_layout',
          severity: 'error',
          params: { templateId, pageKind },
          target,
        }),
      ),
    };
  }

  // 第 3 条：新模板声明的 accepts 覆盖本站实际出现的每一种模块类型。
  const accepted = new Set<string>();
  for (const slot of next.manifest.slots) {
    for (const moduleType of slot.accepts) {
      accepted.add(moduleType);
    }
  }
  const missingModules = used.moduleTypes.filter((moduleType) => !accepted.has(moduleType));
  if (missingModules.length > 0) {
    return {
      ok: false,
      diagnostics: missingModules.map((moduleType) =>
        diagnostic({
          code: 'template.module_not_accepted',
          severity: 'error',
          // 切换检查是站点级的，不指向具体插槽/页面，两个定位参数给空串。
          params: { templateId, slot: '', moduleType, pageId: '' },
          target,
        }),
      ),
    };
  }

  return { ok: true, value: undefined };
}
