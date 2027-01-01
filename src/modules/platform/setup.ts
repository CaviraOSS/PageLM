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
