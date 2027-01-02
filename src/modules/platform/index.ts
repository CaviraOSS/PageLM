// Shared platform facade for PageLM. Zero business logic lives here: adapters
// provide capability detection and native/web bridges for all 11 integrations
// plus total application memory telemetry.

export * from './types.ts';
export * from './runtime.ts';
export * from './setup.ts';
export * from './url-policy.ts';
export * from './deep-link.ts';
export * from './file-picker.ts';
export * from './file-access.ts';
export * from './drag-drop.ts';
export * from './credentials.ts';
export * from './notifications.ts';
export * from './tray.ts';
export * from './shortcuts.ts';
export * from './share.ts';
export * from './external-links.ts';
export * from './window-controls.ts';
export * from './memory.ts';

import { buildDeepLink, deepLinkDestination, parseDeepLink } from './deep-link.ts';
import { credentialStatus, deleteProviderKey, deleteSecret, fetchServerVaultOverview, getProviderKey, getSecret, saveProviderKey, setSecret } from './credentials.ts';
import { subscribeDragAndDrop, dragDropSupported } from './drag-drop.ts';
import { downloadBlob, downloadTextFile, grantPaths, listDirectory, readFileBase64, readFileText, statPath, writeFileBase64, writeFileText } from './file-access.ts';
import { pickDirectory, pickFiles, pickSaveLocation } from './file-picker.ts';
import { openExternalUrl } from './external-links.ts';
import { formatBytes, getMemoryTelemetry, measureNativeMemory, measureWebMemory } from './memory.ts';
import { getNotificationPermission, notify } from './notifications.ts';
import { getPlatformRuntimeInfo, initializePlatformRuntime, isTauriRuntime, listenNativeEvent, invokeNative, PLATFORM_EVENTS, resetPlatformRuntimeCache } from './runtime.ts';
import { completeNativeSetup, nativeSetupLocations, nativeSetupStatus, revealNativeSetupFolder } from './setup.ts';
import { onGlobalShortcut, registerGlobalShortcut, unregisterGlobalShortcut, listGlobalShortcuts, globalShortcutsSupported, DEFAULT_ACCELERATORS } from './shortcuts.ts';
import { shareContent } from './share.ts';
import { onTrayAction, traySupported, updateTrayState } from './tray.ts';
import { validateExternalUrl } from './url-policy.ts';
import { TITLEBAR_DRAG_ATTRIBUTE, titlebarDragRegionProps, windowControls } from './window-controls.ts';

export const platform = {
  setup: {
    status: nativeSetupStatus,
    complete: completeNativeSetup,
    locations: nativeSetupLocations,
    reveal: revealNativeSetupFolder,
  },
  runtime: {
    isTauri: isTauriRuntime,
    info: getPlatformRuntimeInfo,
    initialize: initializePlatformRuntime,
    resetCache: resetPlatformRuntimeCache,
    invoke: invokeNative,
    listen: listenNativeEvent,
    events: PLATFORM_EVENTS,
  },
  deepLinks: {
    parse: parseDeepLink,
    build: buildDeepLink,
    destination: deepLinkDestination,
  },
  files: {
    pick: pickFiles,
    pickDirectory,
    pickSaveLocation,
    grant: grantPaths,
    readText: readFileText,
    readBase64: readFileBase64,
    writeText: writeFileText,
    writeBase64: writeFileBase64,
    list: listDirectory,
    stat: statPath,
    downloadBlob,
    downloadTextFile,
    dragDropSupported,
    subscribeDragDrop: subscribeDragAndDrop,
  },
  credentials: {
    status: credentialStatus,
    setSecret,
    getSecret,
    deleteSecret,
    saveProviderKey,
    getProviderKey,
    deleteProviderKey,
    overview: fetchServerVaultOverview,
  },
  notifications: {
    permission: getNotificationPermission,
    notify,
  },
  tray: {
    supported: traySupported,
    onAction: onTrayAction,
    update: updateTrayState,
  },
  shortcuts: {
    supported: globalShortcutsSupported,
    defaults: DEFAULT_ACCELERATORS,
    list: listGlobalShortcuts,
    register: registerGlobalShortcut,
    unregister: unregisterGlobalShortcut,
    onAction: onGlobalShortcut,
  },
  share: {
    share: shareContent,
  },
  externalLinks: {
    validate: validateExternalUrl,
    open: openExternalUrl,
  },
  window: {
    controls: windowControls,
    dragRegionAttribute: TITLEBAR_DRAG_ATTRIBUTE,
    dragRegionProps: titlebarDragRegionProps,
  },
  memory: {
    measure: getMemoryTelemetry,
    measureNative: measureNativeMemory,
    measureWeb: measureWebMemory,
    formatBytes,
  },
} as const;
