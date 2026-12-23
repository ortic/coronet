// Sun, haze and cloud shadows, shared by everything that is drawn.
//
// three.js' fog is replaced by aerial perspective (haze that thins out with
// altitude and takes the colour of the sky behind it), and far-off land is
// dappled by the shadows of clouds. Where the sun stands, how strong it is and
// what colour the haze has all come from the photographed sky in use.
import { THREE } from '../three.js';

// Direction towards the sun (unit vector), the colour of its light and its strength
// (irradiance on a surface facing it). Kept up to date by setSunAndHaze().
export const SUN_DIRECTION = new THREE.Vector3(0.61, 0.74, -0.28).normalize();
export const SUN_COLOUR = new THREE.Color(1, 1, 0.92);
export const SUN = { intensity: 4.4, sky: new THREE.Color(1.3, 1.5, 2.2) };

/** Uniforms every material shares; the objects are handed to the shaders as they are. */
export const ATMOSPHERE_UNIFORMS = {
  uCloudNoise: { value: null },
  // x, y: how far the clouds have drifted (km); z: coverage threshold; w: shadow strength
  uCloud: { value: new THREE.Vector4(0, 0, 0.6, 0.7) },
  uSunDir: { value: SUN_DIRECTION },
  // colour of the sky at the horizon: towards the sun, at right angles to it, away from it
  uHaze: { value: [new THREE.Vector3(0.8, 0.9, 1.09), new THREE.Vector3(0.35, 0.37, 0.46), new THREE.Vector3(0.29, 0.29, 0.37)] },
};

/**
 * Take the sun and the haze from a sky.
 * @param meta     the sky's description (see tools/build-sky.mjs)
 * @param azimuth  where the sun stands in the world, radians clockwise from north (-z)
 */
export function setSunAndHaze(meta, azimuth) {
  const el = (meta.sunElevation * Math.PI) / 180;
  SUN_DIRECTION.set(Math.cos(el) * Math.sin(azimuth), Math.sin(el), -Math.cos(el) * Math.cos(azimuth));
  const [r, g, b] = meta.sunIrradiance;
  const m = Math.max(r, g, b, 1e-6);
  SUN_COLOUR.setRGB(r / m, g / m, b / m);
  SUN.intensity = m;
  SUN.sky.setRGB(...meta.skyIrradiance);
  const h = ATMOSPHERE_UNIFORMS.uHaze.value;
  h[0].fromArray(meta.haze.toward);
  h[1].fromArray(meta.haze.side);
  h[2].fromArray(meta.haze.away);
  ATMOSPHERE_UNIFORMS.uCloud.value.w = meta.cloudShadow;
}

/** GLSL: what the functions below need declared; extended materials get this right at the top. */
export const ATMOSPHERE_DECLARATIONS = `
  uniform vec3 uSunDir;
  uniform vec3 uHaze[ 3 ];
  #define SUN_DIR uSunDir
  const float CLOUD_BASE_KM = 1.7;
  uniform sampler2D uCloudNoise;
  uniform vec4 uCloud;`;

/** GLSL: colour of the haze, the amount of it along a ray, and the cloud field. */
export const ATMOSPHERE_FUNCTIONS = `

  vec3 hazeColor( vec3 dir ) {
    vec2 h = normalize( dir.xz + vec2( 1e-5 ) );
    float c = dot( h, normalize( uSunDir.xz ) );
    vec3 col = mix( uHaze[ 1 ], uHaze[ 2 ], max( - c, 0.0 ) );
    return mix( col, uHaze[ 0 ], pow( max( c, 0.0 ), 5.0 ) );
  }

  // Fraction of the light replaced by haze over a distance, for haze that thins with altitude.
  float hazeAmount( float dist, float dirY, float camY, float density ) {
    const float H = 420.0;
    float k = dirY * dist / H;
    float integral = abs( k ) < 1e-3 ? 1.0 : ( 1.0 - exp( - k ) ) / k;
    float tau = density * exp( - ( camY - 520.0 ) / H ) * dist * integral;
    return 1.0 - exp( - tau );
  }

  // Cloud "thickness" before thresholding, at a point of the cloud layer (km).
  float cloudField( vec2 km ) {
    vec2 p = km + uCloud.xy;
    float group = texture2D( uCloudNoise, p / 41.0 ).g;
    float shape = texture2D( uCloudNoise, p.yx / 13.0 + 0.37 ).r;
    return shape * 0.72 + group * 0.5;
  }

  // How much sunlight reaches a point on the ground (1 = all of it).
  float cloudShade( vec3 world ) {
    vec2 km = ( world.xz + SUN_DIR.xz / max( SUN_DIR.y, 0.2 ) * ( CLOUD_BASE_KM * 1000.0 - ( world.y - 520.0 ) ) ) * 0.001;
    float f = cloudField( km );
    return 1.0 - uCloud.w * smoothstep( uCloud.z + 0.01, uCloud.z + 0.13, f );
  }
`;

/** Both, for shaders written from scratch. */
export const ATMOSPHERE_GLSL = `${ATMOSPHERE_DECLARATIONS}\n${ATMOSPHERE_FUNCTIONS}`;

let installed = false;

/** Patch three.js' shader chunks. Call once, before any material is compiled. */
export function installAtmosphere() {
  if (installed) return;
  installed = true;
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = `
    #ifdef USE_FOG
      varying float vFogDepth;
      varying vec3 vFogRel;
    #endif`;
  C.fog_vertex = `
    #ifdef USE_FOG
      vFogDepth = - mvPosition.z;
      vFogRel = transpose( mat3( viewMatrix ) ) * mvPosition.xyz;
    #endif`;
  C.fog_pars_fragment = `
    #ifdef USE_FOG
      uniform vec3 fogColor;
      uniform float fogDensity;
      varying float vFogDepth;
      varying vec3 vFogRel;
      #ifdef USE_ATMOSPHERE
        ${ATMOSPHERE_FUNCTIONS}
      #endif
    #endif`;
  C.fog_fragment = `
    #ifdef USE_FOG
      #ifdef USE_ATMOSPHERE
        float fogDist = length( vFogRel );
        vec3 fogDir = vFogRel / max( fogDist, 1e-3 );
        float fogAmount = hazeAmount( fogDist, fogDir.y, cameraPosition.y, fogDensity );
        gl_FragColor.rgb = mix( gl_FragColor.rgb, hazeColor( fogDir ), fogAmount );
      #else
        gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, 1.0 - exp( - fogDensity * vFogDepth ) );
      #endif
      // a single glinting sample must not outweigh its neighbours when the picture is resolved
      gl_FragColor.rgb = min( gl_FragColor.rgb, vec3( 12.0 ) );
    #endif`;
}

/** Let the clouds drift. */
export function advanceClouds(dt) {
  const c = ATMOSPHERE_UNIFORMS.uCloud.value;
  c.x += 0.0075 * dt;
  c.y += 0.0032 * dt;
}
