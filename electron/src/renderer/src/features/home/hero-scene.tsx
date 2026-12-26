import { useEffect, useRef, useState } from 'react';
import type { BufferAttribute, Object3D } from 'three';

type ProgressRef = { current: number };

/** Aurora palette shared with the landing CSS (kept in step with home-landing.css). */
export const AURORA = {
  violet: 0x8b5cf6,
  cyan: 0x22d3ee,
  amber: 0xfbbf24,
  rose: 0xfb7185,
  ink: 0x07060f,
} as const;

/** Cheap smooth 3D value noise in [-1, 1]; deterministic, no allocations. */
export function wave(x: number, y: number, z: number, t: number): number {
  return (
    Math.sin(x * 1.7 + t * 1.1) * 0.5 +
    Math.sin(y * 2.3 - t * 0.9) * 0.3 +
    Math.sin(z * 1.9 + x * 0.6 + t * 0.7) * 0.2
  );
}

/**
 * Hero visual: a lit voice "core" wrapped in a noise-displaced wireframe shell,
 * three floating solids on an orbit, a Fibonacci particle halo and tilted rings.
 *
 * Scroll progress (read from `progressRef`, never via React state) pulls the
 * camera back, spreads the orbit and fades the halo. Pointer movement tilts the
 * scene. three.js is imported lazily so it stays out of the main bundle; without
 * WebGL, or with reduced motion (one still frame), the CSS gradient shows instead.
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
        const disposables: { dispose(): void }[] = [renderer];

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
        camera.position.z = 8;

        scene.add(new THREE.AmbientLight(0xffffff, 0.35));
        const key = new THREE.DirectionalLight(0xffffff, 1.1);
        key.position.set(3, 4, 5);
        scene.add(key);
        const violetLight = new THREE.PointLight(AURORA.violet, 30, 20);
        violetLight.position.set(-4, -2, 3);
        scene.add(violetLight);
        const cyanLight = new THREE.PointLight(AURORA.cyan, 22, 20);
        cyanLight.position.set(4, 2, -3);
        scene.add(cyanLight);

        // Core: solid glow sphere inside a displaced wireframe shell.
        const coreGeometry = new THREE.SphereGeometry(0.85, 48, 32);
        const coreMaterial = new THREE.MeshStandardMaterial({
          color: AURORA.violet,
          emissive: AURORA.violet,
          emissiveIntensity: 0.55,
          roughness: 0.25,
          metalness: 0.1,
        });
        const core = new THREE.Mesh(coreGeometry, coreMaterial);
        scene.add(core);
        disposables.push(coreGeometry, coreMaterial);

        const shellGeometry = new THREE.IcosahedronGeometry(1.45, 3);
        const shellBase = Float32Array.from(
          shellGeometry.getAttribute('position').array as ArrayLike<number>,
        );
        const shellMaterial = new THREE.MeshBasicMaterial({
          color: AURORA.cyan,
          wireframe: true,
          transparent: true,
          opacity: 0.32,
        });
        const shell = new THREE.Mesh(shellGeometry, shellMaterial);
        scene.add(shell);
        disposables.push(shellGeometry, shellMaterial);

        // Floating solids on an orbit; scroll widens the orbit and speeds them up.
        const solidSpecs = [
          {
            geometry: new THREE.TorusKnotGeometry(0.42, 0.14, 160, 24),
            color: AURORA.amber,
            metal: 0.7,
            rough: 0.25,
            opacity: 1,
          },
          {
            geometry: new THREE.OctahedronGeometry(0.5, 0),
            color: AURORA.cyan,
            metal: 0.1,
            rough: 0.12,
            opacity: 0.6,
          },
          {
            geometry: new THREE.IcosahedronGeometry(0.42, 0),
            color: AURORA.rose,
            metal: 0.2,
            rough: 0.4,
            opacity: 1,
          },
          {
            geometry: new THREE.DodecahedronGeometry(0.4, 0),
            color: AURORA.violet,
            metal: 0.5,
            rough: 0.3,
            opacity: 1,
          },
          {
            geometry: new THREE.TorusGeometry(0.34, 0.09, 16, 48),
            color: AURORA.cyan,
            metal: 0.6,
            rough: 0.2,
            opacity: 1,
          },
          {
            geometry: new THREE.ConeGeometry(0.3, 0.7, 6),
            color: AURORA.amber,
            metal: 0.3,
            rough: 0.35,
            opacity: 0.85,
          },
          {
            geometry: new THREE.BoxGeometry(0.46, 0.46, 0.46),
            color: AURORA.rose,
            metal: 0.4,
            rough: 0.2,
            opacity: 0.9,
          },
        ];
        const solids = solidSpecs.map((spec, i) => {
          const material = new THREE.MeshStandardMaterial({
            color: spec.color,
            metalness: spec.metal,
            roughness: spec.rough,
            transparent: spec.opacity < 1,
            opacity: spec.opacity,
          });
          const mesh = new THREE.Mesh(spec.geometry, material);
          scene.add(mesh);
          disposables.push(spec.geometry, material);
          return {
            mesh,
            angle: (i / solidSpecs.length) * Math.PI * 2,
            phase: i * 1.3,
            lift: 0.6 + (i % 3) * 0.35,
          };
        });

        // Swarm: 90 small spheres on tilted orbits, one InstancedMesh (one draw call).
        const SWARM = 90;
        const swarmGeometry = new THREE.SphereGeometry(0.035, 8, 6);
        const swarmMaterial = new THREE.MeshBasicMaterial({
          color: AURORA.cyan,
          transparent: true,
          opacity: 0.9,
        });
        const swarm = new THREE.InstancedMesh(swarmGeometry, swarmMaterial, SWARM);
        scene.add(swarm);
        disposables.push(swarmGeometry, swarmMaterial);

        // Audio bars: 64 bars around the core that rise and fall like a waveform.
        const BARS = 64;
        const barGeometry = new THREE.BoxGeometry(0.03, 1, 0.03);
        const barMaterial = new THREE.MeshBasicMaterial({
          color: AURORA.violet,
          transparent: true,
          opacity: 0.8,
        });
        const bars = new THREE.InstancedMesh(barGeometry, barMaterial, BARS);
        scene.add(bars);
        disposables.push(barGeometry, barMaterial);

        // Particle halo on a Fibonacci sphere: an even spread with no clumping.
        const COUNT = 1800;
        const haloBase = new Float32Array(COUNT * 3);
        for (let i = 0; i < COUNT; i++) {
          const y = 1 - (i / (COUNT - 1)) * 2;
          const r = Math.sqrt(1 - y * y);
          const theta = Math.PI * (3 - Math.sqrt(5)) * i;
          haloBase[i * 3] = Math.cos(theta) * r * 2.6;
          haloBase[i * 3 + 1] = y * 2.6;
          haloBase[i * 3 + 2] = Math.sin(theta) * r * 2.6;
        }
        const haloGeometry = new THREE.BufferGeometry();
        haloGeometry.setAttribute('position', new THREE.BufferAttribute(haloBase.slice(), 3));
        const haloMaterial = new THREE.PointsMaterial({
          size: 0.03,
          color: AURORA.violet,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const halo = new THREE.Points(haloGeometry, haloMaterial);
        scene.add(halo);
        disposables.push(haloGeometry, haloMaterial);

        // Tilted orbit rings.
        const rings: Object3D[] = [];
        [AURORA.cyan, AURORA.violet, AURORA.amber].forEach((color, k) => {
          const geometry = new THREE.TorusGeometry(2.7 + k * 0.45, 0.008, 6, 220);
          const material = new THREE.MeshBasicMaterial({
            color,
            transparent: true,
            opacity: 0.4 - k * 0.09,
          });
          const ring = new THREE.Mesh(geometry, material);
          ring.rotation.x = 1.1 + k * 0.35;
          ring.rotation.y = k * 0.5;
          scene.add(ring);
          rings.push(ring);
          disposables.push(geometry, material);
        });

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

        const haloPosition = haloGeometry.getAttribute('position') as BufferAttribute;
        const shellPosition = shellGeometry.getAttribute('position') as BufferAttribute;
        const start = performance.now();
        let raf = 0;
        const draw = (now: number) => {
          const t = (now - start) / 1000;
          const progress = progressRef.current;
          pointer.x += (pointer.tx - pointer.x) * 0.05;
          pointer.y += (pointer.ty - pointer.y) * 0.05;

          // Scene tilt: pointer plus a steady drift, and scroll turns it further.
          const spin = t * 0.1 + pointer.x * 0.35 + progress * 1.4;
          core.rotation.y = spin;
          shell.rotation.y = -spin * 0.6;
          shell.rotation.x = pointer.y * 0.25;
          halo.rotation.y = spin * 0.5;
          halo.rotation.x = pointer.y * 0.2;

          // Core "breathes" like a voice: a slow envelope plus pulse.
          const envelope = 0.5 + 0.5 * Math.sin(t * 2.2) * Math.sin(t * 0.7 + 1);
          core.scale.setScalar(1 - progress * 0.25 + envelope * 0.04);
          coreMaterial.emissiveIntensity = 0.4 + envelope * 0.35;

          // Shell vertices ripple. Displacement depends only on the base position,
          // so duplicated vertices of the non-indexed geometry stay seamless.
          const amp = 0.09 + envelope * 0.05;
          for (let i = 0; i < shellPosition.count; i++) {
            const k = i * 3;
            const x = shellBase[k];
            const y = shellBase[k + 1];
            const z = shellBase[k + 2];
            const s = 1 + amp * wave(x, y, z, t * 1.4);
            shellPosition.setXYZ(i, x * s, y * s, z * s);
          }
          shellPosition.needsUpdate = true;

          // Halo wobble, as before, scaled down so it reads as shimmer.
          for (let i = 0; i < COUNT; i++) {
            const k = i * 3;
            const w = 1 + 0.06 * Math.sin(t * 1.6 + haloBase[k] * 2);
            haloPosition.setXYZ(i, haloBase[k] * w, haloBase[k + 1] * w, haloBase[k + 2] * w);
          }
          haloPosition.needsUpdate = true;

          // Solids orbit; scroll widens the orbit and makes them spin faster.
          const orbit = 3.1 + progress * 1.3;
          solids.forEach(({ mesh, angle, phase, lift }, i) => {
            const a = angle + t * (0.22 + i * 0.05) + progress * 0.8;
            mesh.position.set(
              Math.cos(a) * orbit,
              Math.sin(a * 1.3 + phase) * lift,
              Math.sin(a) * orbit * 0.55,
            );
            mesh.rotation.x = t * (0.5 + i * 0.12);
            mesh.rotation.y = t * (0.4 + i * 0.15) + progress * 2;
          });

          rings.forEach((ring, i) => {
            ring.rotation.z = t * (0.12 + i * 0.05) * (i % 2 ? -1 : 1);
          });

          // Swarm drifts on three tilted orbits.
          const dummy = new THREE.Object3D();
          for (let i = 0; i < SWARM; i++) {
            const a = (i / SWARM) * Math.PI * 2 + t * (0.3 + (i % 3) * 0.08);
            const r = 3.4 + progress * 1.2 + Math.sin(t + i) * 0.15;
            const tilt = (i % 3) * 0.6;
            dummy.position.set(
              Math.cos(a) * r,
              Math.sin(a) * r * Math.sin(tilt + 0.4),
              Math.sin(a) * r * Math.cos(tilt),
            );
            dummy.scale.setScalar(0.7 + 0.6 * Math.abs(Math.sin(t * 2 + i)));
            dummy.updateMatrix();
            swarm.setMatrixAt(i, dummy.matrix);
          }
          swarm.instanceMatrix.needsUpdate = true;
          swarm.rotation.y = spin * -0.4;

          // Audio bars: height follows a travelling wave; the ring turns slowly.
          for (let i = 0; i < BARS; i++) {
            const a = (i / BARS) * Math.PI * 2;
            const h = 0.18 + 0.32 * (0.5 + 0.5 * Math.sin(a * 4 - t * 4 + envelope * 2));
            dummy.position.set(Math.cos(a) * 1.25, 0, Math.sin(a) * 1.25);
            dummy.rotation.set(0, -a, 0);
            dummy.scale.set(1, h * 2.2, 1);
            dummy.updateMatrix();
            bars.setMatrixAt(i, dummy.matrix);
          }
          bars.instanceMatrix.needsUpdate = true;
          bars.rotation.y = spin * 0.3;
          barMaterial.opacity = 0.8 - progress * 0.5;

          camera.position.z = 8 + progress * 3.5;
          haloMaterial.opacity = 0.85 - progress * 0.6;
          renderer.render(scene, camera);
          if (!reduceMotion) raf = requestAnimationFrame(draw);
        };
        raf = requestAnimationFrame(draw);
        setStatus('ready');

        cleanup = () => {
          cancelAnimationFrame(raf);
          observer.disconnect();
          host.removeEventListener('pointermove', onPointerMove);
          disposables.forEach((item) => item.dispose());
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
    <div ref={hostRef} className={`landing-scene landing-scene--${status}`} aria-hidden="true">
      <div className="landing-scene-fallback" />
    </div>
  );
}
