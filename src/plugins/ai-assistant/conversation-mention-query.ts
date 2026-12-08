export interface ConversationMentionQuery { topic: string; role: 'user' | 'assistant' | 'both'; unit: 'messages' | 'occurrences' }

/** Queries about past utterances are read-only, even when the quoted topic is a command. */
export function conversationMentionRequest(prompt: string): ConversationMentionQuery | undefined {
  const text = prompt.trim().replace(/^(?:(?:请问|请|帮我|统计一下|查一下|统计|查看)\s*){1,3}[，,]?\s*/u, '')
    .replace(/[？?。！!]$/u, '').trim();
  if (/^(?:如果|假如|例如|解释|如何|怎么|不要|别)/u.test(text)) return undefined;
  const actor = '(我们|咱们|我和你|你和我|双方|我|你|这段对话(?:里|中)?|历史(?:对话|记录)(?:里|中)?)';
  const verb = '(?:说(?:到)?|提(?:到|及)?|聊(?:到)?|谈(?:到)?|讨论)(?:过|了)?';
  const count = '(?:几|多少)(?:次|回|遍)';
  let match = new RegExp(`^${actor}\\s*(?:(?:一共|总共|曾经|之前|以前|曾)\\s*){0,2}${verb}\\s*${count}\\s*(.+)$`, 'u').exec(text);
  let topic = match?.[2];
  let who = match?.[1];
  if (!match) {
    match = new RegExp(`^${actor}\\s*(?:(?:一共|总共|曾经|之前|以前|曾)\\s*){0,2}${verb}\\s*(.+?)\\s*(?:一共|总共)?${count}$`, 'u').exec(text);
    topic = match?.[2]; who = match?.[1];
  }
  let unit: ConversationMentionQuery['unit'] = 'messages';
  if (!match) {
    match = /^(.{1,140}?)(?:这个词|一词)?\s*(?:在(?:我们|我|你)的?(?:全部|历史|聊天|对话|记录|消息)*(?:里|中)?)?\s*(?:一共|总共)?(?:出现|提到|提及)(?:了|过)?(?:几次|多少次)$/u.exec(text);
    topic = match?.[1]; unit = 'occurrences';
  }
  if (!topic) return undefined;
  topic = topic.replace(/^关于\s*/u, '').trim().replace(/(?:这个词|一词)$/u, '').trim();
  const quoted = /^(?:「([^」]*)」|『([^』]*)』|“([^”]*)”|"([^"]*)"|‘([^’]*)’|'([^']*)'|`([^`]*)`)$/u.exec(topic);
  if (quoted) topic = quoted.slice(1).find(value => value !== undefined)!;
  if (!quoted && /[，,；;。！？!?]/u.test(topic)) return undefined;
  if (!topic || topic.length > 120 || /[\r\n]/u.test(topic)) return undefined;
  return { topic, role: who === '我' ? 'user' : who === '你' ? 'assistant' : 'both', unit };
}
