---
name: psb-fix
description: "Fix errors until the check passes. 用户说“检查报错了”“发布不让过”时用：只修错，不加新东西。"
version: 1
---
**What** — turn a failing check into a passing one.
**When** — the check reports errors, or publishing is blocked.
**Stop at** — new features and redesigns.
**Hands to** — psb-publish once it passes, psb-audit to re-test the affected paths.

# 修错

## 什么时候用我
- 「检查报错了，帮我看看。」
- 「发布的时候不让过。」
- 「说我有几张图找不到。」
- "The check is failing."
- "It won't let me publish."
- "It says some images are missing."

## 我怎么干
1. 先跑 `psb check`，读 errorKind 和 target；只处理“必须改”，建议项先放着。
2. 一次修一处，修完重跑；不批量猜、不顺手改别的。
3. 断链、缺字段、坏文件按提示修；规则只给 code 和位置，不自己拼句子。
4. 同一处最多 3 轮；还不过就停，说清卡在哪、需要人做什么。
5. 交出去。

## 我不干什么
- 不加功能、不改设计（→ 对应的卡）、不发布（→ psb-publish）。
- 到这儿停；再往下是 psb-publish 的活，交给它。

## 收工前
- `psb check --level save` 通过（可带 warning）。
- 最后一句人话：「3 个错修好了，还剩 1 个提示，不影响发布。」