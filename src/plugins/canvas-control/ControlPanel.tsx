'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { ViewClient } from '../../core/contracts.ts';
import type { CanvasControlState, CanvasControlStateV2, CanvasControlReviewV2, CanvasControlAction } from '../../protocols/canvas-control.ts';
import { FloatingPanel } from '../../ui/FloatingPanel.tsx';
import { controlActionLabel } from './planning.ts';

function useControlState(client: ViewClient): CanvasControlStateV2 {
  const version = useSyncExternalStore(client.subscribeState, () => client.getOwnStateVersion('canvasControlUI'), () => 0);
  const [refresh, setRefresh] = useState(0);
  const [state, setState] = useState<CanvasControlStateV2>({ open: false, scope: 'selection', execution: 'direct', reviews: [] });
  useEffect(() => client.subscribeSignal('canvasControl.updated@1', () => setRefresh(value => value + 1)), [client]);
  useEffect(() => {
    let current = true;
    // Closed panels keep the original cheap projection; live metadata checks run only for a visible review.
    void client.ask<CanvasControlState>('canvasControl.state@1').then(async base => {
      if (!current) return;
      if (!base.open) { setState(previous => ({ ...previous, ...base, reviews: previous.reviews })); return; }
      const next = await client.ask<CanvasControlStateV2>('canvasControl.state@2');
      if (current) setState(next);
    }).catch(() => undefined);
    return () => { current = false; };
  }, [client, refresh, version]);
  return state;
}
export function CanvasControlPanel({ client }: { client: ViewClient }) {
  const state = useControlState(client);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [rect, setRect] = useState({ x: 780, y: 100, width: 460, height: 620 });
  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [itemSelection, setItemSelection] = useState<{ planId: string; items: number[] }>();
  const [titleEdits, setTitleEdits] = useState<{ planId: string; titles: Record<number, string> }>();
  const pending = state.reviews.filter(review => review.status === 'pending' && ['pending', 'failed'].includes(review.executionStatus));
  const activeReview = pending.find(review => review.id === selectedPlanId) ?? pending.at(-1);
  const itemCount = activeReview?.replacement?.examples.length ?? (activeReview?.nativeLabel ? 1 : activeReview?.actions.length ?? 0);
  const allItems = Array.from({ length: itemCount }, (_, index) => index + 1);
  const selectedItems = itemSelection && itemSelection.planId === activeReview?.id ? itemSelection.items : allItems;
  const allSelected = selectedItems.length === itemCount;
  const hasTitleEdits = titleEdits && titleEdits.planId === activeReview?.id && Object.keys(titleEdits.titles).length > 0;
  const toggleItem = (planId: string, item: number, checked: boolean) =>
    setItemSelection({ planId, items: checked ? [...selectedItems, item] : selectedItems.filter(index => index !== item) });
  if (!state.open) return null;
  const saveTitles = async (review: CanvasControlReviewV2) => {
    if (titleEdits?.planId !== review.id) return;
    const edits = Object.entries(titleEdits.titles);
    if (edits.some(([, title]) => !title.trim() || title.length > 300)) throw new Error('新建标题须为 1 到 300 字符');
    for (const [item, title] of edits) await client.dispatch('canvasControl.updateTitle@1', { id: review.id, item: Number(item), title });
    setTitleEdits(undefined);
  };
  const resolveTitles = async (review: CanvasControlReviewV2) => {
    setBusy(true); setError('');
    try { await saveTitles(review); await client.dispatch('canvasControl.resolveTitles@1', { id: review.id }); }
    catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  };
  const apply = async (review: CanvasControlReviewV2, items?: number[]) => {
    setBusy(true); setError('');
    try {
      await saveTitles(review);
      const result = items ? await client.dispatch('canvasControl.applyItems@2', { id: review.id, items })
        : await client.dispatch('canvasControl.apply@1', { id: review.id });
      if (result.createdIds.length) {
        await client.dispatch('selection.set', { ids: result.createdIds, mode: 'replace' });
        await client.dispatch('canvas.focusSelection');
      }
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  };
  const dismiss = (id: string) => void client.dispatch('canvasControl.dismiss@1', { id }).catch(reason => setError(reason instanceof Error ? reason.message : String(reason)));
  const locate = async (ids: string[]) => {
    try { await client.dispatch('selection.set', { ids, mode: 'replace' }); await client.dispatch('canvas.focusSelection'); }
    catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
  };
  return <FloatingPanel title="画布控制" icon="pointer" className="canvas-control-panel" rect={rect} onCommit={setRect}
    onActivate={() => void client.dispatch('canvasControl.open@1').catch(() => undefined)}
    onClose={() => void client.dispatch('canvasControl.close@1').catch(() => undefined)}>
    <div className="canvas-control-layout" aria-busy={busy}>
    <div className="canvas-control-content" role="region" aria-label="画布控制内容" tabIndex={0}>
      <p>在 AI 助手直接说要做什么，例如「把主角连到武器，用虚线」。也可以用 @ 指定节点。</p>
      {state.navigation && <section aria-label={state.navigation.heading} className="canvas-control-review">
        <header><strong>{state.navigation.heading}</strong></header>
        <ol>{state.navigation.items.map(item => <li key={item.id}><button type="button" onClick={() => void client.dispatch('canvasControl.navigate@1', { id: item.id }).catch(reason => setError(String(reason)))}>{item.label}</button></li>)}</ol>
      </section>}
      {state.background && <section aria-label="画布背景预览" className="canvas-control-review">
        <p>画布背景 · {state.background.previous} → {state.background.color}</p>
        <span aria-label="新背景颜色" style={{ backgroundColor: state.background.color, display: 'inline-block', width: 60, height: 22 }} />
        <button type="button" onClick={() => void client.dispatch('canvasControl.background.apply@1').catch(reason => setError(String(reason)))}>应用背景</button>
        <button type="button" onClick={() => void client.dispatch('canvasControl.background.dismiss@1')}>放弃背景</button>
      </section>}
      <label>生成方式
        <select aria-label="画布生成方式" value={state.execution} disabled={busy} onChange={event => void client.dispatch('canvasControl.execution@1', { execution: event.target.value as 'direct' | 'review' }).catch(reason => setError(reason instanceof Error ? reason.message : String(reason)))}>
          <option value="direct">直接生成新对象和空白正文</option>
          <option value="review">先预览，再应用</option>
        </select>
      </label>
      <label>下一次请求的对象范围
        <select aria-label="画布控制范围" value={state.scope} disabled={busy} onChange={event => void client.dispatch('canvasControl.scope@1', { scope: event.target.value as 'selection' | 'canvas' }).catch(reason => setError(reason instanceof Error ? reason.message : String(reason)))}>
          <option value="selection">选中、引用与本轮相关对象</option>
          <option value="canvas">整个画布，最多 80 个对象</option>
        </select>
      </label>
      <p className="canvas-control-note">新对象和空白节点正文默认直接生成。覆盖已有内容或删除对象需确认。修改正文时可 @ 引用节点。待应用计划十分钟内有效，整批操作可一次撤销。</p>
      {!state.reviews.length && <p className="canvas-control-empty">操作计划将在这里显示。</p>}
      {[...state.reviews].reverse().map(review => <section className="canvas-control-review" key={review.id} aria-label="画布操作计划">
        <header><strong>{review.nativeLabel ?? (review.replacement ? `${review.replacement.nodeCount} 个节点 · ${review.replacement.count} 处正文` : `${review.actions.length} 项操作`)}</strong><span role="status">{reviewStatusLabel(review)}</span></header>
        {review.actions.length > 0 && <p className="canvas-control-note" aria-label="计划改动摘要">{reviewChangeSummary(review.actions)}</p>}
        {review.executionStatus === 'pending' && <p className="canvas-control-note">尚未修改画布。应用前将重新检查目标，一次撤销可恢复本批修改。</p>}
        {review.executionStatus === 'undone' && <p className="canvas-control-note">这批修改已撤销，可通过重做恢复。</p>}
        {review.executionStatus === 'changed' && <p className="canvas-control-note">目标在应用后已变化，以下是原计划，请以当前画布为准。</p>}
        {review.executionStatus === 'expired' && <p role="alert">计划已过期，请重新发送要求。</p>}
        {review.executionStatus === 'unavailable' && <p role="alert">暂时无法核对当前状态，请检查画布后再操作。</p>}
        {review.executionStatus === 'applied' && review.createdIds.length > 0 && <button type="button" onClick={() => void locate(review.createdIds)}>定位本批新对象</button>}
        {review.workspaceSteps && <ol aria-label="模型解析步骤">{review.workspaceSteps.map((description, index) => <li key={index}>{description}</li>)}</ol>}
        {review.executionStatus === 'applied' && review.verification && <p role={review.verification.status === 'verified' ? undefined : 'alert'}>
          {review.verification.status === 'verified' ? `已回读核对 ${review.verification.checked} 项操作` :
            review.verification.status === 'mismatch' ? `修改已提交，核对发现 ${review.verification.mismatches.length} 处差异，请检查画布或撤销` : '修改已提交，本轮回读暂不可用，请检查画布'}
        </p>}
          {review.executionStatus === 'applied' && review.verification?.status === 'mismatch' && <ul>{review.verification.mismatches.map((item, index) => <li key={index}>
            第 {item.index + 1} 项：{({ exists: '对象存在状态', metadata: '名称、位置或外观', body: '正文', members: '群组成员', endpoints: '连线端点或线型' })[item.field]}与计划不一致
          </li>)}</ul>}
        {review.replacement && <><p>「{review.replacement.from}」 → 「{review.replacement.to}」</p>
          <ol>{review.replacement.examples.map((example, index) => <li key={index}>
            {review.id === activeReview?.id ? <label className="canvas-control-item"><input type="checkbox" disabled={busy} checked={selectedItems.includes(index + 1)}
              onChange={event => toggleItem(review.id, index + 1, event.target.checked)} />{example}</label> : example}
          </li>)}</ol></>}
        {Boolean(review.affectedConnections?.length) && <details>
          <summary>删除将影响 {review.affectedConnections!.length} 条关联连线</summary>
          <ul>{review.affectedConnections!.map((label, index) => <li key={index}>{label}</li>)}</ul>
        </details>}
        <ol>{review.actions.map((action, index) => <li key={index}>
          {review.id === activeReview?.id && review.actions.length > 1 ? <label className="canvas-control-item">
            <input type="checkbox" checked={selectedItems.includes(index + 1)} disabled={busy}
              onChange={event => toggleItem(review.id, index + 1, event.target.checked)} />
            <strong>{controlActionLabel(action, review.titles)}</strong>
          </label> : <strong>{controlActionLabel(action, review.titles)}</strong>}
          {review.id === activeReview?.id && (action.type === 'create-node' || action.type === 'create-group') && <label>
            新建标题<input type="text" aria-label={`第 ${index + 1} 项新建标题`} maxLength={300} disabled={busy}
              value={titleEdits?.planId === review.id ? titleEdits.titles[index + 1] ?? action.title : action.title}
              onChange={event => setTitleEdits(current => ({ planId: review.id,
                titles: { ...(current?.planId === review.id ? current.titles : {}), [index + 1]: event.target.value } }))} />
          </label>}
          <ActionDetails action={action} titles={review.titles} before={'id' in action ? review.before[action.id] : undefined} />
        </li>)}</ol>
      </section>)}
    </div>
    <footer className="canvas-control-actions" aria-label="画布计划操作">
      {(error || activeReview?.error) && <p role="alert">{error || activeReview?.error}</p>}
      {pending.length > 1 && <label>待应用计划<select aria-label="选择待应用计划" value={activeReview?.id ?? ''} onChange={event => { setSelectedPlanId(event.target.value); setError(''); }} disabled={busy}>
        {[...pending].reverse().map(review => <option key={review.id} value={review.id}>{review.nativeLabel ?? (review.replacement ? `${review.replacement.count} 处替换` : `${review.actions.length} 项`)} · {new Date(review.createdAt).toLocaleTimeString('zh-CN')}</option>)}
      </select></label>}
      {activeReview && itemCount > 1 && <div className="canvas-control-action-row" aria-label="批量选择操作">
        <span aria-live="polite">已选 {selectedItems.length} / {itemCount} 项</span>
        <button disabled={busy || allSelected} onClick={() => setItemSelection({ planId: activeReview.id, items: allItems })}>全选</button>
        <button disabled={busy || !selectedItems.length} onClick={() => setItemSelection({ planId: activeReview.id, items: [] })}>取消全选</button>
      </div>}
      {activeReview?.actions.some(action => action.type === 'create-node') && <div className="canvas-control-action-row">
        <span>{hasTitleEdits ? '标题修改将在应用时保存' : '新建标题可直接编辑'}</span>
        <button disabled={busy} onClick={() => void resolveTitles(activeReview)}>一键避开重名</button>
      </div>}
      {activeReview ? <div className="canvas-control-action-row"><span>{activeReview.replacement ? `${activeReview.replacement.count} 处待替换` : `${activeReview.nativeLabel ? 1 : activeReview.actions.length} 项待应用`}</span><button className="primary-button" disabled={busy || !selectedItems.length} onClick={() => void apply(activeReview, allSelected ? undefined : selectedItems)}>{busy ? '正在应用…' : allSelected ? '应用整份计划' : `应用选中的 ${selectedItems.length} 项`}</button><button disabled={busy} onClick={() => dismiss(activeReview.id)}>放弃</button></div>
        : <span className="canvas-control-note">{state.reviews.length ? '没有待应用计划，已生成的内容可在画布查看。' : '生成结果会直接出现在画布；也可切换为先预览。'}</span>}
    </footer>
    </div>
  </FloatingPanel>;
}
function reviewStatusLabel(review: CanvasControlReviewV2): string {
  return ({ pending: '等待确认', applying: '正在应用并核对', applied: '已应用', dismissed: '已放弃', undone: '已撤销', changed: '应用后已变化', failed: '应用未成功', expired: '已过期', unavailable: '状态待核对' })[review.executionStatus];
}
function reviewChangeSummary(actions: CanvasControlAction[]): string {
  const create = actions.filter(action => action.type.startsWith('create-')).length;
  const update = actions.filter(action => action.type.startsWith('update-')).length;
  const deleted = new Set(actions.flatMap(action => action.type === 'delete' ? action.ids : [])).size;
  return [create ? `新建 ${create} 个对象` : '', update ? `修改 ${update} 个对象` : '', deleted ? `删除 ${deleted} 个对象` : ''].filter(Boolean).join(' · ');
}
function ActionDetails({ action, titles, before }: { action: CanvasControlAction; titles: Record<string, string>; before?: CanvasControlReviewV2['before'][string] }) {
  const name = (id: string) => titles[id] ?? id;
  const change = (old: string | number | undefined, next: string | number | undefined, fallback: string) => next === undefined ? fallback : old === undefined || old === next ? String(next) : `${old} → ${next}`;
  if (action.type === 'delete') return <><p>删除对象 · {action.ids.map(name).join('、')}</p><p>取消群组会保留其中的节点。删除节点时会同时清理关联连线和成员关系。</p></>;
  return <>
    {'title' in action && action.title !== undefined && <p>标题 · {change(before?.title, action.title, '')}</p>}
    {'color' in action && action.color && <p>颜色 · {change(before?.color, action.color, '')}</p>}
    {'presentation' in action && action.presentation && <p>显示 · {action.presentation === 'text-box' ? '文本框' : '文字卡片'}</p>}
    {('x' in action || 'y' in action) && (action.x !== undefined || action.y !== undefined) && <p>位置 · 横坐标 {change(before?.x, action.x, '保持')}，纵坐标 {change(before?.y, action.y, '保持')}</p>}
    {('width' in action || 'height' in action) && (action.width !== undefined || action.height !== undefined) && <p>尺寸 · 宽 {change(before?.width, action.width, '保持')}，高 {change(before?.height, action.height, '保持')}</p>}
    {before && ('text' in action || 'append' in action || 'edit' in action) && (action.text !== undefined || action.append !== undefined || action.edit) && <p>正文长度 · {before.textLength} → {action.edit ? before.textLength - action.edit.deleteCount + action.edit.insert.length : action.text?.length ?? before.textLength + (action.append?.length ?? 0)} 字符</p>}
    {'members' in action && action.members && <p>成员 · {action.members.map(name).join('、')}</p>}
    {('from' in action || 'to' in action) && <p>连接 · {action.from ? name(action.from) : '原起点'} → {action.to ? name(action.to) : '原终点'}</p>}
    {'line' in action && action.line && <p>线型 · {action.line === 'dashed' ? '虚线' : '实线'}</p>}
    {'label' in action && action.label !== undefined && <p>标签 · {action.label || '清空'}</p>}
    {'edit' in action && action.edit && <details open><summary>局部替换 · 修订 {action.edit.expectedRevision} · 位置 {action.edit.start} · 删除 {action.edit.deleteCount} 字符</summary><pre>{action.edit.insert}</pre></details>}
    {('text' in action || 'append' in action) && (action.text !== undefined || action.append !== undefined) && <details open>
      <summary>{action.append === undefined ? '正文全文' : '追加正文'}</summary><pre>{action.text ?? action.append}</pre>
    </details>}
  </>;
}
