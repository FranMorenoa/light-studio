#!/usr/bin/env node
/**
 * 三级板块校验码一键刷新与核验工具（B1-3 / ADR-0099）。
 *
 * 算法与 `packages/templates/src/family.ts` 中的 `computeManifestDigest` /
 * `computeFileSha256` 100% 字节一致（排除顶层 `digest` 字段的规范化 JSON 的 SHA-256）。
 *
 * 用法：
 *   node scripts/refresh-block-digests.mjs --family <swiss-editorial|soft-minimal|all> [--check]
 *
 * 退出码：
 *   0 - 全部一致或刷新成功
 *   1 - `--check` 模式下发现不一致，或缺少声明文件 / 未登记组合
 *   2 - 命令行参数错误
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SUPPORTED_FAMILIES = /** @type {const} */ (['swiss-editorial', 'soft-minimal']);

const SITE_TEMPLATE_CONST_BY_FAMILY = {
  'swiss-editorial': 'swissEditorial',
  'soft-minimal': 'softMinimal',
};

/**
 * 规范化 JSON 序列化（逐字节镜像 `packages/templates/src/family.ts` 的 `serialize`）。
 * @param {unknown} value
 * @returns {string}
 */
function canonicalJson(value) {
  if (value === null) {
    return 'null';
  }
  switch (typeof value) {
    case 'string':
    case 'boolean':
      return JSON.stringify(value);
    case 'number':
      if (!Number.isFinite(value)) {
        throw new TypeError('canonical json does not support non-finite numbers');
      }
      return JSON.stringify(value);
    case 'object':
      break;
    default:
      throw new TypeError(`canonical json does not support ${typeof value}`);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  const source = /** @type {Record<string, unknown>} */ (value);
  const keys = Object.keys(source)
    .filter((key) => source[key] !== undefined)
    .sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(source[key])}`).join(',')}}`;
}

/**
 * 清单摘要：排除顶层 `digest` 字段后的规范化 JSON 的 SHA-256 十六进制。
 * @param {Record<string, unknown>} manifest
 * @returns {string}
 */
export function computeManifestDigest(manifest) {
  const copy = { ...manifest };
  delete copy.digest;
  return createHash('sha256').update(canonicalJson(copy)).digest('hex');
}

/**
 * 单个文件字节的 SHA-256 十六进制。
 * @param {Uint8Array} bytes
 * @returns {string}
 */
export function computeFileSha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * 解析命令行参数。
 * @param {readonly string[]} argv
 * @returns {{ family: 'all' | 'swiss-editorial' | 'soft-minimal'; check: boolean; repoRoot?: string }}
 */
export function parseArgs(argv) {
  /** @type {'all' | 'swiss-editorial' | 'soft-minimal'} */
  let family = 'all';
  let check = false;
  /** @type {string | undefined} */
  let repoRoot;

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === '--check') {
      check = true;
      continue;
    }
    if (token === '--family') {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith('--')) {
        throw new Error(
          'Missing value for --family (expected swiss-editorial | soft-minimal | all)',
        );
      }
      if (value !== 'all' && !SUPPORTED_FAMILIES.includes(/** @type {any} */ (value))) {
        throw new Error(
          `Unsupported --family "${value}" (expected swiss-editorial | soft-minimal | all)`,
        );
      }
      family = /** @type {'all' | 'swiss-editorial' | 'soft-minimal'} */ (value);
      index += 1;
      continue;
    }
    if (token.startsWith('--family=')) {
      const value = token.slice('--family='.length);
      if (value !== 'all' && !SUPPORTED_FAMILIES.includes(/** @type {any} */ (value))) {
        throw new Error(
          `Unsupported --family "${value}" (expected swiss-editorial | soft-minimal | all)`,
        );
      }
      family = /** @type {'all' | 'swiss-editorial' | 'soft-minimal'} */ (value);
      continue;
    }
    if (token === '--repo-root') {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith('--')) {
        throw new Error('Missing value for --repo-root');
      }
      repoRoot = resolve(value);
      index += 1;
      continue;
    }
    throw new Error(`Unknown argument: ${token}`);
  }

  return { family, check, ...(repoRoot === undefined ? {} : { repoRoot }) };
}

/**
 * 使用仓库根的 prettier 格式化 JSON（若可用），保持与 `pnpm format:check` 完全一致。
 * @param {unknown} value
 * @returns {Promise<string>}
 */
async function formatJson(value) {
  const raw = JSON.stringify(value, null, 2) + '\n';
  try {
    const prettier = await import('prettier');
    return await prettier.format(raw, {
      parser: 'json',
      printWidth: 100,
      endOfLine: 'lf',
    });
  } catch {
    return raw;
  }
}

/**
 * 构建 `packages/skill-cli/src/site-templates.ts` 中风格族 digest 常量的精确正则。
 * @param {string} familyId
 * @returns {RegExp}
 */
function siteTemplateDigestRegex(familyId) {
  const constName =
    SITE_TEMPLATE_CONST_BY_FAMILY[
      /** @type {keyof typeof SITE_TEMPLATE_CONST_BY_FAMILY} */ (familyId)
    ];
  return new RegExp(
    `(const\\s+${constName}\\s*:\\s*StyleFamilyReference\\s*=\\s*\\{[\\s\\S]*?id:\\s*'${familyId}',[\\s\\S]*?digest:\\s*')([0-9a-f]{64})('[\\s\\S]*?\\};)`,
  );
}

/**
 * 核验或刷新指定风格族的三级校验码与 `site-templates.ts` 常量。
 * @param {{
 *   repoRoot?: string;
 *   family?: 'all' | 'swiss-editorial' | 'soft-minimal';
 *   check?: boolean;
 * }} [options]
 */
export async function refreshBlockDigests(options = {}) {
  const repoRoot = options.repoRoot ?? resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const familyArg = options.family ?? 'all';
  const check = options.check ?? false;
  const targetFamilies = familyArg === 'all' ? [...SUPPORTED_FAMILIES] : [familyArg];

  /** @type {Array<{ family: string; scope: string; target: string; field: string; expected: string; actual: string }>} */
  const mismatches = [];
  /** @type {string[]} */
  const updatedFiles = [];
  /** @type {Record<string, { blocksChecked: number; compositionsChecked: number; digest: string }>} */
  const summary = {};

  const siteTemplatesPath = join(repoRoot, 'packages', 'skill-cli', 'src', 'site-templates.ts');
  let siteTemplatesText = existsSync(siteTemplatesPath)
    ? readFileSync(siteTemplatesPath, 'utf8')
    : null;
  let siteTemplatesChanged = false;

  for (const familyId of targetFamilies) {
    const familyDir = join(repoRoot, 'apps', 'site-runtime', 'style-families', familyId);
    const familyManifestPath = join(familyDir, 'family.json');
    if (!existsSync(familyManifestPath)) {
      mismatches.push({
        family: familyId,
        scope: 'family',
        target: familyManifestPath,
        field: 'family.json',
        expected: 'exists',
        actual: 'missing',
      });
      continue;
    }

    const familyManifest = JSON.parse(readFileSync(familyManifestPath, 'utf8'));
    let familyChanged = false;

    // 1. 逐块校验/更新 variants[].files.{html,css,script}、provenance.sourceSha256 与 block.json digest
    for (const blockEntry of familyManifest.blocks ?? []) {
      const blockDir = join(familyDir, 'blocks', blockEntry.id, blockEntry.version);
      const blockManifestPath = join(blockDir, 'block.json');
      if (!existsSync(blockManifestPath)) {
        mismatches.push({
          family: familyId,
          scope: 'block',
          target: `blocks/${blockEntry.id}/${blockEntry.version}/block.json`,
          field: 'block.json',
          expected: 'exists',
          actual: 'missing',
        });
        continue;
      }

      const blockManifest = JSON.parse(readFileSync(blockManifestPath, 'utf8'));
      let blockChanged = false;
      /** @type {Map<string, string>} */
      const declaredFileShas = new Map();

      for (const variant of blockManifest.variants ?? []) {
        const filesObj = variant.files ?? {};
        for (const kind of ['html', 'css', 'script']) {
          const declared = filesObj[kind];
          if (!declared) {
            continue;
          }
          const fullFilePath = join(blockDir, declared.path);
          if (!existsSync(fullFilePath)) {
            mismatches.push({
              family: familyId,
              scope: 'block-file',
              target: `blocks/${blockEntry.id}/${blockEntry.version}/${declared.path}`,
              field: `variants.${variant.id}.files.${kind}`,
              expected: 'exists',
              actual: 'missing',
            });
            continue;
          }
          const fileBytes = readFileSync(fullFilePath);
          const actualBytes = fileBytes.byteLength;
          const actualSha = computeFileSha256(fileBytes);
          declaredFileShas.set(declared.path, actualSha);

          if (declared.bytes !== actualBytes) {
            mismatches.push({
              family: familyId,
              scope: 'block-file',
              target: `blocks/${blockEntry.id}/${blockEntry.version}/${declared.path}`,
              field: `variants.${variant.id}.files.${kind}.bytes`,
              expected: String(actualBytes),
              actual: String(declared.bytes),
            });
            declared.bytes = actualBytes;
            blockChanged = true;
          }
          if (declared.sha256 !== actualSha) {
            mismatches.push({
              family: familyId,
              scope: 'block-file',
              target: `blocks/${blockEntry.id}/${blockEntry.version}/${declared.path}`,
              field: `variants.${variant.id}.files.${kind}.sha256`,
              expected: actualSha,
              actual: String(declared.sha256),
            });
            declared.sha256 = actualSha;
            blockChanged = true;
          }
        }
      }

      // 同步 provenance.sourceSha256（若块清单带有 sourceSha256 记录）
      if (blockManifest.provenance && blockManifest.provenance.sourceSha256) {
        const sourceSha = blockManifest.provenance.sourceSha256;
        for (const [relPath, actualSha] of declaredFileShas.entries()) {
          if (sourceSha[relPath] !== actualSha) {
            mismatches.push({
              family: familyId,
              scope: 'provenance',
              target: `blocks/${blockEntry.id}/${blockEntry.version}/block.json`,
              field: `provenance.sourceSha256.${relPath}`,
              expected: actualSha,
              actual: String(sourceSha[relPath] ?? '<missing>'),
            });
            sourceSha[relPath] = actualSha;
            blockChanged = true;
          }
        }
        // 也核验 sourceSha256 中已有但非主变体声明的现存文件条目
        for (const existingKey of Object.keys(sourceSha)) {
          if (declaredFileShas.has(existingKey)) {
            continue;
          }
          const extraPath = join(blockDir, existingKey);
          if (existsSync(extraPath)) {
            const actualSha = computeFileSha256(readFileSync(extraPath));
            if (sourceSha[existingKey] !== actualSha) {
              mismatches.push({
                family: familyId,
                scope: 'provenance',
                target: `blocks/${blockEntry.id}/${blockEntry.version}/block.json`,
                field: `provenance.sourceSha256.${existingKey}`,
                expected: actualSha,
                actual: String(sourceSha[existingKey]),
              });
              sourceSha[existingKey] = actualSha;
              blockChanged = true;
            }
          }
        }
      }

      // 2. 重算 block.json 顶层 digest 并同步到 family.json blocks[]
      const nextBlockDigest = computeManifestDigest(blockManifest);
      if (blockManifest.digest !== nextBlockDigest) {
        mismatches.push({
          family: familyId,
          scope: 'block',
          target: `blocks/${blockEntry.id}/${blockEntry.version}/block.json`,
          field: 'digest',
          expected: nextBlockDigest,
          actual: String(blockManifest.digest),
        });
        blockManifest.digest = nextBlockDigest;
        blockChanged = true;
      }

      if (blockChanged && !check) {
        writeFileSync(blockManifestPath, await formatJson(blockManifest), 'utf8');
        updatedFiles.push(blockManifestPath);
      }

      if (blockEntry.digest !== nextBlockDigest) {
        mismatches.push({
          family: familyId,
          scope: 'family',
          target: `family.json#blocks[${blockEntry.id}@${blockEntry.version}]`,
          field: 'digest',
          expected: nextBlockDigest,
          actual: String(blockEntry.digest),
        });
        blockEntry.digest = nextBlockDigest;
        familyChanged = true;
      }
    }

    // 3. 扫描并校验/更新 compositions/*.json 摘要
    const compositionsDir = join(familyDir, 'compositions');
    const registeredCompIds = new Set((familyManifest.compositions ?? []).map((entry) => entry.id));
    if (existsSync(compositionsDir)) {
      const diskCompFiles = readdirSync(compositionsDir)
        .filter((name) => !name.startsWith('.') && name.endsWith('.json'))
        .sort();
      for (const fileName of diskCompFiles) {
        const compId = fileName.replace(/\.json$/, '');
        if (!registeredCompIds.has(compId)) {
          mismatches.push({
            family: familyId,
            scope: 'composition',
            target: `compositions/${fileName}`,
            field: 'family.compositions',
            expected: 'registered',
            actual: 'unregistered-file',
          });
        }
      }
    }

    for (const compEntry of familyManifest.compositions ?? []) {
      const compPath = join(compositionsDir, `${compEntry.id}.json`);
      if (!existsSync(compPath)) {
        mismatches.push({
          family: familyId,
          scope: 'composition',
          target: `compositions/${compEntry.id}.json`,
          field: 'file',
          expected: 'exists',
          actual: 'missing',
        });
        continue;
      }
      const compJson = JSON.parse(readFileSync(compPath, 'utf8'));
      const nextCompDigest = computeManifestDigest(compJson);
      if ('digest' in compJson && compJson.digest !== nextCompDigest) {
        mismatches.push({
          family: familyId,
          scope: 'composition',
          target: `compositions/${compEntry.id}.json`,
          field: 'digest',
          expected: nextCompDigest,
          actual: String(compJson.digest),
        });
        compJson.digest = nextCompDigest;
        if (!check) {
          writeFileSync(compPath, await formatJson(compJson), 'utf8');
          updatedFiles.push(compPath);
        }
      }
      if (compEntry.digest !== nextCompDigest) {
        mismatches.push({
          family: familyId,
          scope: 'family',
          target: `family.json#compositions[${compEntry.id}]`,
          field: 'digest',
          expected: nextCompDigest,
          actual: String(compEntry.digest),
        });
        compEntry.digest = nextCompDigest;
        familyChanged = true;
      }
    }

    // 同步 family.fonts（如存在声明字体）
    for (const fontEntry of familyManifest.fonts ?? []) {
      const fontPath = join(familyDir, fontEntry.path);
      if (!existsSync(fontPath)) {
        mismatches.push({
          family: familyId,
          scope: 'font',
          target: fontEntry.path,
          field: 'file',
          expected: 'exists',
          actual: 'missing',
        });
        continue;
      }
      const fontBytes = readFileSync(fontPath);
      const actualBytes = fontBytes.byteLength;
      const actualSha = computeFileSha256(fontBytes);
      if (fontEntry.bytes !== actualBytes) {
        mismatches.push({
          family: familyId,
          scope: 'font',
          target: fontEntry.path,
          field: 'bytes',
          expected: String(actualBytes),
          actual: String(fontEntry.bytes),
        });
        fontEntry.bytes = actualBytes;
        familyChanged = true;
      }
      if (fontEntry.sha256 !== actualSha) {
        mismatches.push({
          family: familyId,
          scope: 'font',
          target: fontEntry.path,
          field: 'sha256',
          expected: actualSha,
          actual: String(fontEntry.sha256),
        });
        fontEntry.sha256 = actualSha;
        familyChanged = true;
      }
    }

    // 4. 重算 family.json 顶层 digest
    const nextFamilyDigest = computeManifestDigest(familyManifest);
    if (familyManifest.digest !== nextFamilyDigest) {
      mismatches.push({
        family: familyId,
        scope: 'family',
        target: 'family.json',
        field: 'digest',
        expected: nextFamilyDigest,
        actual: String(familyManifest.digest),
      });
      familyManifest.digest = nextFamilyDigest;
      familyChanged = true;
    }

    if (familyChanged && !check) {
      writeFileSync(familyManifestPath, await formatJson(familyManifest), 'utf8');
      updatedFiles.push(familyManifestPath);
    }

    // 5. 同步 packages/skill-cli/src/site-templates.ts 中的风格族 digest 常量
    if (siteTemplatesText === null) {
      mismatches.push({
        family: familyId,
        scope: 'site-templates',
        target: 'packages/skill-cli/src/site-templates.ts',
        field: 'file',
        expected: 'exists',
        actual: 'missing',
      });
    } else {
      const pattern = siteTemplateDigestRegex(familyId);
      const match = siteTemplatesText.match(pattern);
      if (match === null) {
        mismatches.push({
          family: familyId,
          scope: 'site-templates',
          target: 'packages/skill-cli/src/site-templates.ts',
          field:
            SITE_TEMPLATE_CONST_BY_FAMILY[
              /** @type {keyof typeof SITE_TEMPLATE_CONST_BY_FAMILY} */ (familyId)
            ],
          expected: nextFamilyDigest,
          actual: '<constant-not-found>',
        });
      } else if (match[2] !== nextFamilyDigest) {
        mismatches.push({
          family: familyId,
          scope: 'site-templates',
          target: 'packages/skill-cli/src/site-templates.ts',
          field: `${SITE_TEMPLATE_CONST_BY_FAMILY[/** @type {keyof typeof SITE_TEMPLATE_CONST_BY_FAMILY} */ (familyId)]}.digest`,
          expected: nextFamilyDigest,
          actual: match[2],
        });
        siteTemplatesText = siteTemplatesText.replace(pattern, `$1${nextFamilyDigest}$3`);
        siteTemplatesChanged = true;
      }
    }

    summary[familyId] = {
      blocksChecked: (familyManifest.blocks ?? []).length,
      compositionsChecked: (familyManifest.compositions ?? []).length,
      digest: nextFamilyDigest,
    };
  }

  if (siteTemplatesChanged && !check && siteTemplatesText !== null) {
    writeFileSync(siteTemplatesPath, siteTemplatesText, 'utf8');
    updatedFiles.push(siteTemplatesPath);
  }

  return {
    ok: check
      ? mismatches.length === 0
      : !mismatches.some(
          (item) =>
            item.actual === 'missing' ||
            item.actual === 'unregistered-file' ||
            item.actual === '<constant-not-found>',
        ),
    check,
    mismatches,
    updatedFiles,
    summary,
  };
}

const isDirectInvocation =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectInvocation) {
  let parsed;
  try {
    parsed = parseArgs(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(
      `refresh-block-digests: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exit(2);
  }

  const result = await refreshBlockDigests(parsed);
  for (const [familyId, info] of Object.entries(result.summary)) {
    process.stdout.write(
      `[refresh-block-digests] ${familyId}: ${String(info.blocksChecked)} blocks, ${String(info.compositionsChecked)} compositions, digest=${info.digest}\n`,
    );
  }

  if (result.check) {
    if (result.mismatches.length > 0) {
      process.stderr.write(
        `[refresh-block-digests] CHECK FAILED: ${String(result.mismatches.length)} mismatch(es):\n`,
      );
      for (const item of result.mismatches.slice(0, 40)) {
        process.stderr.write(
          `  - [${item.family}] ${item.target} (${item.field}): actual=${item.actual} expected=${item.expected}\n`,
        );
      }
      if (result.mismatches.length > 40) {
        process.stderr.write(`  ... and ${String(result.mismatches.length - 40)} more\n`);
      }
      process.exit(1);
    }
    process.stdout.write('[refresh-block-digests] CHECK PASSED (0 mismatches).\n');
    process.exit(0);
  }

  if (!result.ok) {
    process.stderr.write(`[refresh-block-digests] REFRESH FAILED due to structural errors:\n`);
    for (const item of result.mismatches.filter(
      (entry) =>
        entry.actual === 'missing' ||
        entry.actual === 'unregistered-file' ||
        entry.actual === '<constant-not-found>',
    )) {
      process.stderr.write(
        `  - [${item.family}] ${item.target} (${item.field}): actual=${item.actual} expected=${item.expected}\n`,
      );
    }
    process.exit(1);
  }

  process.stdout.write(
    `[refresh-block-digests] DONE: updated ${String(result.updatedFiles.length)} file(s).\n`,
  );
  process.exit(0);
}
