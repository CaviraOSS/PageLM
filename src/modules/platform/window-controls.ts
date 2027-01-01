import { getRuntimeDocument, getRuntimeWindow } from './globals.ts';
import { getPlatformRuntimeInfo, invokeNative, isTauriRuntime } from './runtime.ts';
import { PlatformError, type WindowAction, type WindowState } from './types.ts';

export const TITLEBAR_DRAG_ATTRIBUTE = 'data-tauri-drag-region';

const WINDOW_ACTIONS: ReadonlySet<string> = new Set([
  'minimize',
  'toggle-maximize',
  'maximize',
  'unmaximize',
  'close',
  'fullscreen',
  'focus',
  'show',
  'hide',
  'start-dragging',
  'state',
]);

const EMPTY_STATE: WindowState = {
  maximized: false,
  fullscreen: false,
  focused: true,
  minimized: false,
  visible: true,
};

export function windowControlsSupported(): boolean {
  return isTauriRuntime() && getPlatformRuntimeInfo().capabilities.windowControls;
}

export function titlebarDragRegionProps(): Record<string, string> {
  return { [TITLEBAR_DRAG_ATTRIBUTE]: '' };
}

async function browserFullscreenState(): Promise<WindowState> {
  const doc = getRuntimeDocument();
  return {
    ...EMPTY_STATE,
    fullscreen: Boolean(doc?.fullscreenElement),
  };
}

async function invokeWindowAction(action: WindowAction, value?: boolean): Promise<WindowState> {
  if (!WINDOW_ACTIONS.has(action)) {
    throw new PlatformError('invalid_window_action', 'window action is not allowlisted');
  }
  if (!windowControlsSupported()) {
    throw new PlatformError('window_controls_unavailable', 'Native window controls require the desktop Tauri shell');
  }
  return invokeNative<WindowState>('platform_window_control', {
    action,
    ...(value !== undefined ? { value } : {}),
  });
}

/**
 * Native window controls for the single primary WebView, with browser
 * fallbacks (fullscreen + close) where the browser permits them.
 */
export const windowControls = {
  supported(): boolean {
    return windowControlsSupported();
  },
  async state(): Promise<WindowState> {
    if (windowControlsSupported()) return invokeWindowAction('state');
    return browserFullscreenState();
  },
  async minimize(): Promise<WindowState> {
    if (!windowControlsSupported()) return browserFullscreenState();
    return invokeWindowAction('minimize');
  },
  async toggleMaximize(): Promise<WindowState> {
    if (!windowControlsSupported()) return browserFullscreenState();
    return invokeWindowAction('toggle-maximize');
  },
  async maximize(): Promise<WindowState> {
    if (!windowControlsSupported()) return browserFullscreenState();
    return invokeWindowAction('maximize');
  },
  async unmaximize(): Promise<WindowState> {
    if (!windowControlsSupported()) return browserFullscreenState();
    return invokeWindowAction('unmaximize');
  },
  async close(): Promise<boolean> {
    if (windowControlsSupported()) {
      await invokeWindowAction('close');
      return true;
    }
    const win = getRuntimeWindow();
    if (win?.close) {
      win.close();
      return true;
    }
    return false;
  },
  async setFullscreen(fullscreen: boolean): Promise<WindowState> {
    if (typeof fullscreen !== 'boolean') {
      throw new PlatformError('invalid_window_state', 'fullscreen must be a boolean');
    }
    if (windowControlsSupported()) return invokeWindowAction('fullscreen', fullscreen);
    const doc = getRuntimeDocument();
    try {
      if (fullscreen) {
        if (typeof doc?.documentElement?.requestFullscreen === 'function') {
          await doc.documentElement.requestFullscreen();
        }
      } else if (doc?.fullscreenElement && typeof doc.exitFullscreen === 'function') {
        await doc.exitFullscreen();
      }
    } catch (error) {
      throw new PlatformError('fullscreen_failed', 'Fullscreen could not be changed', error);
    }
    return browserFullscreenState();
  },
  async toggleFullscreen(): Promise<WindowState> {
    const current = windowControlsSupported() ? await invokeWindowAction('state') : await browserFullscreenState();
    return windowControls.setFullscreen(!current.fullscreen);
  },
  async focus(): Promise<WindowState> {
    if (!windowControlsSupported()) return browserFullscreenState();
    return invokeWindowAction('focus');
  },
  async show(): Promise<WindowState> {
    if (!windowControlsSupported()) return browserFullscreenState();
    return invokeWindowAction('show');
  },
  async hide(): Promise<WindowState> {
    if (!windowControlsSupported()) return browserFullscreenState();
    return invokeWindowAction('hide');
  },
  async startDragging(): Promise<boolean> {
    if (!windowControlsSupported()) return false;
    await invokeWindowAction('start-dragging');
    return true;
  },
};
