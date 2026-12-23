// The sun's shadows: several shadow maps of growing reach laid around the
// viewer, and a filter that keeps a shadow crisp where it touches what casts
// it and lets it go soft with distance, as the sun's width does in nature.
//
// Each map belongs to a directional light of its own; all of them stand for
// the one sun, so only the first is used for lighting. Two numbers ride along
// in fields three.js does not otherwise need here:
//   shadow.intensity   the depth the map spans, in metres
//   shadow.radius      the width of the map, in metres
//   shadow.bias        the tangent of the sun's apparent width (the depth bias is worked out in the shader)
import { THREE } from '../three.js';

const FILTER_GLSL = `
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  float sunShadowNoise() {
    return fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
  }
  // tilt: tangent of the angle between the surface and a plane facing the sun
  float sunShadowMap( sampler2D map, DirectionalLightShadow info, vec3 coord, float turn, float tilt ) {
    float span = info.shadowIntensity; // metres of depth
    float side = info.shadowRadius;    // metres across
    float soft = info.shadowBias;      // tangent of the sun's apparent width
    vec2 texel = 1.0 / info.shadowMapSize;
    // how the depth of this surface changes across the map, so that a wide filter does not dig into it
    vec3 dx = dFdx( coord );
    vec3 dy = dFdy( coord );
    float det = dx.x * dy.y - dx.y * dy.x;
    vec2 slope = abs( det ) > 1e-16 ? vec2( dy.y * dx.z - dx.y * dy.z, dx.x * dy.z - dy.x * dx.z ) / det : vec2( 0.0 );
    float steepest = tilt * side / span;
    float steep = length( slope );
    if ( steep > steepest ) slope *= steepest / max( steep, 1e-9 );
    float z = coord.z - ( 0.7 * side * texel.x + 0.004 ) / span;
    int taps = info.shadowMapSize.x > 1500.0 ? 16 : 9;
    int seekers = info.shadowMapSize.x > 1500.0 ? 8 : 5;
    // (the maps have one level; naming it spares compilers the screen gradients they cannot work out inside a loop)
    // 1. how far in front of the surface is whatever shades it?
    float reach = clamp( soft * 22.0 / side, 2.5 * texel.x, 0.03 );
    float gap = 0.0;
    float found = 0.0;
    for ( int i = 0; i < seekers; i ++ ) {
      float a = float( i ) * 2.399963 + turn;
      vec2 o = vec2( cos( a ), sin( a ) ) * ( sqrt( float( i ) / float( seekers ) ) * reach );
      float d = unpackRGBAToDepth( textureLod( map, coord.xy + o, 0.0 ) );
      float zr = z + dot( o, slope );
      if ( d < zr ) {
        gap += zr - d;
        found += 1.0;
      }
    }
    if ( found < 0.5 ) return 1.0;
    float width = clamp( ( gap / found ) * span * soft / side, 1.25 * texel.x, reach );
    // 2. the share of the sun's disc that can be seen from here
    float lit = 0.0;
    for ( int i = 0; i < taps; i ++ ) {
      float a = float( i ) * 2.399963 + turn * 1.7;
      vec2 o = vec2( cos( a ), sin( a ) ) * ( sqrt( ( float( i ) + 0.5 ) / float( taps ) ) * width );
      float d = unpackRGBAToDepth( textureLod( map, coord.xy + o, 0.0 ) );
      lit += step( z + dot( o, slope ), d );
    }
    return lit / float( taps );
  }
  // 0 inside a map, rising to 1 at its border
  float sunShadowEdge( vec3 coord ) {
    vec2 e = abs( coord.xy - 0.5 );
    return coord.z > 1.0 ? 1.0 : smoothstep( 0.42, 0.485, max( e.x, e.y ) );
  }
  // cosine: of the angle between the surface (not its shading normal) and the sun
  float sunShadow( float cosine ) {
    float turn = sunShadowNoise() * 6.2831853;
    float c2 = clamp( cosine * cosine, 0.0004, 1.0 );
    float tilt = min( sqrt( ( 1.0 - c2 ) / c2 ), 6.0 );
    float shade = 1.0;
    float beyond = 1.0; // how much of the answer is still owed by the maps further out
    vec3 c = vDirectionalShadowCoord[ 0 ].xyz;
    float e = sunShadowEdge( c );
    if ( e < 1.0 ) {
      shade = mix( sunShadowMap( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ], c, turn, tilt ), 1.0, e );
      beyond = e;
    }
    #if NUM_DIR_LIGHT_SHADOWS > 1
      if ( beyond > 0.0 ) {
        c = vDirectionalShadowCoord[ 1 ].xyz;
        e = sunShadowEdge( c );
        if ( e < 1.0 ) {
          float s = mix( sunShadowMap( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ], c, turn, tilt ), 1.0, e );
          shade = beyond < 1.0 ? shade - beyond * ( 1.0 - s ) : s;
          beyond *= e;
        }
      }
    #endif
    #if NUM_DIR_LIGHT_SHADOWS > 2
      if ( beyond > 0.0 ) {
        c = vDirectionalShadowCoord[ 2 ].xyz;
        e = sunShadowEdge( c );
        if ( e < 1.0 ) {
          float s = mix( sunShadowMap( directionalShadowMap[ 2 ], directionalLightShadows[ 2 ], c, turn, tilt ), 1.0, e );
          shade = beyond < 1.0 ? shade - beyond * ( 1.0 - s ) : s;
          beyond *= e;
        }
      }
    #endif
    return clamp( shade, 0.0, 1.0 );
  }
#endif`;

let installed = false;

/** Patch three.js' shader chunks. Call once, before any material is compiled. */
export function installShadows() {
  if (installed) return;
  installed = true;
  const C = THREE.ShaderChunk;
  C.shadowmap_pars_fragment += FILTER_GLSL;
  const from = C.lights_fragment_begin.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )');
  const to = C.lights_fragment_begin.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 )');
  if (from < 0 || to < from) throw new Error('three.js lighting chunk changed; the sun needs updating');
  C.lights_fragment_begin = `${C.lights_fragment_begin.slice(0, from)}
    #if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
    {
      DirectionalLight directionalLight = directionalLights[ 0 ];
      getDirectionalLightInfo( directionalLight, directLight );
      #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
        if ( receiveShadow ) {
          vec3 faceNormal = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) );
          directLight.color *= sunShadow( abs( dot( faceNormal, directLight.direction ) ) );
        }
      #endif
      #if defined( USE_FOG ) && defined( USE_ATMOSPHERE )
        // the shadows of clouds drift over the land in the distance
        directLight.color *= mix( 1.0, cloudShade( cameraPosition + vFogRel ), smoothstep( 260.0, 900.0, length( vFogRel ) ) );
      #endif
      RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
    }
    #endif
    ${C.lights_fragment_begin.slice(to)}`;
}

const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _c = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/**
 * The sun as lights: one per shadow map.
 *   set(levels)  levels: [{ size, radius, depth, every }] from the nearest out;
 *                radius in metres around the viewer, depth of the map in metres,
 *                `every`: redraw only after the viewer has moved this share of the radius (0 = every frame)
 */
export class SunShadows {
  constructor(scene) {
    this.scene = scene;
    this.lights = [];
    this.levels = [];
    this.softness = 0.02; // tangent of the sun's apparent width
    this.direction = new THREE.Vector3(0, 1, 0);
    this.colour = new THREE.Color(1, 1, 1);
    this.intensity = 1;
  }

  set(levels) {
    for (const l of this.lights) {
      this.scene.remove(l, l.target);
      if (l.shadow.map) l.shadow.map.dispose();
      l.dispose();
    }
    this.lights = levels.map((level, i) => {
      const light = new THREE.DirectionalLight(this.colour, this.intensity);
      light.castShadow = true;
      const s = light.shadow;
      s.mapSize.set(level.size, level.size);
      const r = level.radius;
      Object.assign(s.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: level.depth });
      s.camera.updateProjectionMatrix();
      const texel = (2 * r) / level.size;
      s.normalBias = 1.3 * texel + 0.004;
      s.intensity = level.depth - 1;
      s.radius = 2 * r;
      s.autoUpdate = !level.every;
      s.needsUpdate = true;
      light.userData = { level, texel, at: new THREE.Vector3(1e9, 0, 0), index: i };
      this.scene.add(light, light.target);
      return light;
    });
    this.levels = levels;
    this.setSun(this.direction, this.colour, this.intensity, this.softness);
  }

  /** Radius the furthest map reaches. */
  get reach() {
    return this.levels.length ? this.levels[this.levels.length - 1].radius : 0;
  }

  setSun(direction, colour, intensity, softness = this.softness) {
    this.direction.copy(direction).normalize();
    this.colour.copy(colour);
    this.intensity = intensity;
    this.softness = softness;
    for (const l of this.lights) {
      l.color.copy(colour);
      l.intensity = intensity;
      l.shadow.bias = softness;
      l.userData.at.set(1e9, 0, 0);
    }
  }

  /** Lay the maps around the viewer; the nearer ones reach further ahead than behind. */
  update(camera) {
    camera.getWorldDirection(_fwd);
    _fwd.y = 0;
    if (_fwd.lengthSq() > 1e-6) _fwd.normalize();
    _right.crossVectors(UP, this.direction).normalize();
    _up.crossVectors(this.direction, _right).normalize();
    for (const light of this.lights) {
      const { level, texel, at } = light.userData;
      const ahead = level.every ? 0.3 : 0.62;
      _c.copy(camera.position).addScaledVector(_fwd, level.radius * ahead);
      if (level.every) {
        // a far map is kept until the viewer has moved a good way
        if (_c.distanceTo(at) < level.radius * level.every) continue;
        light.shadow.needsUpdate = true;
      }
      at.copy(_c);
      // move in whole texels, so that the shadows do not shimmer
      const r = _c.dot(_right);
      const u = _c.dot(_up);
      _c.addScaledVector(_right, Math.round(r / texel) * texel - r);
      _c.addScaledVector(_up, Math.round(u / texel) * texel - u);
      light.target.position.copy(_c);
      light.position.copy(_c).addScaledVector(this.direction, level.depth * 0.5);
      light.target.updateMatrixWorld();
      light.updateMatrixWorld();
    }
  }
}
