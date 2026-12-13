/**
 * Studio MCP 客户端配置生成与桌面端安全写入模块（ADR-0103 / D-304）。
 *
 * 安全边界：
 * 1. 仅接受白名单客户端标识（`claude-desktop | cursor | windsurf | codex`），绝不接受自由路径；
 * 2. 自托管模式（`runtimeMode === 'server'`）严禁探测或写入服务器宿主配置文件，仅返回只读引导 JSON；
 * 3. 写入已存在文件前必须先生成同目录 `.bak` 备份，坏文件直接拒写并原样保留。
 */

import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { readProjectDocument, writeTextAtomic } from '@psb/project-io';

import type { StudioFailure, StudioRuntimeMode } from './types.js';

export const MCP_CLIENT_IDS = ['claude-desktop', 'cursor', 'windsurf', 'codex'] as const;
export type McpClientId = (typeof MCP_CLIENT_IDS)[number];

export const MCP_SERVER_NAME = 'light-studio';

export function isMcpClientId(value: unknown): value is McpClientId {
  return typeof value === 'string' && (MCP_CLIENT_IDS as readonly string[]).includes(value);
}

export interface McpConfigEnv {
  readonly platform?: NodeJS.Platform;
  readonly homeDir?: string;
  readonly appDataDir?: string;
  readonly xdgConfigHome?: string;
  readonly codexHome?: string;
  readonly execPath?: string;
  readonly resourcesPath?: string;
  readonly repoRoot?: string;
  readonly productionStyleFamilyRoots?: readonly string[];
  readonly runtimeVendorRoots?: readonly string[];
  readonly isElectronRuntime?: boolean;
  readonly now?: () => Date;
}

export interface McpClientPresetItem {
  readonly id: McpClientId;
  readonly format: 'json' | 'toml';
  readonly configPath: string | null;
  readonly exists: boolean | null;
  readonly snippet: string;
  readonly canAutoApply: boolean;
}

export interface McpPresetsPayload {
  readonly runtimeMode: StudioRuntimeMode;
  readonly canAutoApply: boolean;
  readonly projectRoot: string | null;
  readonly siteName: string;
  readonly serverName: string;
  readonly command: string;
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string>>;
  readonly genericJson: string;
  readonly clients: readonly McpClientPresetItem[];
}

export interface McpApplyPayload {
  readonly clientId: McpClientId;
  readonly configPath: string;
  readonly backupPath: string | null;
  readonly createdNew: boolean;
  readonly serverName: string;
  readonly appliedAt: string;
}

export type McpConfigResult<T> = { readonly ok: true; readonly value: T } | StudioFailure;

interface ResolvedCommand {
  readonly command: string;
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string>>;
}

interface ResolvedMcpEnv {
  readonly platform: NodeJS.Platform;
  readonly homeDir: string;
  readonly appDataDir: string | undefined;
  readonly xdgConfigHome: string | undefined;
  readonly codexHome: string | undefined;
  readonly execPath: string;
  readonly resourcesPath: string | undefined;
  readonly repoRoot: string | undefined;
  readonly productionStyleFamilyRoots: readonly string[] | undefined;
  readonly runtimeVendorRoots: readonly string[] | undefined;
  readonly isElectronRuntime: boolean;
  readonly now: () => Date;
}

function resolveEnv(overrides: McpConfigEnv | undefined): ResolvedMcpEnv {
  return {
    platform: overrides?.platform ?? process.platform,
    homeDir: overrides?.homeDir ?? homedir(),
    appDataDir: overrides?.appDataDir ?? process.env['APPDATA'],
    xdgConfigHome: overrides?.xdgConfigHome ?? process.env['XDG_CONFIG_HOME'],
    codexHome: overrides?.codexHome ?? process.env['CODEX_HOME'],
    execPath: overrides?.execPath ?? process.execPath,
    resourcesPath:
      overrides?.resourcesPath ??
      (process as NodeJS.Process & { readonly resourcesPath?: string }).resourcesPath,
    repoRoot: overrides?.repoRoot,
    productionStyleFamilyRoots: overrides?.productionStyleFamilyRoots,
    runtimeVendorRoots: overrides?.runtimeVendorRoots,
    isElectronRuntime: overrides?.isElectronRuntime ?? process.versions['electron'] !== undefined,
    now: overrides?.now ?? (() => new Date()),
  };
}

/** 根据客户端白名单映射跨平台默认配置文件路径（绝不接受外部传入路径）。 */
export function resolveClientConfigPath(clientId: McpClientId, env?: McpConfigEnv): string {
  const resolved = resolveEnv(env);
  switch (clientId) {
    case 'claude-desktop': {
      if (resolved.platform === 'win32') {
        const appData =
          resolved.appDataDir && resolved.appDataDir.trim().length > 0
            ? resolved.appDataDir
            : join(resolved.homeDir, 'AppData', 'Roaming');
        return join(appData, 'Claude', 'claude_desktop_config.json');
      }
      if (resolved.platform === 'darwin') {
        return join(
          resolved.homeDir,
          'Library',
          'Application Support',
          'Claude',
          'claude_desktop_config.json',
        );
      }
      const configRoot =
        resolved.xdgConfigHome && resolved.xdgConfigHome.trim().length > 0
          ? resolved.xdgConfigHome
          : join(resolved.homeDir, '.config');
      return join(configRoot, 'Claude', 'claude_desktop_config.json');
    }
    case 'cursor':
      return join(resolved.homeDir, '.cursor', 'mcp.json');
    case 'windsurf':
      return join(resolved.homeDir, '.codeium', 'windsurf', 'mcp_config.json');
    case 'codex': {
      const codexRoot =
        resolved.codexHome && resolved.codexHome.trim().length > 0
          ? resolved.codexHome
          : join(resolved.homeDir, '.codex');
      return join(codexRoot, 'config.toml');
    }
  }
}

function commonParentDir(paths: readonly string[]): string | undefined {
  if (paths.length === 0) {
    return undefined;
  }
  const parents = paths.map((entry) => dirname(entry));
  const first = parents[0];
  if (first === undefined) {
    return undefined;
  }
  return parents.every((entry) => entry === first) ? first : undefined;
}

/** 探测桌面运行态或源码开发态的可执行启动命令与参数。 */
function resolveDesktopCommand(projectRoot: string, env?: McpConfigEnv): ResolvedCommand {
  const resolved = resolveEnv(env);
  const moduleDir = dirname(fileURLToPath(import.meta.url));
  const extraEnv: Record<string, string> = {};

  if (resolved.isElectronRuntime) {
    extraEnv['ELECTRON_RUN_AS_NODE'] = '1';
  }
  const familiesDir = commonParentDir(resolved.productionStyleFamilyRoots ?? []);
  if (familiesDir !== undefined) {
    extraEnv['PSB_PRODUCTION_STYLE_FAMILIES'] = familiesDir;
  }
  if (resolved.runtimeVendorRoots !== undefined && resolved.runtimeVendorRoots.length > 0) {
    extraEnv['PSB_RUNTIME_VENDORS'] = resolved.runtimeVendorRoots[0]!;
  }

  // 1. 打包后的 Electron 安装环境（优先直调主程序 + kernel/server.mjs --cli-mode，避免直接 spawn .cmd 触发 Windows EINVAL）
  const packagedResources =
    resolved.resourcesPath ??
    (existsSync(resolve(moduleDir, '..', 'kernel', 'server.mjs'))
      ? resolve(moduleDir, '..')
      : undefined);

  if (packagedResources !== undefined) {
    const kernelServer = join(packagedResources, 'kernel', 'server.mjs');
    if (existsSync(kernelServer)) {
      const packagedEnv: Record<string, string> = {
        ...extraEnv,
        ELECTRON_RUN_AS_NODE: '1',
      };
      const packagedFamiliesDir = join(packagedResources, 'style-families');
      if (
        packagedEnv['PSB_PRODUCTION_STYLE_FAMILIES'] === undefined &&
        existsSync(packagedFamiliesDir)
      ) {
        packagedEnv['PSB_PRODUCTION_STYLE_FAMILIES'] = packagedFamiliesDir;
      }
      const packagedVendorsDir = join(packagedResources, 'runtime-vendors');
      if (packagedEnv['PSB_RUNTIME_VENDORS'] === undefined && existsSync(packagedVendorsDir)) {
        packagedEnv['PSB_RUNTIME_VENDORS'] = packagedVendorsDir;
      }
      const packagedGit = join(packagedResources, 'git', 'cmd', 'git.exe');
      if (existsSync(packagedGit)) {
        packagedEnv['PSB_GIT_EXECUTABLE'] = packagedGit;
      }
      return {
        command: resolved.execPath,
        args: [kernelServer, '--cli-mode', 'mcp', '--root', projectRoot],
        env: packagedEnv,
      };
    }
    const psbCmd = join(packagedResources, 'bin', 'psb.cmd');
    if (resolved.platform === 'win32' && existsSync(psbCmd)) {
      return {
        command: 'cmd.exe',
        args: ['/d', '/s', '/c', psbCmd, 'mcp', '--root', projectRoot],
        env: {},
      };
    }
    const psbPosix = join(packagedResources, 'bin', 'psb');
    if (resolved.platform !== 'win32' && existsSync(psbPosix)) {
      return {
        command: psbPosix,
        args: ['mcp', '--root', projectRoot],
        env: {},
      };
    }
  }

  // 2. 源码开发态（相对当前模块定位仓库根 scripts/psb.mjs，不硬编码仓库绝对路径）
  const candidateRepoRoot = resolved.repoRoot ?? resolve(moduleDir, '..', '..', '..', '..');
  const psbScript = join(candidateRepoRoot, 'scripts', 'psb.mjs');
  if (existsSync(psbScript)) {
    return {
      command: resolved.execPath,
      args: [psbScript, 'mcp', '--root', projectRoot],
      env: extraEnv,
    };
  }

  // 3. 回退到 PATH 上的 psb 命令
  return {
    command: 'psb',
    args: ['mcp', '--root', projectRoot],
    env: extraEnv,
  };
}

function resolveServerModeCommand(): ResolvedCommand {
  return {
    command: 'psb',
    args: ['mcp', '--root', '<LOCAL_SITE_PATH>'],
    env: {},
  };
}

function buildJsonSnippet(spec: ResolvedCommand): string {
  const entry: Record<string, unknown> = {
    command: spec.command,
    args: spec.args,
    ...(Object.keys(spec.env).length > 0 ? { env: spec.env } : {}),
  };
  return `${JSON.stringify({ mcpServers: { [MCP_SERVER_NAME]: entry } }, null, 2)}\n`;
}

function tomlQuote(value: string): string {
  return JSON.stringify(value);
}

function buildCodexTomlSnippet(spec: ResolvedCommand): string {
  const lines = [
    `[mcp_servers."${MCP_SERVER_NAME}"]`,
    `command = ${tomlQuote(spec.command)}`,
    `args = [${spec.args.map(tomlQuote).join(', ')}]`,
  ];
  const envEntries = Object.entries(spec.env);
  if (envEntries.length > 0) {
    lines.push('');
    lines.push(`[mcp_servers."${MCP_SERVER_NAME}".env]`);
    for (const [key, val] of envEntries) {
      lines.push(`${key} = ${tomlQuote(val)}`);
    }
  }
  return `${lines.join('\n')}\n`;
}

async function readSiteName(root: string): Promise<string> {
  try {
    const doc = await readProjectDocument(root);
    if (doc.ok) {
      return doc.value.value.site.name;
    }
  } catch {
    // 读取失败时回退空串，由界面层用默认站点名称兜底。
  }
  return '';
}

export async function buildMcpPresets(options: {
  readonly runtimeMode: StudioRuntimeMode;
  readonly projectRoot: string | null;
  readonly env?: McpConfigEnv;
}): Promise<McpPresetsPayload> {
  const isServer = options.runtimeMode === 'server';
  const siteName = options.projectRoot !== null ? await readSiteName(options.projectRoot) : '';

  const spec =
    isServer || options.projectRoot === null
      ? resolveServerModeCommand()
      : resolveDesktopCommand(options.projectRoot, options.env);

  const genericJson = buildJsonSnippet(spec);
  const codexToml = buildCodexTomlSnippet(spec);
  const canAutoApply = !isServer && options.projectRoot !== null;

  const clients: McpClientPresetItem[] = MCP_CLIENT_IDS.map((id) => {
    const format: 'json' | 'toml' = id === 'codex' ? 'toml' : 'json';
    const configPath = isServer ? null : resolveClientConfigPath(id, options.env);
    return {
      id,
      format,
      configPath,
      exists: configPath === null ? null : existsSync(configPath),
      snippet: format === 'toml' ? codexToml : genericJson,
      canAutoApply,
    };
  });

  return {
    runtimeMode: options.runtimeMode,
    canAutoApply,
    projectRoot: isServer ? null : options.projectRoot,
    siteName,
    serverName: MCP_SERVER_NAME,
    command: spec.command,
    args: spec.args,
    env: spec.env,
    genericJson,
    clients,
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function formatBackupTimestamp(now: Date): string {
  return now.toISOString().replaceAll(':', '-').replaceAll('.', '-');
}

function mergeCodexToml(
  existing: string,
  snippet: string,
): { readonly ok: true; readonly text: string } | { readonly ok: false } {
  if (existing.includes('\0')) {
    return { ok: false };
  }
  const lines = existing.split(/\r?\n/u);
  const kept: string[] = [];
  let skipping = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('[')) {
      if (!trimmed.endsWith(']')) {
        return { ok: false };
      }
      const headerMatch = /^\[+\s*([^\]]+?)\s*\]+$/u.exec(trimmed);
      const headerName = headerMatch?.[1]?.trim() ?? '';
      const normalizedHeader = headerName.replaceAll('"', '').replaceAll("'", '');
      if (
        normalizedHeader === `mcp_servers.${MCP_SERVER_NAME}` ||
        normalizedHeader.startsWith(`mcp_servers.${MCP_SERVER_NAME}.`)
      ) {
        skipping = true;
        continue;
      }
      skipping = false;
    }
    if (!skipping) {
      kept.push(line);
    }
  }

  while (kept.length > 0 && kept[kept.length - 1]?.trim() === '') {
    kept.pop();
  }

  const prefix = kept.length > 0 ? `${kept.join('\n')}\n\n` : '';
  return { ok: true, text: `${prefix}${snippet}` };
}

export async function applyMcpClientConfig(options: {
  readonly clientId: McpClientId;
  readonly projectRoot: string;
  readonly env?: McpConfigEnv;
}): Promise<McpConfigResult<McpApplyPayload>> {
  const resolvedEnv = resolveEnv(options.env);
  const now = resolvedEnv.now();
  const configPath = resolveClientConfigPath(options.clientId, options.env);
  const spec = resolveDesktopCommand(options.projectRoot, options.env);

  let rawExisting: string | null = null;
  try {
    rawExisting = await readFile(configPath, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      return {
        ok: false,
        errorKind: 'env',
        params: {
          reason: 'io-error',
          stderrTail: error instanceof Error ? error.message : String(error),
        },
      };
    }
  }

  let nextText: string;
  if (options.clientId === 'codex') {
    const snippet = buildCodexTomlSnippet(spec);
    if (rawExisting === null) {
      nextText = snippet;
    } else {
      const merged = mergeCodexToml(rawExisting, snippet);
      if (!merged.ok) {
        return {
          ok: false,
          errorKind: 'precondition',
          precondition: { reason: 'invalid-config-toml', path: configPath },
        };
      }
      nextText = merged.text;
    }
  } else {
    let rootObj: Record<string, unknown> = {};
    if (rawExisting !== null && rawExisting.trim().length > 0) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(rawExisting.replace(/^\uFEFF/u, ''));
      } catch {
        return {
          ok: false,
          errorKind: 'precondition',
          precondition: { reason: 'invalid-config-json', path: configPath },
        };
      }
      if (!isPlainObject(parsed)) {
        return {
          ok: false,
          errorKind: 'precondition',
          precondition: { reason: 'invalid-config-json', path: configPath },
        };
      }
      rootObj = parsed;
    }

    const rawServers = rootObj['mcpServers'];
    if (rawServers !== undefined && !isPlainObject(rawServers)) {
      return {
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-config-json', path: configPath },
      };
    }

    const entry: Record<string, unknown> = {
      command: spec.command,
      args: spec.args,
      ...(Object.keys(spec.env).length > 0 ? { env: spec.env } : {}),
    };
    const mergedObj: Record<string, unknown> = {
      ...rootObj,
      mcpServers: {
        ...(rawServers ?? {}),
        [MCP_SERVER_NAME]: entry,
      },
    };
    nextText = `${JSON.stringify(mergedObj, null, 2)}\n`;
  }

  await mkdir(dirname(configPath), { recursive: true });

  let backupPath: string | null = null;
  if (rawExisting !== null) {
    backupPath = `${configPath}.${formatBackupTimestamp(now)}.bak`;
    await writeTextAtomic(backupPath, rawExisting);
  }

  await writeTextAtomic(configPath, nextText);

  return {
    ok: true,
    value: {
      clientId: options.clientId,
      configPath,
      backupPath,
      createdNew: rawExisting === null,
      serverName: MCP_SERVER_NAME,
      appliedAt: now.toISOString(),
    },
  };
}
