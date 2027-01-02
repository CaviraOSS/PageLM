import {
  getPlatformRuntimeInfo,
  invokeNative,
  isTauriRuntime,
  listenNativeEvent,
  PLATFORM_EVENTS,
} from './runtime.ts';
import {
  PlatformError,
  type GlobalShortcutAction,
  type ShortcutList,
  type ShortcutRegistration,
} from './types.ts';

export const SHORTCUT_ACTIONS: readonly GlobalShortcutAction[] = [
  'quick-summon',
  'new-chat',
  'quick-focus-timer',
  'toggle-low-resource',
];

export const DEFAULT_ACCELERATORS: Record<GlobalShortcutAction, string> = {
  'quick-summon': 'CommandOrControl+Shift+Space',
  'new-chat': 'CommandOrControl+Shift+N',
  'quick-focus-timer': 'CommandOrControl+Shift+F',
  'toggle-low-resource': 'CommandOrControl+Shift+L',
};

const MODIFIER_TOKENS = new Set([
  'commandorcontrol',
  'cmdorcontrol',
  'command',
  'cmd',
  'control',
  'ctrl',
  'alt',
  'option',
  'shift',
  'super',
  'meta',
]);

const NAMED_KEYS = new Set([
  'SPACE', 'ENTER', 'RETURN', 'TAB', 'ESCAPE', 'ESC', 'BACKSPACE', 'DELETE', 'INSERT',
  'HOME', 'END', 'PAGEUP', 'PAGEDOWN', 'UP', 'DOWN', 'LEFT', 'RIGHT', 'PERIOD', 'COMMA',
  'SLASH', 'BACKSLASH', 'MINUS', 'EQUAL', 'BRACKETLEFT', 'BRACKETRIGHT', 'BACKQUOTE',
  'SEMICOLON', 'QUOTE',
]);

export function validateShortcutAction(action: string): GlobalShortcutAction {
  if (!SHORTCUT_ACTIONS.includes(action as GlobalShortcutAction)) {
    throw new PlatformError('invalid_shortcut_action', 'shortcut action is not allowlisted');
  }
  return action as GlobalShortcutAction;
}

export function validateAccelerator(accelerator: string): string {
  if (typeof accelerator !== 'string' || accelerator.length === 0 || accelerator.length > 64) {
    throw new PlatformError('invalid_accelerator', 'accelerator must be 1-64 characters');
  }
  const parts = accelerator.split('+');
  if (parts.length < 2) {
    throw new PlatformError('invalid_accelerator', 'accelerator requires at least one modifier and a key');
  }
  const key = parts[parts.length - 1];
  const modifiers = parts.slice(0, -1);
  if (!modifiers.every(part => MODIFIER_TOKENS.has(part.toLowerCase()))) {
    throw new PlatformError('invalid_accelerator', 'accelerator contains an unsupported modifier');
  }
  let keyOk = false;
  if (key.length === 1) {
    keyOk = /^[A-Za-z0-9]$/.test(key);
  } else {
    const upper = key.toUpperCase();
    if (NAMED_KEYS.has(upper)) keyOk = true;
    else if (/^F([1-9]|1[0-9]|2[0-4])$/.test(upper)) keyOk = true;
  }
  if (!keyOk) {
    throw new PlatformError('invalid_accelerator', 'accelerator has an unsupported key');
  }
  return accelerator;
}

export function globalShortcutsSupported(): boolean {
  return isTauriRuntime() && getPlatformRuntimeInfo().capabilities.globalShortcuts;
}

export async function listGlobalShortcuts(): Promise<ShortcutList> {
  if (!globalShortcutsSupported()) {
    return { platform: 'web', supported: false, shortcuts: [] };
  }
  try {
    return await invokeNative<ShortcutList>('platform_shortcut_list');
  } catch {
    return { platform: 'unknown', supported: false, shortcuts: [] };
  }
}

/**
 * Register a global shortcut with conflict-safe fallback candidates on the
 * Rust side. Returns a structured registration result rather than throwing
 * when the OS/other apps own every candidate accelerator.
 */
export async function registerGlobalShortcut(
  action: GlobalShortcutAction,
  accelerator?: string,
): Promise<ShortcutRegistration> {
  const validAction = validateShortcutAction(action);
  if (accelerator !== undefined) validateAccelerator(accelerator);
  if (!globalShortcutsSupported()) {
    return {
      action: validAction,
      registered: false,
      accelerator: null,
      fallback: false,
      reason: 'global shortcuts are only available in the desktop native shell',
    };
  }
  return invokeNative<ShortcutRegistration>('platform_shortcut_register', {
    action: validAction,
    ...(accelerator !== undefined ? { accelerator } : {}),
  });
}

export async function unregisterGlobalShortcut(action: GlobalShortcutAction): Promise<ShortcutRegistration> {
  const validAction = validateShortcutAction(action);
  if (!globalShortcutsSupported()) {
    return {
      action: validAction,
      registered: false,
      accelerator: null,
      fallback: false,
      reason: 'global shortcuts are only available in the desktop native shell',
    };
  }
  return invokeNative<ShortcutRegistration>('platform_shortcut_unregister', { action: validAction });
}

/** Subscribe to global shortcut trigger events from the desktop shell. */
export async function onGlobalShortcut(
  handler: (action: GlobalShortcutAction) => void,
): Promise<() => void> {
  if (typeof handler !== 'function') {
    throw new PlatformError('invalid_handler', 'shortcut handler must be a function');
  }
  if (!globalShortcutsSupported()) return () => {};
  try {
    return await listenNativeEvent<{ action?: string }>(PLATFORM_EVENTS.shortcut, payload => {
      const action = typeof payload?.action === 'string' ? payload.action : '';
      if (!SHORTCUT_ACTIONS.includes(action as GlobalShortcutAction)) return;
      handler(action as GlobalShortcutAction);
    });
  } catch {
    return () => {};
  }
}
