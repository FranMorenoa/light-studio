// 格式化规则单点（toolchain §5：.editorconfig 只管编码/换行/缩进）。
/** @type {import('prettier').Config} */
export default {
  printWidth: 100,
  singleQuote: true,
  semi: true,
  trailingComma: 'all',
  arrowParens: 'always',
  endOfLine: 'lf',
};
