import { type ComponentType,type ErrorInfo,type ReactNode,useMemo } from 'react';
import type { RegisteredShortcut,UIContribution,UISlot,ViewClient } from '../core/contracts.ts';
import type { ApplicationKernel } from '../core/kernel.ts';
import { Icon } from '../ui/Icon.tsx';
import { commandTooltip } from '../ui/shortcut-presentation.ts';
import { PluginBoundary } from './PluginBoundary.tsx';
type PluginView = ComponentType<{ client: ViewClient; renderSlot?: (slot: UISlot) => ReactNode }>;
export function TopContribution({
  kernel,
  contribution,
  shortcuts,
  onTrigger,
}: {
  kernel: ApplicationKernel;
  contribution: UIContribution & { owner: string };
  shortcuts: RegisteredShortcut[];
  onTrigger: (element: HTMLElement) => void;
}) {
  if (contribution.kind === 'button') {
    return (
      <button
        type="button"
        className={`toolbar-icon-button ${contribution.tone === 'primary' ? 'primary' : ''}`}
        aria-label={contribution.label}
        title={commandTooltip(contribution, shortcuts)}
        onPointerDown={contribution.preserveEditableFocus ? (event) => event.preventDefault() : undefined}
        onClick={(event) => {
          // Capture the return focus before opening a governed panel, except
          // for tools which explicitly preserve the editor selection.
          if (!contribution.preserveEditableFocus) {
            event.currentTarget.focus();
            onTrigger(event.currentTarget);
          }
          if (contribution.command) {
            void kernel.createViewClient(contribution.owner).dispatchDynamic(contribution.command, undefined);
          }
        }}
      >
        <Icon name={contribution.icon ?? 'more'} />
      </button>
    );
  }

  const View = contribution.component as PluginView | undefined;
  if (!View) return null;
  const client = kernel.createViewClient(contribution.owner);
  const reportError = (owner: string, error: Error, info: ErrorInfo) => {
    kernel.diagnostics.record('error', owner, 'Plugin UI crashed', { error: error.message, stack: info.componentStack });
  };
  return (
    <div
      className="ui-contribution-root"
      data-ui-contribution={`${contribution.owner}:${contribution.id}`}
    >
      <PluginBoundary owner={contribution.owner} onError={reportError}>
        <View client={client} renderSlot={(slot) => <ApplicationSlot kernel={kernel} slot={slot} />} />
      </PluginBoundary>
    </div>
  );
}
export function ApplicationSlot({ kernel, slot }: { kernel: ApplicationKernel; slot: UISlot }) {
  const contributions = kernel.listUI(slot).filter((item) => item.kind !== 'button');
  const clients = useMemo(
    () => new Map(contributions.map((item) => [item.owner, kernel.createViewClient(item.owner)])),
    [contributions, kernel],
  );
  const reportError = (owner: string, error: Error, info: ErrorInfo) => {
    kernel.diagnostics.record('error', owner, 'Plugin UI crashed', { error: error.message, stack: info.componentStack });
  };

  return contributions.map((contribution) => {
    const View = contribution.component as PluginView | undefined;
    if (!View) return null;
    return (
      <div
        className="ui-contribution-root"
        data-ui-contribution={`${contribution.owner}:${contribution.id}`}
        data-ui-slot={slot}
        key={`${contribution.owner}:${contribution.id}`}
      >
        <PluginBoundary
          owner={contribution.owner}
          onError={reportError}
        >
          <View
            client={clients.get(contribution.owner)!}
            renderSlot={(embeddedSlot) => <ApplicationSlot kernel={kernel} slot={embeddedSlot} />}
          />
        </PluginBoundary>
      </div>
    );
  });
}
export function ApplicationToolbar({ kernel }: { kernel: ApplicationKernel }) {
  return kernel.listUI('top.primary').map(contribution => <TopContribution key={contribution.owner + ':' + contribution.id} kernel={kernel} contribution={contribution} shortcuts={kernel.ui.listShortcuts()} onTrigger={() => { }} />);
}
