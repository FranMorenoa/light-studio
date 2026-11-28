#!/usr/bin/env node
/**
 * W16 S7 P8 派生层清单静态断言（node 直跑，node:assert，exit 0/1；计划 §6）。
 *
 * 命名不带 `.test.`，避免被 vitest 捞入（vitest.config.ts 只收 tests 下的 .test.ts/.test.tsx）。
 * 检查项：
 *  1. manifest 绑定一致：每个 sourceSha256 / derivedSha256 与盘上文件复算一致；
 *  2. derived/ 与 previews/repaired/ 无清单外文件；
 *  3. repaired 预览零 `{{` 残留；
 *  4. 块源文件在保护面内未被改写（与 manifest 记录的保护面哈希一致，即上轮 --apply 时点未漂移）；
 *  5. 16 个拒收块零进入（repaired 文件名与页面实例属性双向核对）。
 *
 * 运行：`node tests/w16-s7-p8-derived-manifest.mjs`
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const P8 = 'apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair';
const DERIVED = join(REPO, P8, 'derived');
const REPAIRED = join(REPO, P8, 'previews', 'repaired');
const MANIFEST = JSON.parse(readFileSync(join(DERIVED, 'manifest.json'), 'utf8'));

const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

const listFiles = (dir) => {
  const out = [];
  const walk = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = join(current, entry.name).replaceAll('\\', '/');
      if (entry.isDirectory()) walk(full);
      else out.push(full);
    }
  };
  walk(dir);
  return out.sort();
};

let checks = 0;

// 1+4：manifest 绑定一致 + 保护面源未漂移
for (const entry of MANIFEST.entries) {
  for (const file of entry.files) {
    checks += 1;
    assert.equal(
      sha256(join(REPO, file.sourceRelPath)),
      file.sourceSha256,
      `${entry.id}/${file.role} 源哈希与 manifest 不一致（保护面被改写？）`,
    );
    checks += 1;
    assert.equal(
      sha256(join(REPO, file.derivedRelPath)),
      file.derivedSha256,
      `${entry.id}/${file.role} 派生哈希与 manifest 不一致`,
    );
  }
}

// 6：backflow 阶段不变量（2026-11-19 站长授权回流后）
//   源哈希 == 派生哈希（原位==副本）；preBackflow 留档存在且逐项与当前源哈希不同（缺陷前态）。
if (MANIFEST.phase === 'backflow') {
  checks += 1;
  assert.equal(
    typeof MANIFEST.preBackflow?.hashes,
    'object',
    'backflow 阶段 manifest 应带 preBackflow.hashes 缺陷前留档',
  );
  for (const entry of MANIFEST.entries) {
    for (const file of entry.files) {
      checks += 1;
      assert.equal(
        file.sourceSha256,
        file.derivedSha256,
        `${entry.id}/${file.role} backflow 阶段源哈希应等于派生哈希`,
      );
      const key = `${entry.id}/${file.role}`;
      const pre = MANIFEST.preBackflow.hashes[key];
      if (pre !== undefined) {
        checks += 1;
        assert.notEqual(
          pre,
          file.sourceSha256,
          `${key} preBackflow 哈希应不同于回流后哈希（否则不应留档）`,
        );
      }
    }
  }
}

// 7：r5 验收划定现象类五块——派生副本与源一致（无任何改动，不计入已修复视觉缺陷）
const PHENOMENON_5 = ['wf-old-03', 'wf-old-06', 'wf-old-08', 'wf-old-09', 'wf-old-10-mosaic'];
for (const entry of MANIFEST.entries) {
  if (!PHENOMENON_5.includes(entry.id)) continue;
  for (const file of entry.files) {
    checks += 1;
    assert.equal(
      file.derivedSha256,
      file.sourceSha256,
      `${entry.id}/${file.role} 现象类块副本应与源一致（r5 回退）`,
    );
  }
}

// 2：derived/ 无清单外文件（27 块 × 2 文件 + manifest.json）
const derivedRel = listFiles(DERIVED).map((full) =>
  full.slice(DERIVED.length + 1).replaceAll('\\', '/'),
);
const derivedExpected = [
  ...MANIFEST.entries.flatMap((entry) => entry.files.map((file) => `${entry.id}/${file.role}`)),
  'manifest.json',
].sort();
checks += 1;
assert.deepEqual(derivedRel, derivedExpected, 'derived/ 目录与清单不符');

// 2+3：repaired 预览与 --render 产物清单一致（36 份 = 27 样例 + 7 压力 + wf-old-02 两容量版）且零 {{ 残留
const repairedRel = listFiles(REPAIRED).map((full) =>
  full.slice(REPAIRED.length + 1).replaceAll('\\', '/'),
);
const CLASS1 = [
  'hl-new-50',
  'hl-new-51',
  'hl-new-56',
  'fp-new-08',
  'fp-new-29',
  'fp-new-32',
  'fp-new-34',
];
const expectedRepaired = MANIFEST.entries
  .map((entry) => entry.id)
  .flatMap((id) => {
    const base = [`${id}.html`];
    if (CLASS1.includes(id)) base.push(`${id}-stress.html`);
    if (id === 'wf-old-02') base.push('wf-old-02-5items.html', 'wf-old-02-22items.html');
    return base;
  })
  .sort();
checks += 1;
assert.deepEqual(repairedRel, expectedRepaired, 'previews/repaired/ 目录与清单不符');
assert.equal(repairedRel.length, 36, 'repaired 预览应为 36 份');
for (const name of repairedRel) {
  checks += 1;
  const text = readFileSync(join(REPAIRED, name), 'utf8');
  assert.equal(text.includes('{{'), false, `${name} 残留 {{ 占位符`);
  assert.equal(text.includes('sample-notice'), true, `${name} 缺少示例图声明条`);
  assert.equal(text.includes('Content-Security-Policy'), true, `${name} 缺少禁脚本 CSP`);
}

// 5：16 拒收块零进入（文件名 + 页面实例属性双向）
const REJECTED_16 = [
  'fp-new-01',
  'fp-new-02',
  'fp-new-14',
  'fp-new-15',
  'fp-new-16',
  'fp-new-21',
  'fp-new-42',
  'fp-new-43',
  'fp-new-46',
  'fp-old-18',
  'fp-old-19',
  'fp-old-22',
  'fp-old-23',
  'fp-old-27',
  'fp-old-29',
  'hl-new-60',
];
for (const name of repairedRel) {
  checks += 1;
  const text = readFileSync(join(REPAIRED, name), 'utf8');
  for (const rejected of REJECTED_16) {
    assert.equal(
      text.includes(`w16s3-${rejected}`),
      false,
      `${name} 出现拒收块实例属性 ${rejected}`,
    );
    assert.equal(name.includes(rejected), false, `${name} 文件名出现拒收块 ${rejected}`);
  }
}

console.log(
  `w16-s7-p8-derived-manifest: 通过（${String(checks)} 项断言；27 块绑定一致、derived/repaired 无清单外文件、36 份预览零占位符、拒收块 16 个零进入）`,
);
