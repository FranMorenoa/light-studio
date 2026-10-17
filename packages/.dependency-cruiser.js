// 包边界门禁（D-028 选型；规则编号见 docs/ARCHITECTURE.md §7.1 与
// docs/architecture/packages.md §3 的 F1–F9）。违规信息里必须带编号，方便回查。
//
// 用法：pnpm deps:check（= depcruise --config packages/.dependency-cruiser.js packages apps，从仓根跑，
// 所以规则里的路径是相对于仓根的 `packages/…` / `apps/…`）。
//
// F5（下层不得 import 上层）与 F8（import type + as unknown as 造假边界）的完整矩阵随阶段 1
// 各包真正落地后逐条补齐；本文件先写死 F1/F2/F3/F4/F6/F7/F9 与「内部包必须声明依赖」。
/** @type {import('dependency-cruiser').IConfiguration} */
export default {
  forbidden: [
    {
      name: 'F1-packages-must-not-import-apps',
      comment:
        'F1：packages/* 不得 import apps/*。包一旦依赖宿主就不可独立测试，「删掉界面层仍能跑全链路」当场失效。',
      severity: 'error',
      from: { path: '^packages/' },
      to: { path: '^apps/' },
    },
    {
      name: 'F1-bare-app-specifier',
      comment:
        'F1：packages/* 不得用 workspace 包名直接引用 apps/*（即使它没声明在 dependencies 里）。',
      severity: 'error',
      from: { path: '^packages/' },
      to: { path: '^@psb/(studio|site-runtime-app)(/|$)' },
    },
    {
      name: 'F2-apps-must-not-import-each-other',
      comment:
        'F2：apps/site-runtime 与 apps/studio 互不 import。访客站不该装工作台依赖，两个 app 的发布节奏也不该绑死。',
      severity: 'error',
      from: { path: '^apps/(site-runtime|studio)/' },
      to: { path: '^apps/(site-runtime|studio)/' },
    },
    {
      name: 'F2-bare-app-specifier',
      comment: 'F2：两个 host 不得用包名互相引用（@psb/studio ↔ @psb/site-runtime-app）。',
      severity: 'error',
      from: { path: '^apps/(site-runtime|studio)/' },
      to: { path: '^@psb/(studio|site-runtime-app)(/|$)' },
    },
    {
      name: 'F3-ui-must-not-import-business',
      comment:
        'F3：ui-tokens / ui-kit 不得 import 业务包（含 core-schema，见 P-Q07：ui-kit 只吃自有 DiagnosisView）。',
      severity: 'error',
      from: { path: '^packages/ui-(tokens|kit)/' },
      to: {
        path: '^(packages/(core-schema|project-io|media|git-service|validation|compose|site-runtime|templates|checks|skill-cli)/|@psb/(core-schema|project-io|media|git-service|validation|compose|site-runtime|templates|checks|skill-cli)(/|$))',
      },
    },
    {
      name: 'F4-core-schema-must-not-import-internal-packages',
      comment:
        'F4：core-schema 不得 import 任何内部包。它一旦依赖别的包，Studio 前端就再也 import 不动这些类型。',
      severity: 'error',
      from: { path: '^packages/core-schema/' },
      to: { path: '^(packages/(?!core-schema/)|@psb/)' },
    },
    {
      name: 'F4-core-schema-must-have-no-node-builtins',
      comment: 'F4：core-schema 不许碰 Node 内置模块（没有 I/O），运行时依赖只允许 zod。',
      severity: 'error',
      from: { path: '^packages/core-schema/' },
      to: { dependencyTypes: ['core'] },
    },
    {
      name: 'F6-checks-must-not-import-validation',
      comment:
        'F6：checks 不得 import validation。判定器认识引擎后，规则就无法在 Studio、运行时、测试三处各自单独跑。',
      severity: 'error',
      from: { path: '^packages/checks/' },
      to: { path: '^(packages/validation/|@psb/validation(/|$))' },
    },
    {
      name: 'F7-compose-must-not-import-upward',
      comment: 'F7：compose 不得 import site-runtime / validation（它是更下层的数据件）。',
      severity: 'error',
      from: { path: '^packages/compose/' },
      to: { path: '^(packages/(site-runtime|validation)/|@psb/(site-runtime|validation)(/|$))' },
    },
    {
      name: 'F7-project-io-must-not-import-compose',
      comment: 'F7：project-io 不得 import compose（读写层不该认识产物编排）。',
      severity: 'error',
      from: { path: '^packages/project-io/' },
      to: { path: '^(packages/compose/|@psb/compose(/|$))' },
    },
    {
      name: 'F7-media-must-not-import-compose',
      comment: 'F7：media 不得 import compose。',
      severity: 'error',
      from: { path: '^packages/media/' },
      to: { path: '^(packages/compose/|@psb/compose(/|$))' },
    },
    {
      name: 'F9-project-io-must-not-import-media',
      comment: 'F9：project-io 不得 import media（缩图属于 media，读写层只搬字节）。',
      severity: 'error',
      from: { path: '^packages/project-io/' },
      to: { path: '^(packages/media/|@psb/media(/|$))' },
    },
    {
      name: 'internal-imports-must-be-declared',
      comment:
        '内部包之间必须先写进 dependencies（workspace:*）再 import；解析不到就是没声明，别靠根目录的偶然可解析。',
      severity: 'error',
      from: { path: '^(packages|apps)/' },
      to: { couldNotResolve: true },
    },
    {
      name: 'no-relative-path-out-of-workspace',
      comment:
        '不许用 ../../../ 跨出本包 src 去碰别的 workspace（跨包一律走包名 + exports 白名单）；同包内相对导入放行。',
      severity: 'error',
      // $1 = packages|apps，$2 = 包名；同 workspace 内部的相对 import 是合法的，
      // 只有跨到别的 workspace 才算越界（否则一个包连第二个源文件都放不了）。
      from: { path: '^(packages|apps)/([^/]+)/' },
      to: {
        path: '^(packages|apps)/',
        pathNot: '^$1/$2/',
        dependencyTypes: ['local'],
      },
    },
  ],
  options: {
    // 契约要求：import type 也要算依赖（F8 的一半靠这个兜住）。
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    doNotFollow: { path: 'node_modules' },
    exclude: { path: 'node_modules|/dist/|package\\.json$' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'types', 'node'],
    },
    reporterOptions: {
      dot: { collapsePattern: 'node_modules/(?:@[^/]+/[^/]+|[^/]+)' },
    },
  },
};
