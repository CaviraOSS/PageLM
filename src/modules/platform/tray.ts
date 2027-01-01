import {
  getPlatformRuntimeInfo,
  invokeNative,
  isTauriRuntime,
  listenNativeEvent,
  PLATFORM_EVENTS,
} from './runtime.ts';
import { PlatformError, type TrayAction, type TrayState } from './types.ts';

const TRAY_ACTIONS: ReadonlySet<string> = new Set([
  'open',
  'new-chat',
  'quick-focus-timer',
  'toggle-low-resource',
  'quit',
]);

export function traySupported(): boolean {
  return isTauriRuntime() && getPlatformRuntimeInfo().capabilities.systemTray;
}

export async function updateTrayState(state: TrayState): Promise<{ updated: boolean; reason?: string }> {
  if (!state || typeof state !== 'object') {
    throw new PlatformError('invalid_tray_state', 'tray state is required');
  }
  if (state.tooltip !== undefined) {
    if (typeof state.tooltip !== 'string' || state.tooltip.length === 0 || state.tooltip.length > 64) {
      throw new PlatformError('invalid_tray_state', 'tray tooltip must be 1-64 characters');
    }
    for (const char of state.tooltip) {
      const code = char.codePointAt(0) ?? 0;
      if (code < 0x20 || code === 0x7f) {
        throw new PlatformError('invalid_tray_state', 'tray tooltip contains control characters');
      }
    }
  }
  if (state.lowResource !== undefined && typeof state.lowResource !== 'boolean') {
    throw new PlatformError('invalid_tray_state', 'lowResource must be a boolean');
  }
  if (state.focusTimerActive !== undefined && typeof state.focusTimerActive !== 'boolean') {
    throw new PlatformError('invalid_tray_state', 'focusTimerActive must be a boolean');
  }
  if (!traySupported()) {
    return { updated: false, reason: 'system tray is only available in the desktop native shell' };
  }
  try {
    await invokeNative('platform_tray_update', {
      request: {
        ...(state.lowResource !== undefined ? { lowResource: state.lowResource } : {}),
        ...(state.focusTimerActive !== undefined ? { focusTimerActive: state.focusTimerActive } : {}),
        ...(state.tooltip !== undefined ? { tooltip: state.tooltip } : {}),
      },
    });
    return { updated: true };
  } catch (error) {
    return { updated: false, reason: error instanceof Error ? error.message : 'tray update failed' };
  }
}

/** Subscribe to tray menu actions. Returns a no-op cleanup outside desktop Tauri. */
export async function onTrayAction(handler: (action: TrayAction) => void): Promise<() => void> {
  if (typeof handler !== 'function') {
    throw new PlatformError('invalid_handler', 'tray action handler must be a function');
  }
  if (!traySupported()) return () => {};
  try {
    return await listenNativeEvent<{ action?: string }>(PLATFORM_EVENTS.trayAction, payload => {
      const action = typeof payload?.action === 'string' ? payload.action : '';
      if (!TRAY_ACTIONS.has(action)) return;
      handler(action as TrayAction);
    });
  } catch {
    return () => {};
  }
}
