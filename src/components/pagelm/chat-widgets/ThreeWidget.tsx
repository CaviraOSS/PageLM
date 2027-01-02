'use client';

import { useEffect, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { Button } from '../../../app/(workspace)/_components/ui-kit/components/motion/button/base';
import { useWorkspace } from '../../../app/(workspace)/_components/WorkspaceProvider';
import type {
  ThreeAstronomyWidgetData,
  ThreeCrossSectionWidgetData,
  ThreeMathSurfaceWidgetData,
  ThreeMoleculeWidgetData,
  ThreePhysicsLabWidgetData,
} from '../../../modules/ai/chat-widget-schema.ts';
import { WidgetShell } from './WidgetChrome';
import { AstronomyScene } from './three/AstronomyScene';
import { CrossSectionScene } from './three/CrossSectionScene';
import { MathSurfaceScene } from './three/MathSurfaceScene';
import { MoleculeScene } from './three/MoleculeScene';
import { PhysicsLabScene } from './three/PhysicsLabScene';

export type ThreeWidgetData =
  | ThreeMoleculeWidgetData
  | ThreeMathSurfaceWidgetData
  | ThreePhysicsLabWidgetData
  | ThreeAstronomyWidgetData
  | ThreeCrossSectionWidgetData;

const KICKERS: Record<ThreeWidgetData['widgetType'], string> = {
  'three-molecule': '3D molecule & atom lab',
  'three-math-surface': '3D math surface & vector field',
  'three-physics-lab': '3D physics lab',
  'three-astronomy': '3D planetary system',
  'three-cross-section': '3D exploded cross-section',
};

function fallbackSummary(data: ThreeWidgetData): string[] {
  if (data.widgetType === 'three-molecule') {
    const lines: string[] = [];
    if (data.atom) {
      lines.push(`Atom: ${data.atom.symbol}${data.atom.name ? ` (${data.atom.name})` : ''}`);
      lines.push(`${data.atom.protons ?? 0} protons · ${data.atom.neutrons ?? 0} neutrons · shells [${data.atom.electronShells.join(', ')}]`);
    }
    if (data.atoms?.length) {
      lines.push(`${data.atoms.length} atoms · ${data.bonds?.length ?? 0} bonds`);
      lines.push(`Species: ${[...new Set(data.atoms.map((atom) => atom.element))].join(', ')}`);
    }
    return lines;
  }
  if (data.widgetType === 'three-math-surface') {
    return [
      `z = ${data.expression}`,
      data.vectorField ? `Vector field: (${data.vectorField.fx}, ${data.vectorField.fy}${data.vectorField.fz ? `, ${data.vectorField.fz}` : ''})` : '',
      `${data.parameters?.length ?? 0} live parameter${data.parameters?.length === 1 ? '' : 's'}`,
    ].filter(Boolean);
  }
  if (data.widgetType === 'three-physics-lab') {
    return [
      `Simulation: ${data.simulation}`,
      data.parameters?.length
        ? `Controls: ${data.parameters.map((param) => `${param.label} (${param.defaultValue}${param.unit ? ` ${param.unit}` : ''})`).join(', ')}`
        : 'Default controls for this simulation',
    ];
  }
  if (data.widgetType === 'three-astronomy') {
    return [
      `${data.bodies.length} orbiting bodies${data.star?.name ? ` around ${data.star.name}` : ''}`,
      data.bodies.map((body) => `${body.name}: r=${body.orbitRadius}, T=${body.period}`).join(' · '),
    ];
  }
  return [
    `${data.layers.length} layers (${data.orientation ?? 'stack'})`,
    data.layers.map((layer) => layer.name).join(' → '),
  ];
}

function StaticPreview({ data }: { data: ThreeWidgetData }) {
  const lines = fallbackSummary(data);
  return (
    <div className="cw-three-fallback" role="img" aria-label="Static 3D scene summary">
      <svg viewBox="0 0 320 150" className="cw-three-fallback-svg" aria-hidden="true">
        <rect x="0" y="0" width="320" height="150" fill="#050506" />
        <g stroke="#252525" fill="none">
          <ellipse cx="160" cy="76" rx="118" ry="36" />
          <ellipse cx="160" cy="76" rx="82" ry="56" />
          <line x1="42" y1="76" x2="278" y2="76" />
          <line x1="160" y1="20" x2="160" y2="132" />
        </g>
        <circle cx="160" cy="76" r="10" fill="#f5f5f5" />
        <circle cx="242" cy="62" r="5" fill="#e8c69a" />
        <circle cx="96" cy="96" r="4" fill="#b5b5b5" />
        <circle cx="188" cy="40" r="3.5" fill="#9a9a9a" />
      </svg>
      <ul className="cw-three-fallback-list">
        {lines.map((line, index) => <li key={index}>{line}</li>)}
      </ul>
    </div>
  );
}

export default function ThreeWidget({ title, data }: { title: string; data: ThreeWidgetData }) {
  const { lite } = useWorkspace();
  const reduce = useReducedMotion() ?? false;
  const [supported, setSupported] = useState<boolean | null>(null);
  const [force3d, setForce3d] = useState(false);

  useEffect(() => {
    try {
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('webgl2') || canvas.getContext('webgl');
      setSupported(Boolean(context));
    } catch {
      setSupported(false);
    }
  }, []);

  const blocked = supported === false || (lite && !force3d);

  return (
    <WidgetShell kicker={KICKERS[data.widgetType]} title={title} subtitle={data.subtitle}>
      {supported === null ? (
        <div className="cw-three-fallback" role="status">
          <span className="cw-label">Preparing 3D scene…</span>
        </div>
      ) : blocked ? (
        <div className="cw-three-blocked">
          <StaticPreview data={data} />
          <div className="cw-three-blocked-note">
            <p className="cw-muted">
              {supported === false
                ? 'WebGL is unavailable on this device, so a static summary is shown instead.'
                : '3D scenes are paused in Low-Resource mode. The static summary stays fully readable.'}
            </p>
            {lite && supported ? (
              <Button type="button" size="sm" variant="outline" className="cw-btn" onClick={() => setForce3d(true)}>
                Load 3D scene
              </Button>
            ) : null}
          </div>
        </div>
      ) : data.widgetType === 'three-molecule' ? (
        <MoleculeScene data={data} reduced={reduce} />
      ) : data.widgetType === 'three-math-surface' ? (
        <MathSurfaceScene data={data} reduced={reduce} />
      ) : data.widgetType === 'three-physics-lab' ? (
        <PhysicsLabScene data={data} reduced={reduce} />
      ) : data.widgetType === 'three-astronomy' ? (
        <AstronomyScene data={data} reduced={reduce} />
      ) : (
        <CrossSectionScene data={data} reduced={reduce} />
      )}
    </WidgetShell>
  );
}
