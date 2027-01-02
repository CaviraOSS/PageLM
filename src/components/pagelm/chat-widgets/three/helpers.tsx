'use client';

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export const AMOLED_SERIES = [
  '#f5f5f5',
  '#e8c69a',
  '#b8c2b0',
  '#d48f7a',
  '#9a9a9a',
  '#d9cba8',
  '#8b9c96',
  '#b5b5b5',
] as const;

export const AMOLED_ACCENT = '#e8c69a';

export const ELEMENT_COLORS: Record<string, string> = {
  H: '#f5f5f5',
  C: '#8a8a8a',
  N: '#6b8fd6',
  O: '#d96a5a',
  F: '#9ad47a',
  Na: '#b48be0',
  Mg: '#8fd4a8',
  P: '#e08b4a',
  S: '#d9c25a',
  Cl: '#7bc47f',
  K: '#b48be0',
  Ca: '#a8b3a0',
  Fe: '#c28f7a',
  Cu: '#b9845c',
  Zn: '#9aaea8',
  Br: '#a55a4a',
  I: '#8a6bb4',
};

export const ELEMENT_RADII: Record<string, number> = {
  H: 0.3,
  C: 0.44,
  N: 0.42,
  O: 0.42,
  F: 0.38,
  P: 0.52,
  S: 0.52,
  Cl: 0.48,
  Na: 0.55,
  K: 0.62,
  Fe: 0.56,
};

export function elementColor(symbol: string, override?: string) {
  if (override) return override;
  const key = symbol.length > 1 ? `${symbol[0].toUpperCase()}${symbol.slice(1).toLowerCase()}` : symbol.toUpperCase();
  return ELEMENT_COLORS[symbol] ?? ELEMENT_COLORS[key] ?? '#b5b5b5';
}

export function elementRadius(symbol: string, override?: number) {
  if (typeof override === 'number') return override;
  const key = symbol.length > 1 ? `${symbol[0].toUpperCase()}${symbol.slice(1).toLowerCase()}` : symbol.toUpperCase();
  return ELEMENT_RADII[symbol] ?? ELEMENT_RADII[key] ?? 0.42;
}

export function createRenderer(container: HTMLDivElement) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setClearColor(new THREE.Color('#050506'), 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const width = Math.max(280, container.clientWidth || 640);
  const height = Math.max(260, container.clientHeight || 360);
  renderer.setSize(width, height, false);
  renderer.domElement.className = 'cw-three-canvas';
  renderer.domElement.setAttribute('aria-label', 'Interactive 3D visualization');
  container.appendChild(renderer.domElement);
  return renderer;
}

export function setupControls(camera: THREE.PerspectiveCamera, domElement: HTMLCanvasElement, options?: { autoRotate?: boolean; enablePan?: boolean; minDistance?: number; maxDistance?: number }) {
  const controls = new OrbitControls(camera, domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = options?.enablePan ?? false;
  controls.minDistance = options?.minDistance ?? 1.5;
  controls.maxDistance = options?.maxDistance ?? 40;
  controls.autoRotate = options?.autoRotate ?? false;
  controls.autoRotateSpeed = 0.8;
  return controls;
}

export function disposeObject3D(root: THREE.Object3D) {
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const material = (mesh as THREE.Mesh).material;
    if (!material) return;
    const mats = Array.isArray(material) ? material : [material];
    for (const mat of mats) {
      const m = mat as THREE.MeshStandardMaterial;
      if (m.map) m.map.dispose();
      if (m.alphaMap) m.alphaMap.dispose();
      mat.dispose();
    }
  });
}

export function makeLabelSprite(text: string, options?: { color?: string; background?: string; scale?: number }) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const fontSize = 30;
  ctx.font = `600 ${fontSize}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
  const measured = ctx.measureText(text).width;
  canvas.width = Math.min(512, Math.max(96, Math.ceil(measured + 44)));
  canvas.height = 64;
  const draw = canvas.getContext('2d');
  if (!draw) return null;
  draw.font = `600 ${fontSize}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
  draw.textBaseline = 'middle';
  draw.textAlign = 'center';
  draw.fillStyle = options?.background ?? 'rgba(5, 5, 6, 0.86)';
  const radius = 14;
  draw.beginPath();
  draw.roundRect(2, 6, canvas.width - 4, canvas.height - 12, radius);
  draw.fill();
  draw.strokeStyle = 'rgba(245, 245, 245, 0.18)';
  draw.lineWidth = 2;
  draw.stroke();
  draw.fillStyle = options?.color ?? '#f5f5f5';
  draw.fillText(text, canvas.width / 2, canvas.height / 2 + 1);

  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false });
  const sprite = new THREE.Sprite(material);
  const scale = options?.scale ?? 1;
  sprite.scale.set((canvas.width / canvas.height) * 0.38 * scale, 0.38 * scale, 1);
  sprite.renderOrder = 4;
  return sprite;
}

export function observeVisibility(container: HTMLElement, onChange: (visible: boolean) => void) {
  let visible = true;
  if (typeof IntersectionObserver !== 'undefined') {
    const observer = new IntersectionObserver((entries) => {
      const next = entries.some((entry) => entry.isIntersecting);
      visible = next && !document.hidden;
      onChange(visible);
    }, { threshold: 0.05 });
    observer.observe(container);
    const onVisibility = () => {
      visible = !document.hidden;
      onChange(visible);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }
  return () => {};
}

