#!/usr/bin/env node
/**
 * 30 秒一键体验沙盒脚本（B-OSS-3）。
 *
 * 自动使用仓库内置的 8 张真实预览样片初始化一个带版式的 v2 示例站点，
 * 方便开发者或贡献者克隆仓库后立刻启动本地 Web Studio 体验。
 *
 * 用法：
 *   pnpm demo:prepare [--root <dir>] [--reset] [--template <id>] [--name <title>]
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_TARGET = path.join(REPO_ROOT, 'tests', '.tmp', 'demo-site');
const SAMPLES_DIR = path.join(
  REPO_ROOT,
  'apps',
  'studio',
  'src',
  'server',
  'preview-samples',
  'images',
);
const STYLE_FAMILIES_DIR = path.join(REPO_ROOT, 'apps', 'site-runtime', 'style-families');
const PSB_LAUNCHER = path.join(REPO_ROOT, 'scripts', 'psb.mjs');

function parseArgs(argv) {
  const options = {
    root: DEFAULT_TARGET,
    reset: false,
    template: 'swiss-editorial-portfolio',
    name: 'Light Studio Demo',
    help: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === '--help' || token === '-h') {
      options.help = true;
      return { options };
    }
    if (token === '--reset') {
      options.reset = true;
      continue;
    }
    if (token === '--root' || token.startsWith('--root=')) {
      const value = token.startsWith('--root=') ? token.slice('--root='.length) : argv[++index];
      if (value === undefined || value.trim() === '') {
        return { error: '--root 需要提供目标目录路径。' };
      }
      options.root = path.resolve(value.trim());
      continue;
    }
    if (token === '--template' || token.startsWith('--template=')) {
      const value = token.startsWith('--template=')
        ? token.slice('--template='.length)
        : argv[++index];
      if (value === undefined || value.trim() === '') {
        return { error: '--template 需要提供起步搭配 ID。' };
      }
      options.template = value.trim();
      continue;
    }
    if (token === '--name' || token.startsWith('--name=')) {
      const value = token.startsWith('--name=') ? token.slice('--name='.length) : argv[++index];
      if (value === undefined || value.trim() === '') {
        return { error: '--name 需要提供站点名称。' };
      }
      options.name = value.trim();
      continue;
    }
    return { error: `不支持的参数：${token}` };
  }
  return { options };
}

function isDangerousTarget(targetRoot) {
  const normalizedTarget = path.resolve(targetRoot);
  const normalizedRepo = path.resolve(REPO_ROOT);
  if (normalizedTarget === normalizedRepo) {
    return true;
  }
  const relToTarget = path.relative(normalizedTarget, normalizedRepo);
  return relToTarget === '' || (!relToTarget.startsWith('..') && !path.isAbsolute(relToTarget));
}

const parsed = parseArgs(process.argv.slice(2));
if (parsed.error !== undefined) {
  console.error(`参数错误：${parsed.error}`);
  process.exit(2);
}
const { options } = parsed;
if (options.help) {
  console.log(
    '用法：pnpm demo:prepare [--root <dir>] [--reset] [--template <id>] [--name <title>]',
  );
  process.exit(0);
}

if (isDangerousTarget(options.root)) {
  console.error(`拒绝在仓库根或其父目录操作：${options.root}`);
  process.exit(2);
}

if (!existsSync(SAMPLES_DIR)) {
  console.error(`找不到内置预览样片目录：${SAMPLES_DIR}`);
  process.exit(1);
}

if (existsSync(options.root)) {
  const entries = readdirSync(options.root);
  if (entries.length > 0) {
    if (!options.reset) {
      console.error(`目标目录非空：${options.root}`);
      console.error('如需重置示例站点，请追加 --reset：pnpm demo:prepare --reset');
      process.exit(2);
    }
    rmSync(options.root, { recursive: true, force: true });
  }
}

mkdirSync(options.root, { recursive: true });

const initArgs = [
  PSB_LAUNCHER,
  'init',
  '--root',
  options.root,
  '--name',
  options.name,
  '--site-template',
  options.template,
  '--assets',
  SAMPLES_DIR,
];

const result = spawnSync(process.execPath, initArgs, {
  cwd: REPO_ROOT,
  stdio: 'inherit',
  env: {
    ...process.env,
    PSB_PRODUCTION_STYLE_FAMILIES: STYLE_FAMILIES_DIR,
  },
});

if (result.error !== undefined) {
  console.error(`初始化示例站点失败：${result.error.message}`);
  process.exit(1);
}
if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

console.log('');
console.log('============================================================');
console.log('Light Studio（光影工坊）示例站点已就绪！');
console.log(`站点目录：${options.root}`);
console.log('');
console.log('运行以下命令启动本地 Web Studio 立即体验：');
console.log(`  pnpm studio --project "${options.root}"`);
console.log('============================================================');
