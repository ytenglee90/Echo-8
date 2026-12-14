import type { GroupRecord } from '../../protocols/groups.ts';
import { workspaceCount } from '../../services/workspace-selection-reference.ts';

/** Display numbers follow the public group list; an exact real name always takes precedence. */
export function referencedGroup(groups: readonly GroupRecord[], name: string): GroupRecord | undefined {
  const key = (value: string) => value.normalize('NFKC').trim().toLocaleLowerCase();
  const exact = groups.filter(group => key(group.title) === key(name));
  if (exact.length) return exact.length === 1 ? exact[0] : undefined;
  const numbered = /^(?:第\s*)?(?:群组|分组|组)\s*([0-9一二两三四五六七八九十百零〇]+)(?:号)?$/u.exec(key(name));
  const number = numbered && workspaceCount(numbered[1]!);
  return number && number > 0 ? groups[number - 1] : undefined;
}
