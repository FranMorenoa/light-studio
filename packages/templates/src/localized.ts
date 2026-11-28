/** v3 资源清单共用的本地化文本形状：至少一个语言键。 */
import { zLocale } from '@psb/core-schema';
import { z } from 'zod';

export const zNonEmptyLocalized = z
  .record(zLocale, z.string())
  .refine((value) => Object.keys(value).length >= 1, 'at-least-one-locale');
