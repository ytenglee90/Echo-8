import type { PluginDefinition } from '../../core/contracts.ts';
import type { } from '../../protocols/book-library.ts';
import type { } from '../../protocols/cloud-sync.ts';
import type { } from '../../protocols/files.ts';
import { defineManifest } from '../manifest.ts';

export function createBookLibraryPlugin(homeView?: unknown): PluginDefinition {
  let open = true;
  return {
    manifest: defineManifest('book-library', '书库主页', {
      dependencies: ['cloud-sync', 'import-export'],
      commands: ['bookLibrary.show', 'bookLibrary.enterCanvas', 'bookLibrary.createLocal'],
      dispatches: [
        'cloudSync.prepareReconnect',
        'cloudSync.close',
        'cloudSync.disconnectProject',
        'cloudSync.install',
        'cloudSync.listProjects',
        'cloudSync.logout',
        'cloudSync.openProject',
        'cloudSync.renameProject',
        'cloudSync.requestDeleteProject',
        'cloudSync.upgrade',
        'file.cancelPendingOpen',
        'file.openProjectFromLibrary',
        'system.document.new',
      ],
      events: ['document.replaced'],
      queries: ['bookLibrary.state@1'],
      signals: ['bookLibrary.updated', 'cloudSync.updated', 'file.status'],
      asks: ['cloudSync.state', 'cloudSync.projects'],
      ui: ['book-library.home'],
      actions: ['book-library.open-action'],
      shortcuts: ['book-library.open-shortcut'],
      permissions: [
        'ui.welcome.contribute',
        'ui.action.register',
        'ui.shortcut.register',
        'persistence.manage',
      ],
    }),

    start(context) {
      open = true;
      context.queries.register({ type: 'bookLibrary.state@1', handle: () => ({ open }) });
      const setOpen = (next: boolean) => {
        open = next;
        if (next) context.ui.activateSurface('application.welcome', 'book-library.home', 'bookLibrary.enterCanvas');
        else context.ui.deactivateSurface('application.welcome', 'book-library.home');
        context.signals.emit('bookLibrary.updated', { open });
        return { result: { open } };
      };

      context.commands.register({
        type: 'bookLibrary.show',
        handle: async () => {
          await context.commands.invoke('cloudSync.close');
          await context.commands.invoke('file.cancelPendingOpen');
          return setOpen(true);
        },
      });
      context.commands.register({
        type: 'bookLibrary.enterCanvas',
        handle: () => setOpen(false),
      });
      context.commands.register({
        type: 'bookLibrary.createLocal',
        handle: async () => {
          await context.commands.invoke('file.cancelPendingOpen');
          await context.commands.invoke('cloudSync.disconnectProject');
          await context.commands.invoke('system.document.new');
          return setOpen(false);
        },
      });

      context.events.subscribe('document.replaced', () => {
        if (open) setOpen(false);
      });

      context.ui.contribute({
        id: 'book-library.home',
        slot: 'application.welcome',
        kind: 'view',
        label: 'Echo-8 书库',
        component: homeView,
      });
      context.ui.activateSurface('application.welcome', 'book-library.home', 'bookLibrary.enterCanvas');
      context.ui.action({
        id: 'book-library.open-action',
        label: '返回首页（书库）',
        command: 'bookLibrary.show',
        category: '文件',
        keywords: ['主页', '首页', '新建', '打开', '切换'],
        priority: -600,
      });
      context.ui.shortcut({
        id: 'book-library.open-shortcut',
        command: 'bookLibrary.show',
        label: '返回书库',
        category: '书籍',
      });
    },
  };
}
