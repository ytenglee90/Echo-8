import { useMemo } from 'react';
import type { AIResponseCitation,AIResponseDetail } from '../../protocols/ai-assistant-requests.ts';
import type { AIContextSource } from '../../protocols/ai.ts';
import { formatTokenUsage } from '../../services/ai-token-usage.ts';
import { IconButton } from '../../ui/Icon.tsx';
import {
parseTranscriptMessages,
splitAIResponseCitations,
} from './transcript-presentation.ts';

export function AITranscriptView({
  text,
  turns,
  sessionId,
  responseDetails,
  currentSources,
  onOpenSource,
  onInspectRequest,
}: {
  text: string;
  turns: number;
  sessionId?: string;
  responseDetails: readonly AIResponseDetail[];
  currentSources: readonly AIContextSource[];
  onOpenSource: (sourceId: string) => void;
  onInspectRequest: (turn: number) => void;
}) {
  const messages = useMemo(
    () => parseTranscriptMessages(
      text,
      turns,
      new Map(responseDetails
        .filter((detail) => detail.sessionId === sessionId)
        .map((detail) => [detail.turn, detail])),
    ),
    [responseDetails, sessionId, text, turns],
  );
  return (
    <div className="ai-chat-transcript" role="log" aria-label="AI 对话记录" tabIndex={0}>
      {messages.map((message) => (
        <article className={`ai-chat-bubble ${message.role}`} key={message.key}>
          {message.memoryRecall && <details className="ai-reasoning-block">
            <summary>本轮原文回查</summary>
            <p>已检查 {message.memoryRecall.originalsRead}/{message.memoryRecall.originals} 份允许的原文，
              提供 {message.memoryRecall.evidenceEntries}/{message.memoryRecall.relevantEntries} 条匹配记录。</p>
            <p>{message.memoryRecall.complete ? '匹配范围内的记录已回读；已保存原文的引用可点击查看。' : '覆盖未完成，本轮不能确认完整总次数或断言不存在其他版本。'}</p>
          </details>}
          {message.retrieval && <details className="ai-reasoning-block">
            <summary>本轮检索方式</summary>
            <p>关键词检索{message.retrieval.attempted.map(kind => kind === 'local' ? ' · 尝试本地语义' : ' · 尝试云端补查').join('')}</p>
            <p>{message.retrieval.matched.length ? `语义命中来自${message.retrieval.matched.map(kind => kind === 'local' ? '本地模型' : '云端连接').join('、')}。引用可点击返回原文。` : '本轮语义检索没有返回候选。'}</p>
            {message.retrieval.warnings.map(warning => <p key={warning}>{warning}</p>)}
          </details>}
          {message.reasoning && <details className="ai-reasoning-block">
            <summary>思考过程</summary>
            <p>{message.reasoning}</p>
          </details>}
          <AITranscriptMessageText
            text={message.text}
            citations={message.citations ?? []}
            currentSources={currentSources}
            onOpenSource={onOpenSource}
          />
          {message.meta && <small>{message.meta}</small>}
          {message.role === 'user' && <IconButton icon="file" label="查看发送内容" className="ai-request-inspect-button" onClick={() => onInspectRequest(message.turn)} />}
          {message.role === 'assistant' && <small className="ai-token-usage" aria-label="本轮 Token 用量" title="优先显示平台返回的用量；缺失项按实际请求与回复估算，历史缺失记录按可见对话估算。估算与平台账单可能不同。">{formatTokenUsage(message.usage)}</small>}
        </article>
      ))}
    </div>
  );
}

function AITranscriptMessageText({
  text,
  citations,
  currentSources,
  onOpenSource,
}: {
  text: string;
  citations: readonly AIResponseCitation[];
  currentSources: readonly AIContextSource[];
  onOpenSource: (sourceId: string) => void;
}) {
  const segments = useMemo(
    () => splitAIResponseCitations(text, citations, currentSources),
    [citations, currentSources, text],
  );
  return <p>{segments.map((segment, index) => segment.kind === 'text'
    ? <span key={`text:${index}`}>{segment.text}</span>
    : segment.clickable
      ? <button
          key={segment.key}
          type="button"
          className="ai-source-citation"
          title={`来源 ${segment.ordinal}：打开文字节点“${segment.label}”`}
          aria-label={`打开来源文字节点：${segment.label}`}
          onClick={() => onOpenSource(segment.sourceId)}
        >来源：{segment.label}</button>
      : <span
          key={segment.key}
          className={`ai-source-citation ai-source-citation-static${segment.missing ? ' is-missing' : ''}`}
          title={segment.missing ? `来源文字节点“${segment.label}”已经不存在` : `来源：${segment.label}`}
        >来源：{segment.label}</span>)}</p>;
}
