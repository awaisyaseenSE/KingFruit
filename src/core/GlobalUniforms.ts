import * as THREE from 'three';

/**
 * Uniforms shared by every animated shader in the game (wind, water, particles).
 * Materials reference these objects directly so one update per frame drives them all.
 */
export const globalUniforms = {
  uTime: { value: 0 },
  uWindDir: { value: new THREE.Vector2(0.8, 0.6).normalize() },
  uWindStrength: { value: 1 },
  /** Player position, used by grass to bend away from the character. */
  uPlayerPos: { value: new THREE.Vector3() },
  /** Player chest position in camera view space (for the occlusion cutout). Far away by default. */
  uPlayerView: { value: new THREE.Vector3(0, 0, -1e6) },
  /** Camera world position (previous frame); butterflies keep their distance from the lens. */
  uCameraPos: { value: new THREE.Vector3(0, 50, 0) },
};
