/**
 * 作用域摘要与页面级摘要（build-output.md §4.3 / §4.4，ADR-0008）。
 *
 * **本函数只拥有拼接口径**，不落任何哈希实现：
 *
 *   entries（不排序）→ 按 `path` 的 UTF-16 码元序排序 → 每条 `${path}\u0000${sha256}`
 *   → 行间用 `\n` 连接 → 前面加版本行 `v1\n`、末尾补一个 `\n` → 交给调用方注入的
 *   `sha256Hex` 出最终摘要。
 *
 * 为什么哈希要注入（ADR-0008）：
 * - `sha256Hex` 的唯一实现在 `packages/media`（packages.md §5.2 P-Q04）；
 * - `project-io` 不得 import `media`、也不得自实现一份哈希（同文件 F9）；
 * - `project-io` 里 `createHash` / `sha256File` 出现次数必须为 0（§8.2 T8）。
 * 三条同时成立，只剩「由调用方把哈希函数传进来」这一种写法。
 *
 * `path` 用 `<` / `>` 比较而不是 `localeCompare`：摘要必须与机器的 locale 无关，
 * 否则中文 Windows 与 CI 会对同一份项目算出两个指纹。
 */

/** 摘要输入的一项：相对路径 + 调用方算好的 sha256（十六进制小写，64 字符）。 */
export interface ScopeDigestEntry {
  /** 相对项目根的 POSIX 风格路径（`works/01H….md`），不含盘符与反斜杠。 */
  path: string;
  /** 该文件字节的 sha256 十六进制小写摘要，由 `packages/media` 的 `sha256File` 算出。 */
  sha256: string;
}

/** 哈希原语签名：UTF-8 字节进，十六进制小写摘要出（`media.sha256Hex` 的形状）。 */
export type Sha256Hex = (bytes: Uint8Array) => string;

/** 摘要格式的版本前缀。改拼接方式必须同时改这里，让旧指纹自然失配而不是静默混用。 */
const SCOPE_DIGEST_VERSION = 'v1';

/** 复用同一个编码器：`TextEncoder` 无状态，每次 new 只是浪费。 */
const ENCODER = new TextEncoder();

/**
 * 算一个作用域的摘要（build-output.md §4.3）。
 *
 * `sourceFingerprints[scope] = scopeDigest(files(scope), sha256Hex)`；
 * `presetDigest` 复用同一函数（只有 `templates` 那一组）。
 *
 * @param entries 该作用域下的文件清单，顺序无关（函数内部排序，且不改动入参数组）
 * @param sha256Hex 哈希原语，由调用方注入（通常是 `media.sha256Hex`）
 */
export function scopeDigest(entries: readonly ScopeDigestEntry[], sha256Hex: Sha256Hex): string {
  // 先排 path 再拼——数组顺序在这里没有语义，但摘要必须稳定。
  const sorted = [...entries].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const lines = sorted.map((entry) => `${entry.path}\u0000${entry.sha256}`).join('\n');
  // `v1\n` 定版本、`\u0000` 防路径与摘要粘连、末尾 `\n` 防「少一行/多一行」算出同值。
  return sha256Hex(ENCODER.encode(`${SCOPE_DIGEST_VERSION}\n${lines}\n`));
}

/**
 * 页面级摘要（build-output.md §4.4）：与作用域同一算法，只有输入集合不同——
 * 一个页面的输入是渲染它时**真实读过**的文件集合，由 compose 记录，不是猜。
 */
export function pageDigest(inputs: readonly ScopeDigestEntry[], sha256Hex: Sha256Hex): string {
  return scopeDigest(inputs, sha256Hex);
}
