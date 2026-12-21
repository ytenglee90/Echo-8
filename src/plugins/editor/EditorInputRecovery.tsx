import { useState,useSyncExternalStore } from 'react';
import type { ViewClient } from '../../core/contracts.ts';
import type { EditorInputReference } from '../../protocols/editor-input.ts';
import { EditorInputJournal } from './input-journal.ts';

export function EditorInputStatus({client,journal}:{client:ViewClient;journal:EditorInputJournal}) {
  useSyncExternalStore(journal.subscribe,journal.getVersion,journal.getVersion);
  return <>
    {journal.status==='saving' && <span role="status">正在保护未提交输入…</span>}
    {journal.status==='durable' && <span role="status">未提交输入已保存在本机</span>}
    {journal.status==='error' && <span role="alert">本机输入保护失败：{journal.error}</span>}
    {journal.recovered.length>0 && <button type="button" onClick={()=>void client.dispatch('editor.inputs.show@1')}>恢复未提交输入（{journal.recovered.length}）</button>}
  </>;
}

export function EditorInputRecovery({client,journal}:{client:ViewClient;journal:EditorInputJournal}) {
  useSyncExternalStore(journal.subscribe,journal.getVersion,journal.getVersion);
  const [pending,setPending]=useState(false),[error,setError]=useState(''),[discard,setDiscard]=useState<string>();
  if (!journal.recoveryOpen || !journal.recovered.length) return null;
  const restore=async(reference:EditorInputReference,mode:'source'|'copy')=>{
    setPending(true);setError('');
    try {
      await client.dispatch('editor.inputs.restore@1',{key:reference.key,token:reference.token,mode});
      if(client.isCommandAvailable('bookLibrary.enterCanvas')) await client.dispatch('bookLibrary.enterCanvas');
    } catch(error){setError(error instanceof Error?error.message:String(error));}
    finally{setPending(false);}
  };
  return <div className="editor-replace-backdrop"><section className="editor-replace-dialog" role="dialog" aria-modal="true" aria-labelledby="editor-input-recovery-title">
    <header><div><strong id="editor-input-recovery-title">发现未提交输入</strong><span>这些输入已保存在本机。可恢复到原节点，或另建文本保留两份内容。</span></div></header>
    {error && <p role="alert">{error}</p>}
    <div className="editor-replace-list">{journal.recovered.map(({record,input})=><article key={record.key}>
      <strong>{input.title}</strong><p>{input.body.slice(0,160)}</p>
      <button type="button" disabled={pending} onClick={()=>void restore(record,'source')}>恢复到原节点</button>
      <button type="button" disabled={pending} onClick={()=>void restore(record,'copy')}>恢复为新文本</button>
      {discard===record.key ? <>
        <button type="button" disabled={pending} onClick={()=>{setPending(true);void client.dispatch('editor.inputs.discard@1',{key:record.key,token:record.token}).catch(error=>setError(String(error))).finally(()=>{setPending(false);setDiscard(undefined);});}}>确认放弃这份输入</button>
        <button type="button" onClick={()=>setDiscard(undefined)}>保留输入</button>
      </> : <button type="button" disabled={pending} onClick={()=>setDiscard(record.key)}>放弃这份输入</button>}
    </article>)}</div>
    <footer><button type="button" disabled={pending} onClick={()=>void client.dispatch('editor.inputs.close@1')}>稍后处理</button></footer>
  </section></div>;
}
