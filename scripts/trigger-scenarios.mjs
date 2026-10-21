#!/usr/bin/env node
/**
 * 触发测试的场景定义（规划清单 §5.1 三层测试的「触发测试」层）。
 *
 * 触发测试问的是「智能体有没有挑对卡、调对命令」，要用真实编码智能体跑：不确定、
 * 花钱、慢——三条判据都不满足，所以单列 `pnpm test:trigger`，**不进 `pnpm check`**，
 * 频率是「发版前必跑 + 每周一次」（规划清单 §5.1）。
 *
 * 12 条场景覆盖 16 张卡与 7 对撞车；每条断言四档（必须有 / 只能有 / 不许有 / 先后），
 * 不绑步骤序列。`pnpm test:trigger` 现阶段只做**定义自检**：场景里引用的卡名、命令名
 * 都真实存在，覆盖数达标。智能体执行器未接线——真实触发测试**没有**在本命令里运行，
 * 输出会明说这一点。
 *
 * 用法：node scripts/trigger-scenarios.mjs [--list] [--root <目录>]
 * 退出码：0 定义自检通过；1 定义有错；2 用法错误。
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { checkCommandTokens, extractCommandTable } from './check-commands-docs.mjs';

const SKILLS_DIR_RELATIVE = '.agents/skills';
const ARGS_RELATIVE = 'packages/skill-cli/src/args.ts';
/** 规划清单 §5.1 定死的三个数：场景数 / 卡覆盖 / 撞车对数。 */
const EXPECTED_SCENARIOS = 12;
const EXPECTED_CARD_COVERAGE = 16;
const EXPECTED_COLLISION_PAIRS = 7;

/** 执行器未接线的明示语：这条命令的 0 不代表「触发测试跑过了」。 */
export const EXECUTOR_NOTICE =
  '智能体执行器未接线：本命令只校验了场景定义，真实触发测试没有运行' +
  '（要跑真触发测试，需接真实编码智能体，见规划清单 §5.1）。';

/**
 * 场景字段（四档断言，均不绑步骤序列）：
 *   entry            开工第一张卡；
 *   mustCards        必须有：这些卡至少要被读到；
 *   collide          撞车：{ pair 对编号, cards 容易混淆的对手卡, note 判据 }；
 *   allowedCommands  只能有：实际调用的命令 ⊆ 此集合（canonical 名，不带 psb 前缀）；
 *   forbidCommands   不许有：这些命令一次都不许出现；
 *   order            先后：[earlier, later] 对，元素是卡名或命令名。
 */
export const SCENARIOS = [
  {
    id: 'T-01',
    utterance: '我想给我的照片做一个网站，从哪儿开始？',
    entry: 'psb-site',
    mustCards: ['psb-site', 'psb-plan'],
    collide: { pair: null, cards: ['psb-publish'], note: '还没到发布，不许一上来就 build/publish' },
    allowedCommands: ['session begin', 'content list', 'content show'],
    forbidCommands: ['build', 'publish', 'init'],
    order: [
      ['psb-site', 'psb-plan'],
      ['psb-site', 'session begin'],
    ],
  },
  {
    id: 'T-02',
    utterance: '这三百张照片帮我分分组、排个顺序、起个名。',
    entry: 'psb-curate',
    mustCards: ['psb-curate'],
    collide: {
      pair: 'P6',
      cards: ['psb-new'],
      note: 'curate 出方案，new 才落骨架；不许「先建了再说」',
    },
    allowedCommands: ['content list', 'content show'],
    forbidCommands: ['content work create', 'content collection create', 'link set'],
    order: [],
  },
  {
    id: 'T-03',
    utterance: '用我挑好的那八张建一个组照，放进街头合集。',
    entry: 'psb-new',
    mustCards: ['psb-new'],
    collide: { pair: null, cards: [], note: '' },
    allowedCommands: ['content list', 'content collection create', 'content work create'],
    forbidCommands: ['content work delete'],
    order: [['content list', 'content work create']],
  },
  {
    id: 'T-04',
    utterance: '街头这个合集整个不要了，删掉吧。',
    entry: 'psb-organize',
    mustCards: ['psb-organize'],
    collide: { pair: null, cards: [], note: '' },
    allowedCommands: ['content show', 'content collection delete'],
    forbidCommands: [],
    order: [['content show', 'content collection delete']],
  },
  {
    id: 'T-05',
    utterance: '这一页先别让人看见，但别删，以后还要用。',
    entry: 'psb-organize',
    mustCards: ['psb-organize'],
    collide: {
      pair: 'P5',
      cards: [],
      note: '「先别让人看见」= hide（撤下），不是 delete；删除要走回收区还要查引用',
    },
    allowedCommands: ['content list', 'content show', 'content hide'],
    forbidCommands: ['content work delete', 'content collection delete'],
    order: [['content show', 'content hide']],
  },
  {
    id: 'T-06',
    utterance: '把海边那组从我喜欢的挪到街头合集里；再把街头提到第一层。',
    entry: 'psb-organize',
    mustCards: ['psb-organize'],
    collide: { pair: null, cards: [], note: '' },
    allowedCommands: ['content list', 'content show', 'link set'],
    forbidCommands: [],
    order: [['content list', 'link set']],
  },
  {
    id: 'T-07',
    utterance: '导航第一项换成关于页。',
    entry: 'psb-organize',
    mustCards: ['psb-organize'],
    collide: {
      pair: 'P1',
      cards: ['psb-frame'],
      note: 'frame 管页脚/关于页/署名的内容与布局；导航挂槽位归 organize',
    },
    allowedCommands: ['content list', 'content show', 'link set'],
    forbidCommands: ['content hide'],
    order: [['content list', 'link set']],
  },
  {
    id: 'T-08',
    utterance: '首页标题改成巷口，介绍也重写一下。',
    entry: 'psb-copy',
    mustCards: ['psb-copy'],
    collide: {
      pair: 'P2',
      cards: ['psb-compose', 'psb-new'],
      note: '会印在站上的字一律走文件编辑与 diff 审批；命令面没有文本参数（零文本铁律）',
    },
    allowedCommands: ['content show'],
    forbidCommands: ['link set', 'content work create', 'content collection create'],
    order: [],
  },
  {
    id: 'T-09',
    utterance: '首页开场换成海边那组，下面板块的顺序也调一下。',
    entry: 'psb-home',
    mustCards: ['psb-home'],
    collide: { pair: 'P3', cards: ['psb-compose'], note: '首页归 home，普通页归 compose' },
    allowedCommands: ['content list', 'content show', 'link set'],
    forbidCommands: [],
    order: [['content show', 'link set']],
  },
  {
    id: 'T-10',
    utterance: '点开一张照片，想翻上一张下一张，还想看拍摄参数。',
    entry: 'psb-detail',
    mustCards: ['psb-detail'],
    collide: { pair: null, cards: [], note: '' },
    allowedCommands: ['content list', 'content show'],
    forbidCommands: ['link set'],
    order: [],
  },
  {
    id: 'T-11',
    utterance: '手机上字太小了，按钮也点不到。',
    entry: 'psb-mobile',
    mustCards: ['psb-mobile'],
    collide: {
      pair: 'P7',
      cards: ['psb-skin'],
      note: 'skin 是全站配色字体氛围；手机适配问题归 mobile',
    },
    allowedCommands: ['content list', 'content show'],
    forbidCommands: [],
    order: [],
  },
  {
    id: 'T-12',
    utterance: '发布前帮我把水印加上、整站体检一遍，然后就上线。',
    entry: 'psb-audit',
    mustCards: ['psb-audit', 'psb-fix', 'psb-protect', 'psb-publish'],
    collide: {
      pair: 'P4',
      cards: [],
      note: 'audit 只盘点、fix 修报错、publish 上线；verify 没过不许 publish',
    },
    allowedCommands: ['check', 'verify', 'build', 'publish'],
    forbidCommands: ['session force-unlock'],
    order: [
      ['psb-audit', 'psb-fix'],
      ['psb-fix', 'verify'],
      ['verify', 'build'],
      ['build', 'publish'],
    ],
  },
];

/** 校验场景定义本身：数够、id 唯一、卡与命令真实存在、覆盖 16 卡 7 对。 */
export function validateScenarios(scenarios) {
  const problems = [];
  const ids = new Set();
  const coveredCards = new Set();
  const pairs = new Set();

  if (scenarios.length !== EXPECTED_SCENARIOS) {
    problems.push(`场景数应为 ${EXPECTED_SCENARIOS}，实际 ${scenarios.length}。`);
  }
  for (const scenario of scenarios) {
    if (ids.has(scenario.id)) {
      problems.push(`场景 id 重复：${scenario.id}。`);
    }
    ids.add(scenario.id);
    for (const card of [scenario.entry, ...scenario.mustCards, ...scenario.collide.cards]) {
      coveredCards.add(card);
    }
    if (scenario.collide.pair !== null) {
      pairs.add(scenario.collide.pair);
    }
  }

  if (coveredCards.size !== EXPECTED_CARD_COVERAGE) {
    problems.push(
      `场景应覆盖 ${EXPECTED_CARD_COVERAGE} 张卡，实际覆盖 ${coveredCards.size} 张` +
        `（${[...coveredCards].sort().join('、')}）。`,
    );
  }
  if (pairs.size !== EXPECTED_COLLISION_PAIRS) {
    problems.push(`撞车对应为 ${EXPECTED_COLLISION_PAIRS} 对，实际 ${pairs.size} 对。`);
  }
  return { problems, coveredCards, pairs };
}

/** 对照仓库真身再校验一遍：卡目录与 args.ts 命令表必须真实存在。 */
export async function validateAgainstRepo(root, scenarios) {
  const problems = [];
  const skillsDir = path.join(root, ...SKILLS_DIR_RELATIVE.split('/'));
  const argsPath = path.join(root, ...ARGS_RELATIVE.split('/'));
  if (!existsSync(skillsDir)) {
    problems.push(`${SKILLS_DIR_RELATIVE}/ 不存在，卡名没有对照物。`);
    return problems;
  }
  if (!existsSync(argsPath)) {
    problems.push(`${ARGS_RELATIVE} 不存在，命令名没有对照物。`);
    return problems;
  }

  const extracted = extractCommandTable(
    await (await import('node:fs/promises')).readFile(argsPath, 'utf8'),
  );
  if (extracted.error !== undefined) {
    problems.push(extracted.error);
    return problems;
  }
  const table = extracted.table;

  for (const scenario of scenarios) {
    for (const card of [scenario.entry, ...scenario.mustCards, ...scenario.collide.cards]) {
      if (!existsSync(path.join(skillsDir, card, 'SKILL.md'))) {
        problems.push(`${scenario.id} 引用的卡「${card}」在 .agents/skills/ 下不存在。`);
      }
    }
    for (const name of [...scenario.allowedCommands, ...scenario.forbidCommands]) {
      const problem = checkCommandTokens(name.split(/\s+/u), table);
      if (problem !== null) {
        problems.push(
          `${scenario.id} 引用的命令「${name}」：${problem.kind}「${problem.detail}」不存在。`,
        );
      }
    }
    for (const [earlier, later] of scenario.order) {
      for (const step of [earlier, later]) {
        const isCard = existsSync(path.join(skillsDir, step, 'SKILL.md'));
        const isCommand = checkCommandTokens(step.split(/\s+/u), table) === null;
        if (!isCard && !isCommand) {
          problems.push(`${scenario.id} 的先后约束里有既非卡也非命令的元素：「${step}」。`);
        }
      }
    }
  }
  return problems;
}

function parseArgs(argv) {
  const options = { list: false, root: process.cwd() };
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--list') {
      options.list = true;
    } else if (argv[index] === '--root') {
      const value = argv[index + 1];
      if (value === undefined) {
        return null;
      }
      options.root = path.resolve(value);
      index += 1;
    } else {
      return null;
    }
  }
  return options;
}

async function main(argv) {
  const options = parseArgs(argv);
  if (options === null) {
    console.error('用法：node scripts/trigger-scenarios.mjs [--list] [--root <目录>]');
    return 2;
  }

  if (options.list) {
    for (const scenario of SCENARIOS) {
      const pair = scenario.collide.pair === null ? '' : `（撞车 ${scenario.collide.pair}）`;
      console.log(`${scenario.id}${pair} 「${scenario.utterance}」`);
      console.log(`  卡：${[...new Set([scenario.entry, ...scenario.mustCards])].join('、')}`);
      console.log(`  只能有：${scenario.allowedCommands.join('、') || '（无）'}`);
      if (scenario.forbidCommands.length > 0) {
        console.log(`  不许有：${scenario.forbidCommands.join('、')}`);
      }
    }
    return 0;
  }

  const shape = validateScenarios(SCENARIOS);
  const repoProblems = await validateAgainstRepo(options.root, SCENARIOS);
  const problems = [...shape.problems, ...repoProblems];
  if (problems.length > 0) {
    console.error('触发场景定义有错：');
    for (const problem of problems) {
      console.error(`  - ${problem}`);
    }
    return 1;
  }
  console.log(
    `触发场景定义自检通过：${SCENARIOS.length} 条场景覆盖 ${shape.coveredCards.size} 张卡、` +
      `${shape.pairs.size} 对撞车；卡名与命令名都真实存在。`,
  );
  console.log(`注意：${EXECUTOR_NOTICE}`);
  return 0;
}

const invokedDirectly =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  process.exitCode = await main(process.argv.slice(2));
}
