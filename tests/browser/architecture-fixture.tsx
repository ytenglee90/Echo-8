import { useEffect,useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../app/globals.css';
import { InfiniteCanvasRuntime } from '../../src/app/InfiniteCanvasRuntime.tsx';
import { openIndexedDBPersistenceStore } from '../../src/core/indexeddb-persistence-store.ts';
import { ApplicationKernel } from '../../src/core/kernel.ts';
import { builtInPlugins } from '../../src/plugins/index.ts';
import type { ProjectSource } from '../../src/protocols/files.ts';
import { DEFAULT_APPLICATION_SHELL } from '../../src/shell/InfiniteCanvasShell.tsx';
import type { ApplicationShellV1,ShellLayoutPropsV1 } from '../../src/shell/contracts.ts';
import { TaskNoticeCenter } from '../../src/shell/TaskNoticeCenter.tsx';
import { kernelPersistenceScenario } from '../helpers/kernel-persistence-scenario.ts';
import { persistenceStoreContract } from '../helpers/persistence-store-contract.ts';
import { markdownProjectionContract } from './markdown-projection-contract.ts';

function AlternateShell({kernel,themeStyle,themeMode,renderSlot}:ShellLayoutPropsV1) {
  return <main className="application-shell" data-alternate-shell="true" data-theme={themeMode}
    data-right-editor-open={kernel.ui.topSurface(['right.editor'])?'true':'false'}
    data-right-primary-open={kernel.ui.topSurface(['right.primary'])?'true':'false'}
    style={{...themeStyle,gridTemplateColumns:'minmax(320px, 34vw) minmax(0, 1fr)'}}>
    <header className="top-bar" style={{gridColumn:'1 / -1'}}><nav className="primary-actions" aria-label="替代工具栏">{renderSlot('top.primary')}</nav></header>
    <aside className="right-rail" style={{gridColumn:1,gridRow:2}}>{renderSlot('right.editor')}{renderSlot('right.primary')}</aside>
    <section className="canvas-host" style={{gridColumn:2,gridRow:2}}>
      {renderSlot('canvas.background')}{renderSlot('canvas.groups')}{renderSlot('canvas.connections')}{renderSlot('canvas.content')}{renderSlot('canvas.selection')}
      <div className="canvas-navigation-layer">{renderSlot('canvas.navigation')}
        <div className="application-status" aria-live="polite">{renderSlot('bottom.status')}</div>
      </div>
    </section>
    <div className="welcome-layer">{renderSlot('application.welcome')}</div>
    <div className="floating-layer">{renderSlot('overlay.floating')}</div>
    <div className="modal-layer">{renderSlot('overlay.modal')}{renderSlot('command.palette')}</div>
    <div className="task-notice-layer"><TaskNoticeCenter scheduler={kernel.tasks} persistence={kernel.persistence} client={kernel.createViewClient('core.shell')}/></div>
  </main>;
}
const alternate:ApplicationShellV1={version:1,id:'alternative',View:AlternateShell};
const kernel=new ApplicationKernel(builtInPlugins,{persistenceLaunchPolicy:'memory-only'});
const createKernel=()=>kernel;
const openCase=(id:string)=>()=>openIndexedDBPersistenceStore('echo8-contract-'+id);
let swap:(alternate:boolean)=>void=()=>{};
export const architectureFixture={
  swap:(value:boolean)=>swap(value),
  snapshot:async()=>({source:await kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test'),
    history:await kernel.router.ask('history.state',undefined,'core.test'),identity:await kernel.router.ask('system.document.revision',undefined,'core.test')}),
  stopAssist:async()=>{await kernel.plugins.stop('text-assist');return kernel.resources.count('text-assist');},
  startAssist:async()=>{await kernel.plugins.start('text-assist');return kernel.resources.count('text-assist');},
  storageContract:()=>persistenceStoreContract(openCase(crypto.randomUUID())),
  recoveryContract:()=>kernelPersistenceScenario(openCase(crypto.randomUUID())),
  markdownProjectionContract: () => markdownProjectionContract(kernel.createViewClient('editor')),
  moduleSurfaces: () => ({
    toolbar: kernel.ui.list('top.primary').filter(item => item.kind === 'button').map(item => ({ owner: item.owner, label: item.label })),
    status: kernel.ui.list('bottom.status').map(item => ({ owner: item.owner, id: item.id })),
    pages: kernel.ui.listSettingsPages().map(item => ({ owner: item.owner, id: item.id, command: item.settings!.openCommand })),
  }),
  openModulePage: (owner: string, id: string) => {
    const page = kernel.ui.listSettingsPages().find(item => item.owner === owner && item.id === id);
    if (!page) throw new Error('Unknown module settings page');
    return kernel.createViewClient(owner).dispatchDynamic(page.settings!.openCommand);
  },
};
declare global { interface Window { __echo8Architecture: typeof architectureFixture } }
window.__echo8Architecture=architectureFixture;
function Fixture() {
  const [other,setOther]=useState(false);
  useEffect(()=>{swap=setOther;return()=>{swap=()=>{};};},[]);
  return <InfiniteCanvasRuntime createKernel={createKernel} shell={other?alternate:DEFAULT_APPLICATION_SHELL}/>;
}
createRoot(document.getElementById('root')!).render(<Fixture/>);
