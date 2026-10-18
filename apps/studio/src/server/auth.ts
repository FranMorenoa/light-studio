/**
 * 请求门卫（ARCHITECTURE.md §11.2 的三条安全约定 + studio-http.md §1）。
 *
 * localhost 不是安全边界：用户浏览器里任何一个网页都能向 127.0.0.1 发请求。所以
 * 每个请求都按「token → Sec-Fetch-Site → Origin」的顺序过三道门，任何一道不过就
 * 在路由分发之前拒绝。顺序有讲究：token 是身份（401），Origin/Site 是来路（403）。
 *
 * Origin 的放宽口径：开发期 Vite 在 4317、服务在另一个端口，浏览器经代理发来的
 * Origin 端口与监听端口不同。这里把「环回地址任意端口」都算同源——真正的边界
 * 仍然是 token（跨源页面拿不到 .studio/session.json 里的值）。
 */

import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { IncomingHttpHeaders } from 'node:http';

import type { SessionRecord, TransportFailure } from './types.js';

/** 一次性 token：24 字节随机数的十六进制（48 字符），重启即失效。 */
export function generateToken(): string {
  return randomBytes(24).toString('hex');
}

/** 写 `<项目>/.studio/session.json`；目录不存在就建（`.studio` 归本服务所有）。 */
export async function writeSessionFile(root: string, record: SessionRecord): Promise<string> {
  const dir = join(root, '.studio');
  await mkdir(dir, { recursive: true });
  const file = join(dir, 'session.json');
  await writeFile(file, JSON.stringify(record), 'utf8');
  return file;
}

function isLoopbackOrigin(origin: string): boolean {
  if (origin === 'null') {
    // file:// 页面的 Origin 是字面量 null：不算同源，拒绝。
    return false;
  }
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  const host = url.hostname.toLowerCase();
  return host === '127.0.0.1' || host === 'localhost' || host === '::1';
}

/**
 * 三道门全过返回 `null`，否则给出 401/403 的响应体。
 *
 * token 缺失/不符 → 401；Sec-Fetch-Site 为 cross-site，或 Origin 不是环回地址 → 403
 * （studio-http.md §1 的两种 `{ ok:false, errorKind:'precondition', reason }`）。
 */
export function checkAuth(headers: IncomingHttpHeaders, token: string): TransportFailure | null {
  const supplied = headers['x-psb-token'];
  if (typeof supplied !== 'string' || supplied !== token) {
    return {
      status: 401,
      body: { ok: false, errorKind: 'precondition', reason: 'token' },
    };
  }

  if (headers['sec-fetch-site'] === 'cross-site') {
    return {
      status: 403,
      body: { ok: false, errorKind: 'precondition', reason: 'origin' },
    };
  }

  const origin = headers['origin'];
  if (typeof origin === 'string' && !isLoopbackOrigin(origin)) {
    return {
      status: 403,
      body: { ok: false, errorKind: 'precondition', reason: 'origin' },
    };
  }

  return null;
}

/**
 * 写操作只接受 POST + `Content-Type: application/json`（studio-http.md §1）。
 *
 * 违反属于路由层拒绝（404），不带响应体细节——这扇门后面没有值得泄露的语义。
 */
export function isJsonWriteRequest(
  method: string,
  headers: IncomingHttpHeaders,
): TransportFailure | null {
  if (method !== 'POST') {
    return {
      status: 404,
      body: {
        ok: false,
        errorKind: 'usage',
        usage: { arg: 'method', expected: 'POST', received: method },
      },
    };
  }
  const contentType = headers['content-type'];
  if (
    typeof contentType !== 'string' ||
    !contentType.toLowerCase().startsWith('application/json')
  ) {
    return {
      status: 404,
      body: {
        ok: false,
        errorKind: 'usage',
        usage: {
          arg: 'content-type',
          expected: 'application/json',
          received: contentType ?? '(missing)',
        },
      },
    };
  }
  return null;
}
