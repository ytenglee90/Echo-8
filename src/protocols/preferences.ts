export interface PersonalPreferenceReadRequest {
  key: string;
}

/** Owner-scoped opaque preferences must be decoded by their owning domain. */
export interface PersonalPreferenceReadReceipt {
  version: 1;
  key: string;
  value: unknown;
}

export interface PersonalPreferenceWriteRequest extends PersonalPreferenceReadRequest {
  value: unknown;
}
