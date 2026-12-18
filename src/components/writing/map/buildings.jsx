import { useEffect, useMemo } from 'react';
import { BLUEPRINTS, BUILDING_HEIGHT } from './blueprints';
import { buildBoxes, makeInkOutline } from './meshes';

export { BUILDING_HEIGHT };

// Renders a blueprint as merged meshes (blocks with rounded edges): one
// watercolor solid ringed with an ink outline, one lamp-lit part (windows,
// lanterns, runes) that brightens on hover.
// Fenêtres, lanternes et runes : une lueur de lampe à huile, pas de néon.
const LAMP = '#f0b65c';

export function Building({ type, lit }) {
  const { solid, glow } = useMemo(
    () => buildBoxes(BLUEPRINTS[type] || BLUEPRINTS.tour, LAMP),
    [type],
  );
  const outline = useMemo(() => makeInkOutline(0.032), []);
  useEffect(() => () => { solid.dispose(); glow?.dispose(); }, [solid, glow]);
  useEffect(() => () => outline.dispose(), [outline]);
  return (
    <group>
      <mesh geometry={solid} castShadow receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.82} />
      </mesh>
      <mesh geometry={solid} material={outline} />
      {glow && (
        <mesh geometry={glow}>
          <meshStandardMaterial
            color={LAMP} emissive={LAMP}
            emissiveIntensity={lit ? 1.6 : 0.6} toneMapped={false}
          />
        </mesh>
      )}
    </group>
  );
}
