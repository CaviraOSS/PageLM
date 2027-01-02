'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Button } from '../../../../app/(workspace)/_components/ui-kit/components/motion/button/base';
import { RangeSlider } from '../../../../app/(workspace)/_components/ui-kit/components/motion/range-slider';
import { Switch } from '../../../../app/(workspace)/_components/ui-kit/components/motion/switch';
import type { ThreeAstronomyWidgetData } from '../../../../modules/ai/chat-widget-schema.ts';
import {
  AMOLED_SERIES,
  createRenderer,
  disposeObject3D,
  observeVisibility,
  setupControls,
} from './helpers';

export function AstronomyScene({ data, reduced }: { data: ThreeAstronomyWidgetData; reduced: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [showOrbits, setShowOrbits] = useState(true);
  const [autoRotate, setAutoRotate] = useState(!reduced);
  const [tilt, setTilt] = useState(data.tilt ?? 16);
  const [selected, setSelected] = useState<number | null>(null);
  const timeRef = useRef(time);
  const playingRef = useRef(playing);
  const showOrbitsRef = useRef(showOrbits);
  const autoRotateRef = useRef(autoRotate);
  const tiltRef = useRef(tilt);
  const selectedRef = useRef<number | null>(selected);
  const controlsRef = useRef<ReturnType<typeof setupControls> | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const planetPositionsRef = useRef<THREE.Vector3[]>([]);

  timeRef.current = time;
  playingRef.current = playing;
  showOrbitsRef.current = showOrbits;
  autoRotateRef.current = autoRotate;
  tiltRef.current = tilt;
  selectedRef.current = selected;

  const bodyColors = useMemo(
    () => data.bodies.map((body, index) => body.color ?? AMOLED_SERIES[(index + 1) % AMOLED_SERIES.length]),
    [data.bodies],
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#050506');
    const camera = new THREE.PerspectiveCamera(45, container.clientWidth / Math.max(1, container.clientHeight), 0.1, 300);
    camera.position.set(0, 6.4, 11);
    camera.lookAt(0, 0, 0);
    cameraRef.current = camera;
    const renderer = createRenderer(container);
    const controls = setupControls(camera, renderer.domElement, { minDistance: 2.2, maxDistance: 60 });
    controlsRef.current = controls;

    scene.add(new THREE.AmbientLight(0xffffff, 0.5));
    const starLight = new THREE.PointLight(0xfff0cf, 3.2, 90, 1.5);
    starLight.position.set(0, 0, 0);
    scene.add(starLight);
    const keyLight = new THREE.DirectionalLight(0xffffff, 0.6);
    keyLight.position.set(5, 8, 4);
    scene.add(keyLight);

    const starColor = data.star?.color ?? '#f5d38a';
    const starMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.65, 32, 24),
      new THREE.MeshStandardMaterial({ color: starColor, emissive: starColor, emissiveIntensity: 0.85, roughness: 0.4 }),
    );
    scene.add(starMesh);
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(0.92, 24, 18),
      new THREE.MeshBasicMaterial({ color: starColor, transparent: true, opacity: 0.12 }),
    );
    scene.add(halo);

    const system = new THREE.Group();
    scene.add(system);

    const raycastTargets: THREE.Mesh[] = [];
    const bodyState = data.bodies.map((body, index) => {
      const orbitGroup = new THREE.Group();
      const inclination = THREE.MathUtils.degToRad(body.inclination ?? 0);
      orbitGroup.rotation.x = inclination;
      system.add(orbitGroup);

      const ringPoints: THREE.Vector3[] = [];
      const segments = 128;
      for (let i = 0; i <= segments; i += 1) {
        const angle = (i / segments) * Math.PI * 2;
        ringPoints.push(new THREE.Vector3(Math.cos(angle) * body.orbitRadius, 0, Math.sin(angle) * body.orbitRadius));
      }
      const ringGeometry = new THREE.BufferGeometry().setFromPoints(ringPoints);
      const ringMaterial = new THREE.LineBasicMaterial({ color: 0x3a3a3a, transparent: true, opacity: 0.8 });
      const ring = new THREE.Line(ringGeometry, ringMaterial);
      ring.visible = showOrbits;
      orbitGroup.add(ring);

      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(body.radius, 26, 18),
        new THREE.MeshStandardMaterial({ color: bodyColors[index], roughness: 0.45, metalness: 0.12 }),
      );
      mesh.userData.bodyIndex = index;
      orbitGroup.add(mesh);
      raycastTargets.push(mesh);

      return { body, orbitGroup, ring, mesh, baseColor: new THREE.Color(bodyColors[index]) };
    });

    const hitTargets = raycastTargets;

    const tick = (() => {
      const clock = new THREE.Clock();
      let raf = 0;
      let running = true;
      let lastPublished = timeRef.current;
      const tickFn = () => {
        if (!running) return;
        const dt = Math.min(clock.getDelta(), 0.05);
        system.rotation.x = THREE.MathUtils.degToRad(tiltRef.current);
        if (playingRef.current) {
          const next = (timeRef.current + dt * 6) % 200;
          timeRef.current = next;
          if (Math.abs(next - lastPublished) >= 0.4) {
            lastPublished = next;
            setTime(next);
          }
        }
        bodyState.forEach((entry, index) => {
          const angle = (timeRef.current * Math.PI * 2) / Math.max(0.1, entry.body.period);
          entry.mesh.position.set(Math.cos(angle) * entry.body.orbitRadius, 0, Math.sin(angle) * entry.body.orbitRadius);
          entry.ring.visible = showOrbitsRef.current;
          const isSelected = selectedRef.current === index;
          entry.mesh.scale.setScalar(isSelected ? 1.45 : 1);
          const material = entry.mesh.material as THREE.MeshStandardMaterial;
          material.emissive.set(isSelected ? '#3b2f1a' : '#000000');
          material.emissiveIntensity = isSelected ? 0.7 : 0;
          const ringMaterial = entry.ring.material as THREE.LineBasicMaterial;
          ringMaterial.color.set(isSelected ? '#f5f5f5' : '#3a3a3a');
          ringMaterial.opacity = isSelected ? 1 : 0.8;
          entry.orbitGroup.rotation.x = THREE.MathUtils.degToRad(entry.body.inclination ?? 0);
        });
        if (selectedRef.current !== null && bodyState[selectedRef.current]) {
          const target = bodyState[selectedRef.current].mesh.getWorldPosition(new THREE.Vector3());
          controls.target.lerp(target, 0.1);
        }
        controls.autoRotate = autoRotateRef.current && !reduced;
        controls.update();
        planetPositionsRef.current = bodyState.map((entry) => entry.mesh.getWorldPosition(new THREE.Vector3()));
        renderer.render(scene, camera);
        raf = requestAnimationFrame(tickFn);
      };
      const setRunning = (next: boolean) => {
        running = next;
        if (next && !raf) {
          clock.getDelta();
          raf = requestAnimationFrame(tickFn);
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
      raf = requestAnimationFrame(tickFn);
      return () => {
        cancelAnimationFrame(raf);
        running = false;
        stopObserving();
        observer.disconnect();
      };
    })();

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
      const hits = raycaster.intersectObjects(hitTargets, false);
      if (hits.length && typeof hits[0].object.userData.bodyIndex === 'number') {
        setSelected(hits[0].object.userData.bodyIndex as number);
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    return () => {
      tick();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      disposeObject3D(scene);
      renderer.dispose();
      renderer.domElement.remove();
      controlsRef.current = null;
      cameraRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, bodyColors, reduced]);

  const selectedBody = selected !== null ? data.bodies[selected] : null;

  function resetView() {
    setSelected(null);
    if (controlsRef.current && cameraRef.current) {
      controlsRef.current.target.set(0, 0, 0);
      cameraRef.current.position.set(0, 6.4, 11);
      controlsRef.current.update();
    }
  }

  return (
    <div className="cw-three">
      <div ref={containerRef} className="cw-three-viewport" />
      <div className="cw-three-controls">
        <div className="cw-three-control-grid">
          <div className="cw-control">
            <div className="cw-control-head">
              <span className="cw-label">Time</span>
              <span className="cw-readout">{time.toFixed(1)}</span>
            </div>
            <RangeSlider
              value={time}
              min={0}
              max={100}
              step={0.5}
              showTicks={false}
              aria-label="Orbital time"
              onValueChange={setTime}
            />
          </div>
          <div className="cw-control">
            <div className="cw-control-head">
              <span className="cw-label">Tilt</span>
              <span className="cw-readout">{tilt}°</span>
            </div>
            <RangeSlider
              value={tilt}
              min={-90}
              max={90}
              step={1}
              showTicks={false}
              aria-label="Orbital plane tilt"
              onValueChange={setTilt}
            />
          </div>
          <label className="cw-switch-label">
            <span>Orbit paths</span>
            <Switch checked={showOrbits} ariaLabel="Toggle orbit paths" onCheckedChange={setShowOrbits} />
          </label>
          <label className="cw-switch-label">
            <span>Auto-rotate</span>
            <Switch checked={autoRotate} ariaLabel="Toggle auto-rotate" disabled={reduced} onCheckedChange={setAutoRotate} />
          </label>
        </div>
        <div className="cw-three-control-grid cw-three-buttons">
          <Button type="button" size="sm" variant="primary" className="cw-btn" onClick={() => setPlaying((prev) => !prev)}>
            {playing ? 'Pause' : 'Play'}
          </Button>
          <Button type="button" size="sm" variant="outline" className="cw-btn" onClick={resetView}>
            Reset view
          </Button>
        </div>
        <p className="cw-three-hint">Click a body to focus it · drag to orbit · scroll to zoom</p>
      </div>

      <div className="cw-astro-legend">
        {data.bodies.map((body, index) => (
          <button
            key={`${body.name}-${index}`}
            type="button"
            className={`cw-astro-chip${selected === index ? ' is-active' : ''}`}
            onClick={() => setSelected(selected === index ? null : index)}
          >
            <span className="cw-astro-dot" style={{ backgroundColor: bodyColors[index] }} aria-hidden="true" />
            {body.name}
          </button>
        ))}
      </div>

      {selectedBody ? (
        <div className="cw-callout" role="status">
          <div className="cw-callout-head">
            <span className="cw-label">{selectedBody.name}</span>
            <Button type="button" size="sm" variant="ghost" className="cw-btn" onClick={() => setSelected(null)}>
              Clear focus
            </Button>
          </div>
          <dl className="cw-callout-grid">
            <div><dt>Orbit radius</dt><dd>{selectedBody.orbitRadius} AU</dd></div>
            <div><dt>Radius</dt><dd>{selectedBody.radius}</dd></div>
            <div><dt>Period</dt><dd>{selectedBody.period}</dd></div>
            <div><dt>Inclination</dt><dd>{selectedBody.inclination ?? 0}°</dd></div>
          </dl>
          {selectedBody.description ? <p className="cw-muted">{selectedBody.description}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
