import { useEffect, useRef } from "react";
import * as THREE from "three";

/**
 * A ring of payment "coins" orbiting a tilted loop: one cycle = one period.
 * Each coin lights up in acid as it passes the collect point, then cools.
 */
export default function Hero3D() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
    camera.position.set(0, 0, 13);

    const ACID = new THREE.Color("#c8ff3d");
    const COOL = new THREE.Color("#2a2a31");

    const rig = new THREE.Group();
    rig.rotation.set(-0.95, 0.15, 0.35);
    rig.position.set(3.4, -0.2, 0);
    scene.add(rig);

    // the loop
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(3.4, 0.035, 16, 240),
      new THREE.MeshBasicMaterial({ color: "#3a3a44" }),
    );
    rig.add(ring);
    const ring2 = new THREE.Mesh(
      new THREE.TorusGeometry(4.3, 0.012, 8, 240),
      new THREE.MeshBasicMaterial({ color: "#26262d" }),
    );
    rig.add(ring2);

    // core: the subscription UTxO
    const core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.15, 1),
      new THREE.MeshStandardMaterial({ color: "#16161b", metalness: 0.6, roughness: 0.35, flatShading: true }),
    );
    rig.add(core);
    const coreWire = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1.17, 1)),
      new THREE.LineBasicMaterial({ color: "#c8ff3d", transparent: true, opacity: 0.55 }),
    );
    rig.add(coreWire);

    // coins
    const N = 12;
    const coinGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.08, 40);
    const coins: { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; heat: number }[] = [];
    for (let i = 0; i < N; i++) {
      const mat = new THREE.MeshStandardMaterial({ color: COOL.clone(), metalness: 0.7, roughness: 0.3, emissive: new THREE.Color("#000") });
      const mesh = new THREE.Mesh(coinGeo, mat);
      rig.add(mesh);
      coins.push({ mesh, mat, heat: 0 });
    }

    // collect marker
    const marker = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 16, 16),
      new THREE.MeshBasicMaterial({ color: ACID }),
    );
    marker.position.set(3.4, 0, 0);
    rig.add(marker);

    scene.add(new THREE.AmbientLight("#ffffff", 0.35));
    const key = new THREE.DirectionalLight("#ffffff", 1.6);
    key.position.set(5, 6, 8);
    scene.add(key);
    const rim = new THREE.PointLight("#c8ff3d", 18, 14);
    rim.position.set(6, 0, 2);
    rig.add(rim);

    const mouse = { x: 0, y: 0 };
    const onMove = (e: PointerEvent) => {
      mouse.x = e.clientX / window.innerWidth - 0.5;
      mouse.y = e.clientY / window.innerHeight - 0.5;
    };
    window.addEventListener("pointermove", onMove);

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = canvas;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      rig.position.x = w < 800 ? 0 : 3.4;
      rig.position.y = w < 800 ? -2.6 : -0.2;
      camera.updateProjectionMatrix();
    };
    resize();
    window.addEventListener("resize", resize);

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const clock = new THREE.Clock();
    let raf = 0;
    const tick = () => {
      const t = clock.getElapsedTime() * (reduced ? 0 : 1);
      const speed = 0.32;
      coins.forEach((c, i) => {
        const a = (i / N) * Math.PI * 2 + t * speed;
        c.mesh.position.set(Math.cos(a) * 3.4, Math.sin(a) * 3.4, 0);
        c.mesh.rotation.set(Math.PI / 2, 0, a + t);
        // near angle 0 = the collect point
        const d = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
        if (d < 0.12) c.heat = 1;
        c.heat *= 0.985;
        c.mat.color.copy(COOL).lerp(ACID, c.heat);
        c.mat.emissive.copy(ACID).multiplyScalar(c.heat * 0.45);
      });
      core.rotation.y = t * 0.25;
      core.rotation.x = t * 0.12;
      coreWire.rotation.copy(core.rotation);
      const s = 1 + Math.sin(t * 3) * 0.25;
      marker.scale.setScalar(s);
      rig.rotation.y += (mouse.x * 0.5 + 0.15 - rig.rotation.y) * 0.04;
      rig.rotation.x += (-0.95 + mouse.y * 0.4 - rig.rotation.x) * 0.04;
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    tick();

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("resize", resize);
      renderer.dispose();
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" />;
}
