# block-adapted（W16 S3 隔离适配区）

本目录是 **review-only 的批量适配产物区，不是生产资源**。

- 所有条目继续处于 `provenance.status=quarantined`，`license.status=unknown`；
- 适配成功只代表 `adaptBlock` 在内存中完成了作用域隔离，不代表字体许可闭环、人工视觉验收或生产准入；
- 目录不在生产 registry 扫描根 `apps/site-runtime/style-families/black-gold` 之内，不得写入或复制为生产块；
- 原始档案仍在 `apps/site-runtime/design-exports/<block-id>/`，只读，不因本目录而改变；
- 原始 `script.mjs` 从未执行、从未加载，仅登记摘要并保持 `scriptLoaded=false`；
- 子目录内容由 `tests/unit/templates/batch-adapt-101.test.ts` 生成与复核：
  - 适配成功：`index.html`、`style.css`、`adaptation.json`；
  - 适配拒收：仅 `rejection.json`（不保留空白 HTML/CSS，避免掩盖失败）。

重新生成与复核入口（禁止用其它脚本替代）：

```bash
W16_S3_PARTITION=a1 W16_S3_WRITE=1 pnpm exec vitest run tests/unit/templates/batch-adapt-101.test.ts
pnpm exec vitest run tests/unit/templates/batch-adapt-101.test.ts
```
