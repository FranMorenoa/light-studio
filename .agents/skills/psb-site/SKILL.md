---
name: psb-site
description: "Ground rules for every PSB site task. 摄影站点的总规矩：进门先读，红线、开工收工、锁、交接、哪句话找哪张卡都在这。"
version: 1
---
**What** — the one page every task reads first.
**When** — before any change to this site project.
**Stop at** — anything this page does not authorize.
**Hands to** — the skill named by the routing table (§4).

# 总规矩

## 1. 进门三件事
1. 先读这一页，再读一张任务卡；两张都读完才动手。
2. 没听到“开始改”就只讨论、只出方案，不改任何文件；聊多久由用户定。
3. 动手前 `psb session begin`；收工默认交还，由人点「结束并保存」；只有用户明确说「结束／收尾」才代跑一次 `session end`。

## 2. 红线（不可商量）
- 不主动调用 `session end`（仅用户明说「结束／收尾」后一次）；永不私自 `force-unlock`。
- 写操作先确认没有锁；锁被占就停，不重试、不等。
- 不编事实：拍摄者、地点、参数、日期照实，不知道就问。
- 不抄参数表、字段表、诊断码、退出码；要查跑 `psb --help`。
- 只改当前模板，不碰共享组件；不自创水印或检查算法。
- 删除前必须确认，并先查有没有页面引用。
- 一次调用 = 一个意图 = 一次提交；不合并小改动。
- 冻结文件不就地改；规则只出 `{code,severity,params,target}`。

## 3. 红线之外，全是建议
- 除上面 8 条，卡里写的都是“默认这样做”；用户一句话就能推翻。
- 每张卡最多 2 条硬规则；硬规则必须能说出“不这么做会出什么事”。

## 4. 路由表
- 不知道从哪开始 / 给谁看 / 怎么分栏目 → psb-plan
- 照片太多 / 挑片 / 分组 / 排序 / 起名 → psb-curate
- 建站 / 加组照 / 加合集 → psb-new
- 挪位置 / 调顺序 / 改父子 / 导航挂载 / 删除 → psb-organize
- 普通页放哪些模块 / 页面太乱 → psb-compose
- 改标题 / 正文 / 介绍 / alt / 合集名 / 导航字 → psb-copy
- 首页开场 / 首页放哪几张 / 板块顺序 → psb-home
- 点开照片 / 灯箱 / 上下张 / 参数 → psb-detail
- 手机上不对 / 字太小 / 按钮点不到 → psb-mobile
- 换配色 / 季节氛围 / 字体 → psb-skin
- 加水印 / 防盗 / 怎么举证 → psb-protect
- 导航放哪 / 页脚 / 关于页 / 署名页 → psb-frame
- 看看我的站有什么问题 → psb-audit
- 检查报错了 / 发布不让过 → psb-fix
- 发布 / 上线 / 复查 → psb-publish

## 5. 四条横切
- 开工：`psb session begin`，记下 session id；不并发。
- 收工：先跑 `psb check --level save`（可带 warning），再交还；代收尾前同样要过这一关。
- 检查：保存级只读、不取锁、不写盘；不过先交 psb-fix。
- 提交：命令自带；改文件由工作台保存或 `session end` 兜底提交。

## 6. 读输出
- stdout 只有一个 JSON：成功看 `value`，失败看 `errorKind`；退出码查 `--help`；人话放对话，不写进 stdout。

## 7. 兜底
- 像两张卡：按「想→骨架→页面→外观→收尾」取最早；都不像：只读 list/show，问二选一；用户点名听用户的。
