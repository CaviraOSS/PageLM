import { getRuntimeWindow } from './globals.ts';
import { invokeNative, isTauriRuntime } from './runtime.ts';
import { PlatformError, type ExternalUrlValidation } from './types.ts';
import { isAllowedExternalUrl, validateExternalUrl } from './url-policy.ts';

export { isAllowedExternalUrl, validateExternalUrl };

export interface OpenExternalResult {
  opened: boolean;
  url: string;
  method: 'native' | 'window';
}

/**
 * Open an external URL through the restricted opener. Only https:// and
 * mailto: URLs pass validation; the Rust command re-validates before handing
 * the URL to the OS browser/mail client.
 */
export async function openExternalUrl(raw: string): Promise<OpenExternalResult> {
  const validation: ExternalUrlValidation = validateExternalUrl(raw);
  if (!validation.valid) {
    throw new PlatformError('invalid_external_url', validation.reason ?? 'external URL is not allowed');
  }
  if (isTauriRuntime()) {
    const normalized = await invokeNative<string>('platform_open_external', { url: validation.url });
    return { opened: true, url: normalized, method: 'native' };
  }
  const win = getRuntimeWindow();
  if (win?.open) {
    win.open(validation.url, '_blank', 'noopener,noreferrer');
    return { opened: true, url: validation.url, method: 'window' };
  }
  throw new PlatformError('external_open_unavailable', 'No external URL opener is available in this runtime');
}

export function canOpenExternalUrl(raw: string): boolean {
  return validateExternalUrl(raw).valid;
}
