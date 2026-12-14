import { isRecord } from '../core/contracts.ts';

export interface ProfileIdPayload {
  profileId?: string;
}

export interface SessionKeyPayload extends ProfileIdPayload {
  apiKey: string;
}

export function isRequiredProfileIdPayload(value: unknown): value is { profileId: string } {
  return isRecord(value) && typeof value.profileId === 'string' && value.profileId.length > 0;
}

export function isOptionalProfileIdPayload(value: unknown): value is ProfileIdPayload {
  return value === undefined || (isRecord(value) &&
    (value.profileId === undefined || typeof value.profileId === 'string'));
}

export function isSessionKeyPayload(value: unknown): value is SessionKeyPayload {
  return isRecord(value) && typeof value.apiKey === 'string' && value.apiKey.length <= 4096 &&
    (value.profileId === undefined || typeof value.profileId === 'string');
}

/** Each provider normalizes the configuration with its own profile schema after admission. */
export interface PersonalConnectionsPayload {
  configuration: Record<string, unknown>;
  apiKeys: Record<string, string>;
}

export function isPersonalConnections(value: unknown): value is PersonalConnectionsPayload {
  return isRecord(value) && isRecord(value.configuration) && isRecord(value.apiKeys) &&
    Object.entries(value.apiKeys).every(([profileId, apiKey]) =>
      profileId.length <= 200 && typeof apiKey === 'string' && apiKey.length <= 4096);
}

export function resolveProfile<T extends { id: string }>(
  configuration: { profiles: readonly T[]; activeProfileId?: string },
  profileId?: string,
): T | undefined {
  const { profiles, activeProfileId } = configuration;
  const requested = profileId === undefined ? undefined : profiles.find(profile => profile.id === profileId);
  return requested ?? profiles.find(profile => profile.id === activeProfileId) ?? profiles[0];
}
