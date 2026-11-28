import { describe, expect, it } from 'vitest';

import { adaptBlock } from '../../../packages/templates/src/adapt-block.js';
import { makeBlockBundle } from './adaptation-helpers.js';

describe('adaptBlock', () => {
  it('返回命名空间 HTML/CSS、源摘要和 unknown 字体状态，不传播脚本', () => {
    const bundle = makeBlockBundle({
      id: 'adapter-fixture',
      html: '<section id="content" class="content">Text</section>',
      css: ':root { --tone: #111; } #content { color: var(--tone); }',
      script: 'document.body.innerHTML = "unsafe";',
    });
    const result = adaptBlock(bundle, { instanceId: 'instance-a' });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.html).toContain('id="instance-a--content"');
    expect(result.value.css).toContain('--instance-a-tone');
    expect(result.value.fontStatus).toBe('unknown');
    expect(result.value.scriptStatus).toBe('excluded');
    expect('script' in result.value).toBe(false);
    expect(result.value.sourceSha256.html).toMatch(/^[a-f0-9]{64}$/u);
    expect(result.value.adaptedSha256.html).toMatch(/^[a-f0-9]{64}$/u);
  });

  it('统一返回既有 Result 的失败结构，拒绝不安全 CSS', () => {
    const bundle = makeBlockBundle({
      id: 'adapter-fixture',
      html: '<div>Text</div>',
      css: '.overlay { position: fixed; }',
    });
    const result = adaptBlock(bundle, { instanceId: 'instance-a' });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.diagnostics).toHaveLength(1);
    const diagnostic = result.diagnostics[0];
    expect(diagnostic?.code).toBe('block.adaptation_unsupported');
    expect(diagnostic?.severity).toBe('error');
    expect(diagnostic?.params).toEqual({
      blockId: 'adapter-fixture',
      resource: 'style.css',
      reason: 'selector-global',
    });
    expect(diagnostic?.target.kind).toBe('artifact');
  });

  it('拒绝无效实例命名空间', () => {
    const bundle = makeBlockBundle({
      id: 'adapter-fixture',
      html: '<div>Text</div>',
      css: '.text { color: red; }',
    });
    const result = adaptBlock(bundle, { instanceId: 'bad namespace' });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.diagnostics[0]?.params.reason).toBe('namespace-collision');
  });
});
