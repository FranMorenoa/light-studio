/**
 * W16 S7 P5 来源清单脚本（ADR-0080 / D-231）。
 *
 * 扫描用户指定的生成图源目录（`--source-root`，机器绝对路径只用于本次执行定位，绝不写进
 * 输出产物），对全部 PNG 与同名 sidecar JSON 建全量清单：相对名、原 PNG SHA/字节、
 * sidecar SHA、实际宽高（用 sharp 独立解码复核）、sidecar 声明的模型/提示词/seed 等字段
 * （缺什么记 unknown）。sidecar 里若出现凭据样式的键（token/key/secret/password/api），
 * 值一律替换为 "[redacted]"。
 *
 * 用法：
 *   node scripts/build-local-photo-manifest.mjs --source-root <目录> --out-root <目录>
 *
 * 退出码：0 成功；2 参数缺失；3 源目录不可读；4 配对不完整（有 png 无 json 或反之）；
 * 5 sidecar 不是合法 JSON；6 宽高复核不一致。
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';

function argValue(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const sourceRoot = argValue('--source-root');
const outRoot = argValue('--out-root');
if (sourceRoot === undefined || outRoot === undefined) {
  process.stderr.write('缺少 --source-root 或 --out-root（两者都必须显式给出）\n');
  process.exit(2);
}

/** 常见图片格式的实际宽高（sharp 由 packages/media 的既有依赖解析，不新增依赖）。 */
function createSharp() {
  const requireFromMedia = createRequire(
    new URL('../packages/media/package.json', import.meta.url),
  );
  return requireFromMedia('sharp');
}

const CREDENTIAL_PATTERN = /(token|key|secret|password|credential|api)/i;
const KNOWN_SIDECAR_FIELDS = [
  'app',
  'aspect',
  'created',
  'dit',
  'encoder',
  'height',
  'mode',
  'model',
  'preset',
  'prompt',
  'references',
  'sampleSeconds',
  'seconds',
  'seed',
  'speed',
  'steps',
  'transparent',
  'width',
];

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

let entries;
try {
  entries = readdirSync(sourceRoot);
} catch (error) {
  process.stderr.write(`源目录不可读：${error?.message ?? String(error)}\n`);
  process.exit(3);
}

const pngNames = entries.filter((name) => name.toLowerCase().endsWith('.png')).sort();
const jsonNames = entries.filter((name) => name.toLowerCase().endsWith('.json')).sort();
const jsonFor = (pngName) => `${pngName.slice(0, -4)}.json`;
const missingJson = pngNames.filter((name) => !entries.includes(jsonFor(name)));
const orphanJson = jsonNames.filter((name) => !entries.includes(`${name.slice(0, -5)}.png`));
if (missingJson.length > 0 || orphanJson.length > 0) {
  process.stderr.write(
    `配对不完整：缺 sidecar 的 png ${JSON.stringify(missingJson)}；无 png 的 sidecar ${JSON.stringify(orphanJson)}\n`,
  );
  process.exit(4);
}

const sharp = createSharp();
const inventory = [];
let dimensionMismatch = [];

for (const pngName of pngNames) {
  const pngBytes = readFileSync(join(sourceRoot, pngName));
  const sidecarName = jsonFor(pngName);
  const sidecarBytes = readFileSync(join(sourceRoot, sidecarName));
  let sidecar;
  try {
    sidecar = JSON.parse(sidecarBytes.toString('utf8'));
  } catch (error) {
    process.stderr.write(`sidecar 不是合法 JSON：${sidecarName}（${error?.message ?? error}）\n`);
    process.exit(5);
  }
  const metadata = await sharp(pngBytes).metadata();
  const declaredWidth = sidecar.width;
  const declaredHeight = sidecar.height;
  if (
    Number.isInteger(declaredWidth) &&
    Number.isInteger(declaredHeight) &&
    (declaredWidth !== metadata.width || declaredHeight !== metadata.height)
  ) {
    dimensionMismatch.push(pngName);
  }
  const extra = {};
  for (const key of Object.keys(sidecar)) {
    if (!KNOWN_SIDECAR_FIELDS.includes(key))
      extra[key] = CREDENTIAL_PATTERN.test(key) ? '[redacted]' : sidecar[key];
  }
  inventory.push({
    name: pngName,
    sidecar: sidecarName,
    pngSha256: sha256(pngBytes),
    pngBytes: pngBytes.byteLength,
    sidecarSha256: sha256(sidecarBytes),
    width: metadata.width ?? 'unknown',
    height: metadata.height ?? 'unknown',
    format: metadata.format ?? 'unknown',
    declaredWidth: Number.isInteger(declaredWidth) ? declaredWidth : 'unknown',
    declaredHeight: Number.isInteger(declaredHeight) ? declaredHeight : 'unknown',
    aspect: typeof sidecar.aspect === 'string' ? sidecar.aspect : 'unknown',
    model: typeof sidecar.model === 'string' ? sidecar.model : 'unknown',
    prompt: typeof sidecar.prompt === 'string' ? sidecar.prompt : 'unknown',
    seed: sidecar.seed === undefined ? 'unknown' : sidecar.seed,
    steps: sidecar.steps === undefined ? 'unknown' : sidecar.steps,
    preset: typeof sidecar.preset === 'string' ? sidecar.preset : 'unknown',
    mode: typeof sidecar.mode === 'string' ? sidecar.mode : 'unknown',
    created: typeof sidecar.created === 'string' ? sidecar.created : 'unknown',
    app: typeof sidecar.app === 'string' ? sidecar.app : 'unknown',
    extraFields: extra,
  });
}

if (dimensionMismatch.length > 0) {
  process.stderr.write(`宽高复核不一致：${JSON.stringify(dimensionMismatch)}\n`);
  process.exit(6);
}

const manifestDir = join(outRoot, 'manifest');
mkdirSync(manifestDir, { recursive: true });
const output = {
  schemaVersion: 1,
  generatedWith: 'scripts/build-local-photo-manifest.mjs',
  sourceRootLabel: 'user-provided-source-root（路径不嵌入本清单，仅执行时经 --source-root 提供）',
  pngCount: pngNames.length,
  sidecarCount: jsonNames.length,
  fields: {
    note: 'model/prompt/seed 等取自 sidecar 声明，未独立核实；宽高由 sharp 独立解码复核',
    credentialPolicy: 'sidecar 键名命中凭据样式时值替换为 [redacted]',
  },
  entries: inventory,
};
writeFileSync(
  join(manifestDir, 'source-inventory.json'),
  `${JSON.stringify(output, null, 2)}\n`,
  'utf8',
);
process.stdout.write(
  `清单完成：${String(pngNames.length)} png / ${String(jsonNames.length)} sidecar → ${join(manifestDir, 'source-inventory.json')}\n`,
);
