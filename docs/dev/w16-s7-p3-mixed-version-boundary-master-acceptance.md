# W16 S7 P3 G09 混合版本边界 · 主对话独立验收

日期：2026-11-15。范围：G09 当前实现事实测试片及 R1 source 防线最小返修；不裁 Q08，不关闭 G09 整体、G01、S7、W16，不作生产放行。

## 1. 结论与验收范围

本片通过主对话独立验收，R1 测试漏检已闭合。管理实核 L3 三个独立盘面均在全部 setup 完成后、各自 readPageDocument 入口前保存文件及目录基线，在成功或精确异常断言之后各调用 expectSourceUnchanged。相对管理返修前像仅插入 12 行，业务与异常字段断言不删不松；库 9 例、Studio 11 例，仍共 20 例。Studio 测试与执行阶段 README 相对返修前像逐字节不变。

这项通过只认可当前实现事实与测试防线，不批准混合盘面、不把读取接纳当作可写许可，不实现 Q08 修复、隐式升级或诊断政策。

## 2. 现场与继承保护

真树 E:/project/code/Photography/w16-s7-p3-mixed-version-boundary，分支 feat/w16-s7-p3-mixed-version-boundary，HEAD ef29e08581c124ae2ff48f40c2bfced289c624a0。管理编辑前再次独立枚举 Git 完整文件视图并逐 SHA 比较执行冻结清单：1999 文件，missing/different/extra 三表全空；status 原字节 65305 B、1239 项，SHA 0358f15f8482dfedc3387a0fdfb45c1b43af83fc94e94e251e8d5d93d11a1e71。状态原字节不是内容指纹。

四保护前缀实算 693 文件、6678906 B、聚合 e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9；48 个包间链接 realpath 均在真树内。package/lock 与冻结清单一致，page-layout.ts 保持 clean；暂存区空、根无开发协调锁。管理复验与探针未改产品或执行测试。

## 3. 独立命令与原始计数

管理证据根：C:/Users/fzp/AppData/Local/Temp/w16-g09-mixed-version-boundary-master-acceptance-20261115/reacceptance-r1/。

| 管理实跑 | EXIT | 证据 |
| --- | --- | --- |
| 原两新增文件 verbose | 0 | directed.log：2 文件 20 passed |
| 原要求六文件 verbose | 0 | six-files.log：6 文件 36 passed |
| pnpm check | 0 | pnpm-check.log：224 文件 3248 passed + 1 skipped |
| 官方索引 / docs:check / diff --check | 0 / 0 / 0 | index.log / docs.log / diff.log，docs 10/10 |
| L3 变异重放 | 1 | probe-mutant.log：1 failed + 8 skipped |
| 恢复干净产品后同源 L3 | 0 | probe-clean.log：1 passed + 8 skipped |

全量 0 errors、3 条既有 lint warnings，不将 warning 写成零，也不把测试 skip 写成通过。相对继承 222 文件 3228 passed + 1 skipped，恰增两文件 20 例；本次 R1 不增 it。以上为本轮管理独立实跑，不以执行方报告代替；日志与命令、时间、cwd、EXIT 分存同名 JSON。

## 4. R1 变异自证

管理自有仓外副本离线 frozen 安装成功，48 链接全部落在副本内。用同源 L3 测试重放原 source 写盘变异，首败为 expectTreesEqual → expectSourceUnchanged 的路径集合差分，包含 g09-l3-read-sideeffect.probe；不是夹具、导入或类型失败。恢复干净产品后相同命令通过。变异仅证明断言能检出写盘，不证明真实产品当前存在写盘故障，不冒称产品修复红绿。

冻结终态另外由独立全视图复算支持；没有依赖 status 行不变去推定内容不变。管理脚本一次未定义 path 的首败未写真树，后续初始化并重跑；副本安装阶段 .git 不存在提示与业务验证分列，不掩盖原始记录。

## 5. A/B 回滚与管理增量

管理自有 core.autocrlf=false 普通副本实测：A 仅撤返修，61266 B、6 文件头，逆向回 1999 验收前像、正向回返修 1999；B 撤整片，167003 B、8 文件头，逆向回 1993 继承视图、正向回返修 1999。逐 bytes/SHA 的 missing/different/extra 三表均空，交叉再次逆向不适用（EXIT 1），两套互斥择一，不累计应用。见 independent-roundtrip.json。真树仅 reverse-check，未实际回滚。

本管理文档、ROADMAP 最小追加与官方 README 索引另成独立管理增量，真实前像来自上述 1999 执行冻结态；其补丁与全视图实际往返单列 management/management-receipt.json。执行 A/B 仅保证管理编辑之前的时点，不冒充已包含管理落档的整树回滚；撤整片时先单独撤管理增量再择 A/B，不叠加 A 与 B。仓内不嵌管理补丁自身 SHA。

## 6. 事实边界与剩余归属

v1 项目跳过含合法 v2 页并在 state 暴露问题，open 的 layersPayload 不含 problems；v2 项目读取接纳 v1 页，以及迁移 already-v2 在全页审计前早退，均只是当前实现事实。库 mixed-version 异常与 Studio HTTP 200 的 env/io-error 映射按实测分别记录，不擅自统一成 schema/precondition。

只读 source 保证从逐例 setup 后基线起算，Git 以 L4 真实仓库基线为准，HTTP/watcher 不称无痕迹；SSE 仅有限约 400ms 窗口。未证明 OS 级故障、OS 退出码、无限 SSE、在途锁或真实并发；未新增 E2E、桌面、视觉、打包、性能、字体下载或真实网络发布。Q08、Q01、Q03～Q07、PR-01/02、P3 兼容退场、P4、B-02 保持原归属。

## 7. 路线图与下一合法切片

当前位置仍是 W16 → S7 → P3 兼容边界和工程终验收敛。W16 严格按 S1～S7 完整关闭数为 S1/S4/S6，共 3/7（约 42.9%）；S2 的基础交付勾选不是额外完整阶段，S2/S3/S5/S7 四项仍开放。此为阶段计数，不代表全项目完成率、工时完成率或上线概率。

整个产品路线图阶段 0/1/2 已有交付，阶段 3 桌面基础与打包已有交付，仍有签名/自动更新、SmartScreen/托盘等人工验收。W16 仍有来源许可、字体闭包、人工视觉、生产准入、迁移恢复与 Git/兼容退场；生产准入 0/101、registry 0/0/0、black-gold quarantined 未变。主体功能已成型不等于只剩固定百分比工时，不给无权重的全项目百分比。

下一片选择 G14 打开/状态/迁移计划只读边界回归：只扩当前入口的文件字节、类型、目录、mtime、事务/锁现场的可复跑保证，不新增产品写入、恢复入口或政策；对是否创建锁、事务或目录应先观察并据实分轴，不为迎合只读改产品。G10 仍受 Q04 风格族归属与批准族清单阻断；G11 注释确定性和 G13 原登记需结合现行只读守卫重新分级，不复活已禁止的 v1 保存成功行为。下一树准备、继承与基线门禁另由 next-stage 交接包实测，不以本段冒充已建树。
