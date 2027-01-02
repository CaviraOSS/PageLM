'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Button } from '../../../../app/(workspace)/_components/ui-kit/components/motion/button/base';
import { RangeSlider } from '../../../../app/(workspace)/_components/ui-kit/components/motion/range-slider';
import { evaluateAst, parseFormulaAst } from '../../../../modules/ai/claim-verifier.ts';
import type { ThreeMathSurfaceWidgetData } from '../../../../modules/ai/chat-widget-schema.ts';
import { createRenderer, disposeObject3D, observeVisibility, setupControls } from './helpers';

const GRID_SEGMENTS = 36;

function clampHeight(value: number, limit = 8) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(-limit, Math.min(limit, value));
}

export function MathSurfaceScene({ data, reduced }: { data: ThreeMathSurfaceWidgetData; reduced: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const valuesRef = useRef<Record<string, number>>({});
  const updateRef = useRef<(() => void) | null>(null);
  const controlsRef = useRef<ReturnType<typeof setupControls> | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const [values, setValues] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    for (const param of data.parameters ?? []) initial[param.id] = param.defaultValue;
    return initial;
  });
  valuesRef.current = values;

  const mode = data.mode ?? 'surface';
  const showSurface = mode === 'surface' || mode === 'both';
  const showVectors = mode === 'vector-field' || mode === 'both';
  const domain = data.domain ?? { xMin: -3, xMax: 3, yMin: -3, yMax: 3 };

  const previewLabel = useMemo(() => {
    if (data.vectorField && showVectors) {
      return `F = (${data.vectorField.fx}, ${data.vectorField.fy}${data.vectorField.fz ? `, ${data.vectorField.fz}` : ''})`;
    }
    return `z = ${data.expression}`;
  }, [data.expression, data.vectorField, showVectors]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#050506');
    const camera = new THREE.PerspectiveCamera(45, container.clientWidth / Math.max(1, container.clientHeight), 0.1, 200);
    camera.position.set(5.5, 5.4, 7.5);
    camera.lookAt(0, 0.4, 0);
    cameraRef.current = camera;
    const renderer = createRenderer(container);
    const controls = setupControls(camera, renderer.domElement, { minDistance: 2.5, maxDistance: 24 });
    controls.target.set(0, 0.4, 0);
    controlsRef.current = controls;

    scene.add(new THREE.AmbientLight(0xffffff, 0.55));
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.5);
    keyLight.position.set(4, 9, 5);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight(0xe8c69a, 0.5);
    fillLight.position.set(-5, 2, -4);
    scene.add(fillLight);

    const grid = new THREE.GridHelper(9, 18, 0x252525, 0x161616);
    grid.position.y = -1.8;
    scene.add(grid);


    const expressionAst = parseFormulaAst(data.expression);
    const vectorAsts = data.vectorField
      ? {
          fx: parseFormulaAst(data.vectorField.fx),
          fy: parseFormulaAst(data.vectorField.fy),
          fz: data.vectorField.fz ? parseFormulaAst(data.vectorField.fz) : null,
        }
      : null;

    const count = GRID_SEGMENTS + 1;
    const positions = new Float32Array(count * count * 3);
    const indices: number[] = [];
    for (let row = 0; row < GRID_SEGMENTS; row += 1) {
      for (let col = 0; col < GRID_SEGMENTS; col += 1) {
        const a = row * count + col;
        const b = a + 1;
        const c = a + count;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setIndex(indices);

    const surfaceMaterial = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#d8d8d8'),
      roughness: 0.52,
      metalness: 0.12,
      side: THREE.DoubleSide,
      flatShading: false,
    });
    const surfaceMesh = new THREE.Mesh(geometry, surfaceMaterial);
    surfaceMesh.visible = showSurface;
    scene.add(surfaceMesh);

    const wireMaterial = new THREE.MeshBasicMaterial({
      color: 0x4a4a4a,
      wireframe: true,
      transparent: true,
      opacity: 0.32,
    });
    const wireMesh = new THREE.Mesh(geometry, wireMaterial);
    wireMesh.visible = showSurface;
    scene.add(wireMesh);

    const vectorGroup = new THREE.Group();
    vectorGroup.visible = showVectors;
    scene.add(vectorGroup);

    const updateSurface = () => {
      if (!expressionAst || !showSurface) return;
      const env = valuesRef.current;
      const halfX = (domain.xMax - domain.xMin) / 2;
      const halfY = (domain.yMax - domain.yMin) / 2;
      const midX = (domain.xMax + domain.xMin) / 2;
      const midY = (domain.yMax + domain.yMin) / 2;
      let index = 0;
      for (let row = 0; row < count; row += 1) {
        const v = row / GRID_SEGMENTS * 2 - 1;
        const y = midY + v * halfY;
        for (let col = 0; col < count; col += 1) {
          const u = col / GRID_SEGMENTS * 2 - 1;
          const x = midX + u * halfX;
          const z = evaluateAst(expressionAst, { ...env, x, y });
          positions[index] = u * 3.3;
          positions[index + 1] = clampHeight(z * 0.75, 8);
          positions[index + 2] = v * 3.3;
          index += 3;
        }
      }
      const positionAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
      positionAttr.needsUpdate = true;
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
    };

    const updateVectors = () => {
      if (!vectorAsts) return;
      while (vectorGroup.children.length) {
        const child = vectorGroup.children.pop();
        if (child) {
          const arrow = child as THREE.ArrowHelper;
          if (arrow.line) {
            arrow.line.geometry.dispose();
            (arrow.line.material as THREE.Material).dispose();
          }
          if (arrow.cone) {
            arrow.cone.geometry.dispose();
            (arrow.cone.material as THREE.Material).dispose();
          }
        }
      }
      const env = valuesRef.current;
      const steps: number = 7;
      const halfX = (domain.xMax - domain.xMin) / 2;
      const halfY = (domain.yMax - domain.yMin) / 2;
      const midX = (domain.xMax + domain.xMin) / 2;
      const midY = (domain.yMax + domain.yMin) / 2;
      for (let row = 0; row < steps; row += 1) {
        const v = row / (steps - 1) * 2 - 1;
        const y = midY + v * halfY;
        for (let col = 0; col < steps; col += 1) {
          const u = col / (steps - 1) * 2 - 1;
          const x = midX + u * halfX;
          const fx = vectorAsts.fx ? evaluateAst(vectorAsts.fx, { ...env, x, y }) : 0;
          const fy = vectorAsts.fy ? evaluateAst(vectorAsts.fy, { ...env, x, y }) : 0;
          const fz = vectorAsts.fz ? evaluateAst(vectorAsts.fz, { ...env, x, y }) : 0;
          if (![fx, fy, fz].every(Number.isFinite)) continue;
          const vector = new THREE.Vector3(fx, fz, fy);
          const magnitude = vector.length();
          if (magnitude < 1e-6) continue;
          const dir = vector.clone().normalize();
          const origin = new THREE.Vector3(u * 3.1, 0.05, v * 3.1);
          const length = Math.min(1.1, Math.max(0.25, Math.log1p(magnitude) * 0.5));
          const arrow = new THREE.ArrowHelper(dir, origin, length, 0xe8c69a, length * 0.32, length * 0.2);
          vectorGroup.add(arrow);
        }
      }
    };

    const updateAll = () => {
      updateSurface();
      updateVectors();
      renderer.render(scene, camera);
    };
    updateRef.current = updateAll;
    updateAll();

    let raf = 0;
    let running = true;
    const loop = () => {
      if (!running) return;
      controls.update();
      renderer.render(scene, camera);
      raf = requestAnimationFrame(loop);
    };
    const setRunning = (next: boolean) => {
      running = next;
      if (next && !raf) raf = requestAnimationFrame(loop);
      if (!next && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    };
    const stopObserving = observeVisibility(container, setRunning);
    const resize = () => {
      const width = Math.max(280, container.clientWidth);
      const height = Math.max(260, container.clientHeight);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(width, height, false);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      running = false;
      stopObserving();
      observer.disconnect();
      controls.dispose();
      updateRef.current = null;
      disposeObject3D(scene);
      renderer.dispose();
      renderer.domElement.remove();
      controlsRef.current = null;
      cameraRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, reduced, showSurface, showVectors, domain.xMin, domain.xMax, domain.yMin, domain.yMax]);

  useEffect(() => {
    updateRef.current?.();
  }, [values]);

  const parameters = data.parameters ?? [];

  return (
    <div className="cw-three">
      <div className="cw-three-formula">
        <code>{previewLabel}</code>
        <span className="cw-muted">x ∈ [{domain.xMin}, {domain.xMax}] · y ∈ [{domain.yMin}, {domain.yMax}]</span>
      </div>
      <div ref={containerRef} className="cw-three-viewport" />
      <div className="cw-three-controls">
        {parameters.length ? (
          <div className="cw-three-param-grid">
            {parameters.map((param) => (
              <div key={param.id} className="cw-control">
                <div className="cw-control-head">
                  <span className="cw-label">{param.label} <code>{param.id}</code></span>
                  <span className="cw-readout">{Number((values[param.id] ?? param.defaultValue).toPrecision(4))}{param.unit ? ` ${param.unit}` : ''}</span>
                </div>
                <RangeSlider
                  value={values[param.id] ?? param.defaultValue}
                  min={param.min}
                  max={param.max}
                  step={param.step}
                  showTicks={false}
                  aria-label={param.label}
                  onValueChange={(value) => setValues((prev) => ({ ...prev, [param.id]: value }))}
                />
              </div>
            ))}
          </div>
        ) : (
          <p className="cw-muted">Drag to orbit and scroll to zoom the surface.</p>
        )}
        <div className="cw-three-control-grid">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="cw-btn"
            onClick={() => {
              if (controlsRef.current) {
                controlsRef.current.target.set(0, 0.4, 0);
                cameraRef.current?.position.set(5.5, 5.4, 7.5);
                controlsRef.current.update();
              }
            }}
          >
            Reset view
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="cw-btn"
            onClick={() => {
              const initial: Record<string, number> = {};
              for (const param of parameters) initial[param.id] = param.defaultValue;
              setValues(initial);
              if (controlsRef.current) controlsRef.current.autoRotate = !reduced;
            }}
          >
            Reset parameters
          </Button>
        </div>
      </div>
    </div>
  );
}
