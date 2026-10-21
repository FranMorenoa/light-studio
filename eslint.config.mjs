// ESLint 10 flat config（toolchain §10）。
// 约定：type-aware 规则只作用于 .ts/.tsx；.mjs 脚本走非 type-aware 的 js 规则；
// react-hooks / react-refresh 只对 apps/studio 生效（D-012：Studio 是唯一 React 宿主）。
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';

const TS_FILES = ['**/*.ts', '**/*.tsx'];

/** type-aware 只对 TS 开：每个文件必须能被某个 tsconfig.json 接住。 */
const tsconfigFiles = tseslint.configs.recommendedTypeChecked.map((config) => ({
  ...config,
  files: TS_FILES,
}));

export default [
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      // 桌面壳打包产物（ADR-0029）：win-unpacked 里是压缩后的内核与界面 bundle。
      '**/release/**',
      'tests/.tmp/**',
      // 工作流运行时自产文件（.gitignore 已忽略，永不入库）；类型感知规则也会因它
      // 不在任何 tsconfig project 里而报 parsing error。
      '**/.zcode/**',
      '.changeset/**',
      // 说明书生成物（ADR-0036）：scripts/gen-skills.mjs 的产出，内容一致性由
      // pnpm skills:check 把关，lint 不掺手。
      'packages/skill-cli/src/skills.generated.ts',
    ],
  },
  js.configs.recommended,
  {
    files: ['**/*.mjs', '**/*.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
    },
    rules: {
      // Node 全局由运行时提供；TS 侧由 @types/node 提供，ESLint 不需要再定义一份。
      'no-undef': 'off',
    },
  },
  ...tsconfigFiles,
  {
    files: TS_FILES,
    languageOptions: {
      parserOptions: {
        // 开发期跨包引用走 @psb/source 条件（D-060）；lint 只认这一份配置，不再用
        // projectService 自动发现，避免和 pnpm typecheck 解析出两套程序。
        project: ['./tsconfig.lint.json'],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
      ],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: ['apps/studio/**/*.{ts,tsx}'],
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': 'warn',
    },
  },
  {
    files: ['scripts/**/*.mjs', 'tests/**/*.ts'],
    rules: {
      'no-console': 'off',
    },
  },
  prettier,
];
