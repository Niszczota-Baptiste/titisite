import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mulberry32 } from './presets';
import { MAX_H } from './terrain';
import { reliefColors, reliefField, reliefRes, waterTints } from './relief';
import { buildDecorGeometry, buildHeightTexture, buildReliefGeometry } from './meshes';

// Le terrain de la carte 3D : le relief lissé de relief.js (le même que la
// carte 2D), une végétation aux formes douces et une eau qui lit la
// profondeur du fond : lagon clair contre les rives, bleu profond au large,
// liseré d'écume animé, transparence là où l'eau est mince.

// Eau : MeshStandardMaterial (lumière, brouillard, ombres reçues gérés par
// three) dont on remplace la couleur et l'alpha par un calcul de profondeur
// lu dans la texture des hauteurs, plus une petite houle sur les normales.
function useWaterMaterial({ heightTex, field, waterY, tints, quality }) {
  const uniforms = useMemo(() => ({
    uTime: { value: 0 },
    uHeight: { value: heightTex },
    uMaxH: { value: MAX_H },
    uWaterY: { value: waterY },
    uHalf: { value: field.grid / 2 },
    uDeep: { value: new THREE.Color().setRGB(...tints.deep, THREE.SRGBColorSpace) },
    uShallow: { value: new THREE.Color().setRGB(...tints.shallow, THREE.SRGBColorSpace) },
    uFoam: { value: new THREE.Color().setRGB(...tints.foam, THREE.SRGBColorSpace) },
  }), [heightTex, field.grid, waterY, tints]);

  const material = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({
      color: '#ffffff', roughness: 0.18, metalness: 0.05, transparent: true,
    });
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vWPos;
uniform float uTime; uniform sampler2D uHeight; uniform float uMaxH;
uniform float uWaterY; uniform float uHalf;
uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uFoam;
float wHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wHash(i), wHash(i + vec2(1, 0)), f.x), mix(wHash(i + vec2(0, 1)), wHash(i + vec2(1, 1)), f.x), f.y);
}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
vec2 wuv = (vWPos.xz + uHalf) / (2.0 * uHalf);
bool wInside = all(greaterThanEqual(wuv, vec2(0.0))) && all(lessThanEqual(wuv, vec2(1.0)));
float wBed = wInside ? texture2D(uHeight, wuv).r * uMaxH : -1.5;
float wDepth = max(0.0, uWaterY - wBed);
float wk = smoothstep(0.0, 2.6, wDepth);
vec3 wCol = mix(uShallow, uDeep, wk);
// Écume : une bande qui respire le long des rives, découpée par du bruit.
float wN = wNoise(vWPos.xz * 1.7 + vec2(uTime * 0.25, -uTime * 0.18));
float wBand = 1.0 - smoothstep(0.0, 0.32 + 0.12 * sin(uTime * 1.3 + wN * 4.0), wDepth);
float wFoam = wBand * smoothstep(0.35, 0.75, wN + wBand * 0.4);
wCol = mix(wCol, uFoam, clamp(wFoam, 0.0, 1.0) * 0.85);
diffuseColor.rgb = wCol;
diffuseColor.a = mix(0.42, 0.93, smoothstep(0.0, 1.6, wDepth)) + wFoam * 0.2;
diffuseColor.a = clamp(diffuseColor.a, 0.0, 1.0);`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
${quality === 'low' ? '' : `{
  vec2 q = vWPos.xz * 0.9;
  float e = 0.15;
  float t = uTime * 0.6;
  float n0 = wNoise(q + t) + 0.5 * wNoise(q * 2.3 - t * 1.3);
  float nx = wNoise(q + vec2(e, 0.0) + t) + 0.5 * wNoise((q + vec2(e, 0.0)) * 2.3 - t * 1.3);
  float nz = wNoise(q + vec2(0.0, e) + t) + 0.5 * wNoise((q + vec2(0.0, e)) * 2.3 - t * 1.3);
  vec3 wn = normalize(vec3((n0 - nx) * 0.9, 1.0, (n0 - nz) * 0.9));
  normal = normalize(mix(normal, (viewMatrix * vec4(wn, 0.0)).xyz, 0.55));
}`}`);
    };
    m.customProgramCacheKey = () => `bn-water-${quality === 'low' ? 'lo' : 'hi'}`;
    return m;
  }, [uniforms, quality]);

  useEffect(() => () => material.dispose(), [material]);
  return { material, uniforms };
}

// `groundProps` lets the admin editor attach pointer handlers straight to the
// terrain and water meshes — dragging then follows the real relief.
export function SmoothTerrain({ world, zones, quality, waterColor, groundProps = {} }) {
  const field = useMemo(
    () => reliefField(world, { res: reliefRes(world.grid, quality === 'low' ? 110 : 170), zones }),
    [world, zones, quality],
  );
  const reliefGeo = useMemo(() => buildReliefGeometry(field, reliefColors(world, field)), [world, field]);
  const decorGeo = useMemo(
    () => buildDecorGeometry(world, field, zones, mulberry32(world.terrain.seed + 31), quality),
    [world, field, zones, quality],
  );
  const heightTex = useMemo(() => buildHeightTexture(field, MAX_H), [field]);
  const tints = useMemo(() => waterTints(waterColor), [waterColor]);
  const waterY = world.waterLevel - 0.04;
  const { material: waterMat, uniforms } = useWaterMaterial({ heightTex, field, waterY, tints, quality });

  // three.js ne libère jamais seul la mémoire GPU : chaque géométrie ou
  // texture remplacée (édition du terrain) ou démontée est libérée ici.
  useEffect(() => () => reliefGeo.dispose(), [reliefGeo]);
  useEffect(() => () => decorGeo.dispose(), [decorGeo]);
  useEffect(() => () => heightTex.dispose(), [heightTex]);

  const water = useRef();
  useFrame(({ clock }) => { uniforms.uTime.value = clock.elapsedTime; });

  const span = Math.max(260, world.grid * 5);
  const seaFloor = useMemo(() => new THREE.Color().setRGB(...tints.deep, THREE.SRGBColorSpace).multiplyScalar(0.55), [tints]);

  return (
    <group>
      <mesh geometry={reliefGeo} castShadow receiveShadow {...groundProps}>
        <meshStandardMaterial vertexColors roughness={0.92} metalness={0} />
      </mesh>
      <mesh geometry={decorGeo} castShadow receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.8} metalness={0} />
      </mesh>
      {/* Fond marin au-delà des bords : la mer continue jusqu'à l'horizon. */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, Math.min(0, world.waterLevel - 2.4), 0]}>
        <planeGeometry args={[span, span]} />
        <meshStandardMaterial color={seaFloor} roughness={1} />
      </mesh>
      <mesh ref={water} rotation={[-Math.PI / 2, 0, 0]} position={[0, waterY, 0]} material={waterMat} receiveShadow {...groundProps}>
        <planeGeometry args={[span, span]} />
      </mesh>
    </group>
  );
}
