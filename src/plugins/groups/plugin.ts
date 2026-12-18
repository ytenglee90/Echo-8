import { lazy } from 'react';
import { createGroupsPlugin } from './model.ts';

const GroupActions = lazy(() => import('./GroupActions.tsx').then(module => ({ default: module.GroupActions })));
const GroupLayer = lazy(() => import('./GroupLayer.tsx').then(module => ({ default: module.GroupLayer })));
const GroupMembershipPanel = lazy(() => import('./GroupMembershipPanel.tsx').then(module => ({ default: module.GroupMembershipPanel })));

export const groupsPlugin = createGroupsPlugin(GroupLayer, GroupActions, GroupMembershipPanel);
