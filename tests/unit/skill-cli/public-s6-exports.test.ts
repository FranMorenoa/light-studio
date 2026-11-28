import { describe, expect, it } from 'vitest';

import * as skillCli from '../../../packages/skill-cli/src/index.js';

describe('@psb/skill-cli W16 S6 shared read exports', () => {
  it('exposes the tolerant content reader used by Studio v2 state projection', () => {
    expect(typeof skillCli.loadContentTolerant).toBe('function');
  });
});
