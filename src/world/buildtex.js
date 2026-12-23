// What the farm is made of.
//
// Nearly everything is drawn by one material, "surface": scanned surfaces from
// polyhaven.com (CC0; see tools/farm/build-textures.py) lie in two texture arrays,
// colour and normal + roughness, and every vertex says which layer it shows, how
// rough and how metallic it is, what tint it has, how high above the ground it is
// and how sheltered. On top of the scans the shader lays what years in the weather
// do: patches, rain streaks, dirt and moss near the ground, lichen on the roofs.
// A small volume baked by tools/farm/bake-occlusion.mjs says how much of the sky
// each spot of the yard can see, which is what keeps the light out from under the
// eaves and the galleries.
//
// Window glass, water and leaves have materials of their own.
import { THREE } from '../three.js';
import { extendMaterial } from '../render/extend.js';
import { loadJson, loadTextureArray, loadPixels } from '../render/assets.js';
import { makeLeafAtlas } from './build-leaves.js';

const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
/** A colour given as sRGB 0..255 (as one reads it off a photograph), in linear light. */
export const rgb = (r, g, b) => [lin(r / 255), lin(g / 255), lin(b / 255)];

// Layers of the texture arrays, in the order of assets/farm/surfaces.json.
export const LAYERS = ['timber', 'darkboards', 'boards', 'plank', 'tiles', 'plaster', 'stone', 'rubble', 'cobble', 'concrete', 'eternit', 'straw', 'bark', 'mud'];

/**
 * The finishes parts can be given. `layers` is the list of layer names actually
 * loaded (defaults to LAYERS); a finish whose surface is missing falls back to plain.
 */
export function makeFinishes(layers = LAYERS) {
  const L = (name) => layers.indexOf(name);
  const scan = (name, tile, o = {}) => ({ mesh: 'surface', layer: L(name), tile, rough: 1, metal: 0, tint: [1, 1, 1], ...o });
  const plain = (tint, rough, o = {}) => ({ mesh: 'surface', layer: -1, tile: 1, rough, metal: 0, tint, ...o });
  return {
    // --- scanned ---
    timber: scan('timber', 2.1, { tint: [1.42, 1.3, 1.2] }), // sun-burnt planks and squared logs of the old walls
    beam: scan('timber', 1.57, { tint: [1.12, 1.04, 0.98] }),
    darkboards: scan('darkboards', 2.0, { grainV: true, tint: [1.22, 1.16, 1.1] }), // upright boards, dark
    boards: scan('boards', 1.45, { grainV: true }), // upright boards, silvered
    greywood: scan('boards', 1.2, { tint: [1.05, 1.02, 0.98], grainV: true }), // fences, gates, ladders left outside
    plank: scan('plank', 1.0), // pale sawn wood
    oldplank: scan('plank', 1.0, { tint: [0.62, 0.55, 0.47] }),
    tiles: scan('tiles', 2.15, { tint: [0.8, 0.74, 0.72] }),
    plaster: scan('plaster', 2.0),
    stone: scan('stone', 2.0),
    rubble: scan('rubble', 1.52),
    cobble: scan('cobble', 2.0),
    concrete: scan('concrete', 2.0),
    eternit: scan('eternit', 1.8, { grainV: true }),
    straw: scan('straw', 2.5, { grainV: true }),
    hay: scan('straw', 2.5, { tint: [0.78, 0.86, 0.6], grainV: true }),
    bark: scan('bark', 1.0, { grainV: true }),
    mud: scan('mud', 1.3),
    soil: scan('mud', 1.3, { tint: [0.55, 0.47, 0.4] }),
    dung: scan('straw', 1.6, { tint: [0.3, 0.24, 0.17] }),
    // --- plain ---
    paint: plain(rgb(226, 222, 208), 0.62), // window frames, white woodwork
    matte: plain([1, 1, 1], 0.9), // tint it at the call
    gloss: plain([1, 1, 1], 0.32),
    enamel: plain([1, 1, 1], 0.18),
    shutter: plain(rgb(52, 92, 62), 0.58),
    iron: plain(rgb(34, 33, 34), 0.55),
    steel: plain(rgb(150, 150, 152), 0.42, { metal: 1 }),
    zinc: plain(rgb(150, 156, 160), 0.5, { metal: 1 }),
    alu: plain(rgb(205, 207, 210), 0.3, { metal: 1 }),
    rust: plain(rgb(96, 58, 38), 0.85),
    rubber: plain(rgb(26, 26, 27), 0.8),
    dark: plain([0.004, 0.004, 0.004], 1),
    // --- meshes of their own ---
    glass: { mesh: 'glass', layer: -1, tile: 1, rough: 0, metal: 0, tint: [1, 1, 1] },
    water: { mesh: 'water', layer: -1, tile: 1, rough: 0, metal: 0, tint: [1, 1, 1] },
    leaf: { mesh: 'leaf', layer: -1, tile: 1, rough: 1, metal: 0, tint: [1, 1, 1] },
  };
}

// Uniforms shared by the farm's materials.
export const FARM_UNIFORMS = {
  uSurfColour: { value: null },
  uSurfDetail: { value: null },
  uFarmOcc: { value: null },
  uFarmOccMin: { value: new THREE.Vector3() },
  uFarmOccInv: { value: new THREE.Vector3(0, 0, 0) },
  uFarmTime: { value: 0 },
};

const VERTEX_PARS = `
  attribute vec4 aTint;
  attribute vec4 aSurf;
  varying vec4 vTint;
  varying vec4 vSurf;
  varying vec2 vSurfUv;
  varying vec3 vSurfWorld;
  varying vec3 vSurfNormal;`;

const VERTEX_MAIN = `
  vTint = aTint;
  vSurf = aSurf;
  vSurfUv = uv;
  #ifdef USE_INSTANCING
    vSurfWorld = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).xyz;
    vSurfNormal = normalize( mat3( modelMatrix ) * mat3( instanceMatrix ) * normal );
  #else
    vSurfWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
    vSurfNormal = normalize( mat3( modelMatrix ) * normal );
  #endif`;

const FRAGMENT_SHARED = `
  uniform sampler3D uFarmOcc;
  uniform vec3 uFarmOccMin;
  uniform vec3 uFarmOccInv;
  varying vec4 vTint;
  varying vec4 vSurf;
  varying vec2 vSurfUv;
  varying vec3 vSurfWorld;
  varying vec3 vSurfNormal;

  // How much of the sky a point sees (1 = all of it), from the baked volume.
  float farmSky( vec3 world, vec3 n ) {
    vec3 q = ( world + n * 0.3 - uFarmOccMin ) * uFarmOccInv;
    if ( any( lessThan( q, vec3( 0.0 ) ) ) || any( greaterThan( q, vec3( 1.0 ) ) ) || uFarmOccInv.x == 0.0 ) return 1.0;
    vec3 e = min( q, 1.0 - q ) / ( uFarmOccInv * 2.0 ); // fade out over the last two metres
    float fade = clamp( min( e.x, e.z ), 0.0, 1.0 );
    // the volume holds the share of the whole sky a point sees; a wall never sees more than half of it,
    // and the light of the sky already knows that, so count against what a face turned this way could see
    float seen = texture( uFarmOcc, q ).r / max( 0.5 + 0.5 * n.y, 0.3 );
    return mix( 1.0, min( seen, 1.0 ), fade );
  }`;

function surfaceExtension(layers) {
  const L = (name) => `${layers.indexOf(name)}.0`;
  return {
    uniforms: FARM_UNIFORMS,
    vertexPars: VERTEX_PARS,
    vertexMain: VERTEX_MAIN,
    fragmentPars: `
      uniform sampler2DArray uSurfColour;
      uniform sampler2DArray uSurfDetail;
      ${FRAGMENT_SHARED}
      vec4 surfDetail;
      float surfLayer;
      float surfSky;
      float surfWet;
      // how far the second stretch of a scan is shifted: along the grain or the courses only, where there are any
      vec2 surfShift( float layer ) {
        if ( layer == ${L('timber')} || layer == ${L('plank')} || layer == ${L('stone')} ) return vec2( 0.43, 0.0 );
        if ( layer == ${L('darkboards')} || layer == ${L('boards')} || layer == ${L('eternit')} || layer == ${L('straw')} || layer == ${L('bark')} ) return vec2( 0.0, 0.43 );
        if ( layer == ${L('tiles')} ) return vec2( 5.0 / 12.0, 3.0 / 8.0 );
        return vec2( 0.37, 0.61 );
      }`,
    fragmentColor: `
      {
        surfLayer = floor( vSurf.x + 0.5 ) - 1.0;
        float textured = step( 0.0, surfLayer );
        vec3 at = vec3( vSurfUv, max( surfLayer, 0.0 ) );
        vec3 scan = texture( uSurfColour, at ).rgb;
        surfDetail = texture( uSurfDetail, at );
        vec3 c;

        vec3 gn = normalize( vSurfNormal );
        surfSky = farmSky( vSurfWorld, gn );
        float open = min( surfSky, 1.0 - vSurf.w / 255.0 ); // how much weather reaches it
        float height = vSurf.z * 0.02;

        // coordinates on the face: across it and up it (so streaks can follow the fall of the water)
        vec3 across = normalize( cross( gn, vec3( 0.0, 1.0, 0.0 ) ) + vec3( 1e-4, 0.0, 0.0 ) );
        vec3 upward = cross( across, gn );
        vec2 face = vec2( dot( vSurfWorld, across ), dot( vSurfWorld, upward ) );
        float wallness = 1.0 - abs( gn.y );
        float topness = smoothstep( 0.35, 0.9, gn.y );

        vec4 big = texture( uCloudNoise, face * 0.043 + 0.31 );
        vec4 mid = texture( uCloudNoise, face * 0.21 );
        float fine = texture( uCloudNoise, face * 1.3 ).b;
        float streak = texture( uCloudNoise, vec2( face.x * 0.55, face.y * 0.028 ) ).b;
        float streak2 = texture( uCloudNoise, vec2( face.x * 1.9 + 0.5, face.y * 0.07 ) ).b;

        // the same square metres of scan would come round again and again: let a second
        // stretch of it show in patches (shifted so that courses and boards still meet)
        {
          vec2 shift = surfShift( surfLayer );
          vec3 at2 = vec3( vSurfUv + shift, at.z );
          float other = smoothstep( 0.44, 0.56, texture( uCloudNoise, face * 0.083 + 0.67 ).g ) * textured;
          scan = mix( scan, texture( uSurfColour, at2 ).rgb, other );
          surfDetail = mix( surfDetail, texture( uSurfDetail, at2 ), other );
          surfDetail = mix( vec4( 0.5, 0.5, 1.0, 1.0 ), surfDetail, textured );
          c = mix( vec3( 1.0 ), scan, textured ) * vTint.rgb * 2.0;
        }

        float isPlain = 1.0 - textured;
        float isRoof = float( surfLayer == ${L('tiles')} ) + float( surfLayer == ${L('eternit')} );
        float isWood = float( surfLayer <= ${L('plank')} ) * textured + float( surfLayer == ${L('bark')} );
        float isMasonry = float( surfLayer >= ${L('plaster')} && surfLayer <= ${L('concrete')} );

        // patches: no two stretches of an old wall have quite the same tone
        float patches = mix( 0.8, 1.16, big.r ) * mix( 0.93, 1.07, mid.r );
        c *= mix( patches, 1.0, isPlain * 0.6 );

        // wood left in the rain goes grey and dull, wood under the eaves stays brown
        float lum = dot( c, vec3( 0.3, 0.55, 0.15 ) );
        float greyed = isWood * open * smoothstep( 0.25, 0.8, big.g * 0.6 + streak * 0.6 );
        c = mix( c, vec3( lum ) * vec3( 1.12, 1.1, 1.06 ), greyed * 0.55 );

        // rain streaks down walls and roofs
        float streaks = smoothstep( 0.52, 0.8, streak ) * 0.6 + smoothstep( 0.55, 0.8, streak2 ) * 0.4;
        c *= 1.0 - streaks * open * ( 0.16 + 0.2 * isMasonry + 0.3 * isRoof ) * ( 1.0 - 0.7 * topness * ( 1.0 - isRoof ) );

        // roofs: every tile was fired a little differently, some were replaced last year and some
        // a century ago; soot and algae darken whole stretches, pale lichen grows in spots, moss where water stays
        if ( isRoof > 0.5 ) {
          vec2 tiles = vSurfUv * vec2( 12.0, 8.0 );
          vec2 even = vec2( tiles.x / 32.0, tiles.y * 0.137 );
          float one = textureGrad( uCloudNoise, vec2( even.x, ( floor( tiles.y ) + 0.5 ) * 0.137 ), dFdx( even ), dFdy( even ) ).b;
          c *= mix( 0.74, 1.2, one );
          float old = smoothstep( 0.25, 0.7, big.g * 0.7 + mid.g * 0.3 );
          c = mix( c, dot( c, vec3( 0.4, 0.4, 0.2 ) ) * vec3( 0.62, 0.56, 0.52 ), old * 0.62 );
          float fresh = smoothstep( 0.6, 0.75, texture( uCloudNoise, face * 0.06 + 0.2 ).r ) * ( 1.0 - old );
          c = mix( c, c * vec3( 1.2, 1.02, 0.9 ), fresh * 0.5 );
        }
        float sooty = smoothstep( 0.3, 0.75, big.g );
        float lichen = smoothstep( 0.62, 1.0, texture( uCloudNoise, face * 0.11 ).a ) * smoothstep( 0.4, 0.7, mid.g );
        c = mix( c, vec3( 0.42, 0.43, 0.34 ), isRoof * lichen * 0.55 * open );
        float roofMoss = smoothstep( 0.56, 0.72, big.r * 0.6 + mid.b * 0.5 ) * smoothstep( 0.45, 0.6, fine );
        c = mix( c, vec3( 0.1, 0.13, 0.035 ), isRoof * roofMoss * 0.6 * open );

        // near the ground: splashed dirt, damp, and moss on what faces the weather
        float low = 1.0 - smoothstep( 0.0, 0.35 + 0.5 * big.r, height );
        low *= 1.0 - 0.8 * topness;
        c = mix( c, c * vec3( 0.6, 0.6, 0.5 ), low * 0.75 * ( 1.0 - isPlain * 0.5 ) );
        float moss = low * open * smoothstep( 0.42, 0.62, mid.r * 0.55 + fine * 0.5 ) * ( isMasonry + 0.5 * isWood );
        c = mix( c, vec3( 0.09, 0.12, 0.035 ), moss * 0.7 );
        surfWet = low * 0.5;

        diffuseColor.rgb = c;
      }`,
    fragmentSurface: `
      roughnessFactor = clamp( ( vTint.a * surfDetail.b ) * ( 1.0 - 0.25 * surfWet ), 0.04, 1.0 );
      metalnessFactor = vSurf.y / 255.0;`,
    fragmentNormal: `
      {
        vec3 q0 = dFdx( - vViewPosition );
        vec3 q1 = dFdy( - vViewPosition );
        vec2 st0 = dFdx( vSurfUv );
        vec2 st1 = dFdy( vSurfUv );
        vec3 q1perp = cross( q1, normal );
        vec3 q0perp = cross( normal, q0 );
        vec3 T = q1perp * st0.x + q0perp * st1.x;
        vec3 B = q1perp * st0.y + q0perp * st1.y;
        float det = max( dot( T, T ), dot( B, B ) );
        float scale = det == 0.0 ? 0.0 : inversesqrt( det );
        vec2 nxy = surfDetail.xy * 2.0 - 1.0;
        float nz = sqrt( max( 1.0 - dot( nxy, nxy ), 0.04 ) );
        normal = normalize( T * ( scale * nxy.x ) + B * ( scale * nxy.y ) + normal * nz );
      }`,
    fragmentLight: `
      {
        // light from the sky only reaches what sees the sky; the rest lives on what the ground throws back
        float seen = min( surfSky, 1.0 - 0.6 * vSurf.w / 255.0 );
        reflectedLight.indirectDiffuse *= mix( 0.34, 1.0, seen );
        reflectedLight.indirectSpecular *= mix( 0.12, 1.0, seen * seen );
      }`,
  };
}

/** The glass of old windows: dark rooms and curtains behind panes that each mirror the sky a little differently. */
function glassExtension() {
  return {
    uniforms: FARM_UNIFORMS,
    vertexPars: VERTEX_PARS,
    vertexMain: VERTEX_MAIN,
    fragmentPars: `
      ${FRAGMENT_SHARED}
      float glassHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }`,
    fragmentColor: `
      {
        // uv counts panes; the window's size in panes rides in the tint's alpha and the metal byte
        vec2 panes = max( vec2( floor( vTint.a * 255.0 / 16.0 + 0.5 ), floor( vSurf.y / 16.0 + 0.5 ) ), vec2( 1.0 ) );
        vec2 w = vSurfUv / panes; // 0..1 across the whole window
        vec2 id = floor( vSurfUv );
        float room = glassHash( floor( vSurfWorld.xz * 0.37 ) + panes );
        // curtains: lace over the lower part or drawn to the sides, different in every window
        float kind = glassHash( vec2( room, 7.0 ) );
        float fold = 0.75 + 0.25 * sin( w.x * ( 50.0 + 30.0 * room ) + sin( w.y * 9.0 ) * 1.5 );
        float lace = kind < 0.45 ? smoothstep( 0.52, 0.5, w.y ) : kind < 0.8 ? smoothstep( 0.2, 0.17, min( w.x, 1.0 - w.x ) + 0.06 * w.y ) : 0.0;
        float holes = 0.8 + 0.2 * step( 0.5, fract( vSurfUv.x * 23.0 ) ) * step( 0.5, fract( vSurfUv.y * 23.0 ) );
        vec3 cloth = vec3( 0.62, 0.6, 0.53 ) * fold * holes;
        vec3 inside = vec3( 0.012, 0.011, 0.01 ) + 0.02 * vec3( glassHash( id + room ) );
        diffuseColor.rgb = mix( inside, cloth, lace * 0.85 ) * vTint.rgb * 2.0;
      }`,
    fragmentSurface: `
      roughnessFactor = 0.035;
      metalnessFactor = 0.0;`,
    fragmentNormal: `
      {
        // hand-made glass is never flat, and no two panes sit quite square in their bars
        vec2 id = floor( vSurfUv );
        vec2 f = fract( vSurfUv );
        vec2 tilt = ( vec2( glassHash( id + 3.1 ), glassHash( id + 9.7 ) ) - 0.5 ) * 0.05;
        vec2 wave = vec2( sin( f.y * 7.0 + id.x * 2.0 ), sin( f.x * 6.0 + id.y * 3.0 ) ) * 0.012;
        vec3 q0 = dFdx( - vViewPosition );
        vec3 q1 = dFdy( - vViewPosition );
        vec2 st0 = dFdx( vSurfUv );
        vec2 st1 = dFdy( vSurfUv );
        vec3 T = cross( q1, normal ) * st0.x + cross( normal, q0 ) * st1.x;
        vec3 B = cross( q1, normal ) * st0.y + cross( normal, q0 ) * st1.y;
        float det = max( dot( T, T ), dot( B, B ) );
        float scale = det == 0.0 ? 0.0 : inversesqrt( det );
        vec2 n2 = tilt + wave;
        normal = normalize( T * ( scale * n2.x ) + B * ( scale * n2.y ) + normal );
      }`,
    fragmentLight: `
      {
        float seen = farmSky( vSurfWorld, normalize( vSurfNormal ) );
        reflectedLight.indirectDiffuse *= mix( 0.3, 1.0, seen );
      }`,
  };
}

/** Water standing in a trough, and the jet that falls into it. */
function waterExtension() {
  return {
    uniforms: FARM_UNIFORMS,
    vertexPars: VERTEX_PARS,
    vertexMain: VERTEX_MAIN,
    fragmentPars: `
      uniform float uFarmTime;
      ${FRAGMENT_SHARED}`,
    fragmentColor: `
      {
        // tint: rgb as given; alpha 1 = the falling jet, 0 = the pool
        float jet = step( 0.5, vTint.a );
        float t = uFarmTime;
        float foam = texture( uCloudNoise, vec2( vSurfUv.x * 2.0, vSurfUv.y * 0.35 + t * 1.9 ) ).b;
        vec3 pool = vec3( 0.012, 0.02, 0.018 );
        diffuseColor.rgb = mix( pool, vec3( 0.55, 0.6, 0.62 ) * ( 0.6 + 0.8 * foam ), jet ) * vTint.rgb * 2.0;
      }`,
    fragmentSurface: `
      roughnessFactor = mix( 0.03, 0.25, step( 0.5, vTint.a ) );
      metalnessFactor = 0.0;`,
    fragmentNormal: `
      {
        // rings running out from where the jet falls in (uv = metres from that spot), and a light chop
        float t = uFarmTime;
        float d = length( vSurfUv );
        float ring = sin( d * 38.0 - t * 9.0 ) * exp( - d * 2.6 ) * 0.22;
        vec2 dir = vSurfUv / max( d, 1e-3 );
        vec2 chop = ( texture( uCloudNoise, vSurfUv * 0.35 + vec2( t * 0.013, t * 0.008 ) ).rg - 0.5 ) * 0.1;
        vec2 slope = ( dir * ring + chop ) * ( 1.0 - step( 0.5, vTint.a ) );
        vec3 wn = normalize( vec3( - slope.x, 1.0, - slope.y ) ); // world: the pool lies level
        normal = normalize( mix( normal, ( viewMatrix * vec4( wn, 0.0 ) ).xyz, 1.0 - step( 0.5, vTint.a ) ) );
      }`,
  };
}

/** Leaves and flowers: cut-out cards, lit from both sides. */
function leafExtension() {
  return {
    uniforms: FARM_UNIFORMS,
    vertexPars: VERTEX_PARS,
    vertexMain: VERTEX_MAIN,
    fragmentPars: FRAGMENT_SHARED,
    fragmentColor: `
      diffuseColor.rgb *= vTint.rgb * 2.0;
      #ifdef USE_MAP
      {
        // small leaves must not thin out to nothing in the distance
        vec2 dx = dFdx( vMapUv ) * 1024.0;
        vec2 dy = dFdy( vMapUv ) * 1024.0;
        float lod = max( 0.0, 0.5 * log2( max( dot( dx, dx ), dot( dy, dy ) ) ) );
        diffuseColor.a *= 1.0 + 0.6 * lod;
      }
      #endif`,
    fragmentLight: `
      {
        float seen = farmSky( vSurfWorld, vec3( 0.0, 1.0, 0.0 ) );
        reflectedLight.indirectDiffuse *= mix( 0.3, 1.0, seen );
      }`,
  };
}

/** A 1 x 1 x 1 volume that says "open sky everywhere", until the baked one is loaded. */
function openSky() {
  const t = new THREE.Data3DTexture(new Uint8Array([255]), 1, 1, 1);
  t.format = THREE.RedFormat;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

/**
 * The sky-visibility volume: a picture of its horizontal slices side by side
 * (see tools/farm/bake-occlusion.mjs) and a description of where it lies.
 * `shift` moves it (the viewer builds the farm somewhere else than the game).
 */
export async function loadOcclusion(shift = new THREE.Vector3()) {
  let meta;
  try {
    meta = await loadJson('farm/occlusion.json');
  } catch {
    return false; // not baked yet: everything sees the sky
  }
  const [nx, ny, nz] = meta.size;
  const img = await loadPixels('farm/occlusion.png');
  const data = new Uint8Array(nx * ny * nz);
  const cols = meta.columns;
  for (let y = 0; y < ny; y++) {
    const ox = (y % cols) * nx;
    const oz = Math.floor(y / cols) * nz;
    for (let z = 0; z < nz; z++) {
      for (let x = 0; x < nx; x++) data[x + nx * (y + ny * z)] = img.data[(ox + x + (oz + z) * img.width) * 4];
    }
  }
  const t = new THREE.Data3DTexture(data, nx, ny, nz);
  t.format = THREE.RedFormat;
  t.type = THREE.UnsignedByteType;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  if (FARM_UNIFORMS.uFarmOcc.value) FARM_UNIFORMS.uFarmOcc.value.dispose();
  FARM_UNIFORMS.uFarmOcc.value = t;
  FARM_UNIFORMS.uFarmOccMin.value.fromArray(meta.min).add(shift);
  FARM_UNIFORMS.uFarmOccInv.value.set(1 / (nx * meta.cell), 1 / (ny * meta.cell), 1 / (nz * meta.cell));
  return true;
}

/**
 * Load the scans and make the materials.
 * @param size  pixels of a layer of the texture arrays (1024, or 512 to save memory)
 * @returns { finishes, materials: { surface, glass, water, leaf }, layers }
 */
let loading = null;

/**
 * The farm's finishes and materials; loaded once, whoever asks first (the posts or the farm).
 * @returns { finishes, materials: { surface, glass, water, leaf }, layers }
 */
export function loadFarmMaterials(options = {}) {
  if (!loading) loading = loadMaterials(options);
  return loading;
}

async function loadMaterials({ size = 1024, leafMap = null } = {}) {
  const listing = await loadJson('farm/surfaces.json');
  const layers = listing.layers.map((l) => l.name);
  const [colour, detail] = await Promise.all([
    loadTextureArray(layers.map((n) => `farm/${n}_c.jpg`), { srgb: true, size, anisotropy: 8 }),
    loadTextureArray(layers.map((n) => `farm/${n}_n.jpg`), { srgb: false, size, anisotropy: 8 }),
  ]);
  FARM_UNIFORMS.uSurfColour.value = colour;
  FARM_UNIFORMS.uSurfDetail.value = detail;
  if (!FARM_UNIFORMS.uFarmOcc.value) FARM_UNIFORMS.uFarmOcc.value = openSky();

  const surface = extendMaterial(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), surfaceExtension(layers), 'farm-surface');
  const glass = extendMaterial(new THREE.MeshPhysicalMaterial({ roughness: 0.04, metalness: 0, ior: 1.75, envMapIntensity: 1.15 }), glassExtension(), 'farm-glass');
  glass.userData.castShadow = false;
  const water = extendMaterial(new THREE.MeshPhysicalMaterial({ roughness: 0.03, metalness: 0, ior: 1.5, envMapIntensity: 1.2 }), waterExtension(), 'farm-water');
  water.userData.castShadow = false;
  water.userData.animated = true;
  const leaf = extendMaterial(new THREE.MeshStandardMaterial({ map: leafMap || makeLeafAtlas(), roughness: 0.75, metalness: 0, side: THREE.DoubleSide, alphaTest: 0.42, alphaToCoverage: true }), leafExtension(), 'farm-leaf');
  return { finishes: makeFinishes(layers), materials: { surface, glass, water, leaf }, layers };
}
