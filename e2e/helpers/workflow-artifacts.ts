import type {Page} from '@playwright/test';
import {parseProject} from '../../src/plugins/import-export/codec.ts';
import type {CollaborationRun} from '../../src/protocols/ai-collaboration.ts';
export async function exportLifecycleBook(page:Page){
 await page.getByRole('button',{name:'命令面板',exact:true}).click();const panel=page.getByRole('dialog',{name:'命令面板',exact:true});await panel.getByRole('textbox',{name:'搜索命令'}).fill('另存本地副本');
 const pending=page.waitForEvent('download');await panel.getByRole('option',{name:/^另存本地副本/u}).click();const stream=await(await pending).createReadStream(),chunks:Buffer[]=[];for await(const chunk of stream)chunks.push(Buffer.from(chunk));return Buffer.concat(chunks);
}
export async function lifecycleRun(bytes:Buffer){const project=await parseProject(new Blob([new Uint8Array(bytes)]));const ns=project.document.namespaces.aiCollaboration!;return ns['run:'+ns.latestRunId] as CollaborationRun;}
