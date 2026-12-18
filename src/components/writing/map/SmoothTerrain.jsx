import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mulberry32 } from './presets';
import { PAPER_AMBIANCES, pigment, seaWash, toHex } from './paper';
import { coastDistance, openWater, reliefColors, reliefField, reliefRes } from './relief';
import { buildCoastTexture, buildDecorGeometry, buildReliefGeometry, makeInkOutline } from './meshes';

// Le terrain de la carte 3D, façon maquette sortie d'un livre : l'île
// (relief lissé de relief.js, couleurs d'aquarelle, courbes de niveau et
// trait de côte à l'encre) se dresse sur une mer de papier — la page
// elle-même, sans éclairage, de la couleur exacte du fond, avec le lavis et
// les lignes d'écho de la carte 2D le long des rivages.

const MAX_D = 6; // distance à la côte encodée (cases)
const ECHO = 0.5; // écart des lignes d'écho (unités monde)

const NOISE_GLSL = `
float pHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float pNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(pHash(i), pHash(i + vec2(1, 0)), f.x), mix(pHash(i + vec2(0, 1)), pHash(i + vec2(1, 1)), f.x), f.y);
}`;

const linColor = (hex) => new THREE.Color(hex);

// Relief : matériau éclairé (ombres comprises) + grain d'aquarelle, courbes
// de niveau aux demi-unités et trait de côte, tous à l'encre et anticrénelés
// à l'écran (fwidth) — un trait d'un pixel quelle que soit la distance.
function useReliefMaterial(waterY, ink) {
  const uniforms = useMemo(() => ({ uWaterY: { value: waterY }, uInk: { value: linColor(ink) } }), []); // eslint-disable-line
  uniforms.uWaterY.value = waterY;
  const material = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vWPos;
uniform float uWaterY; uniform vec3 uInk;
${NOISE_GLSL}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
{
  float g = pNoise(vWPos.xz * 1.6) * 0.55 + pNoise(vWPos.xz * 6.0) * 0.45;
  diffuseColor.rgb *= 0.9 + 0.16 * g;
  float y = vWPos.y;
  float fy = max(fwidth(y), 1e-4);
  float above = y - uWaterY;
  float f = abs(fract(y + 0.5) - 0.5);
  float contour = (1.0 - smoothstep(0.5, 1.3, f / fy)) * 0.34 * step(0.8, above);
  float coast = (1.0 - smoothstep(1.2, 2.2, above / fy)) * step(-0.02, above);
  diffuseColor.rgb = mix(diffuseColor.rgb, uInk, max(contour, coast * 0.9));
}`);
    };
    m.customProgramCacheKey = () => 'bn-relief-ink';
    return m;
  }, [uniforms]);
  useEffect(() => () => material.dispose(), [material]);
  return { material, uniforms };
}

// Mer de papier : non éclairée et sans tone mapping, donc de la couleur
// exacte du fond et du brouillard — la page se fond dans l'horizon.
function useSeaMaterial(coastTex, half, paper, ink, wash) {
  const uniforms = useMemo(() => ({
    uCoast: { value: coastTex },
    uHalf: { value: half },
    uMaxD: { value: MAX_D },
    uSp: { value: ECHO },
    uInk: { value: linColor(ink) },
    uWash: { value: linColor(wash) },
  }), []); // eslint-disable-line
  uniforms.uCoast.value = coastTex;
  uniforms.uHalf.value = half;
  const material = useMemo(() => {
    const m = new THREE.MeshBasicMaterial({ color: linColor(paper), fog: true, toneMapped: false });
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vWPos;
uniform sampler2D uCoast; uniform float uHalf; uniform float uMaxD; uniform float uSp;
uniform vec3 uInk; uniform vec3 uWash;
${NOISE_GLSL}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec2 suv = (vWPos.xz + uHalf) / (2.0 * uHalf);
  bool sIn = all(greaterThanEqual(suv, vec2(0.0))) && all(lessThanEqual(suv, vec2(1.0)));
  vec4 sTex = sIn ? texture2D(uCoast, suv) : vec4(1.0, 0.0, 0.0, 1.0);
  float sd = sTex.r * uMaxD;
  float sOpen = smoothstep(0.5, 0.85, sTex.g);
  // Teinte légère de toute la mer (fondue dans le brouillard à l'horizon),
  // plus soutenue le long des rives.
  float sWash = 0.2 + 0.38 * (1.0 - smoothstep(0.0, uSp * 5.0, sd));
  vec3 sCol = diffuseColor.rgb * mix(vec3(1.0), uWash, sWash);
  float fw = max(fwidth(sd), 1e-4);
  float sLine = 0.0;
  for (int k = 1; k <= 3; k++) {
    float dk = abs(sd - float(k) * uSp) / fw;
    sLine += (1.0 - smoothstep(0.6, 1.5, dk)) * (0.66 - 0.17 * float(k));
  }
  sCol = mix(sCol, uInk, clamp(sLine * sOpen, 0.0, 0.75));
  float g = pNoise(vWPos.xz * 0.9) * 0.6 + pNoise(vWPos.xz * 4.5) * 0.4;
  sCol *= 0.965 + 0.05 * g;
  diffuseColor.rgb = sCol;
}`);
    };
    m.customProgramCacheKey = () => 'bn-paper-sea';
    return m;
  }, [uniforms]); // eslint-disable-line
  useEffect(() => () => material.dispose(), [material]);
  return { material, uniforms };
}

// `groundProps` lets the admin editor attach pointer handlers straight to the
// terrain and sea meshes — dragging then follows the real relief.
export function SmoothTerrain({ world, zones, quality, dayMode, groundProps = {} }) {
  const amb = PAPER_AMBIANCES[dayMode ? 'jour' : 'nuit'];
  const field = useMemo(
    () => reliefField(world, { res: reliefRes(world.grid, quality === 'low' ? 110 : 170), zones }),
    [world, zones, quality],
  );
  const reliefGeo = useMemo(() => {
    const c = reliefColors(world, field);
    for (let i = 0; i < c.length; i += 3) {
      const [r, g, b] = pigment([c[i], c[i + 1], c[i + 2]], { sat: 0.62, soft: 0.14 });
      c[i] = r; c[i + 1] = g; c[i + 2] = b;
    }
    return buildReliefGeometry(field, c);
  }, [world, field]);
  const decorGeo = useMemo(
    () => buildDecorGeometry(world, field, zones, mulberry32(world.terrain.seed + 31), quality),
    [world, field, zones, quality],
  );
  const coastTex = useMemo(() => buildCoastTexture(coastDistance(field), openWater(field), field.n, MAX_D), [field]);
  const outline = useMemo(() => makeInkOutline(0.03), []);

  // three.js ne libère jamais seul la mémoire GPU : chaque géométrie ou
  // texture remplacée (édition du terrain) ou démontée est libérée ici.
  useEffect(() => () => reliefGeo.dispose(), [reliefGeo]);
  useEffect(() => () => decorGeo.dispose(), [decorGeo]);
  useEffect(() => () => coastTex.dispose(), [coastTex]);
  useEffect(() => () => outline.dispose(), [outline]);

  const waterY = world.waterLevel - 0.04;
  const washHex = dayMode && world.terrain.waterColor ? toHex(seaWash(world.terrain.waterColor)) : amb.wash;
  const relief = useReliefMaterial(waterY, amb.ink);
  const sea = useSeaMaterial(coastTex, world.grid / 2, amb.paper, amb.ink, washHex);

  // Passage jour ↔ bougie : les encres et le papier suivent l'ambiance.
  const targets = useMemo(() => ({
    paper: linColor(amb.paper), ink: linColor(amb.ink), wash: linColor(washHex),
    outline: linColor(dayMode ? amb.ink : '#1c140d'),
  }), [amb, washHex, dayMode]);
  useFrame((_, delta) => {
    const k = 1 - Math.exp(-2.2 * delta);
    sea.material.color.lerp(targets.paper, k);
    sea.uniforms.uInk.value.lerp(targets.ink, k);
    sea.uniforms.uWash.value.lerp(targets.wash, k);
    relief.uniforms.uInk.value.lerp(targets.ink, k);
    outline.uniforms.uColor.value.lerp(targets.outline, k);
  });

  const span = Math.max(300, world.grid * 6);

  return (
    <group>
      <mesh geometry={reliefGeo} material={relief.material} castShadow receiveShadow {...groundProps} />
      <mesh geometry={decorGeo} castShadow receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.85} metalness={0} />
      </mesh>
      <mesh geometry={decorGeo} material={outline} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, waterY, 0]} material={sea.material} {...groundProps}>
        <planeGeometry args={[span, span]} />
      </mesh>
      {/* Les ombres des arbres et des tours portées sur la page */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, waterY + 0.004, 0]} receiveShadow>
        <planeGeometry args={[world.grid * 1.6, world.grid * 1.6]} />
        <shadowMaterial color="#2b1d12" opacity={dayMode ? 0.22 : 0.3} transparent depthWrite={false} />
      </mesh>
    </group>
  );
}
