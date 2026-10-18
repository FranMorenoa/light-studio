import type { ComposedPage, Diagnostic, Module } from '@psb/core-schema';
import { SLOT_NAMES } from '@psb/templates';
import type { SlotName, TemplateBundle } from '@psb/templates';

import { diagnostic } from './diagnostics.js';
import { fail, ok } from './result.js';
import type { Result } from './result.js';

/**
 * 一个插槽最终拿到的模块（D-070 的 `SlotAssignment`）。
 *
 * 位置说明（A-01）：D-070 把它列进 core-schema，但它的 `slot` 是 `templates` 的
 * `SlotName`，而 L0 不能依赖 L3；全仓只有本包消费它，所以放在本包，D-070 的
 * “单一形状”意图由这里承载。
 */
export interface SlotAssignment {
  /** 模板声明的插槽名（§6.1 的封闭集之一）。 */
  slot: SlotName;
  /** 进这个插槽的模块，顺序与 `Page.modules` 的相对顺序一致（§6.2）。 */
  modules: Module[];
}

const SLOT_NAME_SET: ReadonlySet<string> = new Set(SLOT_NAMES);

/** 声明里出现、但不在 §6.1 封闭集里的插槽名不是合法插槽。 */
function isSlotName(name: string): name is SlotName {
  return SLOT_NAME_SET.has(name);
}

/**
 * 按版式把模块分进插槽（template-contract §6.2；D-070）。
 *
 * 规则：
 * - 取 `manifest.layouts[page.layout]`；版式缺失 → 失败（`template.missing_layout`）。
 * - 版式里的每个插槽必须：在 §6.1 封闭集内、没有重复、在 `manifest.slots` 里有声明，
 *   否则失败（`template.slot_unknown`，A-02）。
 * - 模块按 `Page.modules` 原顺序，进**第一个** `accepts` 包含它类型的插槽；每个模块只进一个。
 * - 没被任何插槽接受的模块不是失败：调用方按 §10.3 兜底渲染并标 `data-unmapped`。
 * - 没有模块的插槽保留空数组（D-070：版式结构不因内容为空而消失）。
 */
export function fillSlots(bundle: TemplateBundle, page: ComposedPage): Result<SlotAssignment[]> {
  const templateId = bundle.manifest.templateId;
  const layout = bundle.manifest.layouts[page.layout];
  if (layout === undefined) {
    return fail([
      diagnostic({
        code: 'template.missing_layout',
        params: { templateId, pageKind: page.layout },
        target: { kind: 'page', id: page.id },
      }),
    ]);
  }

  const declarations = new Map(
    bundle.manifest.slots.map((declaration) => [declaration.name, declaration] as const),
  );
  const slots: SlotName[] = [];
  const acceptedTypes: string[][] = [];
  const seen = new Set<string>();

  for (const slot of layout) {
    if (!isSlotName(slot)) {
      return fail([slotUnknown(templateId, slot, 'layout-not-in-closed-set', page)]);
    }
    if (seen.has(slot)) {
      // 重复不是「未知」：同一个插槽在一个版式里出现两次，单独一个 code（D-076）。
      return fail([
        diagnostic({
          code: 'template.slot_duplicate',
          params: { templateId, slot, location: 'layout' },
          target: { kind: 'artifact', id: page.path },
        }),
      ]);
    }
    seen.add(slot);

    const declaration = declarations.get(slot);
    if (declaration === undefined) {
      return fail([slotUnknown(templateId, slot, 'slot-not-declared', page)]);
    }
    slots.push(slot);
    acceptedTypes.push(declaration.accepts);
  }

  const assignments: SlotAssignment[] = slots.map((slot) => ({ slot, modules: [] }));
  for (const module of page.modules) {
    const index = acceptedTypes.findIndex((accepts) => accepts.includes(module.type));
    if (index === -1) {
      continue;
    }
    assignments[index]?.modules.push(module);
  }

  return ok(assignments);
}

/** 版式里的插槽名不合法 / 重复 / 未声明时共用的诊断（`location` 区分具体原因）。 */
function slotUnknown(
  templateId: string,
  slot: string,
  location: string,
  page: ComposedPage,
): Diagnostic {
  return diagnostic({
    code: 'template.slot_unknown',
    params: { templateId, slot, location },
    target: { kind: 'artifact', id: page.path },
  });
}
