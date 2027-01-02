import { getNotificationConstructor, getRuntimeWindow } from './globals.ts';

import { invokeNative, isTauriRuntime } from './runtime.ts';
import {
  PlatformError,
  type NotificationOptions,
  type NotificationResult,
} from './types.ts';

export type NotificationPermission =
  | 'granted'
  | 'denied'
  | 'prompt'
  | 'prompt-with-rationale'
  | 'unsupported';

function normalizePermission(value: unknown): NotificationPermission {
  if (typeof value !== 'string') return 'unsupported';
  const normalized = value.toLowerCase().replace(/_/g, '-');
  if (normalized === 'granted') return 'granted';
  if (normalized === 'denied') return 'denied';
  if (normalized === 'prompt') return 'prompt';
  if (normalized === 'promptwithrationale' || normalized === 'prompt-with-rationale') return 'prompt-with-rationale';
  if (normalized === 'default') return 'prompt';
  return 'unsupported';
}

function validateNotification(options: NotificationOptions): NotificationOptions {
  if (!options || typeof options !== 'object') {
    throw new PlatformError('invalid_notification', 'notification options are required');
  }
  const title = typeof options.title === 'string' ? options.title.trim() : '';
  const body = typeof options.body === 'string' ? options.body.trim() : '';
  if (!title || title.length > 128) {
    throw new PlatformError('invalid_notification', 'notification title must be 1-128 characters');
  }
  if (!body || body.length > 512) {
    throw new PlatformError('invalid_notification', 'notification body must be 1-512 characters');
  }
  for (const char of title) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 0x20 || code === 0x7f) {
      throw new PlatformError('invalid_notification', 'notification title contains control characters');
    }
  }
  for (const char of body) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 0x20 && char !== '\n' && char !== '\t') {
      throw new PlatformError('invalid_notification', 'notification body contains control characters');
    }
    if (code === 0x7f) {
      throw new PlatformError('invalid_notification', 'notification body contains control characters');
    }
  }
  if (options.tag !== undefined) {
    if (typeof options.tag !== 'string' || options.tag.length > 64 || !/^[A-Za-z0-9._-]+$/.test(options.tag)) {
      throw new PlatformError('invalid_notification', 'notification tag is invalid');
    }
  }
  return {
    title,
    body,
    tag: options.tag,
    silent: Boolean(options.silent),
  };
}

export async function getNotificationPermission(request = false): Promise<NotificationPermission> {
  if (isTauriRuntime()) {
    try {
      const value = await invokeNative<string>('platform_notification_permission', {
        request,
      });
      return normalizePermission(value);
    } catch {
      // Fall through to browser notification permission handling.
    }
  }
  const ctor = getNotificationConstructor();
  if (!ctor) return 'unsupported';
  const current = normalizePermission(ctor.permission ?? 'default');
  if (request && current !== 'granted' && current !== 'denied' && typeof ctor.requestPermission === 'function') {
    try {
      return normalizePermission(await ctor.requestPermission());
    } catch {
      return 'denied';
    }
  }
  return current;
}

export async function notify(options: NotificationOptions): Promise<NotificationResult> {
  const payload = validateNotification(options);
  if (isTauriRuntime()) {
    try {
      let permission = await invokeNative<string>('platform_notification_permission', { request: false });
      let normalized = normalizePermission(permission);
      if (normalized === 'prompt' || normalized === 'prompt-with-rationale') {
        permission = await invokeNative<string>('platform_notification_permission', { request: true });
        normalized = normalizePermission(permission);
      }
      if (normalized === 'granted') {
        await invokeNative('platform_notify', {
          request: { title: payload.title, body: payload.body },
        });
        return { delivered: true, method: 'native', permission: 'granted' };
      }
      if (normalized === 'denied') {
        return { delivered: false, method: 'unavailable', permission: 'denied' };
      }
    } catch {
      // Fall through to browser Notification API fallback.
    }
  }
  const ctor = getNotificationConstructor();
  const win = getRuntimeWindow();
  const apiCtor = typeof ctor === 'function' ? ctor : win?.Notification;
  if (typeof apiCtor !== 'function') {
    return { delivered: false, method: 'unavailable', permission: 'unsupported' };
  }
  let permission = normalizePermission(apiCtor.permission ?? 'default');
  if (permission !== 'granted' && permission !== 'denied') {
    if (typeof apiCtor.requestPermission === 'function') {
      try {
        permission = normalizePermission(await apiCtor.requestPermission());
      } catch {
        permission = 'denied';
      }
    } else {
      permission = 'denied';
    }
  }
  if (permission !== 'granted') {
    return { delivered: false, method: 'unavailable', permission };
  }
  try {
    new apiCtor(payload.title, {
      body: payload.body,
      tag: payload.tag,
      silent: payload.silent,
    });
    return { delivered: true, method: 'web-notification', permission: 'granted' };
  } catch (error) {
    throw new PlatformError('notification_failed', 'Web notification could not be shown', error);
  }
}

export const notifications = {
  permission: getNotificationPermission,
  notify,
};
