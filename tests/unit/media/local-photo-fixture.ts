import { cpSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/** ADR-0080 示例站点的 49 项源输入；assets/public 与 dist 不在此列。 */
export const EXAMPLE_INPUT_COUNT = 49;

const FIXED_INPUTS = [
  'README.md',
  'build-entry.ts',
  'manifest/source-inventory.json',
  'manifest/selection.json',
  'site-project/project.json',
  'site-project/content/assets.json',
  'site-project/content/collections.json',
  'site-project/content/pages/01P5P00000000000000000177A.md',
  'site-project/content/pages/01P5P000000000000000001AAD.md',
  'site-project/content/pages/01P5P000000000000000001BBE.md',
  'site-project/content/pages/01P5P000000000000000001CCF.md',
  'site-project/content/works/01P5W000000000000000001114.md',
  'site-project/content/works/01P5W000000000000000001225.md',
  'site-project/content/works/01P5W000000000000000001336.md',
  'site-project/content/works/01P5W000000000000000001447.md',
  'site-project/content/works/01P5W000000000000000001558.md',
  'site-project/content/works/01P5W000000000000000001669.md',
] as const;

interface AssetRecord {
  readonly originalPath: string;
}

/** 从 assets.json 读取 32 张 WebP 原图路径；缺失时直接报出缺失文件。 */
function originalInputs(sourceRoot: string): string[] {
  const assetsPath = join(sourceRoot, 'site-project', 'content', 'assets.json');
  if (!existsSync(assetsPath)) {
    throw new Error(`示例准备缺少输入：site-project/content/assets.json`);
  }
  const assets = JSON.parse(readFileSync(assetsPath, 'utf8')) as AssetRecord[];
  if (!Array.isArray(assets) || assets.length !== 32) {
    throw new Error(`示例准备输入清单异常：site-project/content/assets.json 应有 32 条原图`);
  }
  return assets.map((asset) => join('site-project', asset.originalPath));
}

export function exampleInputFiles(sourceRoot: string): string[] {
  const files = [...FIXED_INPUTS, ...originalInputs(sourceRoot)];
  const unique = [...new Set(files)].sort();
  if (unique.length !== EXAMPLE_INPUT_COUNT) {
    throw new Error(
      `示例准备输入清单应为 ${String(EXAMPLE_INPUT_COUNT)} 项，实际 ${String(unique.length)} 项`,
    );
  }
  return unique;
}

/** 把 49 项源输入复制到目标目录；缺失任何一项都报出具体相对路径。 */
export function copyExampleInputs(sourceRoot: string, targetRoot: string): string[] {
  const files = exampleInputFiles(sourceRoot);
  for (const relative of files) {
    const source = join(sourceRoot, relative);
    if (!existsSync(source)) {
      throw new Error(`示例准备缺少输入：${relative}`);
    }
    const target = join(targetRoot, relative);
    mkdirSync(dirname(target), { recursive: true });
    cpSync(source, target);
  }
  return files;
}
