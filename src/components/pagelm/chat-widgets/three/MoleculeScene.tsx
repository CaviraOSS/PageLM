'use client';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Button } from '../../../../app/(workspace)/_components/ui-kit/components/motion/button/base';
import { RangeSlider } from '../../../../app/(workspace)/_components/ui-kit/components/motion/range-slider';
import { Switch } from '../../../../app/(workspace)/_components/ui-kit/components/motion/switch';
import type { ThreeMoleculeWidgetData } from '../../../../modules/ai/chat-widget-schema.ts';
import {
  createRenderer,
  disposeObject3D,
  elementColor,
  elementRadius,
  makeLabelSprite,
  observeVisibility,
  setupControls,
} from './helpers';

export function MoleculeScene({ data, reduced }: { data: ThreeMoleculeWidgetData; reduced: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const labelGroupRef = useRef<THREE.Group | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<ReturnType<typeof setupControls> | null>(null);
  const [showLabels, setShowLabels] = useState(true);
  const [autoRotate, setAutoRotate] = useState(!reduced);
  const [zoom, setZoom] = useState(7);
  const componentUnmounted = useRef(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    componentUnmounted.current = false;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#050506');
    const camera = new THREE.PerspectiveCamera(45, container.clientWidth / Math.max(1, container.clientHeight), 0.1, 200);
    camera.position.set(0, 1.8, 7);
    camera.lookAt(0, 0, 0);
    cameraRef.current = camera;
    const renderer = createRenderer(container);
    const controls = setupControls(camera, renderer.domElement, { autoRotate: false, minDistance: 2.2, maxDistance: 16 });
    controls.autoRotate = autoRotate && !reduced;
    controlsRef.current = controls;

    scene.add(new THREE.AmbientLight(0xffffff, 0.75));
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.6);
    keyLight.position.set(4, 6, 6);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0xe8c69a, 0.6);
    rimLight.position.set(-5, -2, -4);
    scene.add(rimLight);

    const labelGroup = new THREE.Group();
    labelGroup.visible = showLabels;
    labelGroupRef.current = labelGroup;
    scene.add(labelGroup);

    const animatedElectrons: Array<{ mesh: THREE.Mesh; shellGroup: THREE.Group; radius: number; speed: number; phase: number }> = [];

    const atoms = data.atoms ?? [];
    if (atoms.length) {
      const positions = atoms.map((atom) => new THREE.Vector3(atom.x, atom.y, atom.z));
      const bounds = new THREE.Box3().setFromPoints(positions);
      const center = bounds.getCenter(new THREE.Vector3());
      const size = bounds.getSize(new THREE.Vector3());
      const group = new THREE.Group();
      group.position.copy(center).multiplyScalar(-1);
      scene.add(group);

      atoms.forEach((atom, index) => {
        const radius = elementRadius(atom.element, atom.radius);
        const geometry = new THREE.SphereGeometry(radius, 32, 24);
        const material = new THREE.MeshStandardMaterial({
          color: new THREE.Color(elementColor(atom.element, atom.color)),
          roughness: 0.38,
          metalness: 0.08,
        });
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.copy(positions[index]);
        group.add(mesh);

        const label = makeLabelSprite(atom.element.toUpperCase());
        if (label) {
          label.position.copy(positions[index]).add(new THREE.Vector3(0, radius + 0.42, 0));
          labelGroup.add(label);
        }
      });

      for (const bond of data.bonds ?? []) {
        const start = positions[bond.from];
        const end = positions[bond.to];
        if (!start || !end) continue;
        const direction = new THREE.Vector3().subVectors(end, start);
        const length = Math.max(0.001, direction.length());
        const order = bond.order ?? 1;
        const geometry = new THREE.CylinderGeometry(0.055 * order, 0.055 * order, length, 12);
        const material = new THREE.MeshStandardMaterial({ color: 0x9a9a9a, roughness: 0.55, metalness: 0.2 });
        const cylinder = new THREE.Mesh(geometry, material);
        cylinder.position.copy(start).add(end).multiplyScalar(0.5);
        cylinder.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize());
        group.add(cylinder);
      }

      const maxSpan = Math.max(4, Math.max(size.x, size.y, size.z) + 2);
      camera.position.set(0, maxSpan * 0.35, maxSpan * 1.1);
      controls.minDistance = Math.max(1.5, maxSpan * 0.25);
      controls.maxDistance = Math.max(12, maxSpan * 2.6);
    }

    if (data.atom) {
      const atom = data.atom;
      const nucleus = new THREE.Group();
      const protonCount = atom.protons ?? 6;
      const neutronCount = atom.neutrons ?? protonCount;
      const totalNucleons = protonCount + neutronCount;
      const nucleonRadius = Math.max(0.13, 0.34 / Math.cbrt(Math.max(1, totalNucleons)) * 1.7);
      const nucleusRadius = nucleonRadius * (1.5 + Math.cbrt(totalNucleons) * 0.6);
      for (let i = 0; i < totalNucleons; i += 1) {
        const isProton = i < protonCount;
        const geometry = new THREE.SphereGeometry(nucleonRadius, 18, 14);
        const material = new THREE.MeshStandardMaterial({
          color: isProton ? '#d96a5a' : '#9a9a9a',
          roughness: 0.42,
          metalness: 0.1,
        });
        const mesh = new THREE.Mesh(geometry, material);
        const golden = Math.PI * (3 - Math.sqrt(5));
        const t = totalNucleons <= 1 ? 0 : i / totalNucleons;
        const y = 1 - t * 2;
        const r = Math.sqrt(Math.max(0, 1 - y * y));
        const theta = golden * i;
        const offset = nucleusRadius * 0.55;
        mesh.position.set(Math.cos(theta) * r * offset, y * offset, Math.sin(theta) * r * offset);
        nucleus.add(mesh);
      }
      scene.add(nucleus);

      const shells = atom.electronShells;
      shells.forEach((electronCount, shellIndex) => {
        const radius = 1.35 + shellIndex * 0.85;
        const shellGroup = new THREE.Group();
        shellGroup.rotation.x = (shellIndex % 2 === 0 ? 1 : -1) * (0.35 + shellIndex * 0.16);
        shellGroup.rotation.z = (shellIndex % 2 === 0 ? 1 : -1) * (0.18 + shellIndex * 0.1);
        const ringGeometry = new THREE.TorusGeometry(radius, 0.008, 6, 96);
        const ringMaterial = new THREE.MeshBasicMaterial({ color: 0x5a5a5a, transparent: true, opacity: 0.85 });
        const ring = new THREE.Mesh(ringGeometry, ringMaterial);
        ring.rotation.x = Math.PI / 2;
        shellGroup.add(ring);

        for (let e = 0; e < Math.min(electronCount, 18); e += 1) {
          const electronGeometry = new THREE.SphereGeometry(0.075, 14, 10);
          const electronMaterial = new THREE.MeshStandardMaterial({ color: 0xe8c69a, emissive: 0x7a5a2a, emissiveIntensity: 0.5 });
          const electron = new THREE.Mesh(electronGeometry, electronMaterial);
          const phase = (e / Math.min(electronCount, 18)) * Math.PI * 2;
          electron.position.set(Math.cos(phase) * radius, 0, Math.sin(phase) * radius);
          shellGroup.add(electron);
          animatedElectrons.push({
            mesh: electron,
            shellGroup,
            radius,
            speed: 0.5 / (shellIndex + 1),
            phase,
          });
        }

        if (showLabels) {
          const shellLabel = makeLabelSprite(`${shellIndex + 1}${String.fromCharCode(0x207F)} shell · ${electronCount}e`, { scale: 0.85 });
          if (shellLabel) {
            shellLabel.position.set(0, 0.16, radius);
            shellGroup.add(shellLabel);
          }
        }
        scene.add(shellGroup);
      });

      if (showLabels) {
        const symbolLabel = makeLabelSprite(`${atom.symbol}${data.notation ? ` · ${data.notation}` : ''}`, { color: '#f5f5f5', scale: 1.15 });
        if (symbolLabel) {
          symbolLabel.position.set(0, nucleusRadius + 1.1, 0);
          labelGroup.add(symbolLabel);
        }
      }

      const outer = 1.35 + Math.max(0, shells.length - 1) * 0.85;
      camera.position.set(0, outer * 0.55, outer * 2.2);
      controls.minDistance = 1.5;
      controls.maxDistance = Math.max(12, outer * 4.5);
    }

    const clock = new THREE.Clock();
    let raf = 0;
    let running = true;

    const renderFrame = () => {
      const delta = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;
      for (const electron of animatedElectrons) {
        const angle = electron.phase + elapsed * electron.speed * Math.PI * 2;
        electron.mesh.position.set(Math.cos(angle) * electron.radius, 0, Math.sin(angle) * electron.radius);
      }
      controls.update();
      renderer.render(scene, camera);
      return delta;
    };

    const loop = () => {
      if (!running || componentUnmounted.current) return;
      renderFrame();
      raf = requestAnimationFrame(loop);
    };

    const setRunning = (next: boolean) => {
      running = next;
      if (next && !raf) {
        clock.getDelta();
        raf = requestAnimationFrame(loop);
      } else if (!next && raf) {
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
    renderFrame();
    raf = requestAnimationFrame(loop);

    return () => {
      componentUnmounted.current = true;
      setRunning(false);
      cancelAnimationFrame(raf);
      stopObserving();
      observer.disconnect();
      controls.dispose();
      disposeObject3D(scene);
      renderer.dispose();
      renderer.domElement.remove();
      controlsRef.current = null;
      cameraRef.current = null;
      labelGroupRef.current = null;
    };
    // Rebuild when the molecule payload changes; UI toggles are applied via refs below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, reduced]);

  useEffect(() => {
    if (labelGroupRef.current) labelGroupRef.current.visible = showLabels;
  }, [showLabels]);

  useEffect(() => {
    if (controlsRef.current) controlsRef.current.autoRotate = autoRotate && !reduced;
  }, [autoRotate, reduced]);

  useEffect(() => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;
    const direction = camera.position.clone().sub(controls.target);
    if (direction.lengthSq() < 1e-6) direction.set(0, 0, 1);
    direction.setLength(zoom);
    camera.position.copy(controls.target).add(direction);
    controls.update();
  }, [zoom]);

  function resetView() {
    setZoom(7);
    setAutoRotate(!reduced);
    if (controlsRef.current && cameraRef.current) {
      controlsRef.current.target.set(0, 0, 0);
      cameraRef.current.position.set(0, 1.8, 7);
      controlsRef.current.update();
    }
  }

  return (
    <div className="cw-three">
      <div ref={containerRef} className="cw-three-viewport" />
      <div className="cw-three-controls">
        <div className="cw-three-control-grid">
          <label className="cw-switch-label">
            <span>Labels</span>
            <Switch checked={showLabels} ariaLabel="Toggle atom labels" onCheckedChange={setShowLabels} />
          </label>
          <label className="cw-switch-label">
            <span>Auto-rotate</span>
            <Switch
              checked={autoRotate}
              ariaLabel="Toggle auto-rotate"
              disabled={reduced}
              onCheckedChange={setAutoRotate}
            />
          </label>
          <div className="cw-control cw-zoom-control">
            <div className="cw-control-head">
              <span className="cw-label">Zoom</span>
              <span className="cw-readout">{zoom.toFixed(1)}×</span>
            </div>
            <RangeSlider
              value={zoom}
              min={2.5}
              max={16}
              step={0.5}
              showTicks={false}
              aria-label="Zoom distance"
              onValueChange={setZoom}
            />
          </div>
          <Button type="button" size="sm" variant="outline" className="cw-btn" onClick={resetView}>
            Reset view
          </Button>
        </div>
        <p className="cw-three-hint">Drag to orbit · scroll to zoom · pinch on touch</p>
      </div>
    </div>
  );
}

