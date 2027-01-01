const optInKey = 'pagelm.planner.browserNotifications';

export const notificationsSupported = () => typeof window !== 'undefined' && 'Notification' in window;

export const notificationPermission = (): NotificationPermission | 'unsupported' => {
  if (!notificationsSupported()) return 'unsupported';
  try { return Notification.permission; } catch { return 'unsupported'; }
};

export const notificationsOptedIn = () => {
  try { return localStorage.getItem(optInKey) === '1'; } catch { return false; }
};

export const setNotificationsOptedIn = (enabled: boolean) => {
  try {
    if (enabled) localStorage.setItem(optInKey, '1');
    else localStorage.removeItem(optInKey);
  } catch { /* storage may be disabled */ }
};

// Permission is only requested from an explicit click handler.
export async function enableBrowserNotifications(): Promise<{ ok: boolean; permission: NotificationPermission | 'unsupported'; message: string }> {
  if (!notificationsSupported()) return { ok: false, permission: 'unsupported', message: 'Browser notifications are not supported in this browser.' };
  try {
    const current = Notification.permission;
    const permission = current === 'granted' ? current : await Notification.requestPermission();
    if (permission === 'granted') {
      setNotificationsOptedIn(true);
      return { ok: true, permission, message: 'Browser notifications enabled for reminders and countdowns.' };
    }
    setNotificationsOptedIn(false);
    return { ok: false, permission, message: permission === 'denied' ? 'Notification permission was denied. You can re-enable it in browser site settings.' : 'Notification permission was not granted.' };
  } catch {
    return { ok: false, permission: notificationPermission(), message: 'Could not request notification permission.' };
  }
}

export function disableBrowserNotifications() {
  setNotificationsOptedIn(false);
}

export function showBrowserNotification(title: string, body: string, tag?: string) {
  if (!notificationsOptedIn() || !notificationsSupported()) return false;
  try {
    if (Notification.permission !== 'granted') return false;
    new Notification(title, { body, tag: tag || 'pagelm-reminder', icon: '/favicon.ico' });
    return true;
  } catch { return false; }
}
