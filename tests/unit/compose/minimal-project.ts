/**
 * 读取 `tests/fixtures/minimal/` 的最小样本，供 compose / site-runtime 的集成用例使用。
 *
 * 仓库里没有 content/*.md 的正式解析器（那是 P4 skill-cli 的读盘层），所以这里只实现
 * 「够测试用」的最小读取：`---` 包住的 JSON frontmatter + 忽略正文。格式约定与
 * docs/specs/project-layout.md 一致（实体一个文件，文件名是实体 id）。
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

import type {
  Asset,
  Collection,
  Page,
  Project,
  SourceFingerprintScope,
  Work,
} from '../../../packages/core-schema/src/index.js';
import {
  AssetSchema,
  CollectionSchema,
  PageSchema,
  ProjectSchema,
  WorkSchema,
} from '../../../packages/core-schema/src/index.js';
import { sha256Hex } from '../../../packages/media/src/index.js';
import { canonicalJson } from '../../../packages/project-io/src/index.js';

export const MINIMAL_FIXTURE_DIR = join(process.cwd(), 'tests', 'fixtures', 'minimal');

export interface MinimalFixture {
  dir: string;
  project: Project;
  pages: Page[];
  works: Work[];
  assets: Asset[];
  collections: Collection[];
}

export interface FixtureSourceFile {
  /** 相对项目根、POSIX 斜杠 */
  path: string;
  absolutePath: string;
  scope: SourceFingerprintScope;
  /** 哈希前要不要先做 canonicalJson（JSON 文件），还是只归一换行（文本） */
  kind: 'json' | 'text' | 'binary';
}

export interface SourceFileDigestEntry {
  path: string;
  sha256: string;
}

function toPosix(value: string): string {
  return sep === '/' ? value : value.split(sep).join('/');
}

function readJsonFile(absolutePath: string): unknown {
  return JSON.parse(readFileSync(absolutePath, 'utf8')) as unknown;
}

export function readFrontMatter(absolutePath: string): unknown {
  const text = readFileSync(absolutePath, 'utf8');
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (match === null || match[1] === undefined) {
    throw new Error(`${absolutePath}: 缺少 --- 包住的 JSON frontmatter`);
  }
  return JSON.parse(match[1]) as unknown;
}

function listMarkdown(dir: string): string[] {
  return readdirSync(dir)
    .filter((name) => name.endsWith('.md'))
    .sort()
    .map((name) => join(dir, name));
}

export function loadMinimalFixture(dir: string = MINIMAL_FIXTURE_DIR): MinimalFixture {
  const contentDir = join(dir, 'content');
  return {
    dir,
    project: ProjectSchema.parse(readJsonFile(join(dir, 'project.json'))),
    pages: listMarkdown(join(contentDir, 'pages')).map((file) =>
      PageSchema.parse(readFrontMatter(file)),
    ),
    works: listMarkdown(join(contentDir, 'works')).map((file) =>
      WorkSchema.parse(readFrontMatter(file)),
    ),
    assets: AssetSchema.array().parse(readJsonFile(join(contentDir, 'assets.json'))),
    collections: CollectionSchema.array().parse(readJsonFile(join(contentDir, 'collections.json'))),
  };
}

/** 夹具里所有参与 content / project / assets 三个 scope 的文件。 */
export function minimalSourceFiles(dir: string = MINIMAL_FIXTURE_DIR): FixtureSourceFile[] {
  const contentDir = join(dir, 'content');
  const files: FixtureSourceFile[] = [
    {
      path: 'project.json',
      absolutePath: join(dir, 'project.json'),
      scope: 'project',
      kind: 'json',
    },
    {
      path: 'content/assets.json',
      absolutePath: join(contentDir, 'assets.json'),
      scope: 'content',
      kind: 'json',
    },
    {
      path: 'content/collections.json',
      absolutePath: join(contentDir, 'collections.json'),
      scope: 'content',
      kind: 'json',
    },
  ];
  for (const file of listMarkdown(join(contentDir, 'pages'))) {
    files.push({
      path: toPosix(relative(dir, file)),
      absolutePath: file,
      scope: 'content',
      kind: 'text',
    });
  }
  for (const file of listMarkdown(join(contentDir, 'works'))) {
    files.push({
      path: toPosix(relative(dir, file)),
      absolutePath: file,
      scope: 'content',
      kind: 'text',
    });
  }
  const originalsDir = join(dir, 'assets', 'originals');
  for (const name of readdirSync(originalsDir).sort()) {
    files.push({
      path: `assets/originals/${name}`,
      absolutePath: join(originalsDir, name),
      scope: 'assets',
      kind: 'binary',
    });
  }
  return files;
}

/** 按 build-output.md §4 的规范化口径算一个文件的 sha256。 */
export function digestFile(absolutePath: string, kind: 'json' | 'text' | 'binary'): string {
  if (kind === 'json') {
    const value = readJsonFile(absolutePath);
    return sha256Hex(new TextEncoder().encode(canonicalJson(value)));
  }
  const bytes = readFileSync(absolutePath);
  if (kind === 'binary') {
    return sha256Hex(new Uint8Array(bytes));
  }
  return sha256Hex(new TextEncoder().encode(bytes.toString('utf8').replace(/\r\n/g, '\n')));
}

/** 把一个模板目录（template.json + styles/*）摊平成 templates scope 的指纹输入。 */
export function templateSourceFiles(templateDir: string): SourceFileDigestEntry[] {
  const entries: SourceFileDigestEntry[] = [
    {
      path: 'template.json',
      sha256: digestFile(join(templateDir, 'template.json'), 'json'),
    },
  ];
  const stylesDir = join(templateDir, 'styles');
  if (statSync(stylesDir).isDirectory()) {
    for (const name of readdirSync(stylesDir).sort()) {
      entries.push({
        path: `styles/${name}`,
        sha256: digestFile(join(stylesDir, name), 'text'),
      });
    }
  }
  return entries;
}
