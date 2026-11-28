# W16 F1-01 主对话独立验收（2026-11-19）

**结论：限定范围通过。** 旧依赖清单已交。源码新建首次落盘使用现行格式，只有隔离风格时在落盘前拒绝。进入 F1-02 内容写入接替。正式风格准入仍归 F2，F1 联合验收及 S7/W16、发布状态未变。

- 原工作树 `E:/project/code/Photography/w16-first-release-roadmap`，分支 `codex/w16-first-release-roadmap`，HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`。验收均使用独立副本或只读命令；原工作树及旧材料保留。
- 主对话使用源码命令实跑。默认环境对不存在的目录和已存在的空目录都退出 4，目录不创建、不添文件。仓外受控风格族 `rework-controlled@1.0.0` 的 ID、版本、完整摘要与新站相符；项目首次落盘即 v2，含 16 份 Skill、版本清单和一次独立 Git 记录。检查命令 14 条规则通过，重跑后 84 个文件逐项 SHA-256 不变。
- 定向独立复跑 4 文件 51 项通过。全仓门禁现有失败为本地摄影示例缺少 `dist/zh-CN/index.html`，生产准入、示例构建和桌面行为留在各自阶段。无 Git 元数据的隔离副本另出现两项桌面清单测试失败；在有 Git 元数据的下一批工作树复跑，两项均通过，仅摄影示例失败。检查日志保存在仓外基线目录。
- 四保护树复算 693 文件、6,678,906 字节、`e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9`。P7 校验 1224/1224、P8 封存 207/207；依赖锁及生产风格清单指纹与基线相同。返修开工前、返修后和回滚副本各 5 个文件的指纹核对一致；两个封存样本聚合指纹与报告相符。原树未做实际回滚。
- 第二批工作树沿用相同 HEAD，并逐字节继承原树 3,217 项（143 修改、3,074 未跟踪、暂存/删除为零），P8 封存里的 29 份被 Git 忽略的日志也完整带入，保证报告链接可用；首次生成索引时这些日志尚未复制，文档门禁报 17 处链接缺失，补齐原件后复核。临时样本、依赖目录和其他忽略产物未从原树复制。继承清单在 `E:/project/code/Photography/_handoffs/w16-first-release-f1-02-content-write/inherited-files.json`，交接文档改动另列。无提交、合并、推送或生产登记变更。

[返修候选证据](../dev/w16-first-release-f1-01-style-admission-rework-evidence.md) · [旧依赖清单](../dev/w16-first-release-f1-01-old-dependency-inventory.md) · [下一批执行令](../dev/w16-first-release-f1-02-content-write-execution-prompt.md)
