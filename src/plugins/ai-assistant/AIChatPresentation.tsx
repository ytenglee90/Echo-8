import { Icon } from '../../ui/Icon.tsx';
import { ProcessingIndicator, ProcessingLabel } from '../../ui/ProcessingIndicator.tsx';
import { memoryDirectiveLabel, type MemorySuggestion } from './memory-suggestion.ts';

export function AIChatEmptyState() {
  return (
    <div className="ai-empty-state">
      <ProcessingIndicator size={20} />
      <strong>正在准备当前对话</strong>
      <span>聊天原文会持续记录；保存后进入 AI 记忆中心，不占用画布。</span>
    </div>
  );
}

export function AICommandHints() {
  return (
    <details className="ai-command-hints" aria-label="自然语言任务提示">
      <summary><strong>自然语言任务</strong><span>直接描述操作，@ 引用画布节点</span></summary>
      <div>
        <p><b>引用节点</b><span>输入 @ 选择画布节点，或把节点拖入输入区。</span></p>
        <p><b>画布操控</b><span>打开编辑区、连线、分组、修改正文等操作，直接描述任务即可。</span></p>
        <p><b>技能</b><span>助手按需选择技能，也可在“助手设置”中预选。</span></p>
      </div>
    </details>
  );
}

export function AIStreamingResponse({ text, reasoning }: { text: string; reasoning: string }) {
  return (
    <article className="ai-streaming-response ai-chat-bubble assistant" aria-label="AI 正在流式生成" aria-live="polite">
      <header><strong><ProcessingLabel size={10}>正在生成</ProcessingLabel></strong><span>{text.length.toLocaleString()} 字符</span></header>
      {reasoning && <details className="ai-reasoning-block">
        <summary>思考过程</summary>
        <p>{reasoning}</p>
      </details>}
      <p>{text}<i aria-hidden="true" /></p>
    </article>
  );
}

export function AIGenerationFollowupButton({
  kind,
  disabled,
  onClick,
}: {
  kind: 'retry' | 'repeat';
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="ai-generation-followup"
      disabled={disabled}
      title={kind === 'retry' ? '重新发送上一次失败的内容' : '针对上一个问题重新生成一份回答'}
      aria-label={kind === 'retry' ? '重试上一次发送' : '针对上一个问题再来一次'}
      onClick={onClick}
    ><Icon name={kind === 'retry' ? 'reset' : 'sparkles'} size={15} /></button>
  );
}

export function AIMemorySuggestionNotice({
  suggestion,
  onApply,
  onDismiss,
}: {
  suggestion: MemorySuggestion;
  onApply: () => void;
  onDismiss: () => void;
}) {
  return (
    <aside className="ai-memory-suggestion" aria-label="可能的重要信息">
      <span><strong>可能是需要定状态的信息</strong><small>{suggestion.explanation}</small></span>
      <button type="button" onClick={onApply}>加入“{memoryDirectiveLabel(suggestion.kind)}”</button>
      <button type="button" onClick={onDismiss}>忽略</button>
    </aside>
  );
}
