import { describe, expect, it } from 'vitest';

import { runRendererScript } from '../../../packages/site-runtime/src/index.js';

describe('runRendererScript / §12 正常执行', () => {
  it('调用 render(data) 并返回字符串片段', async () => {
    const script = 'function render(data) { return "<p>" + data.title + "</p>"; }';

    const result = await runRendererScript(script, { title: '雪' }, {});

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value).toBe('<p>雪</p>');
  });

  it('沙箱里没有 console 这类宿主能力', async () => {
    const script = 'function render() { return typeof console; }';

    const result = await runRendererScript(script, {}, {});

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value).toBe('undefined');
  });
});

describe('runRendererScript / §12 超时', () => {
  it('死循环脚本 → template.renderer_timeout，带 ms 与 scope', async () => {
    const script = 'function render() { while (true) {} }';

    const result = await runRendererScript(script, {}, { timeoutMs: 20 });

    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.diagnostics[0]?.code).toBe('template.renderer_timeout');
    expect(result.diagnostics[0]?.params).toMatchObject({ ms: 20, scope: 'renderer' });
  });
});

describe('runRendererScript / §12 逃逸与非法返回', () => {
  it.each([
    ['require("fs")', 'function render() { return require("fs"); }', 'require('],
    ['process', 'function render() { return process.version; }', 'process'],
    ['globalThis', 'function render() { return globalThis; }', 'globalThis'],
    ['fetch', 'function render() { return fetch("/"); }', 'fetch'],
  ])('%s → template.renderer_escape', async (_name, script, capability) => {
    const result = await runRendererScript(script, {}, {});

    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.diagnostics[0]?.code).toBe('template.renderer_escape');
    expect(result.diagnostics[0]?.params).toMatchObject({ capability });
  });

  it('脚本没有定义 render → 失败而不是静默成功', async () => {
    const result = await runRendererScript('var anything = 1;', {}, {});

    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.diagnostics[0]?.code).toBe('template.renderer_escape');
  });

  it('render 返回非字符串 → 失败（§12 输出必须是字符串片段）', async () => {
    const result = await runRendererScript('function render() { return 42; }', {}, {});

    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.diagnostics[0]?.code).toBe('template.renderer_escape');
    expect(result.diagnostics[0]?.params).toMatchObject({ capability: 'render.return' });
  });
});
