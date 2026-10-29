/**
 * 新建页面向导的纯函数层（Wave 12 S2，ADR-0056 / D-195）：slug 推导、标题 /
 * 地址 / 排序的本地校验、步骤门禁、I-07 前缀判定与服务端失败到提示位的映射——
 * 全部无副作用，状态机留在向导容器。
 *
 * 地址格式与保留字复用 `@psb/core-schema` 的唯一权威（`checkAddressFormat` /
 * `RESERVED_ADDRESSES`，ADR-0010——不另写正则；本地校验是即时反馈，服务端锁内
 * 仍是最终权限）。字素计数复用 `countGraphemes`（I-03 的 UI 单点）。
 * 创建契约：地址只写源语言、`modules: []`（卡面不承诺自动生成板块）、
 * `inNavigation` 默认 false（M05-R02）。
 */
import { RESERVED_ADDRESSES, checkAddressFormat } from '@psb/core-schema';

import { TITLE_LIMIT, countGraphemes } from '../../app/title.js';
import { newEmptyModuleRaw } from '../page-editor/page-editor-model.js';
import type { NewModuleKind } from '../page-editor/page-editor-model.js';

/** 可新建的四种页面类型（首页不是可新建的类型，ADR-0056 §2.2-1）。 */
export type CreatePageKind = 'about' | 'gallery' | 'custom' | 'detail-preset';

/**
 * 内置配方表（任务书 §2.9，代码常量只读，不走项目文件）：每种可新建页面在创建
 * 时插入的空模块序列。只决定形状不写文字（标题一律空串，M09-R02）；不做用户
 * 自定义配方、不做跨页复用。详情预设由模板渲染，配方为空。
 */
export const PAGE_CREATE_RECIPES: Readonly<Record<CreatePageKind, readonly NewModuleKind[]>> = {
  about: ['section', 'section'],
  gallery: ['catalog', 'gallery'],
  'detail-preset': [],
  custom: ['section'],
};

/** 配方套用的保存补丁载荷（创建成功后 `POST /api/save` 的 modules 键）：空模块序列。 */
export function recipeModulesRaw(kind: CreatePageKind): readonly Record<string, unknown>[] {
  return PAGE_CREATE_RECIPES[kind].map((moduleKind) => newEmptyModuleRaw(moduleKind));
}

/** 三步共享的草稿。 */
export interface PageCreateDraft {
  readonly kind: CreatePageKind | null;
  readonly title: string;
  readonly address: string;
  /** 地址被用户手动改过后不再由标题自动推导。 */
  readonly addressTouched: boolean;
  readonly parentId: string | null;
  /** 排序输入的原始文本（空串 = 排末尾）。 */
  readonly orderText: string;
  readonly inNavigation: boolean;
}

export function initialPageCreateDraft(): PageCreateDraft {
  return {
    kind: null,
    title: '',
    address: '',
    addressTouched: false,
    parentId: null,
    orderText: '',
    inNavigation: false,
  };
}

/**
 * 标题 → 地址 slug：小写、空白与下划线转连字符、只留 `[a-z0-9-]`、合并连续与
 * 去首尾连字符。非拉丁标题（如中文）推导为空串——由用户手填，不音译不拼音化
 * （不代写会印在站上的字）。
 */
export function slugifyTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[\s_]+/gu, '-')
    .replace(/[^a-z0-9-]/gu, '')
    .replace(/-{2,}/gu, '-')
    .replace(/^-+|-+$/gu, '');
}

/** 标题校验（I-03）：trim 后 1–20 个字素。 */
export function isTitleValid(title: string): boolean {
  const trimmed = title.trim();
  const count = countGraphemes(trimmed);
  return count >= 1 && count <= TITLE_LIMIT;
}

export type AddressIssue = 'format' | 'reserved' | 'taken';

/**
 * 地址校验：格式（I-02，core-schema 唯一权威）→ 保留字（RESERVED_ADDRESSES，
 * 整串比对、大小写不敏感，与 CHK-01 / 创建路由同口径）→ 源语言占用（I-01）。
 * 全过返回 null。空地址不在这里报（步骤门禁按「未填」处理）。
 */
export function addressIssue(
  address: string,
  takenAddresses: readonly string[],
): AddressIssue | null {
  if (!checkAddressFormat(address)) {
    return 'format';
  }
  const lower = address.toLowerCase();
  if (RESERVED_ADDRESSES.some((word) => word.toLowerCase() === lower)) {
    return 'reserved';
  }
  if (takenAddresses.includes(address)) {
    return 'taken';
  }
  return null;
}

/** 排序输入解析：空串 = 未指定（排末尾）；非负整数有效，其余非法。 */
export function parseOrder(orderText: string): number | undefined | 'invalid' {
  const trimmed = orderText.trim();
  if (trimmed === '') {
    return undefined;
  }
  if (!/^\d+$/u.test(trimmed)) {
    return 'invalid';
  }
  return Number.parseInt(trimmed, 10);
}

/** I-07：选了父页且父页在源语言有地址时，地址必须以「父页地址 + /」开头。 */
export function hasAddressPrefixIssue(address: string, parentAddress: string | undefined): boolean {
  return parentAddress !== undefined && !address.startsWith(`${parentAddress}/`);
}

/** 步骤 1 门禁：类型已选。 */
export function stepOneReady(draft: PageCreateDraft): boolean {
  return draft.kind !== null;
}

/** 步骤 2 门禁：标题有效、地址非空且三项校验全过。 */
export function stepTwoReady(draft: PageCreateDraft, takenAddresses: readonly string[]): boolean {
  return (
    isTitleValid(draft.title) &&
    draft.address !== '' &&
    addressIssue(draft.address, takenAddresses) === null
  );
}

/** 提交门禁：三步全过 + I-07 前缀满足（父页有地址才判）。 */
export function canSubmitPageCreate(
  draft: PageCreateDraft,
  takenAddresses: readonly string[],
  parentAddress: string | undefined,
): boolean {
  return (
    stepOneReady(draft) &&
    stepTwoReady(draft, takenAddresses) &&
    parseOrder(draft.orderText) !== 'invalid' &&
    !hasAddressPrefixIssue(draft.address, parentAddress)
  );
}

/** 服务端失败信封里向导要看的部分（ApiFailure 的子集，测试好造）。 */
export interface CreateFailureLike {
  readonly errorKind: string;
  readonly usage?: { readonly arg?: string };
  readonly precondition?: { readonly reason?: string };
}

/**
 * 失败到提示位的映射（文案按返回值查 messages，不拼服务端 expected/received）：
 * usage 按 arg 落字段；precondition 的三个已知 token 各归其位；其余走通用横幅。
 */
export type CreateFailureTarget =
  'title' | 'address' | 'order' | 'parentId' | 'detailPreset' | 'banner';

export function createFailureTarget(failure: CreateFailureLike): CreateFailureTarget {
  if (failure.errorKind === 'usage') {
    const arg = failure.usage?.arg;
    if (arg === 'title' || arg === 'address' || arg === 'order' || arg === 'parentId') {
      return arg;
    }
    return 'banner';
  }
  if (failure.errorKind === 'precondition') {
    const reason = failure.precondition?.reason;
    if (reason === 'duplicate-address') {
      return 'address';
    }
    if (reason === 'detail-preset-exists') {
      return 'detailPreset';
    }
    if (reason === 'invalid-parent') {
      return 'parentId';
    }
  }
  return 'banner';
}
