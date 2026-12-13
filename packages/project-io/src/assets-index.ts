import { AssetSchema, type Asset } from '@psb/core-schema';
import { writeTextAtomic } from './atomic.js';
import { canonicalJson } from './canonical.js';
import { assetsIndexFilePath } from './paths.js';

/**
 * 原子写出完整 `content/assets.json` 索引（调用方必须已持有项目 `.lock`）。
 *
 * 逐条通过 `AssetSchema.parse` 校验，确保写入前数据满足 L0 契约不变量。
 */
export async function writeAssetsIndex(root: string, assets: readonly Asset[]): Promise<void> {
  const validated = assets.map((entry) => AssetSchema.parse(entry));
  await writeTextAtomic(assetsIndexFilePath(root), canonicalJson(validated));
}
