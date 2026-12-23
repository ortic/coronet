// The sky: a photograph of a real one (see tools/build-sky.mjs), wrapped
// around the world. The same picture, prefiltered, is the light that the sky
// sheds on everything and what shows up in reflections; the sun's disc is
// drawn here, its light comes from the sun lamp.
import { THREE } from '../three.js';
import { ATMOSPHERE_GLSL, ATMOSPHERE_UNIFORMS, SUN, SUN_COLOUR, SUN_DIRECTION, setSunAndHaze } from '../render/atmosphere.js';
import { loadJson, loadTexture } from '../render/assets.js';

/**
 * The skies on offer, and where the sun stands in the world under each (degrees clockwise from north).
 * `warmth` tints the sun's own light (not the sky's): the gold of a sun that has passed its height.
 * `haze`: how much air there is between here and the hills (share of the view lost per metre, near the ground).
 * `gain`: how much brighter the sky is shown (and mirrored) than it was photographed, as a print would
 * hold it; the light it sheds on the land is left as measured.
 * `hazeTint`: colour cast of the haze near the ground (dust and pollen of a summer afternoon are warmer
 * than the sky they stand before).
 * `clouds`: tint of the clouds as shown and how strongly they are lifted out of the blue (0: as photographed).
 * `more`: a fuller sky: the clouds of one or two other quarters of the same picture are laid into the blue low
 * over the land ([how far round a quarter lies in turns, how strongly, and the same of a second one]).
 * `veil`: a thin veil of haze over the whole sky (0: none): the blue is lifted towards the white of the horizon,
 * as in the humid air of a summer day, where the picture was taken in dry, clear air. Shown, mirrored and shed
 * as light alike.
 * `fill`: the sky's light on the land against what the picture measured, per colour: sunlit clouds, haze and
 * the bright land itself throw more light into the shade, and a warmer one, than a blue sky cut off at
 * the horizon accounts for.
 *
 * Afternoon is a picture of very dry, clear air: its sun is four times as strong against its sky as the Fair
 * one's, its blue far deeper. Hence the low exposure and the large `gain` and `fill`, which bring sky and shade
 * back to what a summer afternoon here looks like, and the `veil`, without which the deep blue turns the
 * car's yellow green wherever it stands in the shade. Its sun stands 28 degrees high and lights the car's
 * flank in the opening picture, as in the photograph of the car that the model was built from.
 */
export const SKIES = {
  fair: { label: 'Fair', azimuth: 247, softness: 0.022, exposure: 0.78, warmth: [1.14, 1.0, 0.72], haze: 0.00018, gain: 1.05, hazeTint: [1.0, 0.925, 0.72], clouds: [1.0, 1.0, 0.98, 1], more: [0.25, 1, 0.39, 1], fill: [1.5, 1.38, 1.3] },
  afternoon: { label: 'Afternoon', azimuth: 97, softness: 0.02, exposure: 0.27, warmth: [1.14, 1.0, 0.70], haze: 0.00018, gain: 2.9, hazeTint: [1.0, 0.925, 0.72], clouds: [1.0, 1.0, 0.98, 1], veil: 0.4, fill: [7.5, 6.3, 5.0] },
  veiled: { label: 'Veiled', azimuth: 64, softness: 0.07, exposure: 0.88, haze: 0.0005, gain: 1.0 },
  clouded: { label: 'Clouded', azimuth: 60, softness: 0.1, exposure: 0.84, haze: 0.00036, gain: 1.0 },
  evening: { label: 'Evening', azimuth: 77, softness: 0.02, exposure: 0.98, haze: 0.00045, gain: 1.05, fill: [2.5, 2.4, 2.3] },
};

const VERTEX = `
  varying vec3 vDir;
  void main() {
    vDir = position;
    vec4 p = projectionMatrix * vec4( mat3( viewMatrix ) * position, 1.0 );
    gl_Position = p.xyww; // always at the far plane
  }`;

const FRAGMENT = `
  varying vec3 vDir;
  uniform sampler2D uSkyBase;
  uniform sampler2D uSkyExcess;
  uniform vec4 uSkyCode;   // brightness the main picture spans, the same of the second one, turn, 0
  uniform vec3 uSunDisc;   // brightness of the sun's disc as drawn
  uniform vec3 uGround;    // light thrown back up by the land
  uniform vec3 uFill;      // the sky's light on the land against what the picture measured
  uniform float uBake;
  uniform float uSkyGain;  // the sky as shown, against the sky as measured (uHaze already holds it)
  uniform vec4 uPeaks;     // how clearly the far mountains show, where the Alps stand (turns from north), 0, 0
  uniform vec3 uPeakLight; // light on a slope out there, sun and sky together
  uniform vec4 uClouds;    // how clouds are printed: their tint (rgb) and how strongly they are lifted (a)
  uniform vec4 uMore;      // clouds lent by other quarters of the picture: how far round one lies (turns), how strongly, the same of a second
  uniform vec4 uVeil;      // thin haze over the whole sky: its white as measured at the horizon (rgb), how dense it is (a)
  ${ATMOSPHERE_GLSL}

  // Clouds as a print holds them: where the picture is cloud rather than blue it is lifted towards a warm
  // white, the brighter the more, so that cumulus stands out of the blue instead of sinking into it.
  vec3 printClouds( vec3 c ) {
    float cloud = smoothstep( 0.47, 0.64, c.r / max( c.b, 1e-4 ) );
    float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
    float lift = 1.17 * clamp( pow( l / 0.8, 0.9 ), 1.0, 1.6 ) * ( 1.3 - 0.3 * smoothstep( 0.3, 0.9, l ) );
    c = mix( c, l * lift * uClouds.rgb, cloud * uClouds.a );
    // and the deepest blue, away from the sun, is held a little lighter than it measured
    return c * pow( clamp( l / 0.5, 0.05, 1.0 ), - 0.25 * uClouds.a );
  }

  // Height of a mountain skyline (0..1) along the horizon; u in turns, row picks the range.
  float skyline( float u, float row ) {
    vec4 a = texture2D( uCloudNoise, vec2( u * 3.0, row ) );
    float b = texture2D( uCloudNoise, vec2( u * 11.0, row + 0.37 ) ).r;
    float c = texture2D( uCloudNoise, vec2( u * 31.0, row + 0.61 ) ).r;
    float massif = a.g * 0.55 + a.r * 0.45;
    // ridged noise: summits come to a point
    float r1 = 1.0 - abs( b * 2.0 - 1.0 );
    float r2 = 1.0 - abs( c * 2.0 - 1.0 );
    return clamp( massif * 0.6 + r1 * r1 * 0.42 + r2 * r2 * 0.17 - 0.16, 0.0, 1.0 );
  }

  // One range seen through the haze: paints it over col where it stands.
  // h: its skyline here (as d.y), crest: how the skyline changes with the azimuth, snowY: where the snow begins (as d.y)
  vec3 range( vec3 col, vec3 haze, float y, float h, float crest, float side, vec3 rock, float snowY, float az, float clear ) {
    float w = fwidth( y ) * 1.2 + 1e-5;
    float cover = smoothstep( h + w, h - w, y );
    if ( cover <= 0.0 ) return col;
    // the faces: a crumpled sheet, lit from the side the sun is on
    vec2 q = vec2( az * 44.0, y * 7.0 );
    const vec2 e = vec2( 0.004, 0.0 );
    float n = texture2D( uCloudNoise, q ).r;
    float nx = texture2D( uCloudNoise, q + e ).r - texture2D( uCloudNoise, q - e ).r;
    float fine = texture2D( uCloudNoise, q * 3.1 ).g;
    float lit = clamp( 0.62 - ( nx * 9.0 + crest * 4.0 * smoothstep( h * 0.5, h, y ) ) * side + ( fine - 0.5 ) * 0.25, 0.25, 1.0 );
    float snow = smoothstep( snowY - 0.008, snowY + 0.012, y + ( n - 0.5 ) * 0.035 + ( fine - 0.5 ) * 0.02 );
    vec3 surface = mix( rock, vec3( 0.84, 0.86, 0.9 ), snow ) * uPeakLight * lit;
    // the foot of the range drowns in the haze of the plain
    float thin = clear * ( 0.4 + 0.6 * smoothstep( 0.0, 0.6 * h, y ) );
    return mix( col, mix( haze, surface, thin ), cover );
  }

  // Far mountains: the Alps in a long chain, the wooded ridge of the Jura opposite.
  vec3 mountains( vec3 col, vec3 haze, vec3 d ) {
    if ( d.y > 0.16 || d.y < - 0.012 || uPeaks.x <= 0.0 ) return col;
    float az = atan( d.x, - d.z ) / 6.2831853;
    float y = max( d.y, 0.0 );
    float side = sin( ( atan( uSunDir.x, - uSunDir.z ) / 6.2831853 - az ) * 6.2831853 );
    float dA = fract( az - uPeaks.y + 0.5 ) - 0.5;
    float e = 0.0012;
    // the high Alps, snow on their upper half
    float alps = exp( - dA * dA / 0.013 );
    float p = skyline( az, 0.13 );
    float h = ( 0.04 + 0.085 * p * sqrt( p ) ) * alps;
    float crest = skyline( az + e, 0.13 ) - skyline( az - e, 0.13 );
    col = range( col, haze, y, h, crest, side, vec3( 0.2, 0.21, 0.25 ), 0.064, az, 0.4 * uPeaks.x );
    // the ranges before them: rock above, forest and pasture below
    p = skyline( az + 0.21, 0.57 );
    h = ( 0.022 + 0.05 * p ) * exp( - dA * dA / 0.034 );
    crest = skyline( az + 0.21 + e, 0.57 ) - skyline( az + 0.21 - e, 0.57 );
    col = range( col, haze, y, h, crest, side, mix( vec3( 0.07, 0.1, 0.07 ), vec3( 0.19, 0.19, 0.2 ), smoothstep( 0.03, 0.06, y ) ), 0.082, az + 0.3, 0.5 * uPeaks.x );
    // the Jura
    float dJ = fract( az - uPeaks.y ) - 0.5;
    vec4 j = texture2D( uCloudNoise, vec2( az * 2.0, 0.81 ) );
    h = ( 0.02 + 0.03 * j.g + 0.004 * j.b ) * exp( - dJ * dJ / 0.022 );
    col = range( col, haze, y, h, 0.0, side, vec3( 0.07, 0.09, 0.075 ), 9.0, az + 0.6, 0.5 * uPeaks.x );
    return col;
  }

  vec3 skyPicture( vec3 d, float turn ) {
    float az = atan( d.x, - d.z ) / 6.2831853 + uSkyCode.z + turn;
    vec2 uv = vec2( az, asin( clamp( d.y, 0.0, 1.0 ) ) / 1.5707963 );
    // the picture wraps around: take the gradients from whichever numbering has no jump here
    vec2 uvB = vec2( fract( az + 0.5 ), uv.y );
    vec2 gx = dFdx( uv );
    vec2 gy = dFdy( uv );
    vec2 gxB = dFdx( uvB );
    vec2 gyB = dFdy( uvB );
    if ( abs( gxB.x ) + abs( gyB.x ) < abs( gx.x ) + abs( gy.x ) ) {
      gx = gxB;
      gy = gyB;
    }
    vec3 base = textureGrad( uSkyBase, uv, gx, gy ).rgb;
    vec3 excess = textureGrad( uSkyExcess, uv, gx, gy ).rgb;
    return pow( base, vec3( 2.2 ) ) * uSkyCode.x + pow( excess, vec3( 2.2 ) ) * uSkyCode.y;
  }

  // thin haze lifts the sky towards its white wherever the sky is darker than that; it never dims it
  vec3 veiled( vec3 c ) {
    return mix( c, max( c, uVeil.rgb ), uVeil.a );
  }

  vec3 lend( vec3 col, vec3 d, float turn, float strength ) {
    vec3 other = veiled( skyPicture( d, turn ) ) * uSkyGain;
    float here = dot( col, vec3( 0.2126, 0.7152, 0.0722 ) );
    float theirs = smoothstep( 0.0, 0.3 * here, dot( other, vec3( 0.2126, 0.7152, 0.0722 ) ) - here );
    float c = cos( turn * 6.2831853 ), s = sin( turn * 6.2831853 );
    vec3 there = vec3( c * d.x - s * d.z, d.y, s * d.x + c * d.z );
    float glare = smoothstep( 0.42, 0.64, dot( there, uSunDir ) );
    float low = 1.0 - smoothstep( 0.5, 0.75, d.y );
    return mix( col, other, theirs * ( 1.0 - glare ) * low * strength );
  }

  void main() {
    vec3 d = normalize( vDir );
    vec3 col = veiled( skyPicture( d, 0.0 ) ) * uSkyGain;
    // (the light the sky sheds on the land is left as measured)
    if ( uBake < 0.5 || uBake > 1.5 ) {
      // A fuller sky: the clouds of one or two other quarters of the same picture are laid into the blue low
      // over the land, each taken where it is the brighter of the two, as when two negatives are printed onto
      // one sheet: that has no outlines, clouds simply stand in front of the blue. Where a quarter looks towards
      // the sun nothing is taken from it: the glare is not doubled, and the clouds there, lit from behind, would
      // lend their bright rims only and leave their grey bodies as holes of blue.
      if ( uMore.y > 0.0 ) col = lend( col, d, uMore.x, uMore.y );
      if ( uMore.w > 0.0 ) col = lend( col, d, uMore.z, uMore.w );
      col = printClouds( col );
    }
    vec3 haze = hazeColor( d );
    // the last degrees above the horizon merge into the haze that the land fades into
    col = mix( col, haze, 1.0 - smoothstep( 0.0, 0.05, d.y ) );
    col = mountains( col, haze, d );

    if ( uBake > 1.5 ) {
      // captured for the car's reflections: the sun itself is left to the sun lamp
    } else if ( uBake > 0.5 ) {
      // the light of the sky as the scene receives it, at its measured strength:
      // below the horizon lies the land
      col *= uFill / uSkyGain;
      if ( d.y < 0.0 ) col = mix( haze * uFill / uSkyGain, uGround, smoothstep( 0.0, -0.1, d.y ) );
    } else {
      float mu = dot( d, uSunDir );
      float disc = smoothstep( 0.999985, 0.999992, mu );
      col += uSunDisc * disc * ( 0.55 + 0.45 * smoothstep( 0.999985, 0.999999, mu ) );
    }
    gl_FragColor = vec4( col, 1.0 );
  }`;

/** Fetch a sky: its description and its pictures. `big` asks for the large picture where the graphics card can hold it. */
export async function loadSky(name, { big = true, maxTextureSize = 4096 } = {}) {
  const meta = await loadJson(`sky/${name}.json`);
  const size = big && maxTextureSize >= 8192 && meta.sizes.includes('8k') ? '8k' : '4k';
  const options = { srgb: false, repeat: true, anisotropy: 4 };
  const [base, excess] = await Promise.all([loadTexture(`sky/${name}_${size}.jpg`, options), loadTexture(`sky/${name}_x.jpg`, options)]);
  for (const t of [base, excess]) t.wrapT = THREE.ClampToEdgeWrapping;
  return { name, meta, base, excess, ...SKIES[name] };
}

const _tint = new THREE.Vector3();

export class Sky {
  constructor() {
    this.uniforms = {
      ...ATMOSPHERE_UNIFORMS,
      uSkyBase: { value: null },
      uSkyExcess: { value: null },
      uSkyCode: { value: new THREE.Vector4(2, 14, 0, 0) },
      uSunDisc: { value: new THREE.Vector3(160, 160, 150) },
      uGround: { value: new THREE.Vector3(0.25, 0.28, 0.14) },
      uFill: { value: new THREE.Vector3(1, 1, 1) },
      uBake: { value: 0 },
      uSkyGain: { value: 1 },
      uPeaks: { value: new THREE.Vector4(1, 158 / 360, 0, 0) },
      uPeakLight: { value: new THREE.Vector3(1, 1, 1) },
      uClouds: { value: new THREE.Vector4(1, 1, 1, 0) },
      uMore: { value: new THREE.Vector4(0, 0, 0, 0) },
      uVeil: { value: new THREE.Vector4(0, 0, 0, 0) },
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 4), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 900; // after the opaque world, so only uncovered pixels are shaded
    this.mesh.name = 'sky';
    this.sky = null;
  }

  /** Put up a sky from loadSky(). Sets the sun and the haze to match. */
  set(sky) {
    if (this.sky && this.sky !== sky) {
      this.sky.base.dispose();
      this.sky.excess.dispose();
    }
    this.sky = sky;
    const { meta } = sky;
    const azimuth = (sky.azimuth * Math.PI) / 180;
    const warmth = sky.warmth || [1, 1, 1];
    setSunAndHaze({ ...meta, sunIrradiance: meta.sunIrradiance.map((v, i) => v * warmth[i]) }, azimuth);
    const u = this.uniforms;
    // the haze the land fades into is the sky at the horizon: it is shown as bright as the sky is
    const gain = sky.gain || 1;
    u.uSkyGain.value = gain;
    const tint = sky.hazeTint || [1, 1, 1];
    for (const h of u.uHaze.value) h.multiplyScalar(gain).multiply(_tint.fromArray(tint));
    const fill = sky.fill || [1, 1, 1];
    u.uFill.value.set(fill[0], fill[1], fill[2]);
    const more = sky.more || [0, 0, 0, 0];
    u.uMore.value.set(more[0], more[1], more[2] || 0, more[3] || 0);
    // the veil's white is the picture's own horizon, away from the sun's side, with half of its blue taken out
    const side = meta.haze.side;
    const pale = 0.2126 * side[0] + 0.7152 * side[1] + 0.0722 * side[2];
    u.uVeil.value.set((side[0] + pale) / 2, (side[1] + pale) / 2, (side[2] + pale) / 2, sky.veil || 0);
    const clouds = sky.clouds || [1, 1, 1, 0];
    u.uClouds.value.set(clouds[0], clouds[1], clouds[2], clouds[3]);
    u.uSkyBase.value = sky.base;
    u.uSkyExcess.value = sky.excess;
    // the sun's column of the picture goes where the sun stands in the world
    u.uSkyCode.value.set(meta.range, meta.excessRange, meta.sunU - azimuth / (2 * Math.PI), 0);
    u.uSunDisc.value.set(SUN_COLOUR.r, SUN_COLOUR.g, SUN_COLOUR.b).multiplyScalar(170);
    // far slopes face the sun at all angles: take a middling one
    u.uPeakLight.value
      .set(SUN_COLOUR.r * SUN.intensity * 0.6 + SUN.sky.r, SUN_COLOUR.g * SUN.intensity * 0.6 + SUN.sky.g, SUN_COLOUR.b * SUN.intensity * 0.6 + SUN.sky.b)
      .multiplyScalar(gain / Math.PI);
    // what the land throws back: a mix of meadow, stubble and road, lit by sun and sky
    const sunOnGround = SUN.intensity * Math.max(SUN_DIRECTION.y, 0);
    u.uGround.value
      .set(0.2, 0.19, 0.1)
      .multiply(new THREE.Vector3(SUN_COLOUR.r * sunOnGround + SUN.sky.r, SUN_COLOUR.g * sunOnGround + SUN.sky.g, SUN_COLOUR.b * sunOnGround + SUN.sky.b))
      .multiplyScalar(1 / Math.PI);
  }

  update() {}

  /** Render the sky into a prefiltered environment map. */
  bakeEnvironment(renderer, size = 512) {
    const target = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType });
    const camera = new THREE.CubeCamera(0.1, 10, target);
    const scene = new THREE.Scene();
    const mesh = new THREE.Mesh(this.mesh.geometry, this.material);
    mesh.frustumCulled = false;
    scene.add(mesh);
    this.uniforms.uBake.value = 1;
    camera.update(renderer, scene);
    this.uniforms.uBake.value = 0;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = pmrem.fromCubemap(target.texture).texture;
    pmrem.dispose();
    target.dispose();
    return env;
  }
}
