/** Public owner request/state types; runtime validation stays with the owner. */
export interface CreateGroupPayload {
  title?: string;
}

export interface GroupMembershipPayload {
  groupId: string;
  nodeIds: string[];
}

export interface GroupIdPayload {
  id: string;
}
