import { useEffect, useRef, useState } from 'react';
import type { BufferAttribute, Line, Material, Vector3 } from 'three';

type ProgressRef = { current: number };

/**
 * Hero visual: a breathing particle sphere with three orbiting waveform rings.
 * Pointer moves tilt it; scroll progress (read from `progressRef`, so scrolling
 * never re-renders React) pulls the camera back and fades the particles.
 * three.js is imported lazily so it stays out of the main bundle. When WebGL is
 * unavailable, or the user prefers reduced motion, a static gradient is shown
 * instead, and reduced motion renders a single still frame.
 */
export function HeroScene({ progressRef }: { progressRef: ProgressRef }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'fallback'>('loading');

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    let cleanup: (() => void) | undefined;
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    (async () => {
      try {
        const THREE = await import('three');
        if (disposed) return;

        const canvas = document.createElement('canvas');
        canvas.className = 'landing-canvas';
        host.appendChild(canvas);
        const renderer = new THREE.WebGLRenderer({
          canvas,
          alpha: true,
          antialias: true,
          powerPreference: 'low-power',
        });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
        camera.position.z = 7;

        // Particles on a Fibonacci sphere: an even spread with no clumping.
        const COUNT = 2400;
        const base = new Float32Array(COUNT * 3);
        for (let i = 0; i < COUNT; i++) {
          const y = 1 - (i / (COUNT - 1)) * 2;
          const r = Math.sqrt(1 - y * y);
          const theta = Math.PI * (3 - Math.sqrt(5)) * i;
          base[i * 3] = Math.cos(theta) * r * 2.2;
          base[i * 3 + 1] = y * 2.2;
          base[i * 3 + 2] = Math.sin(theta) * r * 2.2;
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(base.slice(), 3));
        const pointMaterial = new THREE.PointsMaterial({
          size: 0.035,
          color: 0x7dd3fc,
          transparent: true,
          opacity: 0.9,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const points = new THREE.Points(geometry, pointMaterial);
        scene.add(points);

        const rings: Line[] = [];
        for (let k = 0; k < 3; k++) {
          const radius = 2.9 + k * 0.5;
          const ring: Vector3[] = [];
          for (let s = 0; s <= 160; s++) {
            const a = (s / 160) * Math.PI * 2;
            ring.push(new THREE.Vector3(Math.cos(a) * radius, Math.sin(a) * 0.15, Math.sin(a) * radius));
          }
          const ringGeometry = new THREE.BufferGeometry().setFromPoints(ring);
          const ringMaterial = new THREE.LineBasicMaterial({
            color: k === 1 ? 0xc4b5fd : 0x5eead4,
            transparent: true,
            opacity: 0.35 - k * 0.08,
          });
          const line = new THREE.Line(ringGeometry, ringMaterial);
          line.rotation.x = 0.6 + k * 0.35;
          scene.add(line);
          rings.push(line);
        }

        const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
        const onPointerMove = (event: PointerEvent) => {
          const rect = host.getBoundingClientRect();
          pointer.tx = ((event.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
          pointer.ty = ((event.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
        };
        host.addEventListener('pointermove', onPointerMove);

        const resize = () => {
          const width = Math.max(1, host.clientWidth);
          const height = Math.max(1, host.clientHeight);
          renderer.setSize(width, height, false);
          camera.aspect = width / height;
          camera.updateProjectionMatrix();
        };
        const observer = new ResizeObserver(resize);
        observer.observe(host);
        resize();

        const positionAttribute = geometry.getAttribute('position') as BufferAttribute;
        const start = performance.now();
        let raf = 0;
        const draw = (now: number) => {
          const t = (now - start) / 1000;
          const progress = progressRef.current;
          pointer.x += (pointer.tx - pointer.x) * 0.05;
          pointer.y += (pointer.ty - pointer.y) * 0.05;

          points.rotation.y = t * 0.08 + pointer.x * 0.35 + progress * 1.2;
          points.rotation.x = pointer.y * 0.2;
          for (let i = 0; i < COUNT; i++) {
            const k = i * 3;
            const wobble = 1 + 0.08 * Math.sin(t * 1.6 + base[k] * 2);
            positionAttribute.setXYZ(i, base[k] * wobble, base[k + 1] * wobble, base[k + 2] * wobble);
          }
          positionAttribute.needsUpdate = true;
          rings.forEach((ring, i) => {
            ring.rotation.z = t * (0.15 + i * 0.05) * (i % 2 ? -1 : 1);
          });
          camera.position.z = 7 + progress * 3;
          pointMaterial.opacity = 0.9 - progress * 0.6;
          renderer.render(scene, camera);
          if (!reduceMotion) raf = requestAnimationFrame(draw);
        };
        raf = requestAnimationFrame(draw);
        setStatus('ready');

        cleanup = () => {
          cancelAnimationFrame(raf);
          observer.disconnect();
          host.removeEventListener('pointermove', onPointerMove);
          geometry.dispose();
          pointMaterial.dispose();
          rings.forEach((ring) => {
            ring.geometry.dispose();
            (ring.material as Material).dispose();
          });
          renderer.dispose();
          renderer.forceContextLoss();
          canvas.remove();
        };
      } catch {
        if (!disposed) setStatus('fallback');
      }
    })();

    return () => {
      disposed = true;
      cleanup?.();
    };
  }, [progressRef]);

  return (
    <div
      ref={hostRef}
      className={`landing-scene landing-scene--${status}`}
      aria-hidden="true"
    >
      <div className="landing-scene-fallback" />
    </div>
  );
}
