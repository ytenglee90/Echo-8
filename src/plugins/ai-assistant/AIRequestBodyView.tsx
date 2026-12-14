'use client';
import { useMemo, useState, type ReactNode } from 'react';
import { presentAIRequest, requestParameterLabels, type RequestDisplayEntry } from './request-presentation.ts';

/** Mount long text only on demand, with a bounded DOM window. */
function RequestText({ text, label }: { text: string; label: string }) {
  const [page, setPage] = useState(0), length = 8192, pages = Math.ceil(text.length / length);
  return <div className="ai-request-text">
    <pre aria-label={label}>{text.slice(page * length, (page + 1) * length)}</pre>
    {pages > 1 && <nav aria-label={`${label}分页`}><span>第 {page + 1} / {pages} 段 · 共 {text.length.toLocaleString()} 字符</span>
      <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>上一段</button>
      <button type="button" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>下一段</button>
    </nav>}
  </div>;
}

function RequestDetails({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <details onToggle={event => setOpen(event.currentTarget.open)}><summary>{title}</summary>{open && children}</details>;
}

function RequestEntries({ entries }: { entries: RequestDisplayEntry[] }) {
  const [visible, setVisible] = useState(20);
  return <div className="ai-request-entries">{entries.slice(0, visible).map((entry, index) => <article key={index}>
    <h4>{entry.title}</h4>
    {entry.items ? <>{entry.text && !entry.text.startsWith('<active-agent-skills>') && !entry.text.startsWith('可用技能目录') && <RequestText text={entry.text} label={entry.title} />}
      {entry.items.map((item, i) => <RequestDetails key={i} title={item.title}><RequestText text={item.text} label={item.title} /></RequestDetails>)}</>
      : <RequestText text={entry.text} label={entry.title} />}
  </article>)}{entries.length > visible && <button type="button" onClick={() => setVisible(visible + 20)}>再显示 20 项（剩余 {entries.length - visible} 项）</button>}</div>;
}

export function AIRequestBodyView({ body, bodyLength = body.length }: { body: string; bodyLength?: number }) {
  const view = useMemo(() => presentAIRequest(body), [body]);
  return <div className="ai-request-readable">
    {view ? <>
      <dl className="ai-request-overview" aria-label="发送内容概览">
        {view.model && <div><dt>模型</dt><dd>{view.model}</dd></div>}
        <div><dt>请求正文</dt><dd>{bodyLength.toLocaleString()} 字符</dd></div>
        <div><dt>消息</dt><dd>{view.messageCount} 条</dd></div>
        <div><dt>工具</dt><dd>{view.toolCount} 个</dd></div>
      </dl>
      <p className="ai-request-help">下方按用途整理实际请求；消息编号对应发送顺序。分类大小不含外层格式。字符数用于比较体积，不代表 Token 或费用。</p>
      {view.groups.filter(group => group.entries.length > 0).map(group => group.id === 'request'
        ? <section key={group.id} className="ai-request-goal" aria-label={group.label}><h4>{group.label}</h4><RequestEntries entries={group.entries} /></section>
        : <RequestDetails key={group.id} title={`${group.label} · ${group.entries.reduce((total, entry) => total + (group.id === 'catalog' || group.id === 'skills' ? entry.items?.length ?? 1 : 1), 0)} 项 · ${group.characters.toLocaleString()} 字符`}>
          <p className="ai-request-help">{group.purpose}</p><RequestEntries entries={group.entries} />
        </RequestDetails>)}
      <RequestDetails title="模型参数"><dl className="ai-request-parameters">{Object.entries(view.parameters).map(([key, value]) => <div key={key}>
        <dt>{requestParameterLabels[key] ?? key}</dt><dd><RequestText text={typeof value === 'string' ? value : JSON.stringify(value, null, 2)} label={`参数 ${key}`} /></dd>
      </div>)}</dl></RequestDetails>
    </> : <p>无法将这份请求按用途分类，可展开下方原始请求核对。</p>}
    <RequestDetails title="原始请求 JSON"><p className="ai-request-help">保留实际发送的字段、顺序与原文；长请求分段显示。</p><RequestText text={body} label="实际请求正文" /></RequestDetails>
  </div>;
}
