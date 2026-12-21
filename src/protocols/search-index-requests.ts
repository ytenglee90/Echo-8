/** Public owner request/state types; runtime validation stays with the owner. */
export interface SearchIndexStatus {
  state: 'idle' | 'building' | 'ready' | 'error';
  indexedSources: number;
  totalSources: number;
  approximateBytes: number;
  lastBuiltAt?: number;
  error?: string;
}
