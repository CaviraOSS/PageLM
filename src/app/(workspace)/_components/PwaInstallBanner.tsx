'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { isTauriRuntime } from '../../../modules/platform';
import { Icon } from './Icon';

interface BeforeInstallPromptEvent extends Event {
  readonly platforms?: string[];
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const PWA_SW_PREF_KEY = 'pagelm-pwa-sw';

type PwaState = {
  canInstall: boolean;
  installed: boolean;
  swEnabled: boolean;
  swActive: boolean;
  isNative: boolean;
};

let deferredPrompt: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

let state: PwaState = {
  canInstall: false,
  installed: false,
  swEnabled: true,
  swActive: false,
  isNative: false,
};

const SERVER_SNAPSHOT: PwaState = {
  canInstall: false,
  installed: false,
  swEnabled: true,
  swActive: false,
  isNative: false,
};

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): PwaState {
  return state;
}

function getServerSnapshot(): PwaState {
  return SERVER_SNAPSHOT;
}

async function syncServiceWorkerRegistration(enable: boolean): Promise<void> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator) || isTauriRuntime()) {
    return;
  }
  try {
    if (!enable) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        registrations.map(async (reg) => {
          reg.active?.postMessage({ type: 'CLEAR_CACHES' });
          await reg.unregister();
        }),
      );
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.filter((k) => k.startsWith('pagelm-')).map((k) => caches.delete(k)));
      }
      state = { ...state, swEnabled: false, swActive: false };
      emit();
      return;
    }

    const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    state = {
      ...state,
      swEnabled: true,
      swActive: Boolean(registration.active || registration.installing || registration.waiting),
    };
    emit();
  } catch {
    state = { ...state, swActive: false };
    emit();
  }
}

export async function setPwaServiceWorkerEnabled(enabled: boolean): Promise<void> {
  try {
    localStorage.setItem(PWA_SW_PREF_KEY, enabled ? 'enabled' : 'disabled');
  } catch {}
  state = { ...state, swEnabled: enabled };
  emit();
  await syncServiceWorkerRegistration(enabled);
}

export async function promptPwaInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!deferredPrompt) return 'unavailable';
  const promptEvent = deferredPrompt;
  deferredPrompt = null;
  state = { ...state, canInstall: false };
  emit();
  try {
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice.outcome === 'accepted') {
      state = { ...state, installed: true, canInstall: false };
      emit();
      return 'accepted';
    }
    return 'dismissed';
  } catch {
    return 'unavailable';
  }
}

export function PwaRuntimeController() {
  useEffect(() => {
    const native = isTauriRuntime();
    let swEnabled = true;
    try {
      swEnabled = localStorage.getItem(PWA_SW_PREF_KEY) !== 'disabled';
    } catch {}
    const standalone =
      window.matchMedia?.('(display-mode: standalone)').matches === true ||
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone);

    state = {
      ...state,
      isNative: native,
      installed: standalone,
      swEnabled: !native && swEnabled,
    };
    emit();

    if (native) return;

    const onBeforeInstall = (raw: Event) => {
      raw.preventDefault();
      deferredPrompt = raw as BeforeInstallPromptEvent;
      state = { ...state, canInstall: true };
      emit();
    };

    const onInstalled = () => {
      deferredPrompt = null;
      state = { ...state, installed: true, canInstall: false };
      emit();
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);

    if (swEnabled) {
      if (document.readyState === 'complete') {
        void syncServiceWorkerRegistration(true);
      } else {
        const onLoad = () => void syncServiceWorkerRegistration(true);
        window.addEventListener('load', onLoad, { once: true });
      }
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  return null;
}

export default function PwaInstallBanner({ onToast }: { onToast?: (text: string) => void }) {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const [busy, setBusy] = useState(false);

  const handleInstall = useCallback(async () => {
    setBusy(true);
    try {
      const outcome = await promptPwaInstall();
      if (outcome === 'accepted') onToast?.('PageLM installed as an app.');
      else if (outcome === 'dismissed') onToast?.('App install dismissed.');
    } finally {
      setBusy(false);
    }
  }, [onToast]);

  const handleToggleSw = useCallback(
    async (enabled: boolean) => {
      setBusy(true);
      try {
        await setPwaServiceWorkerEnabled(enabled);
        onToast?.(
          enabled
            ? 'Offline static shell cache enabled.'
            : 'Service worker unregistered and static shell cache cleared.',
        );
      } finally {
        setBusy(false);
      }
    },
    [onToast],
  );

  if (snapshot.isNative) return null;

  return (
    <div className="pwa-settings-card" data-pwa-settings="">
      <div className="pwa-settings-row">
        <div className="pwa-settings-copy">
          <strong>
            {snapshot.installed ? 'Installed as Web App (PWA)' : 'Progressive Web App'}
          </strong>
          <small>
            {snapshot.installed
              ? 'Running in standalone pure-black AMOLED shell mode.'
              : 'Cache static shell assets locally without intercepting live API or chat streams.'}
          </small>
        </div>
        {snapshot.canInstall && !snapshot.installed && (
          <button
            type="button"
            className="chat-link pwa-install-btn"
            data-action="pwa-install"
            disabled={busy}
            onClick={() => void handleInstall()}
          >
            <Icon name="download" size={15} />
            <span>Install App (PWA)</span>
          </button>
        )}
      </div>
      <label className="pwa-sw-toggle">
        <input
          type="checkbox"
          checked={snapshot.swEnabled}
          disabled={busy}
          onChange={(event) => void handleToggleSw(event.target.checked)}
        />
        <span>
          Cache static UI shell offline{snapshot.swActive ? ' · active' : ''}
        </span>
      </label>
    </div>
  );
}
