import { invokeNative, isTauriRuntime } from './runtime.ts';
import type { NativeSetupInput, NativeSetupState } from './types.ts';

export async function nativeSetupStatus(): Promise<NativeSetupState | null> {
  if (!isTauriRuntime()) return null;
  try {
    return await invokeNative<NativeSetupState>('platform_setup_status');
  } catch {
    return {
      state: 'storage-error',
      setupCompleted: false,
      message: "PageLM couldn't check local setup. Try again or update the native app.",
    };
  }
}

export function completeNativeSetup(input?: NativeSetupInput): Promise<NativeSetupState> {
  return invokeNative<NativeSetupState>('platform_setup_complete', { input: input ?? null });
}

export interface NativeSetupLocations {
  config: string;
  data: string;
  files: string;
  settings: string;
}

export async function nativeSetupLocations(): Promise<NativeSetupLocations | null> {
  if (!isTauriRuntime()) return null;
  try {
    return await invokeNative<NativeSetupLocations>('platform_setup_locations');
  } catch {
    return null;
  }
}

export async function revealNativeSetupFolder(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  try {
    return await invokeNative<string>('platform_setup_reveal');
  } catch {
    return null;
  }
}
