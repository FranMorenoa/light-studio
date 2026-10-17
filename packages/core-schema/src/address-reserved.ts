/**
 * 地址保留字与地址格式：docs/adr/0010-reserved-address-home-and-lock.md §2、
 * docs/specs/diagnostics.md §10 的 D-Q05。
 *
 * 这里只给纯函数与常量，不做占用/唯一性判定（那在 checks，D-050）；也不提供
 * 调用方覆盖入口——保留字只由契约定义（ADR-0010 §2 第 3 条）。
 */
import { graphemeCount } from './primitives.js';

/** 地址长度上限：60 个显示字符（docs/specs/data-model.md §3、docs/architecture/packages.md §5.1）。 */
export const ADDRESS_MAX_LENGTH = 60;

/**
 * canonical 保留字：12 个固定页面路由词（ADR-0010 §2 第 1 条，一字不改）。
 * `/works` 这类固定路由与用户自建页面抢同一个静态路径，只能留一个，所以直接禁用作地址。
 */
export const RESERVED_ADDRESSES: readonly string[] = [
  'index',
  'about',
  'works',
  'work',
  'collections',
  'collection',
  'contact',
  'journal',
  'posts',
  'home',
  'page',
  'assets',
];

/** 单个地址段：小写字母数字，连字符只做分隔，不允许连续、首尾或空段。 */
const SLUG_SEGMENT = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * 地址格式校验（不是占用校验）：长度按字素簇算，逐段校验字符集。
 *
 * 子页地址形如 `parent/child`：每一段都必须合法，且整串不超过 60 个显示字符。
 * 返回 `false` 只表示「格式不合法」；该地址是否被占用、是否重复由 checks 判定。
 */
export function checkAddressFormat(slug: string): boolean {
  if (slug.length === 0 || graphemeCount(slug) > ADDRESS_MAX_LENGTH) {
    return false;
  }
  return slug.split('/').every((segment) => SLUG_SEGMENT.test(segment));
}
