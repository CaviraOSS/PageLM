'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Button } from '../../../../app/(workspace)/_components/ui-kit/components/motion/button/base';
import { RangeSlider } from '../../../../app/(workspace)/_components/ui-kit/components/motion/range-slider';
import type { ThreePhysicsLabWidgetData, WidgetSliderParameter } from '../../../../modules/ai/chat-widget-schema.ts';
import { createRenderer, disposeObject3D, observeVisibility, setupControls } from './helpers';

type Simulation = ThreePhysicsLabWidgetData['simulation'];

const SIM_PARAM_META: Record<Simulation, Record<string, { label: string; unit: string; min: number; max: number; step: number; defaultValue: number }>> = {
  wave: {
    amplitude: { label: 'Amplitude', unit: '', min: 0.2, max: 2, step: 0.1, defaultValue: 1 },
    frequency: { label: 'Frequency', unit: 'Hz', min: 0.2, max: 3, step: 0.1, defaultValue: 1 },
    wavelength: { label: 'Wavelength', unit: '', min: 0.5, max: 4, step: 0.1, defaultValue: 2 },
    separation: { label: 'Source separation', unit: '', min: 0.5, max: 4, step: 0.1, defaultValue: 2 },
  },
  pendulum: {
    length: { label: 'Length', unit: 'm', min: 0.5, max: 4, step: 0.1, defaultValue: 2 },
    gravity: { label: 'Gravity', unit: 'm/s²', min: 1, max: 20, step: 0.1, defaultValue: 9.8 },
    damping: { label: 'Damping', unit: '', min: 0, max: 0.6, step: 0.01, defaultValue: 0.04 },
    initialAngle: { label: 'Initial angle', unit: '°', min: 5, max: 80, step: 1, defaultValue: 35 },
  },
  projectile: {
    speed: { label: 'Launch speed', unit: 'm/s', min: 4, max: 30, step: 0.5, defaultValue: 18 },
    angle: { label: 'Launch angle', unit: '°', min: 5, max: 85, step: 1, defaultValue: 45 },
    gravity: { label: 'Gravity', unit: 'm/s²', min: 1, max: 20, step: 0.1, defaultValue: 9.8 },
    drag: { label: 'Drag', unit: '', min: 0, max: 0.4, step: 0.01, defaultValue: 0 },
  },
  orbit: {
    speed: { label: 'Orbital speed', unit: '×', min: 0.4, max: 1.6, step: 0.05, defaultValue: 1 },
    gravity: { label: 'Central gravity', unit: '×', min: 0.4, max: 2.5, step: 0.05, defaultValue: 1 },
    eccentricity: { label: 'Eccentricity', unit: '', min: 0, max: 0.8, step: 0.02, defaultValue: 0.2 },
  },
};

function buildParamDefs(data: ThreePhysicsLabWidgetData): WidgetSliderParameter[] {
  const meta = SIM_PARAM_META[data.simulation];
  if (data.parameters?.length) {
    return data.parameters.map((param) => {
      const fallback = meta[param.id];
      return {
        ...param,
        label: param.label || fallback?.label || param.id,
        unit: param.unit ?? fallback?.unit ?? '',
      };
    });
  }
  return Object.entries(meta).map(([id, spec]) => ({
    kind: 'slider' as const,
    id,
    label: spec.label,
    unit: spec.unit,
    min: spec.min,
    max: spec.max,
    step: spec.step,
    defaultValue: spec.defaultValue,
  }));
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function setCylinderBetween(mesh: THREE.Mesh, start: THREE.Vector3, end: THREE.Vector3) {
  const dir = new THREE.Vector3().subVectors(end, start);
  const length = Math.max(0.001, dir.length());
  mesh.position.copy(start).add(end).multiplyScalar(0.5);
  mesh.scale.set(1, length, 1);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
}

export function PhysicsLabScene({ data, reduced }: { data: ThreePhysicsLabWidgetData; reduced: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const defs = useMemo(() => buildParamDefs(data), [data]);
  const [values, setValues] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    for (const def of defs) initial[def.id] = def.defaultValue;
    return initial;
  });
  const [playing, setPlaying] = useState(!reduced);
  const valuesRef = useRef(values);
  valuesRef.current = values;
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const resetRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const initial: Record<string, number> = {};
    for (const def of defs) initial[def.id] = def.defaultValue;
    setValues(initial);
    setPlaying(!reduced);
  }, [defs, reduced]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#050506');
    const camera = new THREE.PerspectiveCamera(45, container.clientWidth / Math.max(1, container.clientHeight), 0.1, 200);
    camera.position.set(0, 2.6, 8.2);
    camera.lookAt(0, 1.1, 0);
    const renderer = createRenderer(container);
    const controls = setupControls(camera, renderer.domElement, { minDistance: 3, maxDistance: 20 });
    controls.target.set(0, 1.1, 0);

    scene.add(new THREE.AmbientLight(0xffffff, 0.7));
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.5);
    keyLight.position.set(4, 8, 6);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0xe8c69a, 0.5);
    rimLight.position.set(-5, 1, -4);
    scene.add(rimLight);

    const grid = new THREE.GridHelper(9, 18, 0x252525, 0x141414);
    grid.position.y = -0.02;
    scene.add(grid);

    let resetSimulation: () => void = () => {};
    let updateWorld: (dt: number, elapsed: number) => void = () => {};

    if (data.simulation === 'wave') {
      const segments = 34;
      const count = segments + 1;
      const positions = new Float32Array(count * count * 3);
      const indices: number[] = [];
      for (let row = 0; row < segments; row += 1) {
        for (let col = 0; col < segments; col += 1) {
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
      const material = new THREE.MeshStandardMaterial({
        color: new THREE.Color('#d2d2d2'),
        roughness: 0.5,
        metalness: 0.12,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geometry, material);
      const wire = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: 0x404040, wireframe: true, transparent: true, opacity: 0.35 }));
      scene.add(mesh, wire);
      const sourceMat = new THREE.MeshStandardMaterial({ color: 0xe8c69a, emissive: 0x6b4a20, emissiveIntensity: 0.5 });
      const sourceGeom = new THREE.SphereGeometry(0.1, 16, 12);
      const sourceA = new THREE.Mesh(sourceGeom, sourceMat);
      const sourceB = new THREE.Mesh(sourceGeom, sourceMat);
      scene.add(sourceA, sourceB);

      updateWorld = (_dt, elapsed) => {
        const amp = valuesRef.current.amplitude ?? 1;
        const freq = valuesRef.current.frequency ?? 1;
        const wavelength = valuesRef.current.wavelength ?? 2;
        const separation = valuesRef.current.separation ?? 2;
        sourceA.position.set(-separation / 2, 0.06, 0);
        sourceB.position.set(separation / 2, 0.06, 0);
        const k = (Math.PI * 2) / Math.max(0.2, wavelength);
        const omega = Math.PI * 2 * freq;
        let index = 0;
        for (let row = 0; row < count; row += 1) {
          const z = row / segments * 6 - 3;
          for (let col = 0; col < count; col += 1) {
            const x = col / segments * 6 - 3;
            const r1 = Math.hypot(x - sourceA.position.x, z);
            const r2 = Math.hypot(x - sourceB.position.x, z);
            const h = amp * 0.55 * (Math.sin(k * r1 - omega * elapsed) + Math.sin(k * r2 - omega * elapsed)) * Math.exp(-0.12 * Math.hypot(x, z));
            positions[index] = x;
            positions[index + 1] = clamp(h, -1.2, 1.2) + 1.3;
            positions[index + 2] = z;
            index += 3;
          }
        }
        const attr = geometry.getAttribute('position') as THREE.BufferAttribute;
        attr.needsUpdate = true;
        geometry.computeVertexNormals();
      };
    } else if (data.simulation === 'pendulum') {
      const pivot = new THREE.Vector3(0, 2.9, 0);
      const supportGeom = new THREE.BoxGeometry(1.6, 0.08, 0.3);
      const supportMat = new THREE.MeshStandardMaterial({ color: 0x2c2c2c, roughness: 0.7 });
      const support = new THREE.Mesh(supportGeom, supportMat);
      support.position.copy(pivot);
      scene.add(support);
      const rodGeom = new THREE.CylinderGeometry(0.035, 0.035, 1, 12);
      const rodMat = new THREE.MeshStandardMaterial({ color: 0x9a9a9a, roughness: 0.5, metalness: 0.3 });
      const rod = new THREE.Mesh(rodGeom, rodMat);
      scene.add(rod);
      const bobGeom = new THREE.SphereGeometry(0.32, 28, 20);
      const bobMat = new THREE.MeshStandardMaterial({ color: 0xe8c69a, roughness: 0.32, metalness: 0.25 });
      const bob = new THREE.Mesh(bobGeom, bobMat);
      scene.add(bob);

      let theta = THREE.MathUtils.degToRad(valuesRef.current.initialAngle ?? 35);
      let omega = 0;
      resetSimulation = () => {
        theta = THREE.MathUtils.degToRad(valuesRef.current.initialAngle ?? 35);
        omega = 0;
      };

      updateWorld = (dt) => {
        const length = Math.max(0.4, valuesRef.current.length ?? 2);
        const gravity = valuesRef.current.gravity ?? 9.8;
        const damping = valuesRef.current.damping ?? 0.04;
        const steps = 4;
        const stepDt = dt / steps;
        for (let i = 0; i < steps; i += 1) {
          const alpha = -(gravity / length) * Math.sin(theta) - damping * omega;
          omega += alpha * stepDt;
          theta += omega * stepDt;
        }
        const bobPos = new THREE.Vector3(
          pivot.x + Math.sin(theta) * length,
          pivot.y - Math.cos(theta) * length,
          pivot.z,
        );
        setCylinderBetween(rod, pivot, bobPos);
        bob.position.copy(bobPos);
      };
      resetSimulation();
      updateWorld(0.016, 0);
    } else if (data.simulation === 'projectile') {
      const launch = new THREE.Vector3(-3.2, 0.06, 0);
      const ballGeom = new THREE.SphereGeometry(0.14, 20, 14);
      const ballMat = new THREE.MeshStandardMaterial({ color: 0xe8c69a, roughness: 0.35, metalness: 0.2 });
      const ball = new THREE.Mesh(ballGeom, ballMat);
      ball.position.copy(launch);
      scene.add(ball);
      const trailMax = 90;
      const trailPositions = new Float32Array(trailMax * 3);
      const trailGeometry = new THREE.BufferGeometry();
      trailGeometry.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
      const trailLine = new THREE.Line(trailGeometry, new THREE.LineBasicMaterial({ color: 0x5a5a5a, transparent: true, opacity: 0.8 }));
      scene.add(trailLine);
      const predictedMax = 120;
      const predictedPositions = new Float32Array(predictedMax * 3);
      const predictedGeometry = new THREE.BufferGeometry();
      predictedGeometry.setAttribute('position', new THREE.BufferAttribute(predictedPositions, 3));
      const predictedLine = new THREE.Line(predictedGeometry, new THREE.LineDashedMaterial({ color: 0x3a3a3a, dashSize: 0.16, gapSize: 0.12 }));
      scene.add(predictedLine);

      let x = 0;
      let y = 0.06;
      let vx = 0;
      let vy = 0;
      let trailCount = 0;
      let flightTime = 0;

      const launchBall = () => {
        const speed = valuesRef.current.speed ?? 18;
        const angle = THREE.MathUtils.degToRad(valuesRef.current.angle ?? 45);
        x = 0;
        y = 0.06;
        vx = speed * Math.cos(angle) * 0.16;
        vy = speed * Math.sin(angle) * 0.16;
        trailCount = 0;
        flightTime = 0;
      };
      resetSimulation = launchBall;

      updateWorld = (dt) => {
        const gravity = valuesRef.current.gravity ?? 9.8;
        const drag = valuesRef.current.drag ?? 0;
        flightTime += dt;
        x += vx * dt;
        y += vy * dt;
        vy -= gravity * 0.16 * dt;
        vx -= drag * vx * dt;
        vy -= drag * vy * dt;
        if (y < 0.06 || x > 4 || flightTime > 14) {
          launchBall();
        }
        ball.position.set(launch.x + x, Math.max(0.06, y), 0);
        if (trailCount < trailMax) {
          trailPositions[trailCount * 3] = ball.position.x;
          trailPositions[trailCount * 3 + 1] = ball.position.y;
          trailPositions[trailCount * 3 + 2] = ball.position.z;
          trailCount += 1;
          const attr = trailGeometry.getAttribute('position') as THREE.BufferAttribute;
          attr.needsUpdate = true;
          trailGeometry.setDrawRange(0, trailCount);
        }
        const speed = valuesRef.current.speed ?? 18;
        const angle = THREE.MathUtils.degToRad(valuesRef.current.angle ?? 45);
        const vx0 = speed * Math.cos(angle) * 0.16;
        const vy0 = speed * Math.sin(angle) * 0.16;
        let px = 0;
        let py = 0.06;
        let pvx = vx0;
        let pvy = vy0;
        let index = 0;
        for (let i = 0; i < predictedMax; i += 1) {
          py += pvy * 0.03;
          px += pvx * 0.03;
          pvy -= gravity * 0.16 * 0.03;
          pvx -= drag * pvx * 0.03;
          pvy -= drag * pvy * 0.03;
          if (py < 0.06 || px > 4.4) break;
          predictedPositions[index] = launch.x + px;
          predictedPositions[index + 1] = py;
          predictedPositions[index + 2] = 0;
          index += 3;
        }
        const predAttr = predictedGeometry.getAttribute('position') as THREE.BufferAttribute;
        predAttr.needsUpdate = true;
        predictedGeometry.setDrawRange(0, index / 3);
        predictedLine.computeLineDistances();
      };
      launchBall();
    } else {
      const starGeom = new THREE.SphereGeometry(0.42, 28, 20);
      const starMat = new THREE.MeshStandardMaterial({ color: 0xf5d38a, emissive: 0x8a6a2a, emissiveIntensity: 0.7, roughness: 0.4 });
      const star = new THREE.Mesh(starGeom, starMat);
      scene.add(star);
      const planetGeom = new THREE.SphereGeometry(0.18, 24, 16);
      const planetMat = new THREE.MeshStandardMaterial({ color: 0xe8c69a, roughness: 0.4, metalness: 0.15 });
      const planet = new THREE.Mesh(planetGeom, planetMat);
      scene.add(planet);
      const trailMax = 320;
      const trailPositions = new Float32Array(trailMax * 3);
      const trailGeometry = new THREE.BufferGeometry();
      trailGeometry.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
      const trail = new THREE.Line(trailGeometry, new THREE.LineBasicMaterial({ color: 0x4a4a4a, transparent: true, opacity: 0.85 }));
      scene.add(trail);
      const orbitRingGeom = new THREE.RingGeometry(1.92, 2.0, 96);
      const orbitRingMat = new THREE.MeshBasicMaterial({ color: 0x252525, side: THREE.DoubleSide });
      const orbitRing = new THREE.Mesh(orbitRingGeom, orbitRingMat);
      orbitRing.rotation.x = -Math.PI / 2;
      scene.add(orbitRing);

      let px = 2;
      let pz = 0;
      let vox = 0;
      let voz = 1;
      let trailCount = 0;
      let accumulator = 0;

      const resetOrbit = () => {
        const gravity = valuesRef.current.gravity ?? 1;
        const speed = valuesRef.current.speed ?? 1;
        const eccentricity = valuesRef.current.eccentricity ?? 0.2;
        px = 2;
        pz = 0;
        const tangential = Math.sqrt(Math.max(0.05, gravity * (1 + eccentricity))) * speed;
        vox = 0;
        voz = tangential;
        trailCount = 0;
        accumulator = 0;
      };
      resetSimulation = resetOrbit;
      resetOrbit();

      updateWorld = (dt) => {
        const gravity = valuesRef.current.gravity ?? 1;
        const speed = valuesRef.current.speed ?? 1;
        accumulator += dt * speed;
        const step = 0.006;
        let steps = 0;
        while (accumulator > step && steps < 120) {
          const r2 = px * px + pz * pz;
          const r = Math.sqrt(r2);
          const invR3 = 1 / Math.max(0.05, r2 * r);
          vox -= gravity * 4 * px * invR3 * step;
          voz -= gravity * 4 * pz * invR3 * step;
          px += vox * step;
          pz += voz * step;
          if (trailCount < trailMax) {
            trailPositions[trailCount * 3] = px;
            trailPositions[trailCount * 3 + 1] = 0;
            trailPositions[trailCount * 3 + 2] = pz;
            trailCount += 1;
          } else {
            trailPositions.copyWithin(0, 3);
            trailPositions[(trailMax - 1) * 3] = px;
            trailPositions[(trailMax - 1) * 3 + 1] = 0;
            trailPositions[(trailMax - 1) * 3 + 2] = pz;
          }
          accumulator -= step;
          steps += 1;
          if (px * px + pz * pz < 0.25 || px * px + pz * pz > 400) resetOrbit();
        }
        planet.position.set(px, 0, pz);
        const trailAttr = trailGeometry.getAttribute('position') as THREE.BufferAttribute;
        trailAttr.needsUpdate = true;
        trailGeometry.setDrawRange(0, trailCount);
      };
    }

    const loop = (() => {
      const clock = new THREE.Clock();
      let raf = 0;
      let running = true;
      let elapsed = 0;
      const tick = () => {
        if (!running) return;
        const dt = Math.min(clock.getDelta(), 0.05);
        if (playingRef.current) {
          elapsed += dt;
          updateWorld(dt, elapsed);
        }
        controls.update();
        renderer.render(scene, camera);
        raf = requestAnimationFrame(tick);
      };
      const setRunning = (next: boolean) => {
        running = next;
        if (next && !raf) {
          clock.getDelta();
          raf = requestAnimationFrame(tick);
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
      updateWorld(0.016, 0);
      raf = requestAnimationFrame(tick);
      return () => {
        cancelAnimationFrame(raf);
        running = false;
        stopObserving();
        observer.disconnect();
      };
    })();

    resetRef.current = () => {
      resetSimulation();
    };

    return () => {
      loop();
      controls.dispose();
      disposeObject3D(scene);
      renderer.dispose();
      renderer.domElement.remove();
      resetRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.simulation, reduced]);

  return (
    <div className="cw-three">
      <div ref={containerRef} className="cw-three-viewport" />
      <div className="cw-three-controls">
        <div className="cw-three-control-grid">
          {defs.map((def) => (
            <div key={def.id} className="cw-control">
              <div className="cw-control-head">
                <span className="cw-label">{def.label}</span>
                <span className="cw-readout">
                  {Number((values[def.id] ?? def.defaultValue).toPrecision(4))}{def.unit ? ` ${def.unit}` : ''}
                </span>
              </div>
              <RangeSlider
                value={values[def.id] ?? def.defaultValue}
                min={def.min}
                max={def.max}
                step={def.step}
                showTicks={false}
                aria-label={def.label}
                onValueChange={(value) => setValues((prev) => ({ ...prev, [def.id]: value }))}
              />
            </div>
          ))}
        </div>
        <div className="cw-three-control-grid cw-three-buttons">
          <Button type="button" size="sm" variant="primary" className="cw-btn" onClick={() => setPlaying((prev) => !prev)}>
            {playing ? 'Pause' : 'Play'}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="cw-btn"
            onClick={() => {
              resetRef.current?.();
              setPlaying(!reduced);
            }}
          >
            Reset
          </Button>
        </div>
        <p className="cw-three-hint">
          {data.simulation === 'wave' && 'Two coherent sources create an interference pattern.'}
          {data.simulation === 'pendulum' && 'Damped simple pendulum with live length and gravity.'}
          {data.simulation === 'projectile' && 'Ballistic launch with gravity and optional linear drag.'}
          {data.simulation === 'orbit' && 'Gravitational orbit around a central mass.'}
        </p>
      </div>
    </div>
  );
}
