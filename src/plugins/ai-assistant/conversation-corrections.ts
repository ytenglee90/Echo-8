/** Explicit user corrections only. This parser never consumes assistant replies. */
export const CONVERSATION_FIELD = /职业|身份|年龄|年纪|外貌|动机|姓名|性格|出身|阵营|地点|时间|口头禅/u;
export const canonicalConversationField = (field: string) => field === '年纪' ? '年龄' : field;

export interface CorrectionAntecedent { subject: string; value: string; scope?: string }
export function conversationCorrection(text: string, antecedents: readonly CorrectionAntecedent[]) {
  const match = /^(?:请)?(?:把|将)?\s*([^\r\n：:？?]{0,60}?)\s*(?:从\s*(.{1,80}?)\s*)?(?:修改为|修改成|改为|改成|调整为|更新为|换成|换为)\s*([^\r\n？?]{1,120}?)\s*[。！!]?$/u.exec(text.trim());
  if (!match || /如果|假如|假设|不要|先别|是否|怎么|如何|例如|举例|可能|建议|可以|或者|还是|[「」“”"`]/u.test(text)) return undefined;
  const field = match[1]!.trim().replaceAll('的', '').replaceAll('年纪', '年龄');
  const old = match[2]?.trim();
  const candidates = antecedents.filter(item => (!field || item.subject.replaceAll('的', '').replaceAll('年纪', '年龄').endsWith(field)) && (!old || item.value === old));
  const unique = [...new Map(candidates.map(item => [JSON.stringify([item.subject, item.scope, item.value]), item])).values()];
  if (unique.length !== 1) return undefined;
  return { ...unique[0]!, previousValue: unique[0]!.value, value: match[3]!.trim(), field };
}
