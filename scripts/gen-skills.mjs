#!/usr/bin/env node
/**
 * 说明书出厂包生成器（ADR-0036 / D-171）。
 *
 * 读 `.agents/skills/` 下各卡目录里的 `SKILL.md`（递归），产出两份文件：
 * 1. `packages/skill-cli/src/skills.generated.ts` —— 说明书编进代码的唯一出厂载体，
 *    `psb init` 从这里的常量写用户项目，不读任何外部资源目录；
 * 2. `.agents/_shared/version.json` —— 每份 sha256 前 16 位的出厂摘要
 *    （升级比对用，ADR-0033 §2.4），自此由本脚本计算，不再手算。
 *    路径唯一（ADR-0040）：仓库与用户项目同一口径，`.agents/skills/_shared/`
 *    的重复清单已删除。
 *
 * 用法（`package.json` 的 `skills:gen` / `skills:check`）：
 *   node scripts/gen-skills.mjs              生成（内容没变就不写盘）
 *   node scripts/gen-skills.mjs --check      只比对、不写盘；不一致 exit 1 并点名文件
 *
 * 两个模式都接受 `--root <dir>`（默认 process.cwd()），供 tests/gates 的负例自测在
 * 临时样本上运行。真源永远是 `.agents/skills/` 下的原稿；生成物只是投影，禁止手改。
 * 退出码口径与 docs:check 一致：用法错 2，比对不一致 1。
 */
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';

const SKILLS_DIR_RELATIVE = '.agents/skills';
const MANIFEST_RELATIVE = '.agents/_shared/version.json';
const GENERATED_RELATIVE = 'packages/skill-cli/src/skills.generated.ts';

/** 生成物文件头（ADR-0036 §2.2 写死的第一行，后面是几行事实说明）。 */
const GENERATED_HEADER = [
  '// 由 scripts/gen-skills.mjs 生成，不要手改；改 .agents/skills/ 后跑 pnpm skills:gen。',
  '// 真源是 .agents/skills/ 下的 SKILL.md（ADR-0036 §2.2），本文件只是它们的投影：',
  '// 键是相对 .agents/skills/ 的 POSIX 路径，sha256 是原文件字节的完整摘要，',
  '// SHARED_VERSION_JSON 是 _shared/version.json 的原文（init 落盘用，不读外部目录）。',
].join('\n');

/**
 * 解析 CLI 参数；不认识的就当用法错（返回 null → exit 2）。
 *
 * @param {readonly string[]} argv
 * @returns {{ check: boolean, root: string } | null}
 */
function parseArgs(argv) {
  const options = { check: false, root: process.cwd() };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--check') {
      options.check = true;
    } else if (argv[i] === '--root') {
      const value = argv[i + 1];
      if (value === undefined) {
        return null;
      }
      options.root = value;
      i += 1;
    } else {
      return null;
    }
  }
  return options;
}

function toPosix(path) {
  return sep === '/' ? path : path.split(sep).join('/');
}

/** @returns {Promise<string | null>} */
async function readFileIfExists(path) {
  try {
    return await readFile(path, 'utf8');
  } catch {
    return null;
  }
}

/**
 * `_shared/version.json` 的旧内容；坏 JSON 当不存在，让 check 去点名失败。
 *
 * @returns {Promise<any | null>}
 */
async function readJsonIfExists(path) {
  const text = await readFileIfExists(path);
  if (text === null) {
    return null;
  }
  try {
    return JSON.parse(text.replace(/^\uFEFF/u, ''));
  } catch {
    return null;
  }
}

/**
 * 逐层收集 SKILL.md 的绝对路径（目录读不出来当空，排序在调用方做）。
 *
 * @returns {Promise<string[]>}
 */
async function listSkillFiles(dir) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const found = [];
  for (const entry of entries) {
    const absolute = join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...(await listSkillFiles(absolute)));
    } else if (entry.isFile() && entry.name === 'SKILL.md') {
      found.push(absolute);
    }
  }
  return found;
}

/** 内容没变就不写盘，避免搅动 mtime 与 git status。 */
async function writeIfChanged(path, content) {
  if ((await readFileIfExists(path)) === content) {
    return false;
  }
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content, 'utf8');
  return true;
}

const options = parseArgs(process.argv.slice(2));
if (options === null) {
  console.error('用法：node scripts/gen-skills.mjs [--check] [--root <dir>]');
  process.exit(2);
}

const skillsDir = join(options.root, ...SKILLS_DIR_RELATIVE.split('/'));
const manifestPath = join(options.root, ...MANIFEST_RELATIVE.split('/'));
const generatedPath = join(options.root, ...GENERATED_RELATIVE.split('/'));

/** 键 = 相对 `.agents/skills/` 的 POSIX 路径（如 `psb-audit/SKILL.md`）。 */
const entries = [];
for (const absolute of (await listSkillFiles(skillsDir)).sort()) {
  const bytes = await readFile(absolute);
  entries.push({
    key: toPosix(relative(skillsDir, absolute)),
    content: bytes.toString('utf8'),
    sha256: createHash('sha256').update(bytes).digest('hex'),
  });
}

if (entries.length === 0) {
  console.error(`skills：${SKILLS_DIR_RELATIVE} 下没有找到任何 SKILL.md，拒绝生成空包。`);
  process.exit(1);
}

/** 摘要的 `version` 字段是手工语义（包格式升级时才动），从这里继承，其余全部重算。 */
const previous = await readJsonIfExists(manifestPath);
const bundleVersion = typeof previous?.version === 'number' ? previous.version : 1;
const manifest = {
  version: bundleVersion,
  skillCount: entries.length,
  skills: Object.fromEntries(
    entries.map((entry) => [entry.key.replace(/\/SKILL\.md$/u, ''), entry.sha256.slice(0, 16)]),
  ),
};
const manifestText = `${JSON.stringify(manifest, null, 2)}\n`;

const generatedText = `${GENERATED_HEADER}

/** ${entries.length} 份 SKILL.md 的出厂投影（ADR-0036 §2.1）。 */
export const SKILL_FILES: Readonly<Record<string, { content: string; sha256: string }>> = {
${entries
  .map(
    (entry) =>
      `  ${JSON.stringify(entry.key)}: { content: ${JSON.stringify(entry.content)}, sha256: '${entry.sha256}' },`,
  )
  .join('\n')}
};

/** 说明书包的版本号（_shared/version.json 的 version 字段）。 */
export const SKILL_VERSION: string = '${bundleVersion}';

/** _shared/version.json 的原文：init 写用户项目时逐字节落盘。 */
export const SHARED_VERSION_JSON: string = ${JSON.stringify(manifestText)};
`;

if (options.check) {
  const problems = [];

  // 1) 逐份原稿 vs 摘要：改了卡没重算摘要，在这里点名。
  for (const entry of entries) {
    const name = entry.key.replace(/\/SKILL\.md$/u, '');
    if (previous?.skills?.[name] !== entry.sha256.slice(0, 16)) {
      problems.push(entry.key);
    }
  }
  // 2) 摘要里多出的名字：原稿被删。
  for (const name of Object.keys(previous?.skills ?? {})) {
    if (!(name in manifest.skills)) {
      problems.push(`${name}/SKILL.md`);
    }
  }
  // 3) 两份产出物的原文：摘要被手改、或生成物过期。
  if ((await readFileIfExists(manifestPath)) !== manifestText) {
    problems.push(MANIFEST_RELATIVE);
  }
  if ((await readFileIfExists(generatedPath)) !== generatedText) {
    problems.push(GENERATED_RELATIVE);
  }

  if (problems.length > 0) {
    console.error(
      'skills:check 失败：以下文件与原稿/摘要不一致（改了说明书没跑 pnpm skills:gen？）：',
    );
    for (const problem of [...new Set(problems)]) {
      console.error(`  - ${problem}`);
    }
    process.exit(1);
  }
  console.log(`skills:check 通过：${entries.length} 份说明书与摘要、生成物一致。`);
  process.exit(0);
}

const manifestChanged = await writeIfChanged(manifestPath, manifestText);
const generatedChanged = await writeIfChanged(generatedPath, generatedText);
console.log(
  `skills:gen 完成：${entries.length} 份说明书` +
    (manifestChanged ? '，version.json 已更新' : '') +
    (generatedChanged ? '，skills.generated.ts 已更新' : '') +
    '。',
);
