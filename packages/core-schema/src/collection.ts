/**
 * Collection（合集）：docs/specs/data-model.md §6.1。
 * 成员是 work id 的引用，不复制；合集没有 path / slug（M05-R01）。
 */
import { z } from 'zod';
import { zId } from './primitives.js';

/** 合集；parentId=null 为根，删除父合集前先安置子合集属校验规则 G-04。 */
export const CollectionSchema = z.object({
  id: zId,
  parentId: zId.nullable(),
  /** 显示字符 ≤20 是校验器规则 I-03。 */
  name: z.string(),
  order: z.number().int(),
  workIds: z.array(zId),
});
export type Collection = z.infer<typeof CollectionSchema>;
