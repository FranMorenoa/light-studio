/**
 * Vite 在编译期把 `import.meta.env.VITE_*` 静态替换（SFC 之外的 TS 也要能过
 * 类型检查）。根 tsconfig 没有 include vite/client 类型（脚手架钉住），
 * 本树自带界面实际用到的最小声明；新增键先在这里登记。
 */
interface ImportMetaEnv {
  /** `VITE_MOCK=1`：数据层换内存 mock，服务（B 树）没起也能跑 dev。 */
  readonly VITE_MOCK?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
