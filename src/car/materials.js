// Materials of the car. Geometry comes untextured from the builder, so the
// look is carried by physically based materials and a few shader additions.
import { THREE } from '../three.js';
import { extendMaterial, BUMP_GLSL } from '../render/extend.js';
import { plateTexture, badgeTexture, speedoTexture, tachTexture, smallGaugeTexture } from './decals.js';

// Baked ambient occlusion arrives as a vertex attribute called `ao`.
const AO = {
  vertexPars: 'attribute float ao;\nvarying float vAo;',
  vertexMain: 'vAo = ao;',
  fragmentPars: 'varying float vAo;',
  fragmentLight: `
    reflectedLight.indirectDiffuse *= vAo;
    #ifdef USE_CLEARCOAT
      clearcoatSpecularIndirect *= vAo;
    #endif
    reflectedLight.indirectSpecular *= computeSpecularOcclusion( saturate( dot( geometryNormal, geometryViewDir ) ), vAo, material.roughness );
  `,
};

// The inside of the body shell: black trim below, and overhead the pale perforated
// vinyl of the headlining, picked out by where the surface is and which way it faces.
const LINING = {
  vertexPars: `${AO.vertexPars}
    varying vec3 vBodyPos;
    varying vec3 vBodyNormal;`,
  vertexMain: `${AO.vertexMain}
    vBodyPos = position;
    vBodyNormal = normal;`,
  fragmentPars: `${AO.fragmentPars}
    uniform mat3 normalMatrix;
    varying vec3 vBodyPos;
    varying vec3 vBodyNormal;`,
  fragmentColor: `
    float overhead = smoothstep( 0.3, 0.6, - normalize( vBodyNormal ).y ) * smoothstep( 1.1, 1.17, vBodyPos.y );
    // rows of fine holes, fading out before they could shimmer
    vec2 hole = fract( vBodyPos.xz * 240.0 ) - 0.5;
    float holes = ( 1.0 - smoothstep( 0.14, 0.26, length( hole ) ) ) * ( 1.0 - smoothstep( 0.12, 0.4, max( fwidth( vBodyPos.x ), fwidth( vBodyPos.z ) ) * 240.0 ) );
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.56, 0.54, 0.47 ) * ( 1.0 - 0.45 * holes ), overhead );`,
  // Daylight that has come in through the windows and been thrown about the cabin: a soft
  // fill that the baked occlusion (worked out for the closed shell) knows nothing of.
  // The picture is exposed for the day outside: looked at through the glass, the roof's own shade
  // is deep; from a seat the eye has grown used to it (see the cabin's own materials below).
  fragmentLight: `${AO.fragmentLight}
    reflectedLight.indirectDiffuse += material.diffuseColor * ( 0.04 + 0.05 * smoothstep( 0.1, 0.72, abs( vBodyPos.x ) ) );
    {
      vec3 liningEye = vBodyPos + vViewPosition * normalMatrix;
      float within = ( 1.0 - smoothstep( 0.78, 0.88, abs( liningEye.x ) ) ) * smoothstep( 0.2, 0.3, liningEye.y ) * ( 1.0 - smoothstep( 1.36, 1.44, liningEye.y ) )
        * smoothstep( - 1.8, - 1.7, liningEye.z ) * ( 1.0 - smoothstep( 0.85, 0.95, liningEye.z ) );
      float seen = mix( 0.12, 1.0, within );
      // (and whatever colour the ground throws up at it is all but lost on the way in)
      reflectedLight.indirectDiffuse = mix( vec3( dot( reflectedLight.indirectDiffuse, vec3( 0.2126, 0.7152, 0.0722 ) ) ), reflectedLight.indirectDiffuse, 0.3 ) * vec3( 1.04, 1.0, 0.93 );
      reflectedLight.indirectDiffuse *= seen;
      reflectedLight.indirectSpecular *= seen;
    }`,
};

// ---- inside the cabin ---------------------------------------------------------------------
// Daylight reaches the inside of the car only through the glass. The lighting model knows
// nothing of that: left alone it lights every seat and panel, and lets them mirror the sky, as if
// they stood in the open. So what arrives from the surroundings is cut down to what a surface
// sees of the windows: for its diffuse light the share of its sky that the openings take up, for
// what it mirrors whether the mirrored ray leaves the car or ends on the trim. All of this in the
// car's own axes (x to the left, y up, z forward). The sun itself is dealt with by its shadow maps.
// (Parts that turn in a frame of their own, like the steering wheel, are told where that frame
// stands in the car: uCabinLocal.)
const CABIN_LOCAL = { value: new THREE.Matrix4() };
const CABIN_PARS_VERTEX = `
    uniform mat4 uCabinLocal;
    varying vec3 vCabinPos;
    varying vec3 vCabinNormal;`;
const CABIN_MAIN_VERTEX = `
    vCabinPos = ( uCabinLocal * vec4( position, 1.0 ) ).xyz;
    vCabinNormal = mat3( uCabinLocal ) * normal;`;
const CABIN_PARS_FRAGMENT = `
    uniform mat4 uCabinLocal;
    uniform mat3 normalMatrix;
    varying vec3 vCabinPos;
    varying vec3 vCabinNormal;
    float cabinHash( vec3 p ) {
      p = fract( p * vec3( 0.1031, 0.1030, 0.0973 ) );
      p += dot( p, p.yxz + 33.33 );
      return fract( ( p.x + p.y ) * p.z );
    }
    // value noise, -1 .. 1
    float cabinNoise( vec3 p ) {
      vec3 i = floor( p );
      vec3 f = fract( p );
      f = f * f * ( 3.0 - 2.0 * f );
      float a = mix( mix( cabinHash( i ), cabinHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( cabinHash( i + vec3( 0, 1, 0 ) ), cabinHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y );
      float b = mix( mix( cabinHash( i + vec3( 0, 0, 1 ) ), cabinHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( cabinHash( i + vec3( 0, 1, 1 ) ), cabinHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y );
      return mix( a, b, f.z ) * 2.0 - 1.0;
    }
    // how much of a pattern with features of the given size (in metres) can still be drawn here
    float cabinKeep( float size ) {
      float px = max( length( dFdx( vCabinPos ) ), length( dFdy( vCabinPos ) ) );
      return 1.0 - smoothstep( 0.14, 0.5, px / size );
    }
    // The share of its sky that a surface at p facing n finds taken up by one pane of glass:
    // c the middle of the pane, m the way it faces (out of the car), its area in square metres.
    float cabinPane( vec3 p, vec3 n, vec3 c, vec3 m, float area ) {
      vec3 d = c - p;
      float r2 = dot( d, d );
      d *= inversesqrt( r2 );
      return area * max( dot( n, d ), 0.0 ) * max( dot( m, d ), 0.0 ) / ( 3.1416 * r2 + area );
    }
    // Daylight on a surface inside the car, as a share of what it would get in the open: windscreen,
    // backlight and the glass of both sides (each as two panes), less for what lies low between the
    // seats and under the dashboard, and a little that the cabin throws about within itself.
    float cabinSky( vec3 p, vec3 n ) {
      const vec3 screen = vec3( 0.0, 0.781, 0.625 );
      const vec3 back = vec3( 0.0, 0.848, - 0.53 );
      const vec3 left = vec3( 0.975, 0.224, 0.0 );
      const vec3 right = vec3( - 0.975, 0.224, 0.0 );
      float f = cabinPane( p, n, vec3( 0.33, 1.15, 0.75 ), screen, 0.29 ) + cabinPane( p, n, vec3( - 0.33, 1.15, 0.75 ), screen, 0.29 );
      f += cabinPane( p, n, vec3( 0.3, 1.14, - 1.49 ), back, 0.3 ) + cabinPane( p, n, vec3( - 0.3, 1.14, - 1.49 ), back, 0.3 );
      f += cabinPane( p, n, vec3( 0.83, 1.12, 0.2 ), left, 0.27 ) + cabinPane( p, n, vec3( 0.83, 1.12, - 0.72 ), left, 0.27 );
      f += cabinPane( p, n, vec3( - 0.83, 1.12, 0.2 ), right, 0.27 ) + cabinPane( p, n, vec3( - 0.83, 1.12, - 0.72 ), right, 0.27 );
      float low = smoothstep( 0.3, 0.92, p.y );
      return min( f * mix( 0.35, 1.0, low ) + 0.05 + 0.07 * low, 1.0 );
    }
    // Does the view from p along d leave the car through an opening? The opening is a flat pane with
    // its middle at c, facing m (out of the car); u runs along it and v up it; size holds half its
    // width at the bottom and at the top and half its height. blur widens its edges with distance,
    // for the broad reflections of a rough surface.
    float cabinHole( vec3 p, vec3 d, float blur, vec3 c, vec3 m, vec3 u, vec3 v, vec3 size ) {
      float dm = dot( d, m );
      float s = dot( c - p, m ) / max( dm, 1e-4 );
      vec3 h = p + d * s - c;
      float b = dot( h, v );
      float halfWidth = mix( size.x, size.y, clamp( b / size.z * 0.5 + 0.5, 0.0, 1.0 ) );
      float e = 0.015 + blur * s;
      return step( 1e-4, dm ) * step( 0.0, s ) * ( 1.0 - smoothstep( halfWidth - e, halfWidth + e, abs( dot( h, u ) ) ) ) * ( 1.0 - smoothstep( size.z - e, size.z + e, abs( b ) ) );
    }
    float cabinView( vec3 p, vec3 d, float blur ) {
      float w = cabinHole( p, d, blur, vec3( 0.0, 1.153, 0.75 ), vec3( 0.0, 0.781, 0.625 ), vec3( 1.0, 0.0, 0.0 ), vec3( 0.0, 0.625, - 0.781 ), vec3( 0.72, 0.58, 0.2275 ) );
      w += cabinHole( p, d, blur, vec3( 0.0, 1.14, - 1.49 ), vec3( 0.0, 0.848, - 0.53 ), vec3( 1.0, 0.0, 0.0 ), vec3( 0.0, 0.53, 0.848 ), vec3( 0.62, 0.52, 0.265 ) );
      w += cabinHole( p, d, blur, vec3( 0.825, 1.118, - 0.3 ), vec3( 0.975, 0.224, 0.0 ), vec3( 0.0, 0.0, 1.0 ), vec3( - 0.224, 0.975, 0.0 ), vec3( 1.06, 0.71, 0.157 ) );
      w += cabinHole( p, d, blur, vec3( - 0.825, 1.118, - 0.3 ), vec3( - 0.975, 0.224, 0.0 ), vec3( 0.0, 0.0, 1.0 ), vec3( 0.224, 0.975, 0.0 ), vec3( 1.06, 0.71, 0.157 ) );
      return min( w, 1.0 );
    }`;
const CABIN_LIGHT = `
    {
      float cabinOpen = cabinSky( vCabinPos, normalize( vCabinNormal ) );
      // (daylight that has come through tinted glass and been thrown about a black cabin has lost
      // most of the colour of the fields it came from)
      vec3 cabinIn = reflectedLight.indirectDiffuse / max( material.diffuseColor, vec3( 1e-4 ) );
      #ifdef USE_ENVMAP
        // (nor does a panel get its light from what lies beyond the wall it faces: half of it is taken
        // from the sky overhead instead, which is what the glass lets in wherever the car stands)
        cabinIn = mix( cabinIn, 0.6 * getIBLIrradiance( normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ) ) * RECIPROCAL_PI, 0.5 );
      #endif
      cabinIn = mix( vec3( dot( cabinIn, vec3( 0.2126, 0.7152, 0.0722 ) ) ), cabinIn, 0.45 ) * vec3( 0.93, 1.0, 1.05 );
      reflectedLight.indirectDiffuse = cabinIn * material.diffuseColor * cabinOpen;
      // what the surface mirrors: the daylight beyond the glass, or the dim inside of the car
      // (paler overhead, where the headlining is)
      mat3 toCabin = mat3( uCabinLocal );
      vec3 cabinN = normalize( toCabin * ( normal * normalMatrix ) );
      vec3 cabinV = normalize( toCabin * ( geometryViewDir * normalMatrix ) );
      vec3 cabinR = reflect( - cabinV, cabinN );
      float cabinWithin = 0.05 + 0.1 * smoothstep( - 0.2, 0.7, cabinR.y );
      reflectedLight.indirectSpecular *= mix( cabinWithin, 1.0, cabinView( vCabinPos, cabinR, 0.04 + 0.7 * material.roughness * material.roughness ) );
      #ifdef USE_CLEARCOAT
        clearcoatSpecularIndirect *= mix( cabinWithin, 1.0, cabinView( vCabinPos, cabinR, 0.03 ) );
      #endif
      // The picture is exposed for the daylight outside. Whoever sits in the car has eyes grown used
      // to its dimmer light: seen from a seat, the trim is lifted (bright metal, which mirrors the
      // daylight itself, hardly at all).
      vec3 cabinEye = vCabinPos + toCabin * ( vViewPosition * normalMatrix );
      float cabinInside = ( 1.0 - smoothstep( 0.78, 0.88, abs( cabinEye.x ) ) ) * smoothstep( 0.2, 0.3, cabinEye.y ) * ( 1.0 - smoothstep( 1.36, 1.44, cabinEye.y ) )
        * smoothstep( - 1.8, - 1.7, cabinEye.z ) * ( 1.0 - smoothstep( 0.85, 0.95, cabinEye.z ) );
      // (under a low sun the sky gives the cabin far less, against the land outside, than at midday:
      // eyes inside open further still)
      float cabinDusk = 1.0 + 1.6 * ( 1.0 - smoothstep( 0.2, 0.55, uSunDir.y ) );
      float cabinLift = ( 1.0 + 2.6 * cabinInside ) * mix( 1.0, cabinDusk, cabinInside );
      float cabinGloss = mix( cabinLift, 1.0 + 0.3 * cabinInside, metalnessFactor );
      // (and such eyes see into the shade under the dashboard and along the doors: what little light
      // reaches there is lifted most)
      // (dark trim only: pale vinyl and bright metal show well enough as they are)
      float cabinUnder = 1.0 - smoothstep( - 0.3, 0.75, normalize( vCabinNormal ).y );
      float cabinDarkTrim = 1.0 - smoothstep( 0.03, 0.22, dot( material.diffuseColor, vec3( 0.2126, 0.7152, 0.0722 ) ) );
      reflectedLight.indirectDiffuse *= cabinLift * mix( 1.0, 0.8 * pow( max( cabinOpen, 0.02 ), - 0.7 ) * ( 1.0 + 1.5 * cabinUnder * cabinDarkTrim ), cabinInside );
      reflectedLight.indirectSpecular *= cabinGloss;
      // (where the sun itself falls in, there is light enough)
      reflectedLight.directDiffuse *= 1.0 + 0.45 * cabinInside;
      reflectedLight.directSpecular *= 1.0 + 0.3 * cabinInside;
    }`;

/**
 * An interior finish: `detail` is GLSL run where the surface normal may be bent (it sees `normal`,
 * vCabinPos and the helpers above), `color` GLSL run on diffuseColor, `surface` on roughnessFactor.
 */
function cabinExt({ pars = '', color = '', surface = '', detail = '', light = '', vertexPars = '', vertexMain = '', local = CABIN_LOCAL } = {}) {
  return {
    uniforms: { uCabinLocal: local },
    vertexPars: CABIN_PARS_VERTEX + vertexPars,
    vertexMain: CABIN_MAIN_VERTEX + vertexMain,
    fragmentPars: CABIN_PARS_FRAGMENT + BUMP_GLSL + pars,
    fragmentColor: color,
    fragmentSurface: surface,
    fragmentNormal: detail,
    fragmentLight: CABIN_LIGHT + light,
  };
}

// Grained vinyl (dashboard pad, door trim, seats): a fine leathery grain that catches the light.
const VINYL_GRAIN = `
    {
      float keep = cabinKeep( 0.0011 );
      float g = cabinNoise( vCabinPos * 620.0 ) * 0.6 + cabinNoise( vCabinPos * 1370.0 + 7.0 ) * 0.4;
      normal = bumpNormal( - vViewPosition, normal, vec2( dFdx( g ), dFdy( g ) ) * 0.00024 * keep );
    }`;
// Brushed metal: fine streaks along the car's x axis.
const BRUSHED = `
    {
      float keep = cabinKeep( 0.0009 );
      float g = cabinNoise( vec3( vCabinPos.x * 34.0, vCabinPos.y * 1900.0, vCabinPos.z * 1900.0 ) );
      normal = bumpNormal( - vViewPosition, normal, vec2( dFdx( g ), dFdy( g ) ) * 0.00016 * keep );
    }`;

// The padded top of the dashboard: grained vinyl with a seam along its brow and a row of stitches
// either side of it. uv: x the place across the car, y the distance from the seam along the pad's
// section, both in metres.
const PAD = cabinExt({
  vertexPars: 'varying vec2 vPadUv;',
  vertexMain: 'vPadUv = uv;',
  pars: 'varying vec2 vPadUv;',
  color: `
    {
      float along = vPadUv.x * 185.0;
      float row = min( abs( vPadUv.y - 0.0046 ), abs( vPadUv.y + 0.0046 ) );
      float aa = fwidth( vPadUv.y ) * 0.8;
      float fw = fwidth( along );
      float stitch = ( 1.0 - smoothstep( 0.0006, 0.0006 + aa, row ) ) * ( 1.0 - smoothstep( 0.34 - fw, 0.34 + fw, abs( fract( along ) - 0.5 ) ) );
      stitch *= 1.0 - smoothstep( 0.3, 0.7, fw );
      diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.13, 0.125, 0.115 ), stitch );
    }`,
  detail: `
    {
      float keep = cabinKeep( 0.0011 );
      float g = cabinNoise( vCabinPos * 620.0 ) * 0.6 + cabinNoise( vCabinPos * 1370.0 + 7.0 ) * 0.4;
      // the seam is a groove: its slope follows from the distance to it
      float v = vPadUv.y / 0.0017;
      float seam = 1.06 * v * exp( - v * v ) * ( 1.0 - smoothstep( 0.0012, 0.004, fwidth( vPadUv.y ) ) );
      normal = bumpNormal( - vViewPosition, normal, vec2( dFdx( g ), dFdy( g ) ) * 0.00024 * keep + seam * vec2( dFdx( vPadUv.y ), dFdy( vPadUv.y ) ) );
    }`,
});

// The trim that lines the cabin below the windows, one surface from the middle of the floor up to
// the window sill: loop-pile carpet on the floor and along the foot of the doors, pleated vinyl on
// the door panels between two bright mouldings, a padded roll under the glass.
const TRIM = cabinExt({
  pars: `
    float trimCarpet = 0.0;
    float trimPleat = 0.0;
    float trimBright = 0.0;
    float trimLine( float d, float halfWidth ) {
      float aa = fwidth( d ) * 0.75;
      return 1.0 - smoothstep( halfWidth - aa, halfWidth + aa, abs( d ) );
    }`,
  color: `
    {
      float side = smoothstep( 0.5, 0.75, abs( normalize( vCabinNormal ).x ) ) * step( 0.6, abs( vCabinPos.x ) );
      float inCabin = step( vCabinPos.z, 0.6 ) * step( -1.34, vCabinPos.z );
      trimCarpet = max( 1.0 - smoothstep( 0.335, 0.345, vCabinPos.y ), ( 1.0 - smoothstep( 0.44, 0.45, vCabinPos.y ) ) * side ) * inCabin;
      trimPleat = side * inCabin * smoothstep( 0.5, 0.51, vCabinPos.y ) * ( 1.0 - smoothstep( 0.8, 0.81, vCabinPos.y ) ) * step( -0.72, vCabinPos.z );
      trimBright = side * inCabin * step( -0.72, vCabinPos.z ) * max( trimLine( vCabinPos.y - 0.458, 0.0055 ), trimLine( vCabinPos.y - 0.822, 0.0075 ) );
      float fluff = cabinNoise( vCabinPos * 900.0 ) * cabinKeep( 0.0009 );
      diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.011 ) * ( 1.0 + 0.5 * fluff ), trimCarpet );
      diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.75, 0.77, 0.79 ), trimBright );
    }`,
  surface: `
    roughnessFactor = mix( roughnessFactor, 0.95, trimCarpet );
    roughnessFactor = mix( roughnessFactor, 0.22, trimBright );
    metalnessFactor = mix( metalnessFactor, 1.0, trimBright );`,
  detail: `
    {
      float keep = cabinKeep( 0.0011 );
      float g = cabinNoise( vCabinPos * 620.0 ) * 0.6 + cabinNoise( vCabinPos * 1370.0 + 7.0 ) * 0.4;
      float h = g * 0.00024 * keep * ( 1.0 - trimBright ) * ( 1.0 + 3.5 * trimCarpet );
      // upright pleats, 30 mm apart: rounded ribs with a stitched valley between them
      float rib = abs( sin( vCabinPos.z * 104.72 ) );
      h += 0.0026 * pow( rib, 0.6 ) * trimPleat * cabinKeep( 0.004 );
      normal = bumpNormal( - vViewPosition, normal, vec2( dFdx( h ), dFdy( h ) ) );
    }`,
  light: `
    // the valleys between the pleats lie in their own shade
    reflectedLight.indirectDiffuse *= 1.0 - 0.45 * trimPleat * ( 1.0 - smoothstep( 0.0, 0.35, abs( sin( vCabinPos.z * 104.72 ) ) ) );`,
});

// Skin: 'ao' carries the shade of the hollows as the builder worked it out. 'uv' says where on the
// face a point lies (across and up it, in metres from between the eyes; far off for skin that is
// no face), and brows, eyes, lips and the shadow of a beard are drawn from that here, sharp at
// any distance.
const SKIN = cabinExt({
  vertexPars: 'attribute float ao;\nvarying float vAo;\nvarying vec2 vPaint;',
  vertexMain: 'vAo = ao;\nvPaint = uv;',
  pars: 'varying float vAo;\nvarying vec2 vPaint;',
  color: `
    {
      vec2 f = vPaint;
      float ax = abs( f.x );
      float px = max( fwidth( f.x ), fwidth( f.y ) );
      float onFace = 1.0 - step( 0.2, ax );
      vec3 hairTint = vec3( 0.032, 0.022, 0.016 );
      // a day's beard over jaw and upper lip, a little blood in the cheeks
      float jaw = ( 1.0 - smoothstep( - 0.064, - 0.04, f.y ) ) * onFace;
      float lipTop = ( 1.0 - smoothstep( 0.016, 0.03, ax ) ) * ( 1.0 - smoothstep( - 0.054, - 0.047, f.y ) ) * smoothstep( - 0.072, - 0.066, f.y );
      diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.74, 0.77, 0.82 ), max( 0.45 * jaw, 0.22 * lipTop ) );
      // (the hollow under the cheekbone and the shade under the jaw's edge: what gives a face its build
      // when it is no larger than a thumbnail)
      vec2 hollow = vec2( ( ax - 0.05 ) / 0.017, ( f.y + 0.052 ) / 0.026 );
      diffuseColor.rgb *= 1.0 - 0.24 * exp( - dot( hollow, hollow ) ) * onFace;
      vec2 cheek = vec2( ax - 0.042, f.y + 0.03 ) / 0.02;
      diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 1.05, 0.92, 0.9 ), 0.6 * exp( - dot( cheek, cheek ) ) );
      // brows: nearly level, lifting towards the temple and thinning out there
      float bt = clamp( ( ax - 0.012 ) / 0.042, 0.0, 1.0 );
      float browY = 0.0178 + 0.0034 * sin( min( bt / 0.72, 1.0 ) * 1.5708 ) - 0.0006 * smoothstep( 0.72, 1.0, bt );
      float browW = mix( 0.0033, 0.0019, bt );
      float bd = ( f.y - browY ) / ( browW + px );
      float brow = exp( - bd * bd ) * smoothstep( 0.009, 0.015, ax ) * ( 1.0 - smoothstep( 0.049, 0.056, ax ) ) * browW / ( browW + px );
      diffuseColor.rgb = mix( diffuseColor.rgb, hairTint, 0.86 * brow );
      // the eyes: an almond of white with iris and pupil, under the dark line of the upper lashes
      float ex = ( ax - 0.031 ) / 0.0128;
      float open = sqrt( max( 1.0 - ex * ex, 0.0 ) );
      float eyeTop = 0.0032 + 0.0012 * ex + 0.0031 * open;
      float eyeBot = 0.0032 + 0.0012 * ex - 0.002 * open;
      vec2 socket = vec2( ex * 0.7, ( f.y - 0.007 ) / 0.0105 );
      diffuseColor.rgb *= 1.0 - 0.5 * exp( - dot( socket, socket ) ) * onFace;
      float inEye = smoothstep( - px, px, eyeTop - f.y ) * smoothstep( - px, px, f.y - eyeBot ) * step( abs( ex ), 1.0 );
      vec3 eye = vec3( 0.2, 0.185, 0.18 ) * ( 0.45 + 0.55 * smoothstep( 0.0, 0.004, eyeTop - f.y ) );
      float iris = length( vec2( ax - 0.0308, f.y - 0.0038 ) );
      eye = mix( vec3( 0.06, 0.042, 0.03 ), eye, smoothstep( 0.0048 - px, 0.0048 + px, iris ) );
      eye = mix( vec3( 0.005 ), eye, smoothstep( 0.002 - px, 0.002 + px, iris ) );
      diffuseColor.rgb = mix( diffuseColor.rgb, eye, inEye );
      float lash = ( 1.0 - smoothstep( 0.0005, 0.0005 + 1.2 * px, abs( f.y - eyeTop - 0.0003 ) ) ) * step( abs( ex ), 1.03 ) * 0.001 / ( 0.001 + px );
      float under = ( 1.0 - smoothstep( 0.0004, 0.0004 + 1.2 * px, abs( f.y - eyeBot + 0.0004 ) ) ) * step( abs( ex ), 1.0 ) * 0.0008 / ( 0.0008 + px );
      float crease = ( 1.0 - smoothstep( 0.0005, 0.0005 + 1.2 * px, abs( f.y - eyeTop - 0.0036 * open - 0.0012 ) ) ) * step( abs( ex ), 1.0 ) * 0.001 / ( 0.001 + px );
      diffuseColor.rgb = mix( diffuseColor.rgb, hairTint, max( 0.8 * lash, 0.14 * under ) );
      diffuseColor.rgb *= 1.0 - 0.16 * crease;
      // lips
      float wide = max( 1.0 - ( ax / 0.024 ) * ( ax / 0.024 ), 0.0 );
      float lipLine = - 0.0712;
      float upper = smoothstep( lipLine - px, lipLine + px, f.y ) * ( 1.0 - smoothstep( lipLine + 0.0048 * wide - px, lipLine + 0.0048 * wide + px, f.y ) );
      float lower = ( 1.0 - smoothstep( lipLine - px, lipLine + px, f.y ) ) * smoothstep( lipLine - 0.0072 * wide - px, lipLine - 0.0072 * wide + px, f.y );
      float lips = ( 0.36 * upper + 0.27 * lower ) * smoothstep( 0.0, 0.3, wide );
      diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.42, 0.2, 0.17 ), lips );
      float mouth = ( 1.0 - smoothstep( 0.0004, 0.0004 + 1.2 * px, abs( f.y - lipLine ) ) ) * smoothstep( 0.0, 0.35, wide ) * 0.0008 / ( 0.0008 + px );
      diffuseColor.rgb *= 1.0 - 0.5 * mouth;
    }`,
  // The face is given more of the daylight than its place in the cabin would: it is what the eye
  // looks for. And it is modelled the way a face behind a windscreen is: by the daylight from ahead
  // and from the window at his side.
  light: `
    {
      // the light comes in at his own window and over the hood: the side of the face turned to it is
      // lit and warm, the other lies in the cool shade of the cabin, and the line between them runs
      // down the middle of the face
      float lit = smoothstep( - 0.2, 0.7, dot( normalize( vCabinNormal ), vec3( 0.84, 0.0, 0.543 ) ) );
      // (the roof keeps the light off his brow: what reaches the face comes from below the header)
      lit *= mix( 1.0, 0.52 + 0.48 * ( 1.0 - smoothstep( - 0.035, 0.03, vPaint.y ) ), 1.0 - step( 0.2, abs( vPaint.x ) ) );
      // (the shade in the folds of a face is soft: skin passes light on)
      // (all this is for the face seen from outside, through the glass, in a picture exposed for the
      // day. A camera inside the cabin has the cabin's own lift already, see CABIN_LIGHT: there skin
      // needs no more than its own paleness to stand out from the trim)
      vec3 skinEye = vCabinPos + mat3( uCabinLocal ) * ( vViewPosition * normalMatrix );
      float skinSeated = ( 1.0 - smoothstep( 0.78, 0.88, abs( skinEye.x ) ) ) * smoothstep( 0.2, 0.3, skinEye.y ) * ( 1.0 - smoothstep( 1.36, 1.44, skinEye.y ) )
        * smoothstep( - 1.8, - 1.7, skinEye.z ) * ( 1.0 - smoothstep( 0.85, 0.95, skinEye.z ) );
      reflectedLight.indirectDiffuse *= mix( 0.5, 1.0, vAo ) * mix( mix( 1.8, 20.0, lit * sqrt( lit ) ), mix( 0.5, 1.1, lit * lit ), skinSeated );
      reflectedLight.indirectDiffuse = mix( vec3( dot( reflectedLight.indirectDiffuse, vec3( 0.2126, 0.7152, 0.0722 ) ) ), reflectedLight.indirectDiffuse, mix( 0.45, 1.2, lit ) ) * mix( vec3( 0.92, 1.0, 1.2 ), vec3( 1.58, 1.0, 0.84 ), lit );
      reflectedLight.indirectSpecular *= vAo * 0.5;
      // (and in the sun itself skin does not glow the colour of the light: part of what it gives back is plain white)
      reflectedLight.directDiffuse = mix( vec3( dot( reflectedLight.directDiffuse, vec3( 0.2126, 0.7152, 0.0722 ) ) ), reflectedLight.directDiffuse, 0.72 ) * ( 0.4 + 0.6 * vAo ) * 0.85;
    }`,
});
// Cloth and hair shade their folds and locks the same way.
const SHADED = cabinExt({
  vertexPars: 'attribute float ao;\nvarying float vAo;',
  vertexMain: 'vAo = ao;',
  pars: 'varying float vAo;',
  detail: `
    {
      float keep = cabinKeep( 0.0008 );
      float g = cabinNoise( vCabinPos * vec3( 2100.0, 700.0, 2100.0 ) );
      normal = bumpNormal( - vViewPosition, normal, vec2( dFdx( g ), dFdy( g ) ) * 0.00012 * keep );
    }`,
  light: `
    {
      float key = 0.5 + 0.5 * dot( normalize( vCabinNormal ), vec3( 0.62, 0.2, 0.759 ) );
      reflectedLight.indirectDiffuse *= vAo * mix( 0.7, 2.0, key * key * key );
      // (neither cloth nor hair mirrors the sky beyond the windscreen)
      reflectedLight.indirectSpecular *= vAo * 0.3;
      reflectedLight.directDiffuse *= 0.5 + 0.5 * vAo;
    }`,
});

// The paint also draws what is not modelled: the black R/T stripes along the
// shoulder and the gaps around doors, hood and trunk lid. Everything is worked
// out per pixel from the position on the body, so it stays sharp at any distance.
const PAINT = {
  vertexPars: `${AO.vertexPars}
    attribute float stripe;
    varying float vStripe;
    varying vec3 vBodyPos;
    varying vec3 vBodyNormal;
    varying vec3 vPaintUp;
    varying vec3 vPaintSide;
    varying vec3 vPaintFwd;`,
  vertexMain: `${AO.vertexMain}
    vStripe = stripe;
    vBodyPos = position;
    vBodyNormal = normal;
    vPaintUp = normalize( normalMatrix * vec3( 0.0, 1.0, 0.0 ) );
    vPaintSide = normalize( normalMatrix * vec3( 1.0, 0.0, 0.0 ) );
    vPaintFwd = normalize( normalMatrix * vec3( 0.0, 0.0, 1.0 ) );`,
  fragmentPars: `${AO.fragmentPars}
    varying vec3 vPaintUp;
    varying vec3 vPaintSide;
    varying vec3 vPaintFwd;
    // The edges of hood, trunk lid and doors are rolled over into their gaps: how far the surface
    // leans towards a gap at distance d from it (d is negative inside the panel). Too fine to draw,
    // it is left out: it would only flicker.
    const float PAINT_SEAM_ROLL = 0.5;
    vec2 paintSeam = vec2( 0.0 ); // lean along the car's width and along its length
    vec3 paintRoll = vec3( 0.0 );
    float seamRoll( float d ) {
      float fine = 1.0 - smoothstep( 0.002, 0.005, fwidth( d ) );
      return - sign( d ) * ( 1.0 - smoothstep( 0.0016, 0.0085, abs( d ) ) ) * PAINT_SEAM_ROLL * fine;
    }
    vec3 paintBend = vec3( 0.0 );
    vec3 paintBendCoat = vec3( 0.0 );
    const float PAINT_CROWN = 0.3;   // how far the flank leans back under the shoulder (its crown)
    const float PAINT_CROWN_COAT = 0.62; // and how far its polish does: right under the stripes it finds the sky
    const float PAINT_TUCK = 0.14;   // and how far it tucks under towards the sill
    const float PAINT_SHOULDER = 1.1; // and how far the shoulder over the stripes turns up into the top: a round one, as pressed
    varying float vStripe;
    varying vec3 vBodyPos;
    varying vec3 vBodyNormal;
    float panelGap = 0.0;
    float paintStripe = 0.0;
    float roundBox2( vec2 p, vec2 c, vec2 h, float r ) {
      vec2 d = abs( p - c ) - h + r;
      return min( max( d.x, d.y ), 0.0 ) + length( max( d, 0.0 ) ) - r;
    }
    // (how much of a pixel a line covers: one finer than a pixel pales instead of staying half
    // dark over a pixel and a half, which broke the gaps of hood and trunk into dashes wherever
    // they are seen at a slant and the picture is not multisampled)
    float lineAt( float d, float halfWidth ) {
      float w = max( fwidth( d ) * 1.2, 1e-6 );
      return clamp( ( min( halfWidth, d + 0.5 * w ) - max( - halfWidth, d - 0.5 * w ) ) / w, 0.0, 1.0 );
    }
    float bandAt( float v, float lo, float hi ) {
      float aa = fwidth( v ) * 0.75;
      return smoothstep( lo - aa, lo + aa, v ) * ( 1.0 - smoothstep( hi - aa, hi + aa, v ) );
    }
    const float PAINT_BASE_SPECULAR = 0.12;
    const float PAINT_COAT_F90 = 0.36;
    const float PAINT_COAT_SKY = 1.5;
    const float PAINT_COAT_GROUND = 2.8;
    const float PAINT_COAT_CEILING = 0.5;
    // hood, roof and trunk lid, open to the sky and seen at a slant: how much of the sky their polish
    // shows straight on, how fast that grows towards a glancing view and where it ends, how soft the
    // image is, and how much the colour under it steps back to leave the image room
    const float PAINT_TOP_F0 = 0.05;
    const float PAINT_TOP_GAIN = 1.4;
    const float PAINT_TOP_CAP = 0.42;
    const float PAINT_TOP_ROUGHNESS = 0.1;
    // (a sunlit cloud is about as light as sunlit pale paint; in the picture of the surroundings it
    // is a good deal darker, which this makes up for)
    const float PAINT_TOP_SKY = 2.4;
    const float PAINT_TOP_ROOM = 0.8;
    const float PAINT_TOP_CEILING = 2.0;
    const float PAINT_TOP_REL = 0.5;
    // In the polish these panels are a little rounder than the sheet metal drawn: they fall away
    // to the sides, and the hood towards its leading edge, where the far tree line lies in it.
    const float PAINT_TOP_CROWN = 0.08;
    const float PAINT_NOSE_FALL = 0.16;
    const float PAINT_SHEEN_ROUGHNESS = 0.45;
    const float PAINT_SHEEN_COLOUR = 0.35;
    const float PAINT_LOW_SHADE = 0.1;
    const float PAINT_ROAD_SHADE = 0.16; // the lowest part of a flank faces the road beside the car
    const vec3 PAINT_SUN_TINT = vec3( 1.03, 1.0, 0.85 );
    const vec3 PAINT_SHADE_TINT = vec3( 0.92, 0.985, 1.0 );`,
  fragmentColor: `
    vec3 bodyFacing = abs( normalize( vBodyNormal ) );
    float onSide = smoothstep( 0.5, 0.72, bodyFacing.x );
    float onTop = smoothstep( 0.5, 0.72, bodyFacing.y );
    float ax = abs( vBodyPos.x );
    // door, seen from the side (z, y): its shut lines run from the sill up to the glass
    float door = roundBox2( vBodyPos.zy, vec2( 0.175, 0.955 ), vec2( 0.615, 0.652 ), 0.035 );
    float onDoor = step( 0.7, ax ) * step( vBodyPos.y, 1.0 );
    panelGap = lineAt( door, 0.0019 ) * onDoor;
    paintSeam.y = seamRoll( door ) * sign( vBodyPos.z - 0.175 ) * onDoor * step( abs( vBodyPos.y - 0.955 ), 0.6 );
    // hood, seen from above (x, z): bowed along the cowl, open towards the nose
    float hoodSide = ax - 0.8;
    float hoodBack = 1.07 - 0.2 * vBodyPos.x * vBodyPos.x - vBodyPos.z;
    float onHood = onTop * step( 0.7, vBodyPos.z ) * step( 0.75, vBodyPos.y );
    panelGap = max( panelGap, lineAt( max( hoodSide, hoodBack ), 0.0023 ) * onHood );
    // the cowl panel between the fenders, from the hood back to the windshield
    float onCowl = onTop * step( 0.86, vBodyPos.z ) * step( 0.75, vBodyPos.y );
    panelGap = max( panelGap, lineAt( hoodSide, 0.0016 ) * onCowl * step( vBodyPos.z, 1.07 - 0.128 ) );
    paintSeam.x = seamRoll( hoodSide ) * sign( vBodyPos.x ) * onCowl;
    paintSeam.y -= seamRoll( hoodBack ) * onHood * step( ax, 0.8 );
    // trunk lid
    float trunkSide = ax - 0.74;
    float trunkFront = vBodyPos.z + 1.83 - 0.14 * vBodyPos.x * vBodyPos.x;
    float onTrunk = onTop * step( vBodyPos.z, -1.6 );
    panelGap = max( panelGap, lineAt( max( trunkSide, trunkFront ), 0.0023 ) * onTrunk );
    paintSeam.x += seamRoll( trunkSide ) * sign( vBodyPos.x ) * onTrunk * step( trunkFront, 0.0 );
    paintSeam.y += seamRoll( trunkFront ) * onTrunk * step( ax, 0.74 );
    // Stripes on the bevel under the shoulder, as on the car in the photo: a broad one framed by a
    // thin line, which runs along over it, sweeps down round its end before the nose and comes back
    // under it. The end leans: the line comes down in an arc to a point at the lower front, and the
    // broad stripe is cut off along the same arc. At nose and tail they stop short of the rims
    // (which lean, hence the y term). Heights are measured up from the lower line.
    float stripeAhead = max( vBodyPos.z - 0.17 * ( vBodyPos.y - 0.9 ) - 2.169, 0.0 );
    float stripeUp = vStripe + 0.0675;
    float stripeArc = length( vec2( stripeAhead, stripeUp + 0.047 ) );
    float stripeRun = smoothstep( -2.648, -2.644, vBodyPos.z + 0.1 * ( vBodyPos.y - 0.914 ) );
    // (the softening of the edges is capped: where the stripe's coordinate jumps, at the rim of the
    // nose, an unbounded one would smear a ghost of the stripe over the jump)
    float stripeSoftArc = min( fwidth( stripeArc ) * 0.75, 0.003 );
    float stripeSoftUp = min( fwidth( stripeUp ) * 0.75, 0.003 );
    float stripeFrame = ( 1.0 - smoothstep( 0.0026 - stripeSoftArc, 0.0026 + stripeSoftArc, abs( stripeArc - 0.094 ) ) ) * step( - 0.0026, stripeUp );
    stripeFrame = max( stripeFrame, ( 1.0 - smoothstep( 0.0026 - stripeSoftUp, 0.0026 + stripeSoftUp, abs( stripeUp ) ) ) * step( stripeAhead, 0.0814 ) );
    float stripeCore = ( 1.0 - smoothstep( 0.011 - stripeSoftUp, 0.011 + stripeSoftUp, abs( stripeUp - 0.0235 ) ) ) * ( 1.0 - smoothstep( 0.0815 - stripeSoftArc, 0.0815 + stripeSoftArc, stripeArc ) );
    float stripes = max( stripeFrame, stripeCore ) * onSide * smoothstep( 0.78, 0.82, ax ) * stripeRun;
    paintStripe = stripes;
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.016 ), stripes );
    diffuseColor.rgb *= 1.0 - panelGap;`,
  // the stripes are satin black paint: no gloss of their own
  fragmentSurface: `
    roughnessFactor = mix( roughnessFactor, 0.7, paintStripe );`,
  // The flank is drawn flatter than the pressed steel of the car. Under the shoulder that swells
  // into a crown, which takes the light of the sky; towards the sill it tucks under and takes the
  // road's. Between the two the horizon lies in the door, as it does in polished sheet metal.
  fragmentNormal: `
    {
      float under = - vStripe;
      float flank = smoothstep( 0.5, 0.72, abs( normalize( vBodyNormal ).x ) ) * step( vStripe, 0.0 );
      float crown = smoothstep( 0.058, 0.085, under ) * ( 1.0 - smoothstep( 0.085, 0.3, under ) );
      float crownCoat = smoothstep( 0.058, 0.075, under ) * pow( 1.0 - smoothstep( 0.075, 0.34, under ), 1.6 );
      float tuck = smoothstep( 0.32, 0.6, under );
      paintBend = normalize( vPaintUp ) * ( PAINT_CROWN * crown - PAINT_TUCK * tuck ) * flank;
      paintBendCoat = normalize( vPaintUp ) * ( PAINT_CROWN_COAT * crownCoat - PAINT_TUCK * tuck ) * flank;
      // (drawn, the shoulder is a sharp edge over a steep bevel; the real one rolls over, and its
      // roll is the light band that lies over the stripes)
      float shoulder = ( 1.0 - smoothstep( 0.002, 0.02, under ) ) * flank;
      paintBend += normalize( vPaintUp ) * PAINT_SHOULDER * shoulder;
      paintBendCoat += normalize( vPaintUp ) * PAINT_SHOULDER * shoulder;
      float top = smoothstep( 0.55, 0.85, normalize( vBodyNormal ).y );
      float fall = smoothstep( 1.9, 2.3, vBodyPos.z );
      paintBendCoat += ( normalize( vPaintSide ) * sign( vBodyPos.x ) * PAINT_TOP_CROWN * smoothstep( 0.15, 0.8, abs( vBodyPos.x ) ) + normalize( vPaintFwd ) * PAINT_NOSE_FALL * fall * fall ) * top;
      paintRoll = normalize( vPaintSide ) * paintSeam.x + normalize( vPaintFwd ) * paintSeam.y;
      normal = normalize( normal + paintBend + paintRoll );
    }`,
  // Old enamel is one smooth glossy skin over its pigment: there is no second, rough highlight under
  // the top coat (it washed hood and roof white against the light). And the mirror image in the top
  // coat stays a guest on the colour even at a glancing angle.
  fragmentMaterial: `
    material.specularColor *= PAINT_BASE_SPECULAR;
    material.specularF90 = PAINT_BASE_SPECULAR;
    #ifdef USE_CLEARCOAT
      material.clearcoatF90 = PAINT_COAT_F90;
      clearcoatNormal = normalize( clearcoatNormal + paintBendCoat + paintRoll );
    #endif`,
  // The polished top coat mirrors its surroundings, and that is what greys the colour in the shade:
  // road, verge and the far hills lie in the flanks. The lighting model's plain Fresnel term shows
  // too little of them (they are dull next to the sky, which it shows well enough). So the coat's
  // sharp mirror image is strengthened a little all round, and what lies below the horizon is laid
  // over the colour once more as a soft, nearly grey sheen: a sharp image at that strength would
  // paint every tuft of the verge on the doors. A soft ceiling keeps a sunlit field or a white
  // line from glaring. The two tints fit the colour to the look of the reference picture: a touch
  // warmer where the sun strikes, cooler and greyer in the light of the sky.
  fragmentLight: `${AO.fragmentLight}
    reflectedLight.directDiffuse *= PAINT_SUN_TINT;
    reflectedLight.indirectDiffuse *= PAINT_SHADE_TINT;
    // (down towards the sill a flank sees less of the sky and more of the road)
    reflectedLight.indirectDiffuse *= 1.0 - ( PAINT_LOW_SHADE * ( 1.0 - smoothstep( 0.3, 0.85, vBodyPos.y ) ) + PAINT_ROAD_SHADE * ( 1.0 - smoothstep( 0.45, 0.6, vBodyPos.y ) ) ) * smoothstep( 0.5, 0.72, abs( normalize( vBodyNormal ).x ) );
    // (the level sheet only: not the lips that roll down to nose and tail)
    float coatTop = smoothstep( 0.8, 0.95, normalize( vBodyNormal ).y );
    #ifdef USE_CLEARCOAT
      float coatKeep = 1.0 - 0.86 * paintStripe;
      vec3 coat = clearcoatSpecularIndirect * PAINT_COAT_SKY;
      #ifdef USE_ENVMAP
        // Hood, roof and trunk lid lie open to the sky and are seen at a slant, from the hood and from
        // behind the car: there the polish shows the sky as a mirror does, clouds as soft pale shapes
        // and the far tree line as a darker band where the panel falls away.
        float coatGlance = 1.0 - saturate( dot( geometryClearcoatNormal, geometryViewDir ) );
        float coatShare = PAINT_TOP_F0 + PAINT_TOP_CAP * ( 1.0 - exp( - PAINT_TOP_GAIN * coatGlance * coatGlance * coatGlance / PAINT_TOP_CAP ) );
        // (at the most glancing views of all the image is held back: against the light the panel
        // would turn white, as the thin band of hood does that the opening picture shows)
        float coatNear = 1.0 - smoothstep( 0.74, 0.9, coatGlance );
        vec3 coatSky = getIBLRadiance( geometryViewDir, geometryClearcoatNormal, PAINT_TOP_ROUGHNESS ) * coatShare * mix( 1.0, PAINT_TOP_SKY, coatNear );
        coat = mix( coat, coatSky, coatTop );
        // (the colour under the image steps back by as much as the image takes: where a cloud lies in
        // the hood it stays as light as it was, where the blue of the sky does it turns deeper)
        // (and the image is never much brighter than the colour it lies on: towards a low sun the
        // whole sheet would turn to a grey mirror)
        float coatBase = dot( reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, vec3( 0.2126, 0.7152, 0.0722 ) );
        float coatRoom = 1.0 - PAINT_TOP_ROOM * coatShare * coatTop * coatNear;
        reflectedLight.directDiffuse *= coatRoom;
        reflectedLight.indirectDiffuse *= coatRoom;
        vec3 coatDir = inverseTransformDirection( reflect( - geometryViewDir, geometryClearcoatNormal ), viewMatrix );
        float coatGround = 1.0 - smoothstep( -0.12, 0.1, coatDir.y );
        vec3 sheen = getIBLRadiance( geometryViewDir, geometryClearcoatNormal, PAINT_SHEEN_ROUGHNESS );
        sheen = mix( vec3( dot( sheen, vec3( 0.2126, 0.7152, 0.0722 ) ) ), sheen, PAINT_SHEEN_COLOUR );
        // (its strength rises only gently towards a glancing view: door and fender should not part ways)
        coat += sheen * ( 0.075 + 0.1 * pow2( 1.0 - saturate( dot( geometryClearcoatNormal, geometryViewDir ) ) ) ) * PAINT_COAT_GROUND * coatGround * vAo;
      #endif
      #ifdef USE_ENVMAP
        float coatCeiling = mix( PAINT_COAT_CEILING, min( PAINT_TOP_CEILING, PAINT_TOP_REL * coatBase ), coatTop * coatNear );
      #else
        float coatCeiling = PAINT_COAT_CEILING;
      #endif
      coat /= 1.0 + dot( coat, vec3( 0.2126, 0.7152, 0.0722 ) ) / coatCeiling;
      clearcoatSpecularIndirect = coat * coatKeep;
      clearcoatSpecularDirect *= coatKeep;
    #endif`,
  fragmentOutput: 'gl_FragColor.rgb *= 1.0 - 0.94 * panelGap;',
};

// Chrome spokes with satin black pockets: `ao` carries the spoke mask here.
const WHEEL_FACE = {
  vertexPars: 'attribute float ao;\nvarying float vMask;\nvarying vec3 vFacePos;',
  vertexMain: 'vMask = ao;\nvFacePos = position;',
  fragmentPars: 'varying float vMask;\nvarying vec3 vFacePos;\nfloat faceHole = 0.0;',
  // `ao` says what a point of the stamping is: chrome (1), satin black paint (about a third), or a
  // slot cut through it (0). The middle of the cap carries a dark medallion.
  fragmentColor: `
    float chromeMask = smoothstep( 0.58, 0.74, vMask );
    faceHole = 1.0 - smoothstep( 0.06, 0.24, vMask );
    float medallion = 1.0 - smoothstep( 0.0128, 0.0138, length( vFacePos.yz ) );
    chromeMask *= 1.0 - medallion;
    diffuseColor.rgb = mix( vec3( 0.017 ) * ( 1.0 - faceHole ), diffuseColor.rgb, chromeMask );`,
  fragmentSurface: `
    metalnessFactor *= chromeMask;
    roughnessFactor = mix( mix( 0.42, 1.0, faceHole ), roughnessFactor, chromeMask );`,
  fragmentLight: `
    reflectedLight.indirectSpecular *= 1.0 - faceHole;
    reflectedLight.directSpecular *= 1.0 - faceHole;`,
};

// Glass. Alpha blending would fade the reflections together with the glass, so
// the shader writes premultiplied colour itself: the tinted body of the glass is
// mostly see-through while reflections keep their full strength.
function glass(color, opacity, key, ext = {}, extra = {}) {
  return extendMaterial(
    new THREE.MeshPhysicalMaterial({
      color,
      roughness: 0,
      metalness: 0,
      transparent: true,
      opacity,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      ...extra,
    }),
    {
      ...ext,
      fragmentOutput: `
        // seen from inside the car a pane mirrors the dim cabin, not the sky
        vec3 glassMirror = totalSpecular * ( gl_FrontFacing ? 1.0 : 0.12 );
        float glassReflect = clamp( dot( glassMirror, vec3( 0.3333 ) ), 0.0, 1.0 );
        gl_FragColor = vec4( ( outgoingLight - totalSpecular ) * diffuseColor.a + glassMirror, clamp( diffuseColor.a + 0.35 * glassReflect, 0.0, 1.0 ) );
      `,
    },
    key,
  );
}

// The panes of the cabin. From outside they are lightly tinted and lay a sheen of sky over what is
// behind them; a bright sky may not white the glass out, so what the pane mirrors of its
// surroundings is held under a ceiling, while the glint of the sun itself keeps its full strength.
// From inside the glass is all but clear and mirrors next to nothing.
// A pane is drawn twice (see CarVisual): first what it lets through, which multiplies what lies behind
// it, colour by colour (the car's glass is tinted: it takes most from the red, and two panes in a row
// turn the sky beyond a clear green-blue, as in the photo of the car); then what it mirrors, laid on
// top. Neither pass depends on the order in which the panes are drawn.
function windowGlass(tint = false) {
  const pane = extendMaterial(
    new THREE.MeshPhysicalMaterial({
      color: 0x0b1416,
      roughness: 0,
      metalness: 0,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: tint ? THREE.ZeroFactor : THREE.OneFactor,
      blendDst: tint ? THREE.SrcColorFactor : THREE.OneFactor,
      envMapIntensity: 1,
    }),
    {
      vertexPars: 'varying vec3 vGlassAxis;\nvarying float vGlassZ;',
      vertexMain: 'vGlassAxis = abs( normal );\nvGlassZ = position.z;',
      fragmentPars: 'varying vec3 vGlassAxis;\nvarying float vGlassZ;',
      fragmentOutput: `
        {
          float outside = gl_FrontFacing ? 1.0 : 0.0;
          // How strongly a pane mirrors the sky is set by eye against the reference picture, not by
          // the optics of plain glass: the raked windscreen and backlight, which under this sun
          // would catch all the glare around it, mirror only where they are seen at a flat angle;
          // the upright glass of the sides mirrors freely, and the backlight, which the camera that
          // follows the car looks down on, shows the sky ahead as plain glass would, and a little more.
          // What it mirrors is looked up here and not taken from the lighting: that may have worked
          // with a normal that faces into the car, which makes a full mirror of the pane. And the
          // glass shows a soft picture of the sky with only a little of the sharp one in it: a
          // windscreen is curved and never clean.
          float facing = dot( geometryNormal, geometryViewDir );
          vec3 glassN = geometryNormal * ( facing < 0.0 ? - 1.0 : 1.0 );
          float grazing = 1.0 - abs( facing );
          float schlick = 0.04 + 0.96 * pow( grazing, 5.0 );
          float raked = smoothstep( 0.25, 0.5, vGlassAxis.z );
          float mirror = mix( min( 5.6 * schlick, 0.95 ), mix( min( 3.4 * schlick, 0.9 ), 0.018 + 0.9 * pow( grazing, 6.0 ), step( 0.0, vGlassZ ) ), raked );
          vec3 sheen = vec3( 0.0 );
          #ifdef USE_ENVMAP
            sheen = mix( getIBLRadiance( geometryViewDir, glassN, 0.36 ), getIBLRadiance( geometryViewDir, glassN, 0.0 ), mix( 0.65, 0.25, raked ) ) * mirror;
          #endif
          sheen *= vec3( 0.86, 0.97, 1.08 ) * 0.9;
          // (the upright side glass shows the sky paler and greyer than it is: a pane is no perfect mirror)
          sheen = mix( sheen, vec3( dot( sheen, vec3( 0.2126, 0.7152, 0.0722 ) ) ), 0.3 * ( 1.0 - raked ) );
          float sheenLum = dot( sheen, vec3( 0.2126, 0.7152, 0.0722 ) );
          sheen *= 1.0 / ( 1.0 + sheenLum / 0.9 );
          vec3 glassMirror = ( sheen + reflectedLight.directSpecular ) * mix( 0.1, 1.0, outside );
          float glassBody = diffuseColor.a * mix( 0.22, 1.0, outside );
          float glassReflect = clamp( dot( glassMirror, vec3( 0.3333 ) ) * 4.0, 0.0, 1.0 );
          #ifdef GLASS_TINT
            // what the pane lets through: from outside the cabin goes a dim green-grey, looking out
            // from a seat the glass is all but clear; and where it mirrors much it passes less
            vec3 through = mix( vec3( 0.935, 0.972, 0.955 ), vec3( 0.6, 0.705, 0.675 ), outside );
            // (the upright side glass most of all: where the sky stands in it, hardly anything behind shows)
            gl_FragColor = vec4( through * ( 1.0 - mix( 0.85, 0.5, raked ) * glassReflect ), 1.0 );
          #else
            // what it mirrors, and the little light its own surface scatters
            gl_FragColor = vec4( ( outgoingLight - totalSpecular ) * glassBody + glassMirror, 1.0 );
          #endif
        }
      `,
    },
    tint ? 'windowGlassTint' : 'windowGlass',
  );
  if (tint) pane.defines.GLASS_TINT = '';
  return pane;
}

// Grille, lamps and their bright frame sit back in the mouth of the nose, under the hood's lip: the
// sun reaches them only when it stands before the car. (The shadow maps are too coarse to know.)
const NOSE = {
  vertexPars: 'varying vec3 vNoseAhead;',
  vertexMain: 'vNoseAhead = normalize( normalMatrix * vec3( 0.0, 0.0, 1.0 ) );',
  fragmentPars: 'varying vec3 vNoseAhead;',
  fragmentLight: `
    #if NUM_DIR_LIGHTS > 0
    {
      float sunIn = smoothstep( 0.22, 0.6, dot( directionalLights[ 0 ].direction, normalize( vNoseAhead ) ) );
      reflectedLight.directDiffuse *= sunIn;
      reflectedLight.directSpecular *= sunIn;
    }
    #endif`,
};
const GREY = 'vec3( 0.2126, 0.7152, 0.0722 )';

// Where the pipeline runs no ambient-occlusion pass (low quality: main.js then defines NO_AO_PASS on
// the car's materials) nothing lays the deep shade into the mouth of the nose that the pass gives
// it at the other qualities: grille and lamps came out pale. There the materials of the mouth lay
// that shade in themselves.
const NOSE_PLAIN = `
    #ifdef NO_AO_PASS
      reflectedLight.indirectDiffuse *= 0.56;
      reflectedLight.indirectSpecular *= 0.56;
    #endif`;

// Bright plating beside a field of ripe wheat turns to brass in the picture: what the plated parts
// mirror keeps only part of its colour, so that chrome reads as chrome.
// And against the light a level ledge of plating mirrors the glare of the sky round the sun: a few
// rows of pixels many times brighter than white, which the camera's glow then spreads into a long
// white bar and a haze over whatever lies behind. A soft ceiling keeps the plating bright without that.
const silver = (knee, top, colour = 0.5) => ({
  fragmentPars: `
    vec3 silverCap( vec3 c, float knee, float top ) {
      float l = dot( c, ${GREY} );
      if ( l <= knee ) return c;
      return c * ( ( knee + ( top - knee ) * ( 1.0 - exp( - ( l - knee ) / ( top - knee ) ) ) ) / l );
    }`,
  fragmentLight: `
    reflectedLight.indirectSpecular = mix( vec3( dot( reflectedLight.indirectSpecular, ${GREY} ) ), reflectedLight.indirectSpecular, ${colour.toFixed(2)} );
    reflectedLight.indirectSpecular = silverCap( reflectedLight.indirectSpecular, ${knee.toFixed(2)}, ${top.toFixed(2)} );`,
});
// The rings and rails in the mouth of the nose are fine rolls of plating: each has an edge that finds
// the sky, however dark the thing that its face mirrors. Too fine to model, so it is a lift on what
// they show, tied to the light of the sky (and the same at every quality).
const NOSE_LIFT = `
    #ifdef USE_ENVMAP
    {
      float skyLight = dot( getIBLIrradiance( normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ) ), ${GREY} ) * RECIPROCAL_PI / max( envMapIntensity, 1e-3 );
      float lift = 0.3 * skyLight;
      reflectedLight.indirectSpecular += vec3( lift * exp( - dot( reflectedLight.indirectSpecular, ${GREY} ) / max( lift, 1e-4 ) ) );
    }
    #endif`;
const SILVER = silver(1.6, 3.4);
const SILVER_NOSE = silver(0.9, 1.7, 0.3);

// The picture of the surroundings that the car mirrors is taken from the middle of the car, and looked up
// by direction alone, as if everything in it were far away. The road is not: the face of a bumper that
// leans in towards it sees the asphalt half a metre ahead (in the car's own shadow, when the sun stands
// behind), not the sunlit road beside the doors that a ray from the middle of the car would find in that
// direction. So a ray that goes down is followed to where it lands on the road, and looked up there.
// (uGroundPlane: the road under the car as a plane of the world; uMirrorCentre: where the picture was
// taken from. Both are kept up to date by the game, see main.js. A plane of zeros switches this off.)
export const GROUND_MIRROR = {
  uGroundPlane: { value: new THREE.Vector4(0, 0, 0, 0) },
  uMirrorCentre: { value: new THREE.Vector3() },
};
const GROUNDED = {
  uniforms: GROUND_MIRROR,
  vertexPars: 'varying vec3 vMirrorWorld;',
  vertexMain: 'vMirrorWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;',
  fragmentPars: `varying vec3 vMirrorWorld;
    uniform vec4 uGroundPlane;
    uniform vec3 uMirrorCentre;
    float mirrorLean = 0.0; // how far the mirrored ray points down to the road (negative: up to the sky)`,
  fragmentEnv: `
    {
      float mirrorDown = - dot( reflectVec, uGroundPlane.xyz );
      float mirrorHeight = dot( vMirrorWorld, uGroundPlane.xyz ) + uGroundPlane.w;
      mirrorLean = mirrorDown;
      if ( mirrorDown > 0.0 && mirrorHeight > 0.0 ) {
        vec3 landed = vMirrorWorld + reflectVec * ( mirrorHeight / max( mirrorDown, 0.002 ) );
        reflectVec = normalize( mix( reflectVec, normalize( landed - uMirrorCentre ), smoothstep( 0.0, 0.05, mirrorDown ) ) );
      }
    }`,
};
// Plating that knows the road from the sky. Chromium gives back some two thirds of the light: the materials'
// gain makes up for a sky that is darker in the car's picture of its surroundings than in the camera's, and
// must not lift the road with it, or the lower face of a bumper comes out as pale as the asphalt before it
// and the plating reads as grey paint. And the sky keeps more of its blue than the land keeps of its colour.
const silverGrounded = (knee, top) => ({
  ...GROUNDED,
  fragmentPars: silver(knee, top).fragmentPars + GROUNDED.fragmentPars,
  fragmentLight: `
    {
      float toRoad = smoothstep( 0.0, 0.22, mirrorLean );
      float toSky = smoothstep( 0.0, 0.22, - mirrorLean );
      reflectedLight.indirectSpecular = mix( vec3( dot( reflectedLight.indirectSpecular, ${GREY} ) ), reflectedLight.indirectSpecular, mix( 0.5, 0.82, toSky ) );
      reflectedLight.indirectSpecular *= mix( 1.0, 0.66, toRoad ) * mix( 1.0, 1.15, toSky );
      reflectedLight.indirectSpecular = silverCap( reflectedLight.indirectSpecular, ${knee.toFixed(2)}, ${top.toFixed(2)} );
    }`,
});
const SILVER_GROUNDED = silverGrounded(1.6, 3.4);

// The mast of the antenna comes as a ribbon without width along its axis ('normal' is the rod's
// direction, uv.x the side, uv.y the way up). Here it is turned to the eye and given the rod's
// width, but never less than a good pixel: finer than that it broke into dashes wherever the
// picture is not multisampled. Its light is a round rod's. (In the shadow pass it stays without
// width: a rod this fine throws no shadow worth drawing, and the shadow map made a row of dots
// of it.)
const ANTENNA_SIZE = new THREE.Vector2();
const ANTENNA = {
  uniforms: { uAntennaHeight: { value: 1080 } },
  vertexPars: `varying vec2 vAntenna;
    uniform float uAntennaHeight;`,
  vertexMain: `
    {
      vec3 antAt = ( modelMatrix * vec4( position, 1.0 ) ).xyz;
      vec3 antAxis = normalize( mat3( modelMatrix ) * normal );
      vec3 antSide = normalize( cross( antAxis, cameraPosition - antAt ) );
      float antPixel = 2.0 * abs( ( modelViewMatrix * vec4( position, 1.0 ) ).z ) / ( projectionMatrix[ 1 ][ 1 ] * uAntennaHeight );
      float antReach = max( mix( 0.0028, 0.0016, uv.y ), 0.62 * antPixel );
      transformed += ( antSide * mat3( modelMatrix ) ) * ( uv.x * antReach );
      // (the side, and how wide the rod is in the picture: 1 from four pixels up)
      vAntenna = vec2( uv.x, clamp( 0.5 * antReach / antPixel, 0.0, 1.0 ) );
    }`,
  fragmentPars: `varying vec2 vAntenna;`,
  // A rod only a pixel or two wide shows each pixel one thread of its round mirror image, sky in
  // one and wood in the next, and so breaks into light and dark dashes along its length. The
  // thinner it is in the picture, the flatter and duller it is taken: one even tone.
  fragmentSurface: `
    roughnessFactor = mix( 0.55, roughnessFactor, smoothstep( 0.35, 1.0, vAntenna.y ) );`,
  fragmentNormal: `
    {
      vec3 antAxis = normalize( vNormal );
      vec3 antEye = normalize( vViewPosition );
      vec3 antSide = normalize( cross( antAxis, antEye ) );
      vec3 antFront = normalize( antEye - antAxis * dot( antEye, antAxis ) );
      float antAcross = clamp( vAntenna.x, -1.0, 1.0 ) * mix( 0.15, 1.0, smoothstep( 0.35, 1.0, vAntenna.y ) );
      normal = normalize( antSide * antAcross + antFront * sqrt( max( 1.0 - antAcross * antAcross, 0.0 ) ) );
    }`,
};

// Sealed-beam lens: the upright flutes pressed into the glass break up what it mirrors.
const LENS = {
  vertexPars: `varying vec2 vLensUv;
    ${NOSE.vertexPars}`,
  vertexMain: `vLensUv = uv;
    ${NOSE.vertexMain}`,
  // the glass mirrors the sky as a pale sheen rather than as a blue picture
  fragmentLight: `${NOSE.fragmentLight}
    reflectedLight.indirectSpecular = mix( vec3( dot( reflectedLight.indirectSpecular, ${GREY} ) ), reflectedLight.indirectSpecular, 0.35 );${NOSE_PLAIN}`,
  fragmentPars: `varying vec2 vLensUv;
    ${NOSE.fragmentPars}${BUMP_GLSL}
    const float LENS_FLUTES = 126.0;
    float lensKeep = 1.0;`,
  // flutes too fine to draw scatter what the lens mirrors instead
  fragmentSurface: `
    lensKeep = 1.0 - smoothstep( 0.7, 1.9, fwidth( vLensUv.x ) * LENS_FLUTES );
    roughnessFactor = mix( 0.22, roughnessFactor, lensKeep );`,
  // (the flutes themselves are drawn on the bowl behind the glass: bending the sheen of the glass
  // with them as well only breaks it into a comb where sky and ground meet in it)
};

// The silvered bowl behind such a lens, as it looks through the glass. Hollow as it is, it shows
// the eye the ground in its upper half and the sky in its lower one, and the ground it shows dark
// (a real bowl is deep, and what it mirrors from below is mostly the lamp's own inside). The flutes
// of the lens draw upright bands over all of it, in three tiers as the glass is pressed.
// (Positions are the car's own: x runs across it. The small lamps in the bumper share the material.)
const BOWL = {
  vertexPars: `varying vec3 vBowlPos;
    varying vec3 vBowlSide;
    varying vec3 vBowlUp;
    ${NOSE.vertexPars}`,
  vertexMain: `vBowlPos = position;
    vBowlSide = normalize( normalMatrix * vec3( 1.0, 0.0, 0.0 ) );
    vBowlUp = normalize( normalMatrix * vec3( 0.0, 1.0, 0.0 ) );
    ${NOSE.vertexMain}`,
  // the fluted glass lets no clear picture through: what the bowl mirrors comes out silver-grey
  // And the flutes scatter the light of the sky all over the bowl: it is never as dark as the road
  // that its upper half mirrors.
  fragmentLight: `${NOSE.fragmentLight}
    reflectedLight.indirectSpecular = mix( vec3( dot( reflectedLight.indirectSpecular, ${GREY} ) ), reflectedLight.indirectSpecular, 0.4 );
    #ifdef USE_ENVMAP
    {
      // (as with the grille: the bowl's tone hangs on the light of the sky, and only a share of it
      // on the picture of the surroundings, which is a different one at low quality)
      float skyLight = dot( getIBLIrradiance( normalize( normalize( vBowlUp ) * 0.6 + normalize( vNoseAhead ) * 0.8 ) ), ${GREY} ) * RECIPROCAL_PI / max( envMapIntensity, 1e-3 );
      // (what it shows of the sky keeps a breath of its blue)
      vec3 own = material.specularColor * skyLight * BOWL_OWN * mix( vec3( 1.0 ), vec3( 0.9, 0.97, 1.1 ), bowlSky );
      reflectedLight.indirectSpecular = mix( own, reflectedLight.indirectSpecular, mix( 1.0, BOWL_MIRRORED, bowlHead ) );
      reflectedLight.indirectSpecular += vec3( 0.96, 0.98, 1.0 ) * skyLight * BOWL_SCATTER * bowlHead;
      float glint = pow( max( dot( normalize( bowlMirrored ), normalize( normalize( vBowlUp ) * 0.6 + normalize( vNoseAhead ) * 0.8 ) ), 0.0 ), 500.0 );
      reflectedLight.indirectSpecular += vec3( 1.0, 0.98, 0.94 ) * glint * BOWL_GLINT * bowlHead * skyLight;
    }
    #endif
    {
      // (and the sun, when it stands before the car, as with the grille)
      vec3 sunOn = reflectedLight.directDiffuse / max( material.diffuseColor, vec3( 1e-4 ) );
      reflectedLight.directSpecular += material.specularColor * sunOn * BOWL_SUN * bowlHead;
    }${NOSE_PLAIN}`,
  fragmentPars: `varying vec3 vBowlPos;
    varying vec3 vBowlSide;
    varying vec3 vBowlUp;
    ${NOSE.fragmentPars}
    const float BOWL_Y = 0.728;    // height of the headlamps' centres
    const float BOWL_R = 0.07;     // their radius
    const float BOWL_SCATTER = 0.074;
    const float BOWL_OWN = 1.12;      // what the bowl gives back of the sky's light
    const float BOWL_MIRRORED = 0.12; // share of its tone that is a true mirror image // share of the sky's light that the flutes spread over the bowl
    const float BOWL_GLINT = 2.6;    // the brilliant points where the bowl finds the brightest of the sky
    const float BOWL_SUN = 0.45;     // what the bowl gives back of the sun, when it stands before the car
    vec3 bowlMirrored = vec3( 0.0, 0.0, 1.0 );
    float bowlHead = 0.0;
    float bowlSky = 0.0;`,
  fragmentNormal: `
    {
      float head = step( 0.6, vBowlPos.y );
      float v = ( vBowlPos.y - BOWL_Y ) / BOWL_R;
      // the middle tier is pressed finer than the ones above and below it
      float tier = step( abs( v + 0.04 ), 0.34 ) * head;
      float k = mix( 630.0, 900.0, tier );
      float w = fwidth( vBowlPos.x ) * k;
      float keep = 1.0 - smoothstep( 1.2, 2.6, w );
      float flute = sin( vBowlPos.x * k );
      // the flutes smear what the bowl mirrors sideways (the small lamps' prisms throw it upwards too)
      normal = normalize( normal + normalize( vBowlSide ) * flute * 0.05 * keep + normalize( vBowlUp ) * 0.12 * ( 1.0 - head ) );
      vec3 mirrored = inverseTransformDirection( reflect( - normalize( vViewPosition ), normal ), viewMatrix );
      // (the flutes of the glass smear the line where ground and sky meet in the bowl)
      float sky = smoothstep( -0.02, 0.36, mirrored.y );
      bowlMirrored = reflect( - normalize( vViewPosition ), normal );
      bowlHead = head;
      bowlSky = sky * head;
      // between ground and sky lies the horizon, the dark line of woods and hills, drawn out into a
      // band by the bowl; and the sky is brightest just over it
      float horizon = 1.0 - smoothstep( 0.0, 0.1, abs( mirrored.y - 0.02 ) );
      float tone = mix( 0.3, mix( 0.5, 2.8 * mix( 1.0, 0.72, smoothstep( 0.25, 0.85, mirrored.y ) ), sky ) * ( 1.0 - 0.3 * horizon ), head );
      // bands of the flutes, the fine steps between the tiers, the shade under the rim
      tone *= 1.0 + 0.28 * flute * keep;
      float step1 = 1.0 - smoothstep( 0.0, 0.03 + fwidth( v ), abs( abs( v + 0.04 ) - 0.34 ) );
      tone *= 1.0 - 0.15 * step1 * head;
      float r = length( vec2( ( abs( vBowlPos.x ) < 0.68 ? abs( vBowlPos.x ) - 0.588 : abs( vBowlPos.x ) - 0.772 ) / BOWL_R, v ) );
      tone *= mix( 1.0, 1.0 - 0.66 * smoothstep( 0.74, 1.0, r ) * ( 0.3 + 0.7 * smoothstep( -0.35, 0.45, v ) ), head );
      // the bowl is deep: what it shows of the ground is darkest towards its rim, and in its middle
      // sits the bright cap of the bulb
      tone *= mix( 1.0, mix( 0.74, 0.4, smoothstep( 0.2, 0.95, r ) ), ( 1.0 - sky ) * head );
      tone = mix( tone, 2.6, 0.8 * ( 1.0 - smoothstep( 0.075, 0.115, r ) ) * head );
      // the ground edge of the glass, a fine bright line all round
      float edge = smoothstep( 0.9, 0.94, r ) * ( 1.0 - smoothstep( 0.975, 1.0, r ) );
      tone = mix( tone, 1.5, 0.6 * edge * head );
      diffuseColor.rgb *= tone;
    }`,
};

// The grille of the R/T: a wall of fine upright blades of bright metal, as on the car in the
// photo. Drawn rather than modelled, so that they can melt into an even tone at a distance
// instead of shimmering. The blades are deep: looked at squarely there is dark between them,
// from the side their flanks close the gaps and the grille turns all metal.
const GRILLE = {
  vertexPars: `varying vec3 vGrillePos;
    varying vec3 vGrilleEye;
    varying vec3 vGrilleUp;
    varying vec3 vGrilleSide;
    ${NOSE.vertexPars}`,
  vertexMain: `${NOSE.vertexMain}
    vGrillePos = position;
    vGrilleEye = ( inverse( modelMatrix ) * vec4( cameraPosition, 1.0 ) ).xyz - position;
    vGrilleUp = normalize( normalMatrix * vec3( 0.0, 1.0, 0.0 ) );
    vGrilleSide = normalize( normalMatrix * vec3( 1.0, 0.0, 0.0 ) );`,
  fragmentPars: `varying vec3 vGrillePos;
    varying vec3 vGrilleEye;
    varying vec3 vGrilleUp;
    varying vec3 vGrilleSide;
    ${NOSE.fragmentPars}
    float grilleCover = 1.0;
    float grilleDetail = 1.0;
    float grilleU = 0.0;
    float grilleFace = 1.0;
    const float GRILLE_PITCH = 0.0108;      // from blade to blade, m
    const float GRILLE_BAR = 0.34;          // share of that which is the blade's front edge
    const float GRILLE_DEPTH = 0.9;         // depth of a blade, in pitches
    const float GRILLE_FLANK = 0.42;        // most of a pitch that a blade's flank can fill, seen from the side
    const float GRILLE_FLANK_LIGHT = 0.3;   // the flanks stand in each other's shade
    const float GRILLE_CREASE = 0.765;      // height of the fold that runs across the blades
    const float GRILLE_TOP = 0.855;
    const float GRILLE_SILL = 0.598;
    const float GRILLE_OWN_LOW = 0.87;      // what a blade gives back of the sky's light, under the fold
    const float GRILLE_OWN_HIGH = 1.075;     // and over it
    const float GRILLE_MIRRORED = 0.0;     // share of the blades' tone that is a true mirror image
    const float GRILLE_SUN = 0.6;          // what they give back of the sun, when it stands before the car`,
  fragmentColor: `
    {
      // the four lamps stand in round holes of this wall
      vec2 lampAt = vec2( abs( vGrillePos.x ), vGrillePos.y - 0.728 );
      if ( min( length( lampAt - vec2( 0.588, 0.0 ) ), length( lampAt - vec2( 0.772, 0.0 ) ) ) < 0.0715 ) discard;
    }
    {
      grilleU = vGrillePos.x / GRILLE_PITCH;
      float grilleW = fwidth( grilleU );
      // blades too fine to draw melt into their mean tone
      grilleDetail = 1.0 - smoothstep( 0.24, 0.5, grilleW );
      vec3 eye = normalize( vGrilleEye );
      float slant = abs( eye.x ) / max( abs( eye.z ), 0.08 );
      // within one pitch: front edge, then the flank that faces the eye, then the gap
      float flank = min( GRILLE_DEPTH * slant, GRILLE_FLANK );
      float h = fract( grilleU * ( eye.x > 0.0 ? 1.0 : -1.0 ) + 0.5 * GRILLE_BAR );
      float aa = max( grilleW, 1e-4 );
      float faceNow = clamp( ( GRILLE_BAR - h ) / aa + 0.5, 0.0, 1.0 ) + clamp( ( h - 1.0 ) / aa + 0.5, 0.0, 1.0 );
      float metalNow = clamp( ( GRILLE_BAR + flank - h ) / aa + 0.5, 0.0, 1.0 ) + clamp( ( h - 1.0 ) / aa + 0.5, 0.0, 1.0 );
      grilleFace = mix( GRILLE_BAR, faceNow, grilleDetail );
      grilleCover = clamp( mix( GRILLE_BAR + flank, metalNow, grilleDetail ), 0.0, 1.0 );
      float lit = ( grilleFace + GRILLE_FLANK_LIGHT * max( grilleCover - grilleFace, 0.0 ) ) / max( grilleCover, 1e-3 );
      diffuseColor.rgb = mix( vec3( 0.004 ), diffuseColor.rgb * lit, grilleCover );
    }`,
  fragmentSurface: `
    metalnessFactor *= grilleCover;
    roughnessFactor = mix( 0.9, roughnessFactor, grilleCover );`,
  // The blades are folded along a line above their middle: over it they lean back and show the
  // sky, under it they stand upright and show the road. Each blade's edge is rounded.
  fragmentNormal: `
    {
      float up = mix( -0.05, 0.4, smoothstep( GRILLE_CREASE - 0.007, GRILLE_CREASE + 0.007, vGrillePos.y ) );
      float across = fract( grilleU + 0.5 ) - 0.5;
      float swing = clamp( across / ( 0.5 * GRILLE_BAR ), -1.0, 1.0 ) * 0.45 * grilleDetail;
      normal = normalize( normal + normalize( vGrilleUp ) * up + normalize( vGrilleSide ) * swing );
    }`,
  // the blades stand back in the mouth of the nose: under the hood's lip and down at the sill
  // little light reaches them
  fragmentLight: `${NOSE.fragmentLight}
    {
      float open = smoothstep( 0.0, 0.034, GRILLE_TOP - vGrillePos.y ) * smoothstep( 0.0, 0.022, vGrillePos.y - GRILLE_SILL );
      float reach = mix( 0.22, 1.0, open );
      reflectedLight.indirectDiffuse *= reach;
      // (blade mirrors blade: what comes back out has lost most of its colour)
      // (under the fold the blades show the road, and light that has wandered about between them)
      float above = smoothstep( GRILLE_CREASE - 0.007, GRILLE_CREASE + 0.007, vGrillePos.y );
      vec3 shown = mix( vec3( dot( reflectedLight.indirectSpecular, vec3( 0.2126, 0.7152, 0.0722 ) ) ), reflectedLight.indirectSpecular, mix( 0.25, 0.18, above ) ) * mix( 2.4, 1.1, above );
      #ifdef USE_ENVMAP
      {
        // What the blades give back hangs on the light of the sky rather than on the picture of the
        // surroundings that they would mirror: the mouth is as dark with the coarse picture of a
        // plain land (low quality) as with the fine one that has the road and the car's shade in it.
        // (the light that falls into the mouth: from the sky and the land before the car)
        float skyLight = dot( getIBLIrradiance( normalize( normalize( vGrilleUp ) * 0.6 + normalize( vNoseAhead ) * 0.8 ) ), vec3( 0.2126, 0.7152, 0.0722 ) ) * RECIPROCAL_PI / max( envMapIntensity, 1e-3 );
        vec3 own = material.specularColor * vec3( 1.04, 1.0, 0.92 ) * skyLight * mix( GRILLE_OWN_LOW, GRILLE_OWN_HIGH, above );
        shown = mix( own, shown, GRILLE_MIRRORED );
      }
      #endif
      reflectedLight.indirectSpecular = shown * reach;
      // With the sun before the car its light falls into the mouth, and the blades give it back as a
      // field of bright metal. (What the lighting model has worked out for the little matt colour
      // of the blades carries the sun's strength, its angle and the shadows.)
      vec3 sunOn = reflectedLight.directDiffuse / max( material.diffuseColor, vec3( 1e-4 ) );
      reflectedLight.directSpecular += material.specularColor * sunOn * GRILLE_SUN * reach;
    }${NOSE_PLAIN}`,
};

// Tyre: tread blocks and the fine rings of the side wall, as a bump on the plain rubber.
// (Wheel meshes are built around the axle: x runs along it.)
// The tyre draws on itself what the lathe did not turn: the blocks of the shoulder and the fine
// cuts of the tread, the red line and the moulded rings of the outer wall. It also knows that its
// top stands inside the wheel house, where little of the sky reaches it.
const TYRE = {
  vertexPars: 'varying vec3 vTyrePos;\nvarying float vTyreUp;',
  vertexMain: `
    vTyrePos = position;
    vTyreUp = ( ( modelMatrix * vec4( position, 1.0 ) ).y - modelMatrix[ 3 ].y ) / 0.335;`,
  fragmentPars: `varying vec3 vTyrePos;\nvarying float vTyreUp;${BUMP_GLSL}
    float tyreGroove = 0.0;
    float tyreTread = 0.0;
    float tyreRed = 0.0;`,
  fragmentColor: `
    {
      float r = length( vTyrePos.yz );
      float th = atan( vTyrePos.z, vTyrePos.y );
      float outer = step( 0.02, vTyrePos.x );
      tyreTread = smoothstep( 0.3285, 0.3315, r );
      float shoulder = smoothstep( 0.309, 0.316, r ) * ( 1.0 - tyreTread );
      // fine cuts across the ribs of the tread
      float keep = 1.0 - smoothstep( 0.2, 0.7, fwidth( th * 88.0 ) );
      float sipe = sin( th * 88.0 + sin( vTyrePos.x * 70.0 ) * 1.4 );
      tyreGroove = tyreTread * smoothstep( 0.72, 0.9, sipe ) * keep;
      // the shoulder is cut into blocks, staggered between the two sides
      float keepBlocks = 1.0 - smoothstep( 0.2, 0.7, fwidth( th * 52.0 ) );
      float notch = smoothstep( 0.62, 0.84, sin( th * 52.0 + outer * 1.6 ) ) * keepBlocks;
      tyreGroove = max( tyreGroove, shoulder * notch );
      diffuseColor.rgb *= 1.0 - 0.6 * tyreGroove;
      // road dust lightens the tread; the wall is darkest next to the rim
      diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.075, 0.071, 0.065 ), 0.6 * tyreTread * ( 1.0 - tyreGroove ) );
      diffuseColor.rgb *= 0.82 + 0.18 * smoothstep( 0.206, 0.23, r );
      // the red line of the outer wall
      float d = abs( r - 0.2525 );
      float aa = fwidth( r ) * 0.75;
      tyreRed = ( 1.0 - smoothstep( 0.0052 - aa, 0.0052 + aa, d ) ) * outer;
      diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.76, 0.055, 0.048 ), tyreRed );
    }`,
  fragmentSurface: `
    roughnessFactor = mix( roughnessFactor, 0.8, tyreTread );
    roughnessFactor = mix( roughnessFactor, 0.6, tyreRed );`,
  fragmentNormal: `
    {
      // Moulded into the wall: a band of fine rings below the shoulder, two raised hoops nearer the
      // rim. Their slopes are worked out from the radius itself (which changes smoothly from pixel
      // to pixel) and not from differences of the pattern, which would break up into blocks.
      float r = length( vTyrePos.yz );
      vec2 dr = vec2( dFdx( r ), dFdy( r ) );
      float px = length( dr );
      float band = smoothstep( 0.281, 0.284, r ) * ( 1.0 - smoothstep( 0.305, 0.308, r ) );
      float slope = 0.235 * cos( r * 1068.1 ) * band * ( 1.0 - smoothstep( 0.0012, 0.0026, px ) );
      vec2 hoop = ( r - vec2( 0.2255, 0.2672 ) ) / 0.0017;
      slope -= dot( hoop * exp( - hoop * hoop ), vec2( 0.52 ) ) * ( 1.0 - smoothstep( 0.0016, 0.004, px ) );
      vec2 dH = slope * dr - 0.0022 * vec2( dFdx( tyreGroove ), dFdy( tyreGroove ) );
      normal = bumpNormal( - vViewPosition, normal, dH );
    }`,
  fragmentLight: `
    {
      // under the arch
      float shade = mix( 1.0, 0.3, smoothstep( 0.3, 0.92, vTyreUp ) );
      // (rubber is dark grey, not black: even in the car's own shade the tread still shows)
      reflectedLight.indirectDiffuse *= shade * ( 1.5 + 1.1 * tyreTread );
      // (black rubber takes next to no colour from the paint and the verge beside it)
      reflectedLight.indirectDiffuse = mix( vec3( dot( reflectedLight.indirectDiffuse, vec3( 0.2126, 0.7152, 0.0722 ) ) ), reflectedLight.indirectDiffuse, mix( 0.3, 1.0, tyreRed ) );
      reflectedLight.indirectSpecular *= shade * ( 1.0 - 0.7 * tyreGroove );
    }`,
};

// Tail lamp lens: plastic pressed into fine level ribs over a silvered back. The ribs throw what
// the lens mirrors up and down, and melt away with distance.
const TAIL_LENS = {
  vertexPars: `varying vec3 vLampPos;
    varying vec3 vLampUp;
    varying vec2 vLampAt;`,
  vertexMain: `vLampPos = position;
    vLampUp = normalize( normalMatrix * vec3( 0.0, 1.0, 0.0 ) );
    vLampAt = uv;`,
  fragmentPars: `varying vec3 vLampPos;
    varying vec3 vLampUp;
    varying vec2 vLampAt;`,
  // a lit lamp is no even red field: the bulb glows hot behind the middle of each lens, and the
  // light thins out towards the edges
  fragmentLight: `
    {
      float hot = exp( - dot( vLampAt * vec2( 1.5, 1.2 ), vLampAt * vec2( 1.5, 1.2 ) ) );
      totalEmissiveRadiance *= mix( 0.3, 1.7, hot );
      totalEmissiveRadiance.g += totalEmissiveRadiance.r * 0.05 * hot * hot;
    }`,
  fragmentNormal: `
    {
      float k = 1250.0;
      float keep = 1.0 - smoothstep( 0.9, 2.4, fwidth( vLampPos.y ) * k );
      float rib = sin( vLampPos.y * k );
      normal = normalize( normal + normalize( vLampUp ) * rib * 0.3 * keep );
      diffuseColor.rgb *= 1.0 + 0.3 * rib * keep;
    }`,
};

const std = (o) => new THREE.MeshStandardMaterial(o);

/**
 * @param {{metric: boolean, plate: string}} options
 */
export function createCarMaterials({ metric = true, plate = 'R/T 440' } = {}) {
  const m = {};

  // Solid 1960s enamel: a diffuse yellow under a glossy top layer.
  m.paint = extendMaterial(
    new THREE.MeshPhysicalMaterial({ color: 0xf1e03a, roughness: 0.5, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06 }),
    PAINT,
    'paint',
  );
  m.lining = extendMaterial(std({ color: 0x1b1918, roughness: 0.85 }), LINING, 'lining');
  m.underbody = extendMaterial(std({ color: 0x24221f, roughness: 0.9 }), AO, 'underbody-ao');
  m.underbodyPlain = std({ color: 0x24221f, roughness: 0.9 });

  m.chrome = extendMaterial(std({ color: 0xe3e6e8, roughness: 0.08, metalness: 1, envMapIntensity: 1.25 }), SILVER_GROUNDED, 'silver-grounded');
  m.antenna = extendMaterial(std({ color: 0xe3e6e8, roughness: 0.14, metalness: 1, envMapIntensity: 1.25, side: THREE.DoubleSide }), { ...SILVER, ...ANTENNA, fragmentPars: SILVER.fragmentPars + ANTENNA.fragmentPars }, 'antenna');
  // (the height of the picture being drawn, for the width of a pixel: the game's own, or a mirror's)
  m.antenna.onBeforeRender = (renderer) => {
    const target = renderer.getRenderTarget();
    ANTENNA.uniforms.uAntennaHeight.value = target ? target.height : renderer.getDrawingBufferSize(ANTENNA_SIZE).y;
  };
  // (the plating of the grille's frame and the lamp bezels)
  m.chromeNose = extendMaterial(std({ color: 0xe3e6e8, roughness: 0.1, metalness: 1, envMapIntensity: 1.55 }), { ...NOSE, fragmentPars: NOSE.fragmentPars + SILVER_NOSE.fragmentPars, fragmentLight: NOSE.fragmentLight + NOSE_LIFT + SILVER_NOSE.fragmentLight + NOSE_PLAIN }, 'nose');
  m.stainless = extendMaterial(std({ color: 0xdfe2e5, roughness: 0.17, metalness: 1 }), SILVER_GROUNDED, 'silver-grounded');
  // (brushed and anodised: it scatters enough light of its own to stay bright over a dark road)
  m.aluminium = extendMaterial(std({ color: 0xd6d9dc, roughness: 0.36, metalness: 0.72 }), SILVER, 'silver');
  // the blades of the grille: bright metal, but standing in their own shade
  m.grilleBar = extendMaterial(std({ color: 0xd2d7dc, roughness: 0.27, metalness: 0.92, envMapIntensity: 1.01 }), GRILLE, 'grille');
  m.blackTrim = extendMaterial(std({ color: 0x0a0a0b, roughness: 0.55 }), {}, 'plain');
  m.garnish = std({ color: 0x0c0c0d, roughness: 0.6, side: THREE.DoubleSide });
  m.rubber = extendMaterial(std({ color: 0x2c2b2a, roughness: 0.55 }), TYRE, 'tyre');
  m.redline = std({ color: 0xb01a1a, roughness: 0.7 });
  m.wheelFace = extendMaterial(std({ color: 0xe6e9ec, roughness: 0.14, metalness: 1 }), WHEEL_FACE, 'wheelFace');

  m.glass = windowGlass();
  m.glassTint = windowGlass(true);
  // sealed beams: a clear, fluted lens before a silvered bowl. It is the bowl that gives the lamp its
  // look: hollow as it is, it mirrors the road in its upper half and the sky in its lower one.
  m.headlamp = glass(0x6e7478, 0.08, 'headlamp', LENS, { roughness: 0.04, envMapIntensity: 1.3, emissive: 0xfff1d2, emissiveIntensity: 0 });
  m.reflector = extendMaterial(std({ color: 0xf1f3f4, roughness: 0.2, metalness: 0.8, envMapIntensity: 1.01, emissive: 0xfff0cc, emissiveIntensity: 0 }), BOWL, 'bowl');
  m.lampGlow = extendMaterial(std({ color: 0xe6e8ea, roughness: 0.3, metalness: 0.9, emissive: 0xfff0cc, emissiveIntensity: 0 }), {}, 'plain');
  // a red lens over a bright reflector: what it mirrors comes back red
  m.lampRed = extendMaterial(new THREE.MeshPhysicalMaterial({ color: 0x640707, roughness: 0.3, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.05, emissive: 0xd80c03, emissiveIntensity: 0.0 }), TAIL_LENS, 'tailLens');
  m.lampWhite = extendMaterial(new THREE.MeshPhysicalMaterial({ color: 0xb4b8bb, roughness: 0.22, metalness: 0.6, clearcoat: 1, emissive: 0xffffff, emissiveIntensity: 0 }), TAIL_LENS, 'tailLens');
  m.lampAmber = extendMaterial(new THREE.MeshPhysicalMaterial({ color: 0x9c948a, roughness: 0.2, clearcoat: 1, emissive: 0xff9a2a, emissiveIntensity: 0 }), {}, 'plain');

  // The interior mirror: its glass shows the picture the game takes of the road behind (game/mirror.js).
  // Silvered glass gives back a little less than it is shown, and a touch cooler.
  // That picture is only taken while the view is the driver's own. Seen from outside, through the
  // backlight, the glass would go on showing whatever it last held: there it rests in a calm dark tone,
  // as a small mirror does that looks back into a dim cabin.
  m.mirrorGlass = extendMaterial(
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.84, 0.88, 0.9), fog: false }),
    {
      vertexPars: 'varying float vMirrorAwake;',
      vertexMain: /* glsl */ `
        vec3 mirrorEye = ( inverse( modelViewMatrix ) * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;
        vMirrorAwake = ( 1.0 - smoothstep( 0.62, 0.8, abs( mirrorEye.x ) ) ) * smoothstep( 0.6, 0.8, mirrorEye.y ) * ( 1.0 - smoothstep( 1.3, 1.42, mirrorEye.y ) )
          * smoothstep( - 1.3, - 1.1, mirrorEye.z ) * ( 1.0 - smoothstep( 0.6, 0.85, mirrorEye.z ) );`,
      fragmentPars: 'varying float vMirrorAwake;',
      fragmentColor: 'diffuseColor.rgb = mix( vec3( 0.02, 0.023, 0.026 ), diffuseColor.rgb, vMirrorAwake );',
    },
    'mirror',
  );

  m.plateFront = extendMaterial(std({ map: plateTexture(plate, 600, 160), roughness: 0.45 }), {}, 'plain');
  m.plateRear = extendMaterial(std({ map: plateTexture(plate.replace(' ', '\n'), 600, 320), roughness: 0.45 }), {}, 'plain');
  m.badgeRT = extendMaterial(std({ map: badgeTexture(), roughness: 0.25, metalness: 0.55, alphaTest: 0.5 }), {}, 'plain');

  // the driver
  m.skin = extendMaterial(std({ color: 0xc9a48d, roughness: 0.56 }), SKIN, 'driver-skin');
  m.hair = extendMaterial(std({ color: 0x1a130d, roughness: 0.62 }), SHADED, 'driver-shaded');
  m.shirt = extendMaterial(std({ color: 0x3c4654, roughness: 0.86 }), SHADED, 'driver-shaded');
  m.trousers = extendMaterial(std({ color: 0x2a2620, roughness: 0.9 }), SHADED, 'driver-shaded');

  // the cabin: black vinyl is not black but a few per cent grey; it is the roof that makes it dark
  const vinyl = cabinExt({ detail: VINYL_GRAIN });
  m.dash = extendMaterial(std({ color: 0x323233, roughness: 0.5 }), vinyl, 'cabin-vinyl');
  m.dashPad = extendMaterial(std({ color: 0x323233, roughness: 0.47 }), PAD, 'cabin-pad');
  m.seat = extendMaterial(std({ color: 0x2c2c2d, roughness: 0.46 }), vinyl, 'cabin-vinyl');
  // (the visors are of the headlining's stuff, and hang in more light than it: a shade darker, so that
  // from the driver's seat they do not stand out against it)
  m.visor = extendMaterial(std({ color: 0x4a473f, roughness: 0.6 }), vinyl, 'cabin-vinyl');
  m.cabinPale = extendMaterial(std({ color: 0xb4b1a5, roughness: 0.6 }), vinyl, 'cabin-vinyl');
  m.cabinTrim = extendMaterial(std({ color: 0x2f2f30, roughness: 0.5 }), TRIM, 'cabin-trim');
  m.cabinPaint = extendMaterial(std({ color: 0x272728, roughness: 0.34 }), cabinExt(), 'cabin-plain');
  m.cabinDark = extendMaterial(std({ color: 0x0c0c0d, roughness: 0.6 }), cabinExt(), 'cabin-plain');
  m.cabinChrome = extendMaterial(std({ color: 0xe3e6e8, roughness: 0.07, metalness: 1 }), cabinExt(), 'cabin-plain');
  m.cabinAlu = extendMaterial(std({ color: 0x8f9295, roughness: 0.46, metalness: 0.35 }), cabinExt({ detail: BRUSHED }), 'cabin-brushed');
  // the steering wheel turns in a frame of its own, up in the light of the windscreen
  // the steering wheel turns in a frame of its own: the car says where that stands (see CarVisual)
  const atWheel = { value: new THREE.Matrix4() };
  m.wood = extendMaterial(new THREE.MeshPhysicalMaterial({ color: 0x3d2110, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.1 }), cabinExt({ local: atWheel }), 'cabin-wood');
  m.wheelAlu = extendMaterial(std({ color: 0xb9bcbf, roughness: 0.42, metalness: 0.5 }), cabinExt({ detail: BRUSHED, local: atWheel }), 'cabin-brushed');
  m.wheelHub = extendMaterial(std({ color: 0x29292a, roughness: 0.5 }), cabinExt({ detail: VINYL_GRAIN, local: atWheel }), 'cabin-vinyl');
  m.wheelChrome = extendMaterial(std({ color: 0xe3e6e8, roughness: 0.07, metalness: 1 }), cabinExt({ local: atWheel }), 'cabin-plain');
  m.wood.userData.cabinLocal = atWheel;
  m.needle = std({ color: 0xff5a1e, emissive: 0xff4a12, emissiveIntensity: 0.6, roughness: 0.5 });
  const gauge = (map) => std({ map, roughness: 0.5, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.25 });
  m.gaugeSpeed = gauge(speedoTexture(metric));
  m.gaugeTach = gauge(tachTexture());
  m.gaugeSmall = gauge(smallGaugeTexture());

  // The wheel parts reuse the dark underbody colour but carry no baked occlusion.
  m.wheelBack = m.underbodyPlain;
  m.wheelTrim = std({ color: 0xdadde0, roughness: 0.29, metalness: 1 });
  m.mirrorBack = std({ color: 0x8d8b84, roughness: 0.5 });
  m.wheelIron = std({ color: 0x2f2b27, roughness: 0.82 });
  return m;
}
