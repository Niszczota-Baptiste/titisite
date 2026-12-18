import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import * as THREE from 'three';

// Visual relations between zones, computed by the terrain builder:
// 'route' connections are carved into the ground (with bridges over water) —
// here we add a pulse traveling the road when one endpoint is active.
// 'arc' connections are dotted red-ink journey lines, gently flowing.
export function Connections({ world, accent, activeId }) {
  const arcRefs = useRef([]);
  const pulseRefs = useRef([]);

  const arcs = useMemo(() => world.routes
    .filter((r) => r.style === 'arc')
    .map((r) => {
      if (r.points.length > 2) {
        // Hand-drawn course: glide through the waypoints, hugging the relief.
        const pts = r.points.map(([x, z]) => new THREE.Vector3(x, world.heightAt(x, z) + 1.4, z));
        return { key: r.key, points: new THREE.CatmullRomCurve3(pts).getPoints(12 * pts.length) };
      }
      const [ax, az] = r.points[0];
      const [bx, bz] = r.points[r.points.length - 1];
      const a = new THREE.Vector3(ax, world.heightAt(ax, az) + 0.6, az);
      const b = new THREE.Vector3(bx, world.heightAt(bx, bz) + 0.6, bz);
      const mid = a.clone().add(b).multiplyScalar(0.5);
      mid.y += 1.6 + a.distanceTo(b) * 0.22;
      return { key: r.key, points: new THREE.QuadraticBezierCurve3(a, mid, b).getPoints(28) };
    }), [world]);

  const roads = useMemo(() => world.routes
    .filter((r) => r.style === 'route' && r.points.length > 1)
    .map((r) => ({
      ...r,
      pts: r.points.map(([x, z]) => new THREE.Vector3(x, world.heightAt(x, z) + 0.45, z)),
    })), [world]);

  useFrame(({ clock }, delta) => {
    for (const line of arcRefs.current) {
      if (line?.material) line.material.dashOffset -= delta * 1.6;
    }
    roads.forEach((r, i) => {
      const m = pulseRefs.current[i];
      if (!m) return;
      const active = activeId != null && (r.a === activeId || r.b === activeId);
      m.visible = active;
      if (!active) return;
      const t = (clock.elapsedTime * 0.35) % 1;
      const f = t * (r.pts.length - 1);
      const k = Math.floor(f);
      const p = r.pts[k].clone().lerp(r.pts[Math.min(k + 1, r.pts.length - 1)], f - k);
      m.position.copy(p);
    });
  });

  return (
    <group>
      {arcs.map((arc, i) => (
        <Line
          key={arc.key}
          ref={(el) => { arcRefs.current[i] = el; }}
          points={arc.points}
          color={accent}
          lineWidth={1.6}
          dashed dashSize={0.18} gapSize={0.32}
          transparent opacity={0.85}
        />
      ))}
      {roads.map((r, i) => (
        <mesh key={r.key} ref={(el) => { pulseRefs.current[i] = el; }} visible={false}>
          <sphereGeometry args={[0.2, 8, 6]} />
          <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={2.5} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}
