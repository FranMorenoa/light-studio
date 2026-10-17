/**
 * @psb/media 的失败模型。
 *
 * 契约里内核统一用 `Result<T>` + 诊断 code 表达可预期的失败
 * （docs/ARCHITECTURE.md §11.5、docs/specs/diagnostics.md），但 media 的解码/编码失败
 * 还没有冻结的诊断 code；本包不伪造 code，改用带稳定错误码的 `MediaError` 抛出，
 * 由上层（checks / project-io）决定映射成哪条诊断。异常只从这里抛出，不返回半成品。
 */
export const MEDIA_ERROR_CODES = {
  /** 入参形状不对：空路径、非法 sha256、非法宽度、未知格式。 */
  invalidInput: 'MEDIA_INVALID_INPUT',
  /** 输入文件不存在（上层映射 media.missing_original）。 */
  missingFile: 'MEDIA_MISSING_FILE',
  /** 文件系统读写失败：权限、磁盘、目录冲突等。 */
  ioFailed: 'MEDIA_IO_FAILED',
  /** 能读到文件但不是受支持的图片格式（HEIC 之外的 RAW、GIF、SVG 等）。 */
  unsupportedFormat: 'MEDIA_UNSUPPORTED_FORMAT',
  /** sharp 解码失败：文件损坏或编码不受 libvips 支持。 */
  decodeFailed: 'MEDIA_DECODE_FAILED',
  /** sharp 编码失败：目标格式不可用、参数非法、写入失败。 */
  encodeFailed: 'MEDIA_ENCODE_FAILED',
  /** 调用方通过 AbortSignal 取消了任务。 */
  aborted: 'MEDIA_ABORTED',
} as const;

export type MediaErrorCode = (typeof MEDIA_ERROR_CODES)[keyof typeof MEDIA_ERROR_CODES];

export interface MediaErrorOptions {
  /** 原始错误（sharp / node:fs 抛出的），保留用于排查。 */
  cause?: unknown;
  /** 出错的文件绝对路径（有就带上，便于上层映射 target）。 */
  path?: string | undefined;
}

export class MediaError extends Error {
  readonly code: MediaErrorCode;
  readonly path: string | undefined;

  constructor(code: MediaErrorCode, message: string, options: MediaErrorOptions = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'MediaError';
    this.code = code;
    this.path = options.path;
  }
}

const NODE_ERRNO_CODES: ReadonlyMap<string, MediaErrorCode> = new Map([
  ['ENOENT', MEDIA_ERROR_CODES.missingFile],
  ['ENOTDIR', MEDIA_ERROR_CODES.missingFile],
  ['EACCES', MEDIA_ERROR_CODES.ioFailed],
  ['EPERM', MEDIA_ERROR_CODES.ioFailed],
  ['EISDIR', MEDIA_ERROR_CODES.invalidInput],
  ['ENOSPC', MEDIA_ERROR_CODES.ioFailed],
  ['EMFILE', MEDIA_ERROR_CODES.ioFailed],
]);

function nodeErrno(value: unknown): string | undefined {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }
  const code: unknown = (value as { code?: unknown }).code;
  return typeof code === 'string' ? code : undefined;
}

/**
 * 把任意异常收敛成 `MediaError`：已知的 errno 映射成稳定错误码，
 * 其余套用调用方给的兜底码。已经是 `MediaError` 的原样返回。
 */
export function asMediaError(
  error: unknown,
  fallback: MediaErrorCode,
  context: string,
  path?: string,
): MediaError {
  if (error instanceof MediaError) {
    return error;
  }
  const errno = nodeErrno(error);
  const code = errno === undefined ? fallback : (NODE_ERRNO_CODES.get(errno) ?? fallback);
  const detail = error instanceof Error ? error.message : String(error);
  return new MediaError(code, `${context}：${detail}`, { cause: error, path });
}

/** 取消检查用的统一错误。 */
export function abortedError(path?: string): MediaError {
  return new MediaError(MEDIA_ERROR_CODES.aborted, '任务已被取消', { path });
}
