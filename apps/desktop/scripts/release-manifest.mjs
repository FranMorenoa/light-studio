/**
 * 产物清单（Wave 10 / S2 + C4-Mac）：读 release 目录，写 `manifest.json`，并向 stdout
 * 打印可粘贴的 markdown 表格。
 *
 * 判定口径：
 * - 三件产物缺任一即退出 1，不写清单（缺产物就是构建失败）；
 * - 大小与 SHA-256 来自实读文件；`builtAt` 取三件产物中最新的修改时间；
 * - 签名状态只用平台原生工具实测（Windows `Get-AuthenticodeSignature`，macOS `codesign`）：
 *   `Valid` / `NotSigned` 原样记录，工具不可用、读取失败或返回其它状态一律 `unknown`。
 *
 * 清单只含产物事实，不含令牌、用户名等敏感信息。
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  createReadStream,
  existsSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { basename, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { gitOutput, readJson, resolveReleaseDir } from './release-env.mjs';

const APP_DIR = fileURLToPath(new URL('..', import.meta.url));
const REPO_ROOT = resolve(APP_DIR, '..', '..');
const MANIFEST_NAME = 'manifest.json';

const ARTIFACT_LABELS = {
  nsis: 'NSIS 安装包',
  portable: 'Portable 安装包',
  dmg: 'macOS DMG 镜像',
  zip: 'macOS ZIP 归档',
  app: '免安装主程序',
};

export function readProductName(configFile) {
  const text = readFileSync(configFile, 'utf8');
  const match = /^productName:\s*(.+?)\s*$/m.exec(text);
  if (match === null || match[1] === undefined) {
    throw new Error(`读不到 productName：${configFile}`);
  }
  return match[1].replace(/^['"]|['"]$/g, '');
}

export function expectedArtifacts({ productName, version, arch = 'x64', platform = 'win32' }) {
  if (platform === 'darwin') {
    const macUnpacked = arch === 'arm64' ? 'mac-arm64' : 'mac';
    return [
      { kind: 'dmg', file: `${productName}-${version}-${arch}.dmg` },
      { kind: 'zip', file: `${productName}-${version}-${arch}.zip` },
      { kind: 'app', file: `${macUnpacked}/${productName}.app/Contents/MacOS/${productName}` },
    ];
  }
  return [
    { kind: 'nsis', file: `${productName}-${version}-${arch}.exe` },
    { kind: 'portable', file: `${productName}-${version}-${arch}-portable.exe` },
    { kind: 'app', file: `win-unpacked/${productName}.exe` },
  ];
}

export async function sha256File(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) {
    hash.update(chunk);
  }
  return hash.digest('hex');
}

function macSignatureStatus(file, env) {
  if (file.toLowerCase().endsWith('.zip')) {
    return 'NotSigned';
  }
  const codesignCmd = env.PSB_CODESIGN?.trim() || 'codesign';
  const inspect = spawnSync(codesignCmd, ['-dv', '--verbose=2', file], {
    env: { ...process.env, ...env },
    encoding: 'utf8',
    timeout: 15_000,
  });
  if (inspect.error !== undefined) {
    return 'unknown';
  }
  const combined = `${inspect.stdout ?? ''}\n${inspect.stderr ?? ''}`;
  if (/code object is not signed at all/iu.test(combined) || /Signature=adhoc/iu.test(combined)) {
    return 'NotSigned';
  }
  if (inspect.status !== 0) {
    return 'unknown';
  }
  const verify = spawnSync(codesignCmd, ['--verify', '--strict', file], {
    env: { ...process.env, ...env },
    encoding: 'utf8',
    timeout: 15_000,
  });
  return verify.error === undefined && verify.status === 0 ? 'Valid' : 'unknown';
}

export function signatureStatus(file, { env = process.env, platform = process.platform } = {}) {
  if (platform === 'darwin') {
    return macSignatureStatus(file, env);
  }
  if (platform !== 'win32') {
    return 'unknown';
  }
  const command = env.PSB_POWERSHELL?.trim() || 'powershell.exe';
  const script = [
    "$ErrorActionPreference = 'Stop'",
    'try {',
    '  $sig = Get-AuthenticodeSignature -LiteralPath $env:PSB_SIGN_PATH',
    "  if ($null -eq $sig) { 'unknown' } else { $sig.Status.ToString() }",
    "} catch { 'unknown' }",
  ].join('\n');
  const result = spawnSync(command, ['-NoProfile', '-NonInteractive', '-Command', script], {
    env: { ...process.env, ...env, PSB_SIGN_PATH: file },
    encoding: 'utf8',
    timeout: 15_000,
    windowsHide: true,
  });
  if (result.error !== undefined || result.status !== 0) {
    return 'unknown';
  }
  const raw = (result.stdout ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .at(-1);
  return raw === 'Valid' || raw === 'NotSigned' ? raw : 'unknown';
}

function pnpmVersion() {
  const match = /(?:^|\s)pnpm\/([^\s]+)/.exec(process.env.npm_config_user_agent ?? '');
  if (match?.[1] !== undefined) {
    return match[1];
  }
  const result = spawnSync(process.platform === 'win32' ? 'pnpm.cmd --version' : 'pnpm --version', {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    shell: true,
    timeout: 10_000,
    windowsHide: true,
  });
  const value = (result.stdout ?? '').trim();
  if (value.length > 0) {
    return value;
  }
  const declared = readJson(join(REPO_ROOT, 'package.json')).packageManager;
  return typeof declared === 'string' && declared.startsWith('pnpm@')
    ? declared.slice('pnpm@'.length)
    : 'unknown';
}

function electronBuilderVersion() {
  try {
    const require = createRequire(join(REPO_ROOT, 'package.json'));
    return require('electron-builder/package.json').version;
  } catch {
    return 'unknown';
  }
}

/**
 * 只读扫描，不写盘。返回 `{ ok: true, manifest }` 或 `{ ok: false, missing }`。
 */
export async function buildManifest({
  releaseDir,
  appDir = APP_DIR,
  repoRoot = REPO_ROOT,
  env = process.env,
  platform = process.platform,
  arch,
}) {
  const targetPlatform = platform === 'darwin' ? 'darwin' : 'win32';
  const targetArch = arch ?? (targetPlatform === 'win32' ? 'x64' : process.arch);
  const version = readJson(join(appDir, 'package.json')).version;
  const productName = readProductName(join(appDir, 'electron-builder.yml'));
  const expected = expectedArtifacts({
    productName,
    version,
    platform: targetPlatform,
    arch: targetArch,
  });

  const present = [];
  const missing = [];
  for (const item of expected) {
    const absolute = join(releaseDir, item.file);
    if (!existsSync(absolute)) {
      missing.push(item.file);
      continue;
    }
    present.push({ item, absolute, stat: statSync(absolute) });
  }
  if (missing.length > 0) {
    return { ok: false, missing };
  }

  const entries = [];
  for (const { item, absolute, stat } of present) {
    entries.push({
      kind: item.kind,
      file: item.file.split(sep).join('/'),
      bytes: stat.size,
      sha256: await sha256File(absolute),
      signatureStatus: signatureStatus(absolute, { env, platform }),
      mtimeMs: stat.mtimeMs,
    });
  }

  const builtAt = new Date(Math.max(...entries.map((entry) => entry.mtimeMs))).toISOString();
  const manifest = {
    releaseId: env.PSB_RELEASE_ID?.trim() || basename(releaseDir),
    version,
    commit: {
      full: gitOutput(repoRoot, ['rev-parse', 'HEAD']),
      short: gitOutput(repoRoot, ['rev-parse', '--short=7', 'HEAD']),
    },
    builtAt,
    platform: targetPlatform,
    arch: targetArch,
    artifacts: entries.map((entry) => ({
      kind: entry.kind,
      file: entry.file,
      bytes: entry.bytes,
      sha256: entry.sha256,
      signatureStatus: entry.signatureStatus,
    })),
    toolchain: {
      node: process.version,
      pnpm: pnpmVersion(),
      electronBuilder: electronBuilderVersion(),
    },
  };
  return { ok: true, manifest };
}

/** 写 `<releaseDir>/manifest.json`；缺产物时先删旧清单，避免留下过期事实。 */
export async function writeManifest(options) {
  const manifestFile = join(options.releaseDir, MANIFEST_NAME);
  const result = await buildManifest(options);
  if (!result.ok) {
    rmSync(manifestFile, { force: true });
    return result;
  }
  writeFileSync(manifestFile, `${JSON.stringify(result.manifest, null, 2)}\n`);
  return result;
}

export function renderMarkdown(manifest) {
  const rows = manifest.artifacts.map((artifact) => {
    const label = ARTIFACT_LABELS[artifact.kind] ?? artifact.kind;
    return `| ${label} | \`${artifact.file}\` | ${artifact.bytes.toLocaleString('en-US')} | \`${artifact.sha256}\` | ${artifact.signatureStatus} |`;
  });
  return [
    `releaseId: \`${manifest.releaseId}\``,
    `version: ${manifest.version}`,
    `commit: \`${manifest.commit.full}\` (\`${manifest.commit.short}\`)`,
    `builtAt: ${manifest.builtAt}`,
    `platform/arch: ${manifest.platform}/${manifest.arch}`,
    `toolchain: node ${manifest.toolchain.node} / pnpm ${manifest.toolchain.pnpm} / electron-builder ${manifest.toolchain.electronBuilder}`,
    '',
    '| 产物 | 文件 | 字节数 | SHA-256 | 签名 |',
    '| --- | --- | ---: | --- | --- |',
    ...rows,
    '',
  ].join('\n');
}

function parseArgs(argv) {
  let dir;
  let platform;
  let arch;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--dir') {
      index += 1;
      const value = argv[index];
      if (value === undefined || value.length === 0) {
        throw new Error('--dir 需要一个 release 目录');
      }
      dir = value;
    } else if (arg?.startsWith('--dir=') === true) {
      dir = arg.slice('--dir='.length);
    } else if (arg === '--platform' && argv[index + 1] !== undefined) {
      platform = argv[++index];
    } else if (arg?.startsWith('--platform=')) {
      platform = arg.slice('--platform='.length);
    } else if (arg === '--arch' && argv[index + 1] !== undefined) {
      arch = argv[++index];
    } else if (arg?.startsWith('--arch=')) {
      arch = arg.slice('--arch='.length);
    } else {
      throw new Error(`未知参数：${String(arg)}（只接受 --dir <releaseDir>、--platform、--arch）`);
    }
  }
  return { dir, platform, arch };
}

async function main() {
  const { dir, platform, arch } = parseArgs(process.argv.slice(2));
  const releaseDir =
    dir === undefined
      ? resolveReleaseDir({ appDir: APP_DIR, repoRoot: REPO_ROOT }).dir
      : resolve(dir);
  const result = await writeManifest({
    releaseDir,
    ...(platform !== undefined ? { platform } : {}),
    ...(arch !== undefined ? { arch } : {}),
  });
  if (!result.ok) {
    console.error(`缺少产物（${String(result.missing.length)} 件），构建失败：`);
    for (const file of result.missing) {
      console.error(`  - ${file}`);
    }
    process.exitCode = 1;
    return;
  }
  console.log(renderMarkdown(result.manifest));
  console.log(`清单已写入：${join(releaseDir, MANIFEST_NAME)}`);
}

const invokedDirectly =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (invokedDirectly) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
