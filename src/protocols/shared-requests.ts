/** Public owner request/state types; runtime validation stays with the owner. */
export interface ProfileIdPayload {
  profileId?: string;
}

export interface PersonalConnectionsPayload {
  configuration: Record<string, unknown>;
  apiKeys: Record<string, string>;
}

export type SessionKeyPayload = ProfileIdPayload & {
  apiKey: string;
};
