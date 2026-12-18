/** Public owner request/state types; runtime validation stays with the owner. */
export interface ShortcutCenterState {
  open: boolean;
  overrides: import('../core/contracts.ts').ShortcutOverride[];
}
