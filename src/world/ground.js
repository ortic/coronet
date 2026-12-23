// What the ground looks like, as GLSL shared by the terrain and the road's
// verges so the two blend into each other.
//
// The colour of every field comes from the maps the world bakes (so the land
// looks the same from a hill as from the ditch); close up it is carried by
// scanned ground materials (grass, stubble, forest floor, gravel, soil) that
// modulate that colour and supply the small-scale relief and roughness.
import { THREE } from '../three.js';
import { WORLD, NEAR_EXTENT, FARM } from './layout.js';
import { loadJson, loadTexture, loadTextureArray } from '../render/assets.js';

/** The scanned materials, in the order of the layers of the array textures. */
export const LAYERS = ['grass', 'stubble', 'forest', 'gravel', 'soil', 'oldroad', 'dirt'];
const L = Object.fromEntries(LAYERS.map((name, i) => [name.toUpperCase(), i]));

/** Uniform objects, filled in by the world once its textures exist. */
export const GROUND_UNIFORMS = {
  uMapNear: { value: null }, // colours around the road, a = grass
  uMapInfo: { value: null }, // field type, row angle, per-field random, distance to border
  uMapFar: { value: null }, // colours of the whole map, a = woodness
  uRoadDist: { value: null },
  uShadowReach: { value: 120 }, // beyond this the sun's shadow maps end
  uDetail: { value: null }, // tileable noise (the fragment shaders here read it through uCloudNoise: same picture)
  uLayerColour: { value: null }, // the scanned materials: colour
  uLayerSurface: { value: null }, // normal (x, y) and roughness
  uLayer: { value: LAYERS.map(() => new THREE.Vector4(1, 1, 1, 0.5)) }, // 1 / mean colour, tiles per metre
  uAsphaltColour: { value: null },
  uAsphaltSurface: { value: null },
  uAsphalt: { value: new THREE.Vector4(1, 1, 1, 0.25) },
};

/** Fetch the scanned materials. `size`: pixels per side of the layers held in memory. */
export async function loadGround({ size = 1024, anisotropy = 8 } = {}) {
  const meta = await loadJson('ground/layers.json');
  const [colour, surface, asphaltColour, asphaltSurface] = await Promise.all([
    loadTextureArray(LAYERS.map((n) => `ground/${n}_c.jpg`), { srgb: true, size, anisotropy }),
    loadTextureArray(LAYERS.map((n) => `ground/${n}_s.jpg`), { size, anisotropy }),
    loadTexture('ground/asphalt_c.jpg', { srgb: true, anisotropy: 16, maxSize: size * 2 }),
    loadTexture('ground/asphalt_s.jpg', { anisotropy: 16, maxSize: size * 2 }),
  ]);
  const set = (v, m) => v.set(1 / m.mean[0], 1 / m.mean[1], 1 / m.mean[2], 1 / m.metres);
  LAYERS.forEach((n, i) => set(GROUND_UNIFORMS.uLayer.value[i], meta[n]));
  set(GROUND_UNIFORMS.uAsphalt.value, meta.asphalt);
  GROUND_UNIFORMS.uLayerColour.value = colour;
  GROUND_UNIFORMS.uLayerSurface.value = surface;
  GROUND_UNIFORMS.uAsphaltColour.value = asphaltColour;
  GROUND_UNIFORMS.uAsphaltSurface.value = asphaltSurface;
  return meta;
}

const f = (v) => v.toFixed(4);

export const GROUND_GLSL = `
  uniform sampler2D uMapNear;
  uniform sampler2D uMapInfo;
  uniform sampler2D uMapFar;
  uniform sampler2D uRoadDist;
  uniform float uShadowReach;
  uniform mediump sampler2DArray uLayerColour;
  uniform mediump sampler2DArray uLayerSurface;
  uniform vec4 uLayer[ ${LAYERS.length} ];
  #define uDetail uCloudNoise

  struct Ground {
    vec3 albedo;
    vec2 tilt;       // slope of the small-scale surface along world x and z
    float rough;
    float grass;     // how much of the ground is covered by grass
  };

  // One scanned material at a point of the ground (p = world xz and its screen gradients).
  // colour: relative to the material's mean, so that it can modulate any base colour;
  // surface: tilt along x and z, roughness.
  void groundLayer( int i, vec2 p, vec2 px, vec2 py, out vec3 colour, out vec3 surface ) {
    vec4 info = uLayer[ i ];
    float layer = float( i );
    vec2 uv = p * info.a;
    // a second, larger and turned copy breaks up the repetition of the first
    const mat2 turned = mat2( 0.731, - 0.682, 0.682, 0.731 );
    float big = info.a * 0.217;
    vec3 a = textureGrad( uLayerColour, vec3( uv, layer ), px * info.a, py * info.a ).rgb;
    vec3 b = textureGrad( uLayerColour, vec3( turned * p * big, layer ), turned * px * big, turned * py * big ).rgb;
    colour = a * info.rgb * mix( vec3( 1.0 ), b * info.rgb, 0.7 );
    vec3 s = textureGrad( uLayerSurface, vec3( uv, layer ), px * info.a, py * info.a ).rgb;
    surface = vec3( s.xy * 2.0 - 1.0, s.z );
  }

  // distance to a stretch of a way, from a to b
  float waySeg( vec2 p, vec2 a, vec2 b ) {
    vec2 pa = p - a;
    vec2 ba = b - a;
    return length( pa - ba * clamp( dot( pa, ba ) / dot( ba, ba ), 0.0, 1.0 ) );
  }

  float rowPattern( float phase ) {
    float w = fwidth( phase );
    // gone well before the rows are as fine as the pixels, or they would shimmer
    return mix( 0.5, 0.5 + 0.5 * cos( phase * 6.28318 ), 1.0 - smoothstep( 0.1, 0.36, w ) );
  }

  Ground groundAt( vec3 wpos, float camDist ) {
    Ground g;
    vec2 uvN = wpos.xz / ${f(NEAR_EXTENT)} + 0.5;
    vec2 uvF = wpos.xz / ${f(WORLD.size)} + 0.5;
    vec2 e = abs( uvN - 0.5 );
    float nearMix = 1.0 - smoothstep( 0.455, 0.495, max( e.x, e.y ) );
    vec4 cNear = texture2D( uMapNear, uvN );
    vec4 cFar = texture2D( uMapFar, uvF );
    vec4 info = texture2D( uMapInfo, uvN );
    g.grass = cNear.a * nearMix;
    float type = floor( info.r * 255.0 / 32.0 + 0.5 );

    // The distance to the field's border, interpolated by hand: the map itself holds codes and
    // must not be filtered, but edges drawn from its raw texels would show as stair steps.
    ivec2 mapSize = textureSize( uMapInfo, 0 );
    vec2 st = uvN * vec2( mapSize ) - 0.5;
    ivec2 cell = ivec2( floor( st ) );
    vec2 fr = st - floor( st );
    ivec2 last = mapSize - 1;
    float e00 = texelFetch( uMapInfo, clamp( cell, ivec2( 0 ), last ), 0 ).a;
    float e10 = texelFetch( uMapInfo, clamp( cell + ivec2( 1, 0 ), ivec2( 0 ), last ), 0 ).a;
    float e01 = texelFetch( uMapInfo, clamp( cell + ivec2( 0, 1 ), ivec2( 0 ), last ), 0 ).a;
    float e11 = texelFetch( uMapInfo, clamp( cell + ivec2( 1, 1 ), ivec2( 0 ), last ), 0 ).a;
    float border = mix( mix( e00, e10, fr.x ), mix( e01, e11, fr.x ), fr.y ) * 25.0;
    // The baked colours carry the strip of rough grass along the borders, a metre to the texel: too
    // coarse to look at from close by. So the field's own colour is read further in, where the strip
    // has ended, and the strip is drawn here from the smooth distance.
    float bordered = ( type == 4.0 || type == 5.0 ) ? 0.0 : 1.0;
    vec2 inward = vec2( e10 + e11 - e00 - e01, e01 + e11 - e00 - e10 );
    inward /= max( length( inward ), 1e-4 );
    vec4 cIn = texture2D( uMapNear, uvN + inward * ( max( 0.0, 4.6 - border ) * bordered / ${f(NEAR_EXTENT)} ) );
    vec3 base = mix( cFar.rgb, cIn.rgb, nearMix );

    vec4 d1 = texture2D( uDetail, wpos.xz * 0.41 );
    vec4 d2 = texture2D( uDetail, wpos.xz * 0.047 );
    vec4 d3 = texture2D( uDetail, wpos.xz * 0.0057 );
    float close = 1.0 - smoothstep( 25.0, 70.0, camDist );
    float macro = d3.g * 0.55 + d2.r * 0.45;
    base *= 0.76 + 0.48 * macro;
    // yellowed, drier patches
    base = mix( base, base * vec3( 1.16, 1.06, 0.8 ), smoothstep( 0.52, 0.75, d3.r ) * 0.45 );

    // the strip of rough grass along the borders, its edge ragged
    // (late-summer green, a little olive: the colour the plants standing on it are given, too)
    vec3 marginBase = vec3( 0.091, 0.121, 0.044 ) * ( 0.76 + 0.48 * macro );
    float ragged = border + ( d1.r - 0.5 ) * 0.8 + ( d2.b - 0.5 ) * 0.7;
    float margin = ( 1.0 - smoothstep( 1.3, 3.3, ragged ) ) * bordered * nearMix;
    float inField = smoothstep( 1.5, 4.5, border ) * nearMix;
    // the same rough grass runs along the road, over its bank and ditch: no crop is sown up to the asphalt
    float roadD = texture2D( uRoadDist, uvN ).r * 24.0;
    float verge = ( 1.0 - smoothstep( 8.4, 10.4, roadD + ( d1.r - 0.5 ) * 0.9 + ( d2.b - 0.5 ) * 1.3 ) ) * nearMix * ( type == 5.0 ? 0.0 : 1.0 );
    margin = max( margin, verge );
    inField *= 1.0 - verge;
    float ang = info.g * 3.14159;
    vec2 across2 = vec2( - sin( ang ), cos( ang ) );
    float across = dot( wpos.xz, across2 );

    // which scanned material the field is made of, and what lies over or beside it
    int layer = ${L.GRASS};
    int other = ${L.GRASS};
    float otherMix = max( margin, 1.0 - nearMix ); // field margins are rough grass (far away, all is drawn with it)
    vec3 otherBase = mix( base, marginBase, nearMix );
    vec2 tilt = vec2( 0.0 );
    float relief = 1.0; // strength of the scanned relief
    vec3 tint = vec3( 1.0 );

    if ( type == 1.0 ) {
      // stubble: drill rows, the combine's swaths and the tramlines of the sprayer
      layer = ${L.STUBBLE};
      float rows = rowPattern( across / 0.19 );
      tint *= mix( 1.0, 0.8 + 0.4 * rows, inField );
      float swath = smoothstep( 1.3, 0.4, abs( mod( across, 6.4 ) - 3.2 ) + ( d2.g - 0.5 ) * 0.3 );
      tint *= 1.0 + 0.11 * swath * inField;
      // (far away a track is thinner than a pixel: it is drawn as wide as one, and as much fainter,
      // or it would break up into dashes)
      float tl = abs( abs( mod( across + 9.0, 18.0 ) - 9.0 ) - 0.9 );
      float tw = fwidth( across );
      float tram = clamp( ( 0.23 - tl - ( d1.r - 0.5 ) * 0.12 ) / max( tw, 0.11 ) + 0.5, 0.0, 1.0 ) * min( 1.0, 0.46 / max( tw, 1e-3 ) ) * inField;
      if ( tram > otherMix ) {
        other = ${L.SOIL};
        otherMix = tram * 0.85;
        base = mix( base, vec3( 0.2, 0.15, 0.1 ), tram * 0.8 );
        otherBase = base;
      }
      g.grass *= 1.0 - tram;
    } else if ( type == 2.0 ) {
      // ploughed: furrows of dark soil, their crests dried paler; clods break up the rows
      layer = ${L.SOIL};
      // (the fine noise repeats every 2.4 m: only next to the eye may it kink the furrows and break
      // them into clods, or all the rows show it at the same places)
      float nearK = 1.0 - smoothstep( 4.0, 12.0, camDist );
      float phase = across / 0.44 + ( d2.g - 0.5 ) * 1.1 + ( d1.r - 0.5 ) * 0.22 * nearK;
      // (furrows a few pixels apart that cross the picture at a slant step from one pixel row to
      // the next, and the whole field looks woven: they are gone well before that. What is left
      // further off are the lands the plough went up and down in, eight furrows wide.)
      float fw = fwidth( phase );
      float fade = 1.0 - smoothstep( 0.05, 0.14, fw );
      float rows = mix( 0.5, 0.5 + 0.5 * cos( phase * 6.28318 ), fade );
      float lands = cos( phase * 0.785398 ) * ( 1.0 - smoothstep( 0.05, 0.14, fw * 0.125 ) );
      float clods = mix( 1.0, 0.55 + 0.9 * d1.g, nearK );
      tint *= mix( 1.0, ( 0.74 + 0.5 * rows ) * ( 1.0 + 0.05 * lands ), inField ) * ( 0.84 + 0.32 * d1.r );
      // (the crests dry out in patches, paler and greyer: from the road that is all one sees of the furrows)
      tint = mix( tint, tint * vec3( 1.2, 1.2, 1.18 ), smoothstep( 0.4, 0.68, d2.b * 0.7 + d2.r * 0.4 ) * 0.85 );
      tilt += across2 * ( sin( phase * 6.28318 ) * 0.34 * clods * fade * inField );
      relief = 1.5;
    } else if ( type == 5.0 ) {
      // the farmyard: gravel, with darker, compacted wheel ways; grass creeps in from its edge
      layer = ${L.GRAVEL};
      tint *= 0.9 + 0.25 * d2.b;
      tint = mix( tint, tint * vec3( 0.8, 0.76, 0.7 ), smoothstep( 0.45, 0.7, d2.g ) );
      // (trodden earth shows where the gravel has been driven thin; the hollows stay damp and dark)
      float thin = smoothstep( 0.5, 0.72, d2.r * 0.55 + d1.g * 0.35 + d3.g * 0.3 );
      tint = mix( tint, tint * vec3( 0.86, 0.74, 0.6 ), thin * 0.6 );
      tint *= 1.0 - 0.16 * smoothstep( 0.6, 0.8, d2.a * 0.5 + d1.r * 0.6 );
      tint *= 0.93 + 0.14 * d1.b;
      // (two ways are driven every day, and the wheels have pressed the gravel into the earth there: from
      // the road past the fountain to the barn's ramp, and between house and barn round to the shed)
      // (nobody steers by the ruler: the ways wander a little)
      vec2 yp = wpos.xz - vec2( ${f(FARM.x)}, ${f(FARM.z)} ) + ( d2.rg - 0.5 ) * 1.8;
      float wd = min( min( waySeg( yp, vec2( 26.5, -15.8 ), vec2( 7.0, -14.4 ) ), waySeg( yp, vec2( 7.0, -14.4 ), vec2( -11.0, -14.8 ) ) ),
        min( min( waySeg( yp, vec2( -11.0, -14.8 ), vec2( -17.5, -9.0 ) ), waySeg( yp, vec2( -10.0, -14.8 ), vec2( -8.4, -6.0 ) ) ),
          min( waySeg( yp, vec2( -8.4, -6.0 ), vec2( -8.4, 20.0 ) ), waySeg( yp, vec2( -8.4, 20.0 ), vec2( -3.5, 24.5 ) ) ) ) );
      float driven = 1.0 - smoothstep( 1.1, 2.6, wd + ( d1.g - 0.5 ) * 0.9 );
      float rut = ( 1.0 - smoothstep( 0.14, 0.5, abs( wd - 0.8 ) + ( d1.r - 0.5 ) * 0.3 ) ) * ( 0.35 + 0.65 * smoothstep( 0.25, 0.6, d2.b + d1.g * 0.3 ) );
      tint *= 1.0 - 0.08 * driven;
      // (and weeds have taken the corners that nobody drives through, and a little of the strip between the wheels)
      float weeds = smoothstep( 0.58, 0.74, d2.b * 0.6 + d1.a * 0.3 + d3.r * 0.25 ) * 0.65 * ( 1.0 - driven );
      weeds = max( weeds, ( 1.0 - smoothstep( 0.1, 0.4, wd + ( d1.b - 0.5 ) * 0.3 ) ) * smoothstep( 0.4, 0.6, d1.g ) * 0.4 );
      otherMix = max( 1.0 - smoothstep( 0.9, 1.9, border + ( d1.r - 0.5 ) * 0.9 ), weeds ) * nearMix;
      otherBase = marginBase;
      if ( rut * nearMix > otherMix ) {
        other = ${L.DIRT};
        otherMix = rut * 0.66 * nearMix;
        otherBase = base * vec3( 0.66, 0.56, 0.45 );
      }
    } else if ( type == 4.0 ) {
      // forest floor: needles, leaves, moss
      layer = ${L.FOREST};
      float litter = d2.g * 0.5 + texture2D( uDetail, mat2( 0.8, -0.6, 0.6, 0.8 ) * wpos.xz * 0.0131 ).b * 0.5;
      base = mix( base, vec3( 0.16, 0.115, 0.07 ), smoothstep( 0.38, 0.6, litter ) * 0.7 * nearMix );
    } else {
      // meadow, clover, pasture: faint stripes left by the mower
      float stripe = smoothstep( -0.2, 0.2, sin( across * 1.05 ) );
      tint *= 1.0 + ( stripe - 0.5 ) * 0.09 * inField * step( 0.45, info.b ) * step( type, 3.5 );
      // the sward under the blades is duller than the map's green, as the blades themselves are drawn
      base = mix( vec3( dot( base, vec3( 0.3, 0.6, 0.1 ) ) ), base, 0.8 ) * vec3( 1.04, 0.96, 0.92 );
      base = mix( base, marginBase, margin );
      otherMix = 0.0;
    }
    if ( layer == other ) otherMix = 0.0;

    vec2 px = dFdx( wpos.xz );
    vec2 py = dFdy( wpos.xz );
    vec3 colour;
    vec3 surface;
    groundLayer( layer, wpos.xz, px, py, colour, surface );
    if ( otherMix > 0.004 ) {
      vec3 colour2;
      vec3 surface2;
      groundLayer( other, wpos.xz, px, py, colour2, surface2 );
      // the margin's grass does not carry the field's stripes
      colour = mix( base * colour * tint, otherBase * colour2, otherMix );
      surface = mix( surface, surface2, otherMix );
    } else {
      colour *= base * tint;
    }

    // Shade of the woods on land that the sun's shadow maps do not reach
    vec2 toSun = uSunDir.xz / max( uSunDir.y, 0.2 );
    float w0 = cFar.a;
    float w1 = texture2D( uMapFar, uvF + toSun * 9.0 / ${f(WORLD.size)} ).a;
    float w2 = texture2D( uMapFar, uvF + toSun * 20.0 / ${f(WORLD.size)} ).a;
    float shade = smoothstep( 0.47, 0.56, max( w0, max( w1, w2 * 0.98 ) ) );
    float beyond = smoothstep( uShadowReach * 0.72, uShadowReach, camDist );
    float shadeOfWoods = 1.0 - 0.62 * shade * beyond;
    // under the trees it is dim in any case
    shadeOfWoods *= 1.0 - 0.35 * smoothstep( 0.5, 0.6, w0 ) * ( 1.0 - beyond );

    g.albedo = colour * shadeOfWoods;
    g.tilt = tilt + surface.xy * relief * 1.3;
    g.rough = surface.z;
    return g;
  }
`;
