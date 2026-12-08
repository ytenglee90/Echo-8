import { ConnectionLayer } from './ConnectionLayer.tsx';
import { ConnectionToolbarAction } from './ConnectionToolbarAction.tsx';
import { createConnectionsPlugin } from './model.ts';
import {ConnectionControlDialog} from './ConnectionControlDialog.tsx';

export const connectionsPlugin = createConnectionsPlugin(ConnectionLayer, ConnectionToolbarAction,ConnectionControlDialog);
