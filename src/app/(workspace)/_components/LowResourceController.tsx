'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import {
  formatBytes,
  formatMemorySnapshot,
  getMemoryTelemetry,
  getPlatformRuntimeInfo,
  type MemorySnapshot,
  type PlatformRuntimeInfo,
} from '../../../modules/platform';
import { terminateComputeWorker } from './client-compute';
import { useWorkspace } from './WorkspaceProvider';
import { apiRequest } from './workspace-api';

const transientObjectUrls = new Set<string>();

export function registerTransientObjectUrl(url: string): string {
  if (typeof url === 'string' && url.startsWith('blob:')) {
    transientObjectUrls.add(url);
  }
  return url;
}

export function releaseTransientResources(options: { terminateWorkers?: boolean } = {}): number {
  let released = 0;
  for (const url of transientObjectUrls) {
    try {
      URL.revokeObjectURL(url);
      released++;
    } catch {}
  }
  transientObjectUrls.clear();

  if (typeof document !== 'undefined') {
    const mediaElements = document.querySelectorAll<HTMLMediaElement>(
      'video:not([data-keep-alive]), audio[data-transient-media]',
    );
    mediaElements.forEach((media) => {
      if (media.paused || media.ended) {
        try {
          if (media.src.startsWith('blob:')) {
            URL.revokeObjectURL(media.src);
            media.removeAttribute('src');
            media.load();
            released++;
          }
        } catch {}
      }
    });
  }

  if (options.terminateWorkers) {
    terminateComputeWorker();
  }
  return released;
}

export function WorkspaceRouteSkeleton({ title = 'Loading workspace tool…' }: { title?: string }) {
  return (
    <div
      className="workspace-route-skeleton"
      role="status"
      aria-live="polite"
      aria-label={title}
      data-route-skeleton=""
    >
      <div className="workspace-route-skeleton-head">
        <span className="workspace-route-skeleton-bar workspace-route-skeleton-title" />
        <span className="workspace-route-skeleton-label">{title}</span>
      </div>
      <div className="workspace-route-skeleton-grid" aria-hidden="true">
        <div className="workspace-route-skeleton-card" />
        <div className="workspace-route-skeleton-card" />
      </div>
    </div>
  );
}

export default function LowResourceController() {
  const { lite } = useWorkspace();
  const pathname = usePathname();
  const previousPath = useRef(pathname);

  useEffect(() => {
    const root = document.documentElement;
    if (lite) root.setAttribute('data-low-resource', 'true');
    else root.removeAttribute('data-low-resource');
    if (lite) terminateComputeWorker();
  }, [lite]);

  useEffect(() => {
    const root = document.documentElement;
    const syncVisibility = () => {
      const hidden = document.hidden;
      if (hidden) {
        root.setAttribute('data-page-hidden', 'true');
        document.querySelectorAll<HTMLVideoElement>('video').forEach((video) => {
          if (!video.paused && !video.hasAttribute('data-background-play')) {
            video.dataset.suspendedByVisibility = '1';
            video.pause();
          }
        });
        if (lite) terminateComputeWorker();
      } else {
        root.removeAttribute('data-page-hidden');
        document.querySelectorAll<HTMLVideoElement>('video[data-suspended-by-visibility="1"]').forEach((video) => {
          delete video.dataset.suspendedByVisibility;
        });
      }
      window.dispatchEvent(new CustomEvent('pagelm:visibility-change', { detail: { hidden } }));
    };

    syncVisibility();
    document.addEventListener('visibilitychange', syncVisibility);
    return () => {
      document.removeEventListener('visibilitychange', syncVisibility);
      root.removeAttribute('data-page-hidden');
    };
  }, [lite]);

  useEffect(() => {
    if (previousPath.current !== pathname) {
      previousPath.current = pathname;
      releaseTransientResources({ terminateWorkers: lite });
      window.dispatchEvent(new CustomEvent('pagelm:route-transition', { detail: { pathname } }));
    }
  }, [pathname, lite]);

  return null;
}

interface ServerRuntimeResponse {
  success: boolean;
  generatedAt: number;
  platformStackVersion: string;
  server: {
    nodeVersion: string;
    platform: string;
    arch: string;
    uptimeSec?: number;
    memory: {
      rssBytes: number;
      heapUsedBytes: number;
      heapTotalBytes: number;
      externalBytes: number;
    };
  };
}

export function PerformanceTelemetrySection() {
  const { prefs, lite, setPreferences, toast } = useWorkspace();
  const [clientMem, setClientMem] = useState<MemorySnapshot | null>(null);
  const [serverRuntime, setServerRuntime] = useState<ServerRuntimeResponse | null>(null);
  const [runtimeInfo, setRuntimeInfo] = useState<PlatformRuntimeInfo | null>(null);
  const [measuring, setMeasuring] = useState(false);

  const sampleTelemetry = useCallback(async () => {
    setMeasuring(true);
    try {
      const info = getPlatformRuntimeInfo();
      setRuntimeInfo(info);
      const [memRes, srvRes] = await Promise.allSettled([
        getMemoryTelemetry(),
        apiRequest<ServerRuntimeResponse>('/api/v1/platform/runtime'),
      ]);
      const mem = memRes.status === 'fulfilled' ? memRes.value : null;
      if (mem) setClientMem(mem);
      if (srvRes.status === 'fulfilled') setServerRuntime(srvRes.value);
      if (mem && mem.mode !== 'unavailable') {
        void fetch('/api/v1/platform/runtime', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ client: mem }),
        }).catch(() => {});
      }
    } finally {
      setMeasuring(false);
    }
  }, []);

  useEffect(() => {
    void sampleTelemetry();
    const timer = setInterval(() => {
      if (!document.hidden) void sampleTelemetry();
    }, 10000);
    return () => clearInterval(timer);
  }, [sampleTelemetry]);

  const toggleLowResource = (checked: boolean) => {
    setPreferences({
      performance: checked ? 'lite' : 'auto',
      ...(checked ? { motion: false } : {}),
    });
  };

  return (
    <section className="perf-telemetry-section" data-performance-telemetry="">
      <div className="perf-telemetry-head">
        <div>
          <h3>Performance &amp; Low-Resource Mode</h3>
          <p className="perf-telemetry-sub">
            Suspends background shaders, nonessential animations, and idle workers on constrained hardware.
          </p>
        </div>
        <span className={'perf-runtime-pill' + (lite ? ' is-lite' : '')}>
          {runtimeInfo?.isNative ? 'Tauri 2 · ' + runtimeInfo.os : 'Web / PWA'}
          {lite ? ' · Low-Resource' : ''}
        </span>
      </div>

      <label className="perf-low-resource-toggle">
        <input
          type="checkbox"
          data-low-resource-toggle=""
          checked={prefs.performance === 'lite'}
          onChange={(event) => toggleLowResource(event.target.checked)}
        />
        <span>
          <strong>Low-Resource UI Mode</strong>
          <small>
            {lite
              ? 'Active — canvas loops paused, backdrop blurs flattened, media & workers trimmed on tab hide.'
              : 'Off (Auto activates automatically on ≤4 CPU cores, ≤4 GB RAM, or reduced-motion OS settings).'}
          </small>
        </span>
      </label>

      <div className="perf-telemetry-grid" role="region" aria-label="Application memory telemetry">
        <div className="perf-telemetry-card">
          <span className="perf-telemetry-label">
            {clientMem?.mode === 'native-process-tree' ? 'App + WebView RSS' : 'Client / WebView Memory'}
          </span>
          <strong className="perf-telemetry-value">
            {clientMem ? formatMemorySnapshot(clientMem) : 'Measuring…'}
          </strong>
          {clientMem && clientMem.mode === 'native-process-tree' && (
            <small className="perf-telemetry-meta">
              Main {formatBytes(clientMem.mainBytes)} · Children {formatBytes(clientMem.childBytes)}
              {clientMem.processCount ? ' · ' + clientMem.processCount + ' procs' : ''}
            </small>
          )}
          {clientMem && clientMem.details && clientMem.mode !== 'native-process-tree' && (
            <small className="perf-telemetry-meta">{clientMem.details}</small>
          )}
        </div>

        <div className="perf-telemetry-card">
          <span className="perf-telemetry-label">Workspace Server Memory</span>
          <strong className="perf-telemetry-value">
            {serverRuntime ? formatBytes(serverRuntime.server.memory.rssBytes) + ' RSS' : 'Measuring…'}
          </strong>
          <small className="perf-telemetry-meta">
            {serverRuntime
              ? 'Heap ' +
                formatBytes(serverRuntime.server.memory.heapUsedBytes) +
                ' / ' +
                formatBytes(serverRuntime.server.memory.heapTotalBytes) +
                ' · Node ' +
                serverRuntime.server.nodeVersion
              : 'Local / host Node.js runtime'}
          </small>
        </div>
      </div>

      {clientMem?.notes?.[0] && <p className="perf-telemetry-note">{clientMem.notes[0]}</p>}

      <div className="perf-telemetry-actions">
        <button
          type="button"
          className="chat-link"
          disabled={measuring}
          onClick={() => {
            const count = releaseTransientResources({ terminateWorkers: true });
            void sampleTelemetry();
            toast(
              count > 0
                ? 'Released ' + count + ' cached media resource' + (count === 1 ? '' : 's') + ' and refreshed telemetry.'
                : 'Memory telemetry refreshed and idle workers parked.',
            );
          }}
        >
          {measuring ? 'Sampling…' : 'Refresh telemetry & release caches'}
        </button>
      </div>
    </section>
  );
}
