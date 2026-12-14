import { useEffect, useState, useSyncExternalStore } from 'react';
import type { ViewClient } from '../../core/contracts.ts';
import { DEFAULT_ASSISTANT_COLOR, PALETTE_PREFERENCES_CHANGED, isAppearanceColor,
  type PalettePanelState, type PalettePreferencesPreview } from '../../protocols/appearance.ts';

/** Palette metadata supplies the default; document overrides remain owned by AI. */
export function useAssistantCardColor(client: ViewClient): string {
  const capabilityVersion = useSyncExternalStore(client.subscribeCapabilities, client.getCapabilityVersion, () => 0);
  const [color, setColor] = useState(DEFAULT_ASSISTANT_COLOR);
  const [preview, setPreview] = useState<string>();
  useEffect(() => {
    let current = true, sequence = 0;
    const refresh = () => {
      const id = ++sequence;
      void client.request<PalettePanelState>('palette.state@1').catch(() => undefined).then(state => {
        if (current && id === sequence) setColor(isAppearanceColor(state?.preferences.assistantBackground)
          ? state.preferences.assistantBackground : DEFAULT_ASSISTANT_COLOR);
      });
    };
    refresh();
    const stop = client.subscribeSignal(PALETTE_PREFERENCES_CHANGED, refresh);
    const stopPreview = client.subscribeSignal<PalettePreferencesPreview>('palette.preferences.preview', ({ payload }) => {
      setPreview(!payload.clear && isAppearanceColor(payload.assistantBackground) ? payload.assistantBackground : undefined);
    });
    return () => { current = false; stop(); stopPreview(); };
  }, [client, capabilityVersion]);
  return preview ?? color;
}
