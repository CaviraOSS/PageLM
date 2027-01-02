'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Button } from '../../../../app/(workspace)/_components/ui-kit/components/motion/button/base';
import { RangeSlider } from '../../../../app/(workspace)/_components/ui-kit/components/motion/range-slider';
import { Switch } from '../../../../app/(workspace)/_components/ui-kit/components/motion/switch';
import type { ThreeCrossSectionWidgetData } from '../../../../modules/ai/chat-widget-schema.ts';
import {
  AMOLED_SERIES,
  createRenderer,
  disposeObject3D,
  makeLabelSprite,
  observeVisibility,
  setupControls,
} from './helpers';

type LayerEntry = {
  mesh: THREE.Mesh;
  label: THREE.Sprite | null;
  baseY: number;
};

export function CrossSectionScene({ data, reduced }: { data: ThreeCrossSectionWidgetData; reduced: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const layerRefs = useRef<LayerEntry[]>([]);
  const explodeRef = useRef(35);
  const visibleRef = useRef<boolean[]>([]);
  const selectedRef = useRef<number | null>(null);
  const controlsRef = useRef<ReturnType<typeof setupControls> | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const [explode, setExplode] = useState(35);
  const [visibleLayers, setVisibleLayers] = useState<boolean[]>(() => data.layers.map(() => true));
  const [selected, setSelected] = useState<number | null>(null);
  explodeRef.current = explode;
  visibleRef.current = visibleLayers;
  selectedRef.current = selected;

  const layerColors = useMemo(
    () => data.layers.map((layer, index) => layer.color ?? AMOLED_SERIES[index % AMOLED_SERIES.length]),
    [data.layers],
  );

  useEffect(() => {
    setVisibleLayers(data.layers.map(() => true));
  }, [data.layers]);

  const layoutRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#050506');
    const camera = new THREE.PerspectiveCamera(45, container.clientWidth / Math.max(1, container.clientHeight), 0.1, 200);
    camera.position.set(4.4, 3.2, 6.6);
    camera.lookAt(0, 0, 0);
    cameraRef.current = camera;
    const renderer = createRenderer(container);
    const controls = setupControls(camera, renderer.domElement, { minDistance: 2.5, maxDistance: 22 });
    controlsRef.current = controls;

    scene.add(new THREE.AmbientLight(0xffffff, 0.65));
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.4);
    keyLight.position.set(4, 7, 5);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0xe8c69a, 0.5);
    rimLight.position.set(-5, -1, -4);
    scene.add(rimLight);

    const entries: LayerEntry[] = data.layers.map((layer, index) => {
      const geometry = data.orientation === 'concentric'
        ? new THREE.CylinderGeometry(1.35, 1.35, 0.32, 48)
        : new THREE.BoxGeometry(3, 0.34, 2);
      const material = new THREE.MeshStandardMaterial({
        color: new THREE.Color(layerColors[index]),
        roughness: 0.5,
        metalness: 0.14,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.userData.layerIndex = index;
      scene.add(mesh);

      const label = makeLabelSprite(layer.name, { scale: 0.95 });
      if (label) {
        label.userData.layerIndex = index;
        scene.add(label);
      }
      return { mesh, label, baseY: 0 };
    });
    layerRefs.current = entries;

    const layout = () => {
      const spacing = 0.36 + (explodeRef.current / 100) * 0.95;
      const count = entries.length;
      const total = spacing * (count - 1);
      entries.forEach((entry, index) => {
        const y = index * spacing - total / 2;
        entry.baseY = y;
        const visible = visibleRef.current[index] !== false;
        entry.mesh.visible = visible;
        if (entry.label) entry.label.visible = visible;
        entry.mesh.position.set(0, y, 0);
        if (entry.label) {
          entry.label.position.set(2.5, y, 0.9);
        }
        const material = entry.mesh.material as THREE.MeshStandardMaterial;
        const isSelected = selectedRef.current === index;
        material.emissive.set(isSelected ? '#3b2f1a' : '#000000');
        material.emissiveIntensity = isSelected ? 0.65 : 0;
        entry.mesh.scale.setScalar(isSelected ? 1.04 : 1);
      });
      controls.update();
      renderer.render(scene, camera);
    };
    layoutRef.current = layout;
    layout();

    const raycaster = new THREE.Raycaster();
    let pointerDownX = 0;
    let pointerDownY = 0;
    const onPointerDown = (event: PointerEvent) => {
      pointerDownX = event.clientX;
      pointerDownY = event.clientY;
    };
    const onPointerUp = (event: PointerEvent) => {
      if (Math.hypot(event.clientX - pointerDownX, event.clientY - pointerDownY) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      const pointer = new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(entries.map((entry) => entry.mesh).filter((mesh) => mesh.visible), false);
      if (hits.length && typeof hits[0].object.userData.layerIndex === 'number') {
        setSelected(hits[0].object.userData.layerIndex as number);
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const clock = new THREE.Clock();
    let raf = 0;
    let running = true;
    const tick = () => {
      if (!running) return;
      clock.getDelta();
      controls.update();
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    const setRunning = (next: boolean) => {
      running = next;
      if (next && !raf) raf = requestAnimationFrame(tick);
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
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      running = false;
      stopObserving();
      observer.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      disposeObject3D(scene);
      renderer.dispose();
      renderer.domElement.remove();
      layerRefs.current = [];
      layoutRef.current = null;
      controlsRef.current = null;
      cameraRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, layerColors]);

  useEffect(() => {
    layoutRef.current?.();
  }, [explode, visibleLayers, selected]);

  function toggleLayer(index: number, next: boolean) {
    setVisibleLayers((prev) => prev.map((value, i) => (i === index ? next : value)));
  }

  const selectedLayer = selected !== null ? data.layers[selected] : null;

  return (
    <div className="cw-three">
      <div ref={containerRef} className="cw-three-viewport" />
      <div className="cw-three-controls">
        <div className="cw-control">
          <div className="cw-control-head">
            <span className="cw-label">Explode</span>
            <span className="cw-readout">{explode}%</span>
          </div>
          <RangeSlider
            value={explode}
            min={0}
            max={100}
            step={1}
            showTicks={false}
            aria-label="Layer explode amount"
            onValueChange={setExplode}
          />
        </div>
        <div className="cw-layer-toggles">
          {data.layers.map((layer, index) => (
            <div key={`${layer.name}-${index}`} className="cw-layer-row">
              <span className="cw-layer-swatch" style={{ backgroundColor: layerColors[index] }} aria-hidden="true" />
              <Switch
                checked={visibleLayers[index] !== false}
                ariaLabel={`Toggle ${layer.name} layer`}
                onCheckedChange={(checked) => toggleLayer(index, checked)}
              />
              <button type="button" className="cw-layer-name" onClick={() => setSelected(selected === index ? null : index)}>
                {layer.name}
              </button>
            </div>
          ))}
        </div>
        <div className="cw-three-control-grid cw-three-buttons">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="cw-btn"
            onClick={() => {
              if (controlsRef.current && cameraRef.current) {
                controlsRef.current.target.set(0, 0, 0);
                cameraRef.current.position.set(4.4, 3.2, 6.6);
                controlsRef.current.update();
              }
              setSelected(null);
            }}
          >
            Reset view
          </Button>
        </div>
        <p className="cw-three-hint">Drag to orbit · scroll to zoom · click a layer for its note</p>
      </div>

      {selectedLayer ? (
        <div className="cw-callout" role="status">
          <div className="cw-callout-head">
            <span className="cw-label">{selectedLayer.name}</span>
            <Button type="button" size="sm" variant="ghost" className="cw-btn" onClick={() => setSelected(null)}>
              Close
            </Button>
          </div>
          <p className="cw-muted">{selectedLayer.description || 'Layer selected in the 3D cross-section.'}</p>
        </div>
      ) : null}
    </div>
  );
}
