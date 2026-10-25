/**
 * 公开站视觉基线的多预设清单与夹具（B2 T1；B2 T2 增 editorial-mono；B2 U1 增
 * editorial-cascade；B2 U2 增 editorial-archival；B2 柱廊批 U1 增
 * editorial-colonnade；B2 格窗批 U2 增 editorial-lattice）。
 *
 * 工具链按预设参数化的单一真相：`playwright.visual.config.ts` 从这里读清单生成
 * 「每预设一个 webServer + 一个 Playwright 项目」（端口/项目名唯一），spec 从这里
 * 拿扩展后的 `test`（自定义夹具 `sitePreset`）按项目读到自己那一套端口。
 * 新增预设 = 在 `SITE_PRESETS` 加一行 + 在 spec 的基线清单里给该 id 配页面表。
 *
 * 端口台账：4317 开发 / 4319·4320 e2e / 4321·4322 Studio 视觉 / 4323·4324·4325
 * 被 photography-site-builder 主检出的另一会话占用（S0 实测，不杀别人进程）；
 * editorial-black 沿用 S0 落定的 4326，editorial-ivory 顺延 4327，editorial-mono
 * 顺延 4328（T2），editorial-cascade 顺延 4329（U1；任务书给的 4328 已被 mono
 * 占用，台账顺延），editorial-archival 顺延 4330（U2；任务书给的 4328 已被
 * mono/cascade 先后占用，台账继续顺延），cimaise-portfolio 顺延 4331（cimaise
 * 迁移 M3，迁移任务书 docs/dev/cimaise-template-migration-brief.md），
 * editorial-colonnade 顺延 4332（柱廊批 U1；任务书给的 4328 已被 mono/cascade/
 * archival 先后占用，台账继续顺延），editorial-lattice 顺延 4333（格窗批 U2；
 * 任务书给的 4328 已被 mono/cascade/archival/colonnade 先后占用，台账继续顺延）。
 */

import { test as base } from '@playwright/test';

/** 单个预设的运行面：id（= apps/site-runtime/templates 目录名）+ 静态服务端口。 */
export interface SitePresetConfig {
  readonly id: string;
  readonly port: number;
}

/** 公开站视觉覆盖的预设（顺序无关，webServer/项目按数组逐个生成）。 */
export const SITE_PRESETS: readonly SitePresetConfig[] = [
  { id: 'editorial-black', port: 4326 },
  { id: 'editorial-ivory', port: 4327 },
  { id: 'editorial-mono', port: 4328 },
  { id: 'editorial-cascade', port: 4329 },
  { id: 'editorial-archival', port: 4330 },
  { id: 'cimaise-portfolio', port: 4331 },
  { id: 'editorial-colonnade', port: 4332 },
  { id: 'editorial-lattice', port: 4333 },
];

/** 项目自述夹具：`{ option: true }` 强制每个 site 项目显式声明自己测哪套预设。 */
export type SitePresetFixtures = { sitePreset: SitePresetConfig };

export const test = base.extend<SitePresetFixtures>({
  // 占位默认值：option 标记要求项目必须覆写；漏配时 id 为空串，
  // spec 侧的预设清单校验会给出明确报错，不会误截别家端口。
  sitePreset: [{ id: '', port: 0 }, { option: true }],
});

export const expect = base.expect;
