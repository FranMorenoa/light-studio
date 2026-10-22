/**
 * 换版预检的纯函数层。
 *
 * 权威判定仍在服务端（`packages/templates/src/swap.ts`）——这里只回答界面能回答的
 * 部分：契约版本、模块接受度、受影响页面。`layouts` 覆盖不在 `GET /api/templates`
 * 的投影里（studio-http.md §3），所以界面无法预检缺版式；确认时由服务端拒绝并回
 * `template.missing_layout`，面板把诊断翻译成页面类型与页面名。
 */
import type { AppDiagnostic, PageSummaryView, TemplateSummaryView } from '../../data/types.js';

export interface PageUsage {
  readonly pageId: string;
  readonly title: string;
  readonly kind: string;
  readonly moduleTypes: readonly string[];
}

export interface SwapCheck {
  readonly status: 'checking' | 'ready';
  readonly versionMismatch: boolean;
  readonly missingModuleTypes: readonly string[];
  readonly affectedPages: readonly PageUsage[];
  readonly unreadPageIds: readonly string[];
  readonly blocked: boolean;
}

export const CHECKING_SWAP: SwapCheck = {
  status: 'checking',
  versionMismatch: false,
  missingModuleTypes: [],
  affectedPages: [],
  unreadPageIds: [],
  blocked: false,
};

export function analyzeSwap(input: {
  readonly current: TemplateSummaryView | undefined;
  readonly next: TemplateSummaryView;
  readonly usage: readonly PageUsage[];
  readonly unreadPageIds?: readonly string[];
}): SwapCheck {
  const accepted = new Set<string>();
  for (const slot of input.next.slots) {
    for (const moduleType of slot.accepts) {
      accepted.add(moduleType);
    }
  }

  const missingModuleTypes: string[] = [];
  const affectedPages: PageUsage[] = [];
  for (const page of input.usage) {
    const missing = page.moduleTypes.filter(
      (moduleType) => !accepted.has(moduleType) && !missingModuleTypes.includes(moduleType),
    );
    missingModuleTypes.push(...missing);
    if (page.moduleTypes.some((moduleType) => !accepted.has(moduleType))) {
      affectedPages.push(page);
    }
  }

  const versionMismatch =
    input.current !== undefined && input.current.contractVersion !== input.next.contractVersion;

  return {
    status: 'ready',
    versionMismatch,
    missingModuleTypes,
    affectedPages,
    unreadPageIds: input.unreadPageIds ?? [],
    blocked: versionMismatch || missingModuleTypes.length > 0,
  };
}

export interface SwapDiagnosticDetail {
  readonly code: string;
  readonly params: Readonly<Record<string, unknown>>;
  readonly affectedPageTitles: readonly string[];
}

export function describeSwapDiagnostics(
  diagnostics: readonly AppDiagnostic[],
  pages: readonly PageSummaryView[],
  usage: readonly PageUsage[],
): readonly SwapDiagnosticDetail[] {
  return diagnostics.map((item) => {
    if (item.code === 'template.missing_layout') {
      const pageKind = item.params['pageKind'];
      return {
        code: item.code,
        params: item.params,
        affectedPageTitles: pages
          .filter((page) => page.kind === pageKind)
          .map((page) => page.title),
      };
    }
    if (item.code === 'template.module_not_accepted') {
      const moduleType = item.params['moduleType'];
      return {
        code: item.code,
        params: item.params,
        affectedPageTitles: usage
          .filter((page) => page.moduleTypes.includes(String(moduleType)))
          .map((page) => page.title),
      };
    }
    return { code: item.code, params: item.params, affectedPageTitles: [] };
  });
}
