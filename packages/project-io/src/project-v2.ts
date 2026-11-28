/** v2 project.json parser. */
import { ProjectV2Schema, type ProjectV2 } from '@psb/core-schema';

import { ProjectFileError } from './errors.js';

export function parseProjectV2Document(value: unknown, path: string): ProjectV2 {
  const result = ProjectV2Schema.safeParse(value);
  if (!result.success) {
    throw new ProjectFileError(path, 'invalid-shape', JSON.stringify(result.error.issues));
  }
  return result.data;
}
