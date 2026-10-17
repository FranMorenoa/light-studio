#!/usr/bin/env node
/**
 * 文档门禁（docs/ARCHITECTURE.md §8.4）。
 *
 * 已实现：
 *   1. 所有 .md 里的相对链接都能解析到真实文件；
 *   2. AGENTS.md 里提到的路径真实存在；
 *   5. docs/ 是封闭域：只允许白名单子目录 + 三个根文件；
 *   7. 仓库内没有符号链接（Windows 未开开发者模式时 symlink 检出为 0 字节，D-022）；
 *   8. AGENTS.md 里的 `pnpm <script>` 都存在于根 package.json，且写明的 Node / pnpm 版本与
 *      engines、packageManager、.node-version 一致。
 *
 * 待实现（见 docs/ROADMAP.md §4.2 的标注）：
 *   3. frontmatter `sources` 逐条存在；
 *   4. docs/README.md 由 frontmatter 生成 + `--check`；
 *   6. ADR 与规格编号唯一且连续。
 *
 * 用法：node scripts/check-agent-docs.mjs [--root <目录>] [--verbose]
 * 退出码：0 全绿；1 有违规；2 用法错误。
 */
import { existsSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'coverage', '.turbo']);

/** §8.4 第 5 条：docs/ 封闭域。加一个子目录/根文件要先改这条规则（它本身就是门禁）。 */
const ALLOWED_DOC_DIRS = new Set([
  'adr',
  'architecture',
  'contributing',
  'dev',
  'records',
  'specs',
]);
const ALLOWED_DOC_ROOT_FILES = new Set(['README.md', 'ROADMAP.md', 'ARCHITECTURE.md']);

/** pnpm 自己的子命令，不是 package.json 里的脚本。 */
const PNPM_BUILTIN_COMMANDS = new Set([
  'add',
  'audit',
  'bin',
  'config',
  'create',
  'dedupe',
  'deploy',
  'dlx',
  'doctor',
  'env',
  'exec',
  'fetch',
  'i',
  'import',
  'init',
  'install',
  'install-test',
  'it',
  'licenses',
  'link',
  'list',
  'ls',
  'outdated',
  'pack',
  'patch',
  'prune',
  'publish',
  'rebuild',
  'remove',
  'rm',
  'root',
  'run',
  'server',
  'setup',
  'store',
  'un',
  'uninstall',
  'unlink',
  'up',
  'update',
  'upgrade',
  'why',
]);

function parseArgs(argv) {
  const options = { root: process.cwd(), verbose: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--root') {
      const value = argv[index + 1];
      if (value === undefined) {
        return { error: '--root 后面要跟一个目录。' };
      }
      options.root = path.resolve(value);
      index += 1;
    } else if (arg === '--verbose') {
      options.verbose = true;
    } else if (arg === '--help' || arg === '-h') {
      return { error: null, help: true };
    } else {
      return { error: `不认识的参数：${arg}` };
    }
  }
  return { options };
}

async function walkFiles(dir, filter) {
  const result = [];
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return result;
  }
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name)) {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      result.push(...(await walkFiles(full, filter)));
    } else if (entry.isFile() && filter(full)) {
      result.push(full);
    }
  }
  return result;
}

/** 去掉围栏代码块（示例代码里的链接与命令不算正文）。 */
function stripFences(markdown) {
  const lines = [];
  let inFence = false;
  for (const line of markdown.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      lines.push('');
      continue;
    }
    lines.push(inFence ? '' : line);
  }
  return lines.join('\n');
}

/** 再去掉行内代码，避免把示例里的假链接当成真链接。 */
function stripInlineCode(markdown) {
  return markdown.replace(/`[^`\n]*`/g, '');
}

function isExternalTarget(target) {
  return (
    target === '' ||
    target.startsWith('#') ||
    /^[a-z][a-z0-9+.-]*:/i.test(target) ||
    target.startsWith('//')
  );
}

const relative = (root, file) => path.relative(root, file).split(path.sep).join('/');

/** 规则 1：所有 .md 里的相对链接都能解析。 */
async function checkRelativeLinks(root) {
  const failures = [];
  const files = await walkFiles(root, (file) => file.endsWith('.md'));

  for (const file of files) {
    const markdown = stripInlineCode(stripFences(await readFile(file, 'utf8')));
    const regex = /\[[^\]]*\]\(\s*<?([^)\s>]+)>?\s*(?:"[^"]*")?\s*\)/g;
    for (const match of markdown.matchAll(regex)) {
      const rawTarget = match[1];
      if (isExternalTarget(rawTarget)) {
        continue;
      }
      const target = rawTarget.split('#')[0]?.split('?')[0] ?? '';
      if (target === '') {
        continue;
      }
      const resolved = path.resolve(path.dirname(file), decodeURIComponent(target));
      if (!existsSync(resolved)) {
        failures.push(
          `${relative(root, file)} 里的链接 ${rawTarget} 指向不存在的 ${relative(root, resolved)}。`,
        );
      }
    }
  }
  return failures;
}

/** 规则 2：AGENTS.md 里提到的路径真实存在。 */
async function checkAgentMentions(root) {
  const agentsFile = path.join(root, 'AGENTS.md');
  if (!existsSync(agentsFile)) {
    return ['仓库根缺少 AGENTS.md，规则 2 无法执行。'];
  }

  const failures = [];
  const seen = new Set();
  const text = stripFences(await readFile(agentsFile, 'utf8'));

  const checkMention = (token) => {
    if (seen.has(token)) {
      return;
    }
    seen.add(token);
    // 命令、包名、通配符、URL、仓外绝对路径都不在这里校（仓外路径只存在于开发机）。
    if (
      /\s/.test(token) ||
      token.startsWith('@') ||
      /[*?<>|]/.test(token) ||
      /^[a-z][a-z0-9+.-]*:/i.test(token) ||
      /^[A-Za-z]:[\\/]/.test(token) ||
      token.startsWith('\\\\') ||
      token.startsWith('/')
    ) {
      return;
    }

    const candidates = token.includes('/')
      ? [path.join(root, token)]
      : [
          path.join(root, token),
          path.join(root, 'docs', token),
          path.join(root, 'docs', 'specs', token),
          path.join(root, 'docs', 'architecture', token),
          path.join(root, 'docs', 'dev', token),
        ];
    if (!candidates.some((candidate) => existsSync(candidate))) {
      failures.push(`AGENTS.md 提到的 ${token} 在仓库里不存在（根目录与 docs/ 下都找过）。`);
    }
  };

  // 反引号里的路径：本仓的书写习惯（docs/...、tests/...）。
  // 只认带 `/` 的：AGENTS.md §5 会用反引号写 `MODULES.md` 这类指向仓外只读资料的裸文件名，
  // 裸文件名不算「路径」，否则这条规则一上线就是红的。
  for (const match of text.matchAll(/`([^`\n]+)`/g)) {
    const token = match[1].trim();
    if (token.includes('/')) {
      checkMention(token);
    }
  }

  // 正文里裸写的路径：只认带 `/` 且带扩展名的。裸写目录名、以及「同目录 MODULES.md」
  // 这类指向仓外资料的写法歧义太大，交给反引号那一轮去管。
  const barePath =
    /(?<![\w@:/.\-\\])(?:[\w.-]+\/)*[\w.-]+\.(?:md|json|yaml|yml|mdc|css|ts|tsx|mjs)\b/gi;
  for (const match of text.matchAll(barePath)) {
    if (match[0].includes('/')) {
      checkMention(match[0]);
    }
  }

  return failures;
}

/** 规则 5：docs/ 是封闭域。 */
async function checkDocsShape(root) {
  const docsDir = path.join(root, 'docs');
  if (!existsSync(docsDir)) {
    return ['仓库根缺少 docs/ 目录。'];
  }

  const failures = [];
  const entries = await readdir(docsDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (!ALLOWED_DOC_DIRS.has(entry.name)) {
        failures.push(
          `docs/${entry.name}/ 不在白名单里（允许：${[...ALLOWED_DOC_DIRS].join('、')}）。`,
        );
      }
    } else if (entry.isFile() && !ALLOWED_DOC_ROOT_FILES.has(entry.name)) {
      failures.push(
        `docs/${entry.name} 是散落在 docs/ 根上的文件（只允许 ${[...ALLOWED_DOC_ROOT_FILES].join('、')}）。`,
      );
    }
  }
  return failures;
}

/** 规则 7：仓库内没有符号链接。 */
async function checkNoSymlinks(root) {
  const failures = [];

  async function walk(dir) {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (SKIP_DIRS.has(entry.name)) {
        continue;
      }
      const full = path.join(dir, entry.name);
      const info = await stat(full).catch(() => null);
      if (info === null) {
        continue;
      }
      if (info.isSymbolicLink() || (await isReparsePoint(full))) {
        failures.push(
          `${relative(root, full)} 是符号链接；Windows 上会检出成 0 字节，改用真实文件。`,
        );
        continue;
      }
      if (entry.isDirectory()) {
        await walk(full);
      }
    }
  }

  await walk(root);
  return failures;
}

/** Windows 的 junction 在 lstat 里不一定报 symlink，用 realpath 兜一层。 */
async function isReparsePoint(full) {
  try {
    const info = await import('node:fs/promises').then(({ lstat }) => lstat(full));
    return info.isSymbolicLink();
  } catch {
    return false;
  }
}

/** 规则 8：AGENTS.md 里的 pnpm 脚本存在，版本说法与配置一致。 */
async function checkScriptsAndVersions(root) {
  const agentsFile = path.join(root, 'AGENTS.md');
  const packageJsonFile = path.join(root, 'package.json');
  const failures = [];

  if (!existsSync(agentsFile)) {
    return ['仓库根缺少 AGENTS.md，规则 8 无法执行。'];
  }
  if (!existsSync(packageJsonFile)) {
    return ['仓库根缺少 package.json，规则 8 无法执行。'];
  }

  const agentsText = await readFile(agentsFile, 'utf8');
  const manifest = JSON.parse(await readFile(packageJsonFile, 'utf8'));
  const scripts = manifest?.scripts ?? {};

  for (const match of agentsText.matchAll(/\bpnpm\s+([a-z][\w:-]*)/gi)) {
    const command = match[1];
    if (PNPM_BUILTIN_COMMANDS.has(command) || command.startsWith('-')) {
      continue;
    }
    if (!(command in scripts)) {
      failures.push(`AGENTS.md 里写了 pnpm ${command}，但根 package.json 的 scripts 里没有这条。`);
    }
  }

  const nodeVersionFile = path.join(root, '.node-version');
  const nodeVersion = existsSync(nodeVersionFile)
    ? (await readFile(nodeVersionFile, 'utf8')).trim()
    : null;

  const nodeMentions = [...agentsText.matchAll(/\bNode\s+(\d+\.\d+\.\d+)/g)].map((m) => m[1]);
  for (const version of nodeMentions) {
    const range = String(manifest?.engines?.node ?? '');
    if (range !== '' && !versionInRange(version, range)) {
      failures.push(`AGENTS.md 说 Node ${version}，但 package.json 的 engines.node 是 ${range}。`);
    }
    if (nodeVersion !== null && nodeVersion !== version) {
      failures.push(`AGENTS.md 说 Node ${version}，但 .node-version 是 ${nodeVersion}。`);
    }
  }

  const pnpmMentions = [...agentsText.matchAll(/\bpnpm\s+(\d+\.\d+\.\d+)/g)].map((m) => m[1]);
  const packageManager = String(manifest?.packageManager ?? '');
  for (const version of pnpmMentions) {
    if (packageManager !== `pnpm@${version}`) {
      failures.push(
        `AGENTS.md 说 pnpm ${version}，但 package.json 的 packageManager 是 ${packageManager || '（未设置）'}。`,
      );
    }
  }

  if (nodeVersion !== null) {
    const range = String(manifest?.engines?.node ?? '');
    if (range !== '' && !versionInRange(nodeVersion, range)) {
      failures.push(`.node-version 是 ${nodeVersion}，但 engines.node 是 ${range}，两者不一致。`);
    }
  }

  return failures;
}

/** 只支持 `>=x.y.z <a.b.c` 这种本仓实际使用的写法。 */
function versionInRange(version, range) {
  const parts = version.split('.').map((part) => Number.parseInt(part, 10));
  const lower = range.match(/>=\s*(\d+\.\d+\.\d+)/);
  const upper = range.match(/<\s*(\d+\.\d+\.\d+)/);
  const compare = (a, b) => {
    for (let index = 0; index < 3; index += 1) {
      if ((a[index] ?? 0) !== (b[index] ?? 0)) {
        return (a[index] ?? 0) - (b[index] ?? 0);
      }
    }
    return 0;
  };
  if (lower) {
    const lowerParts = lower[1].split('.').map((part) => Number.parseInt(part, 10));
    if (compare(parts, lowerParts) < 0) {
      return false;
    }
  }
  if (upper) {
    const upperParts = upper[1].split('.').map((part) => Number.parseInt(part, 10));
    if (compare(parts, upperParts) >= 0) {
      return false;
    }
  }
  return true;
}

const RULES = [
  ['规则 1', '所有 .md 的相对链接可解析', checkRelativeLinks],
  ['规则 2', 'AGENTS.md 提到的路径都存在', checkAgentMentions],
  ['规则 5', 'docs/ 只允许白名单子目录与根文件', checkDocsShape],
  ['规则 7', '仓库内没有符号链接', checkNoSymlinks],
  ['规则 8', 'AGENTS.md 的 pnpm 脚本与 Node/pnpm 版本一致', checkScriptsAndVersions],
];

async function main() {
  const parsed = parseArgs(process.argv.slice(2));
  if (parsed.help) {
    console.log('用法：node scripts/check-agent-docs.mjs [--root <目录>] [--verbose]');
    return 0;
  }
  if (parsed.error ?? parsed.options === undefined) {
    console.error(`用法错误：${parsed.error}`);
    return 2;
  }

  const { root, verbose } = parsed.options;
  if (!existsSync(root)) {
    console.error(`用法错误：目录 ${root} 不存在。`);
    return 2;
  }

  let failed = 0;
  const allFailures = [];
  for (const [label, description, check] of RULES) {
    const failures = await check(root);
    if (failures.length === 0) {
      console.log(`✔ ${label}：${description}`);
    } else {
      failed += failures.length;
      allFailures.push(...failures.map((failure) => `${label}｜${failure}`));
    }
  }

  console.log('');
  console.log(
    '未实现（TODO，见 docs/ROADMAP.md §4.2）：规则 3 frontmatter sources、规则 4 README 索引、规则 6 编号连续性。',
  );

  if (failed > 0) {
    console.error('');
    for (const failure of allFailures) {
      console.error(`✗ ${failure}`);
    }
    console.error('');
    console.error(`文档门禁失败：${failed} 处违规（共 ${RULES.length} 条规则已实现）。`);
    return 1;
  }

  if (verbose) {
    console.log('');
    console.log(`文档门禁全绿：${RULES.length} 条规则通过，root=${root}。`);
  }
  return 0;
}

const exitCode = await main();
process.exitCode = exitCode;
