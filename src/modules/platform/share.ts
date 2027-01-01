import { getRuntimeNavigator } from './globals.ts';
import { invokeNative, isTauriRuntime, getPlatformRuntimeInfo } from './runtime.ts';
import { PlatformError, type ShareRequest, type ShareResult } from './types.ts';
import { validateExternalUrl } from './url-policy.ts';

const MAX_TITLE_LENGTH = 128;
const MAX_TEXT_LENGTH = 4000;

function validateShareRequest(request: ShareRequest): { title: string; text: string; url: string; combined: string } {
  if (!request || typeof request !== 'object') {
    throw new PlatformError('invalid_share', 'share content is required');
  }
  const title = typeof request.title === 'string' ? request.title.trim() : '';
  const text = typeof request.text === 'string' ? request.text.trim() : '';
  const url = typeof request.url === 'string' ? request.url.trim() : '';
  if (title.length > MAX_TITLE_LENGTH) {
    throw new PlatformError('invalid_share', 'share title is too long');
  }
  if (text.length > MAX_TEXT_LENGTH) {
    throw new PlatformError('invalid_share', 'share text is too long');
  }
  for (const value of [title, url]) {
    for (const char of value) {
      const code = char.codePointAt(0) ?? 0;
      if (code < 0x20 || code === 0x7f) {
        throw new PlatformError('invalid_share', 'share content contains control characters');
      }
    }
  }
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if ((code < 0x20 && char !== '\n' && char !== '\t') || code === 0x7f) {
      throw new PlatformError('invalid_share', 'share text contains control characters');
    }
  }
  if (url) {
    if (url.length > 2048) throw new PlatformError('invalid_share', 'share URL is too long');
    const validation = validateExternalUrl(url);
    if (!validation.valid || validation.scheme !== 'https') {
      throw new PlatformError('invalid_share', 'share URL must be a valid https:// URL');
    }
  }
  const parts = [title, text, url].filter(Boolean);
  if (parts.length === 0) {
    throw new PlatformError('invalid_share', 'share content is empty');
  }
  const combined = parts.join('\n');
  if (combined.length > MAX_TEXT_LENGTH) {
    throw new PlatformError('invalid_share', 'share content is too long');
  }
  return { title, text, url, combined };
}

export function canUseWebShare(): boolean {
  return typeof getRuntimeNavigator()?.share === 'function';
}

export function canUseClipboard(): boolean {
  return typeof getRuntimeNavigator()?.clipboard?.writeText === 'function';
}

/**
 * Native Android/iOS (and macOS/Windows) share sheet via the Rust share
 * bridge, then Web Share API, then clipboard fallback.
 */
export async function shareContent(request: ShareRequest): Promise<ShareResult> {
  const { title, text, url, combined } = validateShareRequest(request);
  if (isTauriRuntime()) {
    const runtime = getPlatformRuntimeInfo();
    if (runtime.capabilities.mobileShareSheet || runtime.isMobile) {
      try {
        const result = await invokeNative<ShareResult>('platform_share', {
          request: { title, text, url },
        });
        if (result?.shared) {
          return { shared: true, method: 'native' };
        }
      } catch {
        // Fall back to Web Share / clipboard below.
      }
    }
  }
  const nav = getRuntimeNavigator();
  if (typeof nav?.share === 'function') {
    try {
      await nav.share({ title: title || undefined, text: text || undefined, url: url || undefined });
      return { shared: true, method: 'web-share' };
    } catch (error) {
      const name = (error as { name?: string } | null)?.name;
      if (name === 'AbortError') {
        return { shared: false, method: 'web-share', reason: 'cancelled' };
      }
    }
  }
  if (typeof nav?.clipboard?.writeText === 'function') {
    try {
      await nav.clipboard.writeText(combined);
      return { shared: true, method: 'clipboard' };
    } catch {
      // Fall through to unavailable.
    }
  }
  return {
    shared: false,
    method: 'unavailable',
    reason: 'No native share sheet, Web Share API or clipboard is available',
  };
}

export const share = {
  canUseNative: () => isTauriRuntime() && getPlatformRuntimeInfo().capabilities.mobileShareSheet,
  canUseWebShare,
  canUseClipboard,
  share: shareContent,
};
