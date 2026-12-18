import { useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { Building, BUILDING_HEIGHT } from './buildings';
import { PlaceCard } from './PaperUI';

// One clickable zone: its building on a round stone dais, a red-ink hover
// ring, a click pulse and the floating label / quick-preview card (drei Html
// → real DOM, on paper like the rest of the map). drei's Html renders in its
// own React root, so the map's style (`th`) comes in as a prop.

export function ZoneMarker({
  th, zone, groundY, hovered, selected, dimmed,
  onHover, onSelect, editable, onDragStart,
}) {
  const group = useRef();
  const halo = useRef();
  const [pulse, setPulse] = useState(0); // ms timestamp of the last click

  const lit = hovered || selected;
  const ui = th.ui;
  const cor = th.key === 'coree';
  const height = (BUILDING_HEIGHT[zone.building] || 3) * zone.scale;

  useFrame((state, delta) => {
    if (!group.current) return;
    const targetScale = (dimmed ? 0.55 : 1) * zone.scale * (lit ? 1.07 : 1);
    const s = THREE.MathUtils.damp(group.current.scale.x, targetScale, 8, delta);
    group.current.scale.setScalar(s);
    if (halo.current) {
      const m = halo.current.material;
      m.opacity = THREE.MathUtils.damp(m.opacity, lit && !dimmed ? 0.85 : 0, 10, delta);
      halo.current.rotation.z += delta * (lit ? 1.2 : 0.25);
    }
  });

  const pulseAge = pulse ? Math.min(1, (Date.now() - pulse) / 650) : 1;

  return (
    <group position={[zone.x, groundY, zone.z]}>
      <group
        ref={group}
        rotation={[0, zone.rotation, 0]}
        onPointerOver={(e) => { if (dimmed) return; e.stopPropagation(); onHover(zone.id); document.body.style.cursor = 'pointer'; }}
        onPointerOut={() => { onHover(null); document.body.style.cursor = ''; }}
        onPointerDown={(e) => {
          if (!editable) return;
          e.stopPropagation();
          onDragStart?.(zone.id);
        }}
        onClick={(e) => {
          if (dimmed) return;
          e.stopPropagation();
          setPulse(Date.now());
          onSelect(zone.id);
        }}
      >
        {/* Socle de pierre rond sous le bâtiment, avec un liseré à la couleur de l'univers */}
        <mesh position={[0, 0.06, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[2.3, 2.45, 0.14, 48]} />
          <meshStandardMaterial color={cor ? '#8f8d86' : '#8d8270'} roughness={0.95} />
        </mesh>
        <mesh position={[0, 0.18, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[2.08, 2.2, 0.14, 48]} />
          <meshStandardMaterial color={selected ? (cor ? '#c9b8a4' : '#c9a77a') : (cor ? '#bdbab0' : '#b8ab90')} roughness={0.9} />
        </mesh>
        <mesh position={[0, 0.255, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.86, 1.93, 64]} />
          <meshBasicMaterial color={lit ? ui.rubric : ui.ink} toneMapped={false} />
        </mesh>
        <group position={[0, 0.25, 0]}>
          <Building type={zone.building} lit={lit} th={th} />
        </group>
      </group>

      {/* Hover halo + click pulse, on the ground, unaffected by building scale */}
      <mesh ref={halo} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.34, 0]}>
        <ringGeometry args={[2.3, 2.55, 36]} />
        <meshBasicMaterial color={ui.rubric} transparent opacity={0} side={THREE.DoubleSide} depthWrite={false} toneMapped={false} />
      </mesh>
      {pulseAge < 1 && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.36, 0]} scale={1 + pulseAge * 2.6}>
          <ringGeometry args={[2.1, 2.3, 36]} />
          <meshBasicMaterial color={ui.rubric} transparent opacity={(1 - pulseAge) * 0.8} side={THREE.DoubleSide} depthWrite={false} toneMapped={false} />
        </mesh>
      )}

      {!dimmed && (
        <Html position={[0, height + 1.2, 0]} center distanceFactor={26} style={{ pointerEvents: 'none' }} zIndexRange={[20, 0]}>
          {hovered && !selected ? (
            <PlaceCard th={th} zone={zone} style={{ transform: 'translateY(-6px)' }} />
          ) : (
            <div style={ui.slip(lit, 14)}>{zone.title}</div>
          )}
        </Html>
      )}
    </group>
  );
}
