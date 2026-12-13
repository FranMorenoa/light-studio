/**
 * `psb mcp` 提供的 6 套结构化摄影师引导 Prompt（ADR-0103 / D-304）。
 */

export interface McpPromptArgument {
  readonly name: string;
  readonly description: string;
  readonly required?: boolean;
}

export interface McpPromptDefinition {
  readonly name: string;
  readonly description: string;
  readonly arguments?: readonly McpPromptArgument[];
}

export interface McpPromptMessage {
  readonly role: 'user';
  readonly content: { readonly type: 'text'; readonly text: string };
}

interface InternalPromptSpec {
  readonly definition: McpPromptDefinition;
  readonly render: (args: Readonly<Record<string, string>>) => string;
}

const PROMPT_SPECS: readonly InternalPromptSpec[] = [
  {
    definition: {
      name: 'plan-photography-site',
      description: '整站初始化规划：读取现有照片与栏目，输出摄影师可读的站点结构与合集梳理方案。',
      arguments: [
        {
          name: 'focus',
          description: '拍摄题材方向（如街拍、建筑、人像、纪实）。',
          required: false,
        },
      ],
    },
    render: (args) =>
      [
        '请先调用 psb_site_overview、psb_list_assets_and_works 和 psb_list_pages_and_collections 读取当前摄影站点情况。',
        args['focus'] ? `摄影师主要方向：${args['focus']}。` : '',
        '不要急着改文件，先用通俗中文总结：1）现有未归档照片与画幅分布；2）建议拆分的合集和专题画廊页面；3）建议选用的官方板块风格组合。等我确认后再动手。',
      ]
        .filter(Boolean)
        .join('\n'),
  },
  {
    definition: {
      name: 'curate-home-blocks',
      description:
        '按品类挑选并编排首页：从官方 597 块积木中挑选开场、专题入口与精选网格并配置首页。',
      arguments: [
        {
          name: 'style',
          description: '偏好的视觉气质（如瑞士高定、极简画廊、暗房叙事）。',
          required: false,
        },
      ],
    },
    render: (args) =>
      [
        '请先查看 psb_list_pages_and_collections 找到首页 pageId，再调用 psb_list_assets_and_works 查看可展示的作品与封面。',
        '接着调用 psb_search_blocks_catalog（pageKind="home"）挑选开场（hero）、专题导览与精选作品网格板块。',
        args['style'] ? `期望气质：${args['style']}。` : '',
        '向我确认模块顺序后，使用 psb_update_page_blocks 更新首页，并运行 psb_run_check 与 psb_build_or_publish(mode="preview") 生成预览。',
      ]
        .filter(Boolean)
        .join('\n'),
  },
  {
    definition: {
      name: 'create-series-and-gallery',
      description: '新建专题画廊与组照：将未归档或同主题照片组成系列作品并归入合集。',
      arguments: [{ name: 'topic', description: '专题或组照主题名称。', required: false }],
    },
    render: (args) =>
      [
        '请调用 psb_list_assets_and_works(kind="unassigned") 查找尚未做成作品的照片，读取它们的尺寸、画幅与拍摄日期（严禁猜测或编造未记录的地点）。',
        args['topic'] ? `专题主题参考：${args['topic']}。` : '',
        '帮我建议哪些照片适合做单图、哪些适合组成组照并选好封面；确认后调用 psb_manage_collection 与 psb_create_work 落盘，再跑 psb_run_check 验证。',
      ]
        .filter(Boolean)
        .join('\n'),
  },
  {
    definition: {
      name: 'audit-multilingual-and-credits',
      description: '检查多语与版权署名准备：核查作品双语说明、缺图、alt 文本与页面署名完整性。',
    },
    render: () =>
      [
        '请调用 psb_site_overview、psb_list_assets_and_works 和 psb_run_check(level="save")。',
        '重点核查：1）哪些作品缺少英文或多语说明、标题是否过长；2）是否有单张图误建成组照；3）页脚署名与关于页信息是否完整。列出清单后再告诉我如何补充。',
      ].join('\n'),
  },
  {
    definition: {
      name: 'apply-visual-theme',
      description:
        '改用暗房/瑞士高定/柔弧极简视觉主题：安全切换全站色盘、字体、圆角、按钮套件与字号比例。',
      arguments: [
        {
          name: 'mood',
          description: '目标视觉调性（如 darkroom / cinema / paper / pure）。',
          required: false,
        },
      ],
    },
    render: (args) =>
      [
        '请先读取资源 psb://site/theme-options 和 psb_site_overview 查看当前主题配置。',
        args['mood'] ? `我倾向的视觉调性：${args['mood']}。` : '',
        '给出 2 组搭配建议（色盘 + 字体 + 圆角 + 按钮套件 + 字号比例），我选定后调用 psb_update_site_theme 应用并生成本地预览。',
      ]
        .filter(Boolean)
        .join('\n'),
  },
  {
    definition: {
      name: 'pre-publish-site-audit',
      description:
        '发布前全站自检：执行 publish 级严格检查，确认零阻断错误后安全构建或导出静态站点包。',
    },
    render: () =>
      [
        '请依次调用 psb_run_check(level="publish") 与 psb_site_overview。',
        '若存在阻塞问题（error），请用大白话逐条解释原因和对应作品/页面位置；若无阻塞问题，告知我是否可以运行 psb_build_or_publish(mode="publish")。',
      ].join('\n'),
  },
];

export const MCP_PROMPTS: readonly McpPromptDefinition[] = PROMPT_SPECS.map(
  (spec) => spec.definition,
);

export function getMcpPrompt(
  name: string,
  rawArgs: unknown,
):
  | {
      readonly ok: true;
      readonly description: string;
      readonly messages: readonly McpPromptMessage[];
    }
  | { readonly ok: false; readonly message: string } {
  const spec = PROMPT_SPECS.find((entry) => entry.definition.name === name);
  if (spec === undefined) {
    return { ok: false, message: `未知 Prompt：${name}` };
  }
  const safeArgs: Record<string, string> = {};
  if (typeof rawArgs === 'object' && rawArgs !== null && !Array.isArray(rawArgs)) {
    for (const [k, v] of Object.entries(rawArgs as Record<string, unknown>)) {
      if (typeof v === 'string') {
        safeArgs[k] = v;
      }
    }
  }
  return {
    ok: true,
    description: spec.definition.description,
    messages: [
      {
        role: 'user',
        content: {
          type: 'text',
          text: spec.render(safeArgs),
        },
      },
    ],
  };
}
