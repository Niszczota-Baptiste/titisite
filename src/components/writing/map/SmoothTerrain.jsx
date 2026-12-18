import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mulberry32 } from './presets';
import { mix, seaWash, themePigment, toHex } from './paper';
import { coastDistance, openWater, reliefColors, reliefField, reliefRes } from './relief';
import {
  buildCoastTexture, buildDecorGeometry, buildReliefGeometry, buildRouteGeometry, makeInkOutline, makeRouteMaterial,
} from './meshes';

// Le terrain de la carte 3D, façon maquette sortie d'un livre : l'île
// (relief lissé de relief.js, couleurs d'aquarelle, traits à l'encre) se
// dresse sur une mer de papier — la page elle-même, sans éclairage, de la
// couleur exacte du fond. Selon la charte (paper.js) :
//  - européenne : courbes de niveau à la plume (avec ses lacunes), trait de
//    côte plein et délié, lignes d'écho le long des rivages ;
//  - coréenne : lavis bleu-vert qui monte avec le relief, versants lavés
//    d'encre, points de mousse sur les crêtes, côte au pinceau, bancs de
//    vagues parallèles au large.
// Les routes sont des rubans d'encre posés sur le relief (meshes.js).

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
function useReliefMaterial(waterY, ink, coree) {
  const uniforms = useMemo(() => ({ uWaterY: { value: waterY }, uInk: { value: linColor(ink) } }), []); // eslint-disable-line
  uniforms.uWaterY.value = waterY;
  const material = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
    if (coree) m.defines = { COREE: 1 };
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNormal;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWNormal = normalize(mat3(modelMatrix) * objectNormal);');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vWPos; varying vec3 vWNormal;
uniform float uWaterY; uniform vec3 uInk;
${NOISE_GLSL}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
{
  float g = pNoise(vWPos.xz * 1.6) * 0.55 + pNoise(vWPos.xz * 6.0) * 0.45;
  diffuseColor.rgb *= 0.9 + 0.16 * g;
  float y = vWPos.y;
  float fy = max(fwidth(y), 1e-4);
  float above = y - uWaterY;
  // Trait de côte plein et délié : sa largeur respire le long du rivage.
  float cw = 1.0 + 1.5 * pNoise(vWPos.xz * 0.45);
#ifdef COREE
  cw *= 1.5;
  // Versants raides lavés d'encre, points de mousse sur les replats hauts.
  float steep = 1.0 - clamp(vWNormal.y, 0.0, 1.0);
  float wash = smoothstep(0.3, 0.75, steep) * (0.45 + 0.55 * pNoise(vWPos.xz * 2.4 + vWPos.y)) * 0.22;
  vec2 cell = floor(vWPos.xz / 0.85);
  vec2 cf = fract(vWPos.xz / 0.85);
  vec2 rnd = vec2(pHash(cell), pHash(cell + 17.31));
  float md = length((cf - (0.2 + 0.6 * rnd)) * vec2(1.0, 1.35));
  float pick = step(0.5, pHash(cell + 3.7));
  float mossW = max(fwidth(md), 1e-4);
  float moss = (1.0 - smoothstep(0.1 - mossW, 0.1 + mossW, md)) * pick
    * smoothstep(1.4, 2.6, above) * smoothstep(0.82, 0.93, vWNormal.y);
  float inkAmt = max(wash, moss * 0.85);
#else
  float f = abs(fract(y + 0.5) - 0.5);
  float gate = smoothstep(0.28, 0.42, pNoise(vWPos.xz * 0.38));
  float inkAmt = (1.0 - smoothstep(0.5, 1.3, f / fy)) * 0.34 * step(0.8, above) * gate;
#endif
  float coast = (1.0 - smoothstep(cw, cw + 1.0, above / fy)) * step(-0.02, above);
  diffuseColor.rgb = mix(diffuseColor.rgb, uInk, max(inkAmt, coast * 0.9));
}`);
    };
    m.customProgramCacheKey = () => (coree ? 'bn-relief-ink-coree' : 'bn-relief-ink');
    return m;
  }, [uniforms, coree]);
  useEffect(() => () => material.dispose(), [material]);
  return { material, uniforms };
}

// Mer de papier : non éclairée et sans tone mapping, donc de la couleur
// exacte du fond et du brouillard — la page se fond dans l'horizon.
function useSeaMaterial(coastTex, half, paper, ink, wash, coree) {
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
    if (coree) m.defines = { COREE: 1 };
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
#ifdef COREE
  float sWash = 0.26 + 0.42 * (1.0 - smoothstep(0.0, uSp * 3.5, sd));
  vec3 sCol = diffuseColor.rgb * mix(vec3(1.0), uWash, sWash);
  // Bancs de vagues : lignes parallèles ondulées, au large seulement.
  // Chaque ligne est coupée en traits de pinceau, et les vagues s'effacent
  // au loin avant de se serrer en grisaille (moins de ~5 px entre deux).
  float wy = vWPos.z + 0.14 * sin(vWPos.x * 2.2 + 0.8 * sin(vWPos.z * 0.45));
  float wfr = wy / 0.6;
  float wRow = floor(wfr + 0.5);
  float wd = abs(wfr - wRow);
  float wfw = max(fwidth(wfr), 1e-4);
  float wave = (1.0 - smoothstep(0.6, 1.5, wd / wfw)) * (1.0 - smoothstep(0.1, 0.2, wfw));
  wave *= smoothstep(0.38, 0.5, pNoise(vec2(vWPos.x * 0.7, wRow * 3.1)));
  float bank = smoothstep(0.42, 0.62, pNoise(vWPos.xz * vec2(0.16, 0.34)));
  float far = sIn ? smoothstep(uSp * 1.4, uSp * 3.4, sd) * sOpen : 1.0;
  float fade = 1.0 - smoothstep(uHalf * 0.95, uHalf * 1.7, length(vWPos.xz));
  sCol = mix(sCol, mix(uInk, uWash, 0.35), wave * bank * far * fade * 0.5);
#else
  float sWash = 0.2 + 0.38 * (1.0 - smoothstep(0.0, uSp * 5.0, sd));
  vec3 sCol = diffuseColor.rgb * mix(vec3(1.0), uWash, sWash);
  float fw = max(fwidth(sd), 1e-4);
  float sLine = 0.0;
  for (int k = 1; k <= 3; k++) {
    float dk = abs(sd - float(k) * uSp) / fw;
    sLine += (1.0 - smoothstep(0.6, 1.5, dk)) * (0.66 - 0.17 * float(k));
  }
  sCol = mix(sCol, uInk, clamp(sLine * sOpen, 0.0, 0.75));
#endif
  float g = pNoise(vWPos.xz * 0.9) * 0.6 + pNoise(vWPos.xz * 4.5) * 0.4;
  sCol *= 0.965 + 0.05 * g;
  diffuseColor.rgb = sCol;
}`);
    };
    m.customProgramCacheKey = () => (coree ? 'bn-paper-sea-coree' : 'bn-paper-sea');
    return m;
  }, [uniforms, coree]); // eslint-disable-line
  useEffect(() => () => material.dispose(), [material]);
  return { material, uniforms };
}

// `groundProps` lets the admin editor attach pointer handlers straight to the
// terrain and sea meshes — dragging then follows the real relief.
export function SmoothTerrain({ th, world, zones, quality, dayMode, groundProps = {} }) {
  const coree = th.key === 'coree';
  const amb = th.amb[dayMode ? 'jour' : 'nuit'];
  const field = useMemo(
    () => reliefField(world, { res: reliefRes(world.grid, quality === 'low' ? 110 : 170), zones }),
    [world, zones, quality],
  );
  const reliefGeo = useMemo(() => {
    const c = reliefColors(world, field);
    const W = world.waterLevel;
    for (let i = 0; i < c.length / 3; i++) {
      let p = themePigment(th, [c[i * 3], c[i * 3 + 1], c[i * 3 + 2]], { sat: 0.62, soft: 0.14 });
      if (coree) {
        // Lavis bleu-vert qui monte avec le relief, comme en 2D.
        const e = field.h[i] - W;
        const t1 = Math.min(1, Math.max(0, (e - 1.2) / 3.8));
        const t2 = Math.min(1, Math.max(0, (e - 5) / 4.5));
        p = mix(p, th.pal.malachite, t1 * t1 * (3 - 2 * t1) * 0.34);
        p = mix(p, th.pal.azurite, t2 * t2 * (3 - 2 * t2) * 0.34);
      }
      c[i * 3] = p[0]; c[i * 3 + 1] = p[1]; c[i * 3 + 2] = p[2];
    }
    return buildReliefGeometry(field, c);
  }, [world, field, th, coree]);
  const decorGeo = useMemo(
    () => buildDecorGeometry(world, field, zones, mulberry32(world.terrain.seed + 31), quality, th),
    [world, field, zones, quality, th],
  );
  const coastTex = useMemo(() => buildCoastTexture(coastDistance(field), openWater(field), field.n, MAX_D), [field]);
  const outline = useMemo(() => makeInkOutline(coree ? 0.036 : 0.03, amb.outline, coree ? 0.7 : 0.45), [coree]); // eslint-disable-line
  const waterY = world.waterLevel - 0.04;
  // Routes à l'encre : liaisons « route » entre zones + chemins du terrain.
  const routeGeo = useMemo(() => buildRouteGeometry(
    [
      ...world.routes.filter((r) => r.style === 'route').map((r) => r.points),
      ...(world.terrain.paths || []).map((p) => p.points),
    ],
    field, waterY, coree ? 0.5 : 0.3,
  ), [world, field, waterY, coree]);
  const routeMat = useMemo(() => makeRouteMaterial(amb.ink, coree), [coree]); // eslint-disable-line

  // three.js ne libère jamais seul la mémoire GPU : chaque géométrie ou
  // texture remplacée (édition du terrain) ou démontée est libérée ici.
  useEffect(() => () => reliefGeo.dispose(), [reliefGeo]);
  useEffect(() => () => decorGeo.dispose(), [decorGeo]);
  useEffect(() => () => coastTex.dispose(), [coastTex]);
  useEffect(() => () => outline.dispose(), [outline]);
  useEffect(() => () => routeGeo.dispose(), [routeGeo]);
  useEffect(() => () => routeMat.dispose(), [routeMat]);

  const washHex = dayMode && world.terrain.waterColor ? toHex(seaWash(th, world.terrain.waterColor)) : amb.wash;
  const relief = useReliefMaterial(waterY, amb.ink, coree);
  const sea = useSeaMaterial(coastTex, world.grid / 2, amb.paper, amb.ink, washHex, coree);

  // Passage jour ↔ nuit : les encres et le papier suivent l'ambiance.
  const targets = useMemo(() => ({
    paper: linColor(amb.paper), ink: linColor(amb.ink), wash: linColor(washHex), outline: linColor(amb.outline),
  }), [amb, washHex]);
  useFrame((_, delta) => {
    const k = 1 - Math.exp(-2.2 * delta);
    sea.material.color.lerp(targets.paper, k);
    sea.uniforms.uInk.value.lerp(targets.ink, k);
    sea.uniforms.uWash.value.lerp(targets.wash, k);
    relief.uniforms.uInk.value.lerp(targets.ink, k);
    outline.uniforms.uColor.value.lerp(targets.outline, k);
    routeMat.uniforms.uColor.value.lerp(targets.ink, k);
  });

  const span = Math.max(300, world.grid * 6);

  return (
    <group>
      <mesh geometry={reliefGeo} material={relief.material} castShadow receiveShadow {...groundProps} />
      <mesh geometry={routeGeo} material={routeMat} renderOrder={1} />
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
        <shadowMaterial color={coree ? '#1d2126' : '#2b1d12'} opacity={dayMode ? 0.22 : 0.3} transparent depthWrite={false} />
      </mesh>
    </group>
  );
}
