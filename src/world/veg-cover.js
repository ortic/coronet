// What grows on the ground near the camera: photographed tufts, grasses in seed, flowers, weeds,
// ferns and straw stubble, each a small upright card. The plants stand at fixed places in the
// world, in square tiles that travel with the camera (finer ones close by, coarser ones further
// out); what grows where is read from the same maps that colour the ground: the kind of field,
// its border, the road's verge and shoulder, the edge of a wood.
import { THREE } from '../three.js';
import { extendMaterial } from '../render/extend.js';
import { GROUND_UNIFORMS } from './ground.js';
import { Heightfield } from './heightfield.js';
import { WORLD, ROAD, NEAR_EXTENT } from './layout.js';
import { rng } from './noise.js';

const f = (v) => Number(v).toFixed(4);
// where the road's bank dives under the land (see Heightfield.bed / roadTop)
const BANK_SLOPE = ROAD.skirtDrop / (ROAD.skirt - ROAD.shoulder) - 0.075;

// --- what grows where ------------------------------------------------------------------------------

// Kinds of ground. The first seven are the fields' own (FIELD in fields.js); the others are found
// from the distance to the road, to the field's border and into a wood.
const KINDS = ['meadow', 'stubble', 'plowed', 'clover', 'wood', 'yard', 'pasture', 'verge', 'border', 'shoulder', 'woodedge'];
const SLOTS = 16;

// Per layer and kind of ground, sixteen plants: "tile:size". Which of them an instance becomes is
// its own random number shifted by a noise over the land, so that the later ones (weeds, flowers)
// come in patches. "-" is bare ground; short names stand for the grass tiles.
const NONE = '- - - - - - - - - - - - - - - -';
const PLANTS = [
  {
    // the sward itself, close by
    name: 'fine', tile: 14, perSquareMetre: 150, ahead: 0.3, face: 0.5, wide: 1, shadow: false,
    plants: {
      meadow: 'small_a:1.2 mid_a:1.2 small_b:1.2 mid_b:1.2 large_a:1.1 mid_c:1.2 small_a:1.3 large_c:1.1 mid_a:1.3 large_b:1.1 mid_b:1.3 small_b:1.3 clover_a:.9 clover_b:.9 mid_c:1.3 small_a:1.2',
      stubble: 'stubble_c stubble_a stubble_b stubble_c stubble_a stubble_b stubble_c stubble_a stubble_b stubble_c stubble_a stubble_b stubble_c stubble_a stubble_b small_a:.8',
      plowed: NONE,
      clover: 'clover_a clover_b mid_a clover_a clover_b small_a:1.2 clover_a clover_b mid_b clover_a clover_b large_a clover_a clover_b mid_c dandelion_e',
      wood: '- - - - - - - - - - small_a mid_b fern_d:.5 - small_b celandine_d',
      yard: NONE,
      pasture: 'small_a:.8 small_b:.8 mid_a:.7 small_a:.9 mid_c:.7 small_b:.9 mid_b:.7 large_a:.7 small_a:.8 large_c:.7 small_b:.8 clover_a:.8 dandelion_e dock_b:.9 clover_b:.8 dock_a',
      verge: 'large_a:1.6 mid_a:1.7 large_b:1.6 mid_b:1.8 large_c:1.6 mid_c:1.7 small_a:1.6 large_a:1.4 mid_a:1.6 large_b:1.7 small_b:1.6 mid_c:1.8 tall_b:1.3 clover_b:1.1 tall_c:1.4 tall_a:1.3',
      border: 'large_a:1.7 mid_a:1.8 large_b:1.7 mid_b:1.9 large_c:1.7 tall_c:1.1 mid_c:1.8 tall_a large_a:1.5 large_b:1.6 mid_a:1.7 dock_a:1.3 dock_b:1.3 clover_a mid_b:1.6 celandine_d',
      shoulder: '- - - - - - small_a:.9 mid_b:1.1 small_b:.9 mid_a:1.0 small_a:1.1 mid_a:1.2 mid_c:1.0 tall_c:1.0 mid_b:1.3 mid_a:1.4',
      woodedge: 'mid_a:1.3 large_a:1.3 - fern_d:.6 mid_b:1.3 - large_c:1.3 fern_a:.6 - mid_c:1.3 large_b:1.3 celandine_a fern_d:.7 dock_a:1.3 celandine_c -',
    },
  },
  {
    // tufts, flowers and the rows of stubble, out to the middle distance
    name: 'mid', tile: 46, perSquareMetre: 17, ahead: 0.34, face: 0.55, wide: 1, shadow: false,
    plants: {
      meadow: 'large_a:1.4 large_b:1.4 large_c:1.4 mid_a:1.5 large_a:1.3 large_b:1.5 mid_c:1.5 large_c:1.3 sward_c:.8 large_a:1.5 tall_c:.9 tall_b:.9 clover_a:1.2 tall_a:.8 clover_b:1.2 large_c:1.5',
      stubble: 'stubble_row:1.0 stubble_row:1.1 stubble_row:.95 stubble_row:1.15 stubble_row:1.0 stubble_row:1.1 stubble_row:.95 stubble_row:1.15 stubble_row:1.0 stubble_a:1.0 stubble_b:1.0 stubble_c:1.0 stubble_row:1.1 stubble_a:1.1 stubble_row stubble_row:1.05',
      plowed: NONE,
      clover: 'clover_a:1.3 clover_b:1.3 large_a:1.3 clover_a:1.2 clover_b:1.2 large_b:1.3 clover_a:1.3 clover_b:1.3 mid_a:1.4 clover_a:1.2 clover_b:1.3 large_c:1.3 tall_c:.8 clover_a:1.4 tall_b:.8 dandelion_a',
      wood: '- - - - - - - - - fern_a:.8 large_a fern_d:.8 mid_b:1.2 fern_a:.7 celandine_a herb_b:.8',
      yard: NONE,
      pasture: 'large_a:.8 large_b:.8 mid_a:.9 large_c:.8 mid_b:.9 large_a:.9 mid_c:.9 large_b:.9 mid_a:.8 large_c:.9 clover_a clover_b mid_b:.8 dock_a:1.4 dock_b:1.4 dandelion_b:.9',
      verge: 'large_a:1.9 fringe_b:.42 large_b:1.9 tall_a:1.5 sward_a:1.1 fringe_a:.45 large_c:1.9 sward_b:1.0 tall_c:1.6 fringe_b:.5 mid_a:2.0 sward_c:1.2 tall_b:1.6 fringe_a:.55 heliophila:.95 periwinkle_05:.9',
      border: 'large_a:2.1 large_b:2.1 tall_a:1.8 large_c:2.1 tall_b:1.9 sward_a:1.2 sward_b:1.1 tall_c:2.0 large_a:2.3 sward_c:1.3 tall_a:2.1 dock_a:1.6 herb_a:1.3 tall_b:2.2 nettle_tall_b:2.6 celandine_c:1.7',
      shoulder: '- - - - - - - - mid_b:1.1 large_a:.9 mid_a:1.2 mid_a:1.0 large_c:.9 tall_b:1.1 mid_b:1.4 tall_c:1.2',
      woodedge: 'fern_a:.8 large_a:1.5 fern_d:.9 tall_a:1.3 fern_a:.9 large_b:1.5 - fern_d:.8 large_c:1.5 fern_c:.6 tall_b:1.3 - celandine_a:1.2 fern_b:.6 dock_a:1.5 celandine_c:1.2',
    },
  },
  {
    // what stands up out of the rest: clumps in seed, weeds, flowers, ferns. These throw shadows.
    name: 'tall', tile: 46, perSquareMetre: 5.5, ahead: 0.34, face: 0.5, wide: 1, shadow: true,
    plants: {
      meadow: '- - - - - - - - - - - - tall_a:1.3 herb_a:1.1 tall_b:1.3 herb_b:1.0',
      stubble: NONE,
      plowed: NONE,
      clover: '- - - - - - - - - - - - - - tall_c:1.2 herb_a',
      wood: '- - - - - - - - - - fern_b:.9 fern_c:.9 fern_b:1.1 nettle_tall_a:3.4 fern_c herb_b:1.3',
      yard: NONE,
      pasture: '- - - - - - - - - - - - - nettle_tall_b:3.0 herb_a:1.4 nettle_tall_a:3.2',
      verge: 'sward_a:1.3 fringe_a:.6 sward_c:1.3 tall_a:1.7 fringe_b:.6 sward_b:1.2 tall_b:1.8 fringe_a:.7 tall_c:1.7 sward_c:1.5 tall_c:1.8 fringe_b:.7 herb_b:1.3 heliophila:1.0 fringe_a:.75 periwinkle_05:.85',
      border: 'fringe_a:.75 fringe_b:.7 tall_a:2.0 fringe_a:.9 tall_b:2.1 fringe_b:.85 tall_c:2.2 sward_b:1.3 herb_a:1.5 fringe_a:.7 herb_b:1.5 nettle_tall_a:3.2 nettle_tall_b:3.4 heliophila:1.05 nettle_tall_a:3.6 herb_a:1.3',
      shoulder: NONE,
      woodedge: 'fern_b fern_c fern_b:1.2 fringe_a:.6 fern_c:1.1 fern_a:1.2 - fern_b:.9 tall_a:1.5 fringe_b:.6 fern_c:1.2 nettle_tall_a:3.6 nettle_tall_b:3.6 herb_b:1.5 nettle_tall_a:3.0 -',
    },
  },
  {
    // the road's verge once more, and thicker: this layer grows along the road only (see uPull), which
    // is where the camera mostly is
    name: 'verge', tile: 60, perSquareMetre: 6, ahead: 0.36, face: 0.5, wide: 1, shadow: false, pull: [3.5, 6.5],
    plants: {
      meadow: NONE,
      stubble: NONE,
      plowed: NONE,
      clover: NONE,
      wood: NONE,
      yard: NONE,
      pasture: NONE,
      verge: 'fringe_b:.45 large_a:1.9 fringe_a:.5 tall_a:1.6 sward_b:1.0 fringe_b:.55 large_c:1.9 tall_b:1.7 sward_a:1.1 fringe_a:.6 sward_c:1.2 tall_c:1.7 fringe_b:.6 heliophila:.95 herb_b:1.2 periwinkle_05:.85',
      border: NONE,
      shoulder: '- - - - - - - - mid_c:.9 large_b:.8 mid_b:1.2 mid_a:1.1 small_a:1.1 tall_c:1.1 mid_a:1.4 tall_b:1.0',
      woodedge: NONE,
    },
  },
  {
    // strips of sward and of stubble, stretched wide: the roughness of the fields further out
    name: 'far', tile: 150, perSquareMetre: 1.3, ahead: 0.37, face: 0.6, wide: 2.2, shadow: false,
    plants: {
      meadow: 'sward_a:.9 sward_c sward_b:.7 sward_a sward_c:.9 sward_b:.6 sward_a:.8 sward_c sward_a sward_b:.7 sward_c:1.1 sward_a sward_c fringe_a:.35 sward_b:.8 fringe_b:.35',
      stubble: 'stubble_row:1.1 stubble_row:1.15 stubble_row:1.05 stubble_row:1.2 stubble_row:1.1 stubble_row:1.15 stubble_row:1.05 stubble_row:1.2 stubble_row:1.1 stubble_row:1.15 stubble_row:1.05 stubble_row:1.2 stubble_row:1.1 stubble_row:1.15 stubble_row:1.1 stubble_row:1.2',
      plowed: NONE,
      clover: 'sward_a:.7 sward_c:.8 clover_a:1.4 sward_a:.7 clover_b:1.4 sward_c:.8 clover_a:1.5 sward_b:.5 clover_b:1.5 sward_a:.7 clover_a:1.4 sward_c:.8 clover_b:1.4 sward_a:.8 sward_c:.7 clover_a:1.5',
      wood: '- - - - - - - - - - - fern_b fern_c:.9 - fern_b:.9 fern_c',
      yard: NONE,
      pasture: 'sward_c:.6 sward_a:.6 - sward_c:.5 sward_a:.5 sward_c:.6 - sward_a:.6 sward_c:.6 sward_a:.5 sward_b:.4 sward_c:.6 sward_a:.6 sward_c:.5 sward_b:.45 fringe_a:.3',
      verge: 'sward_b sward_a:1.2 fringe_a:.6 sward_b:.9 fringe_b:.75 sward_c:1.3 fringe_a:.85 sward_b:1.1 fringe_b:.6 sward_a:1.3 fringe_a:.7 sward_c:1.2 fringe_b:.9 sward_b fringe_a:.8 fringe_b:.7',
      border: 'sward_b sward_a:1.2 fringe_a:.55 sward_b:.9 sward_c:1.3 fringe_b:.55 sward_b:1.1 sward_a:1.3 fringe_a:.6 sward_c:1.2 sward_b fringe_b:.6 sward_a:1.2 fringe_a:.65 sward_b:1.1 fringe_b:.65',
      shoulder: NONE,
      woodedge: 'fern_b fern_c fringe_a:.55 fern_b:1.1 sward_b fern_c:1.1 fringe_b:.55 fern_b sward_b:1.1 fern_c fern_b:1.2 fringe_a:.6 fern_c:1.2 sward_b fern_b fringe_b:.6',
    },
  },
];

// how much of a plant's own colour its picture keeps where it is not green (petals, straw, seed);
// the green takes the colour of the ground it grows from
const OWN = [
  [/^(dandelion|celandine|periwinkle|heliophila|clover|herb)/, 1],
  [/^(grass|sward|fringe)/, 0.75],
  [/^stubble/, 0],
  [/./, 0.35],
];
// How the plants are toned. They get no occlusion from the picture's own pass (see renderOrder below), so
// the depth of a sward is made here: dark towards the foot, more so when one looks down into it.
// gain: the green as a whole; footSide, footAbove: the foot against the tip (1.1) seen from the side (a verge 10 m
// off shows its lit flank) and from above (at one's feet one looks down into the dark between the blades);
// sat: how much of the ground's colour the green keeps; hue: what it is multiplied by afterwards. These are for
// the verges and field borders; in a field the plants must stay the colour of the ground they stand on, which
// shows between them and carries on where they end (field: their green against that ground)
// footSparse: the foot where the cover stands thin (the lowest setting draws a fifth of the tufts): a lone tuft
// on open ground has no dark between the blades, and with a dark foot it lay there like a strewn card.
const COVER_TONE = { gain: 1.15, footSide: 0.5, footAbove: 0.15, footSparse: 0.72, sat: 0.5, hue: [1.0, 1.0, 0.86], field: 1.0, straw: [0.82, 0.71, 0.5] };
const fullName = (n) => (/^(small|mid|large|tall)_/.test(n) ? `grass_${n}` : n);

/** The table the shader picks plants from: per layer and kind a row of SLOTS texels (tile, size / 4, own colour, rows). */
function pickTable(names) {
  const rows = PLANTS.length * KINDS.length;
  const data = new Uint8Array(SLOTS * rows * 4);
  PLANTS.forEach((layer, li) => {
    KINDS.forEach((kind, ki) => {
      const list = layer.plants[kind].trim().split(/\s+/);
      if (list.length !== SLOTS) throw new Error(`cover: ${layer.name}/${kind} has ${list.length} plants, not ${SLOTS}`);
      list.forEach((entry, si) => {
        const o = ((li * KINDS.length + ki) * SLOTS + si) * 4;
        if (entry === '-') {
          data[o] = 255;
          return;
        }
        const [short, size = '1'] = entry.split(':');
        const name = fullName(short);
        const tile = names.indexOf(name);
        if (tile < 0) throw new Error(`cover: no picture called ${name}`);
        data[o] = tile;
        data[o + 1] = Math.round(Math.min(Number(size) / 4, 1) * 255);
        data[o + 2] = Math.round(OWN.find(([re]) => re.test(name))[1] * 255);
        data[o + 3] = name === 'stubble_row' ? 255 : name.startsWith('stubble') ? 128 : 0;
      });
    });
  });
  const t = new THREE.DataTexture(data, SLOTS, rows, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}

// --- shader ----------------------------------------------------------------------------------------

const SHARED = {
  uHeight: { value: null },
  uTerrainNormal: { value: null },
  uTime: { value: 0 },
  uEye: { value: new THREE.Vector3() },
  uCar: { value: new THREE.Vector4(0, 0, 0, 1) }, // x, z, sin and cos of the heading
  uCarOn: { value: 0 },
  uTongue: { value: new THREE.Vector3(0, 0, 0) }, // x, z and radius of a place where the grass has grown out over the gravel (0: none)
  uSparse: { value: 0 }, // how thin the cover stands (1: a few tufts on open ground, as at the lowest setting)
  uPick: { value: null },
  uTileUv: { value: [] },
  uTileSize: { value: [] },
  uTileTint: { value: [] },
};

const coverPars = (count) => `
  #define COVER_TILES ${count}
  attribute vec4 aSeed;
  uniform highp sampler2D uHeight;
  uniform sampler2D uTerrainNormal;
  uniform sampler2D uMapNear;
  uniform sampler2D uMapInfo;
  uniform sampler2D uDetail;
  uniform sampler2D uRoadDist;
  uniform sampler2D uPick;
  uniform vec4 uTileUv[ COVER_TILES ];
  uniform vec4 uTileSize[ COVER_TILES ]; // width, height, and where the foot is, metres
  uniform vec3 uTileTint[ COVER_TILES ]; // 1 / mean colour
  uniform vec4 uLayer;  // size of the travelling tile, row of its plants in uPick, how far cards turn to the viewer, widening
  uniform vec2 uCentre; // of the tile
  uniform vec2 uPull;   // a layer of the road's verge: the strip it grows in (from, width; metres from the centre line)
  uniform vec3 uEye;
  uniform float uTime;
  uniform vec4 uCar;
  uniform float uCarOn;
  uniform vec3 uTongue;
  #ifndef COVER_SHADOW
    varying vec3 vCoverTint;
    varying vec3 vCoverLook; // own colour kept, height along the card, dryness
  #endif
  float landHeight( vec2 xz ) {
    vec2 g = ( xz + ${f(WORLD.size / 2)} ) / ${f(WORLD.cell)};
    vec2 c = clamp( floor( g ), 0.0, ${f(WORLD.size / WORLD.cell - 1)} );
    vec2 uv = g - c;
    ivec2 i = ivec2( c );
    float h00 = texelFetch( uHeight, i, 0 ).r;
    float h10 = texelFetch( uHeight, i + ivec2( 1, 0 ), 0 ).r;
    float h01 = texelFetch( uHeight, i + ivec2( 0, 1 ), 0 ).r;
    float h11 = texelFetch( uHeight, i + ivec2( 1, 1 ), 0 ).r;
    return uv.x + uv.y <= 1.0
      ? h00 + uv.x * ( h10 - h00 ) + uv.y * ( h01 - h00 )
      : h11 + ( 1.0 - uv.x ) * ( h01 - h11 ) + ( 1.0 - uv.y ) * ( h10 - h11 );
  }`;

// leaves: vec3 coverPos, vec3 coverNormal, vec2 coverUv
const COVER_MAIN = `
  float coverT = uLayer.x;
  vec2 wxz = uCentre + mod( aSeed.xy * coverT - uCentre + coverT * 0.5, coverT ) - coverT * 0.5;
  float pulled = 1.0;
  if ( uPull.y > 0.0 ) {
    // whatever of this layer stands within reach of the road is moved onto its verge
    vec2 uvP = wxz / ${f(NEAR_EXTENT)} + 0.5;
    vec2 stepP = vec2( 1.5 / ${f(NEAR_EXTENT)}, 0.0 );
    float d0 = texture2D( uRoadDist, uvP ).r * 24.0;
    vec2 slope = vec2(
      texture2D( uRoadDist, uvP + stepP.xy ).r - texture2D( uRoadDist, uvP - stepP.xy ).r,
      texture2D( uRoadDist, uvP + stepP.yx ).r - texture2D( uRoadDist, uvP - stepP.yx ).r );
    float steep = length( slope );
    pulled = step( d0, 23.0 ) * step( 1e-5, steep );
    // (thickest at its inner edge, where the bare shoulder begins)
    wxz -= slope / max( steep, 1e-5 ) * ( d0 - uPull.x - pow( fract( aSeed.z * 97.0 ), 1.7 ) * uPull.y ) * pulled;
  }
  vec2 uvN = wxz / ${f(NEAR_EXTENT)} + 0.5;
  vec2 rimN = abs( uvN - 0.5 );
  vec4 fieldCol = texture2D( uMapNear, uvN );
  vec4 fieldInfo = texture2D( uMapInfo, uvN );
  float fieldType = floor( fieldInfo.r * 255.0 / 32.0 + 0.5 );
  float fieldEdge = fieldInfo.a * 25.0;
  float roadD = texture2D( uRoadDist, uvN ).r * 24.0;
  vec4 cd1 = texture2D( uDetail, wxz * 0.41 );
  vec4 cd2 = texture2D( uDetail, wxz * 0.047 );
  vec4 cd3 = texture2D( uDetail, wxz * 0.0057 );
  float rndA = fract( aSeed.w * 7.0 );
  float rndB = fract( aSeed.w * 61.0 );
  float rndC = fract( aSeed.z * 31.0 );

  // what kind of ground this is: the field's own, or a strip along something (as the ground draws them)
  float kind = fieldType;
  bool bordered = fieldType != 4.0 && fieldType != 5.0;
  if ( bordered && fieldEdge + ( cd1.r - 0.5 ) * 0.8 + ( cd2.b - 0.5 ) * 0.7 < 2.3 ) kind = 8.0;
  if ( fieldType == 4.0 && fieldEdge < 6.0 ) kind = 10.0;
  if ( fieldType == 5.0 ) kind = fieldEdge < 1.4 ? 9.0 : 5.0;
  else if ( roadD + ( cd1.r - 0.5 ) * 0.9 + ( cd2.b - 0.5 ) * 1.3 < 9.4 ) kind = 7.0;
  // (the grass ends in a ragged edge that wanders on and off the gravel, in bays a few metres long)
  // (The ground paints its own green from about 4.0 m out, give or take its own tongues, which follow the
  // road and cannot be known here: the plants begin a little before it everywhere, so that no strip of
  // bare green ground is left between the gravel and the sward.)
  float gravelEnd = ${f(ROAD.shoulder - 0.65)} + ( rndB - 0.5 ) * 0.4 + ( cd1.b - 0.5 ) * 0.4 + ( texture2D( uDetail, wxz * 0.13 ).g - 0.5 ) * 0.3;
  // (one place where it has grown right out over the gravel: at the feet of the opening picture's camera)
  if ( uTongue.z > 0.0 ) gravelEnd -= 1.15 * ( 1.0 - smoothstep( 0.35, 1.0, distance( wxz, uTongue.xy ) / uTongue.z ) );
  if ( roadD < gravelEnd ) kind = 9.0;

  float alive = pulled * ( 1.0 - smoothstep( 0.455, 0.495, max( rimN.x, rimN.y ) ) );
  if ( kind < 6.5 ) alive *= step( rndB * 0.999, fieldCol.a - 0.001 );
  alive *= smoothstep( ${f(ROAD.halfWidth + 0.1)}, ${f(ROAD.halfWidth + 0.45)}, roadD + ( rndC - 0.5 ) * 0.3 );
  // onto the gravel it creeps in single tufts, fewer towards the asphalt
  float fromEdge = roadD - gravelEnd;
  if ( fromEdge < 0.0 ) alive *= step( rndA, 0.12 + 0.6 * smoothstep( - 0.8, 0.0, fromEdge ) );

  // nobody mows between the poles and the fence behind the bank (and where there is no fence, that is
  // where the mower turns): the grass stands taller there, with more weeds and flowers in it
  float unmown = kind == 7.0 ? 1.0 - smoothstep( 0.45, 1.0, abs( roadD - 7.75 ) ) : 0.0;
  // which plant: later slots hold the weeds and flowers, which come in patches
  float patchy = cd2.g * 0.6 + cd3.b * 0.4;
  float slot = clamp( aSeed.z * 0.8 + ( patchy - 0.5 ) * 0.9 + 0.1 + unmown * 0.2, 0.0, 0.999 ) * ${f(SLOTS)};
  vec4 pick = texelFetch( uPick, ivec2( int( slot ), int( kind + uLayer.y + 0.5 ) ), 0 );
  int tile = int( pick.r * 255.0 + 0.5 );
  if ( tile >= COVER_TILES ) {
    alive = 0.0;
    tile = 0;
  }
  vec4 tileUv = uTileUv[ tile ];
  vec4 tileSize = uTileSize[ tile ];
  bool onRow = pick.a > 0.25;
  bool alongRow = pick.a > 0.75;

  float rowAngle = fieldInfo.g * 3.14159;
  vec2 across2 = vec2( - sin( rowAngle ), cos( rowAngle ) );
  if ( onRow ) {
    // stubble stands on the drill rows the ground shows; the sprayer's tracks are bare
    float ac = dot( wxz, across2 );
    float row = floor( ac / 0.19 + 0.5 ) * 0.19;
    wxz += across2 * ( row + ( rndA - 0.5 ) * 0.03 - ac );
    alive *= step( 0.27, abs( abs( mod( row + 9.0, 18.0 ) - 9.0 ) - 0.9 ) );
  }

  // every tuft its own size; the sward is uneven, in clumps
  float grown = pick.g * 4.0 * ( onRow ? 0.85 + 0.3 * rndA : ( 0.5 + 1.0 * cd1.g ) * ( 0.75 + 0.5 * rndA ) );
  // along the road the grass stands in clumps and hollows some metres across
  if ( kind > 6.5 && kind < 8.5 ) grown *= ( 0.66 + 0.56 * smoothstep( 0.3, 0.7, cd2.r ) ) * ( 1.0 + 0.7 * unmown );
  // towards the gravel the grass is shorter: trodden, dry, driven over now and then
  // (a verge is not a lawn: it stands in clumps, taller here and lower there, and the taller ones catch more light)
  float clump = texture2D( uDetail, wxz * 0.37 ).r;
  // (a meadow, too, is a little uneven)
  if ( kind < 6.5 && ! onRow ) grown *= 0.8 + 0.4 * clump;
  if ( kind > 6.5 ) grown *= ( 0.55 + 0.38 * smoothstep( - 0.3, 2.0, fromEdge + ( rndC - 0.5 ) * 0.6 ) ) * ( 0.68 + 0.64 * clump );
  // (of the single tufts out on the gravel, one in seven or so is a proper one)
  if ( kind > 6.5 && fromEdge < 0.0 ) grown *= 1.0 + 1.3 * step( 0.86, rndC );

  // towards the rim of the travelling tile the plants sink into the ground
  float eyeD = distance( wxz, uEye.xz );
  // Right in front of the lens a plant is a dark blur that hides the picture: within a step or two of
  // the viewer nothing stands higher than well below the eye.
  if ( eyeD < 2.8 ) {
    float room = max( uEye.y - landHeight( uEye.xz ), 0.4 ) * mix( 0.35, 1.6, smoothstep( 1.0, 2.8, eyeD ) );
    grown *= min( 1.0, room / max( tileSize.y * grown, 1e-3 ) );
  }
  float rim = 1.0 - smoothstep( coverT * 0.37, coverT * 0.49, distance( wxz, uCentre ) );
  // pressed flat under the car
  vec2 carRel = wxz - uCar.xy;
  vec2 carLocal = vec2( carRel.x * uCar.w - carRel.y * uCar.z, carRel.x * uCar.z + carRel.y * uCar.w );
  float under = ( 1.0 - smoothstep( 0.8, 1.05, abs( carLocal.x ) ) ) * ( 1.0 - smoothstep( 2.25, 2.8, abs( carLocal.y ) ) ) * uCarOn;
  float shown = alive * rim;
  // the wide strips of the furthest layer are for the distance: at one's feet they would lie there as flat streaks
  if ( uLayer.w > 1.5 ) shown *= smoothstep( 5.0, 15.0, eyeD );
  #ifdef COVER_SHADOW
    // only what stands tall throws a shadow worth drawing
    shown *= step( 0.2, tileSize.y * grown );
  #endif

  // the card: turned most of the way to the viewer, strips of stubble along their row
  float yaw = fract( aSeed.w * 3.0 + aSeed.z ) * 6.2832;
  vec2 anyWay = vec2( cos( yaw ), sin( yaw ) );
  vec2 toEye = ( uEye.xz - wxz ) / max( eyeD, 1e-3 );
  vec2 faceDir = alongRow
    ? across2 * ( dot( across2, toEye ) < 0.0 ? - 1.0 : 1.0 ) + anyWay * 0.1
    : mix( anyWay, toEye, uLayer.z );
  faceDir = normalize( faceDir + vec2( 1e-4, 0.0 ) );
  vec2 sideDir = vec2( faceDir.y, - faceDir.x );
  float wide = tileSize.x > 0.8 ? uLayer.w : 1.0;
  float cardX = ( position.x * tileSize.x - tileSize.z ) * grown * wide * smoothstep( 0.0, 0.25, shown );
  float cardTop = ( tileSize.y - tileSize.w ) * grown * shown * ( 1.0 - 0.85 * under );
  float cardY = position.y > 0.5 ? cardTop : - tileSize.w * grown * shown;

  vec2 footXz = wxz + sideDir * cardX;
  float groundY = landHeight( footXz );
  // the road's verge and bank lie on top of the land
  groundY += roadD < ${f(ROAD.shoulder)} ? ${f(ROAD.bedDrop)} : max( ${f(ROAD.bedDrop)} - ${f(BANK_SLOPE)} * ( roadD - ${f(ROAD.shoulder)} ), 0.0 );

  // lean, and sway in the wind
  float gust = texture2D( uDetail, wxz * 0.011 + vec2( uTime * 0.023, uTime * 0.009 ) ).g;
  float sway = sin( uTime * ( 1.4 + rndB ) + wxz.x * 0.55 + wxz.y * 0.4 );
  vec2 bend = vec2( 0.8, 0.35 ) * ( 0.06 + gust * 0.3 + sway * 0.07 ) + anyWay * 0.14 - faceDir * 0.16;
  // Seen from above, a card that leans towards the viewer is a dark sliver lying on the ground, and the
  // ground shows between: the more steeply one looks down on a plant, the less it leans that way, and
  // it leans back a little instead, showing its face.
  float above = clamp( ( uEye.y - groundY ) / max( eyeD, 0.5 ) * 1.6, 0.0, 1.0 );
  bend -= toEye * ( max( dot( bend, toEye ), 0.0 ) + 0.2 ) * above;
  bend *= ( onRow ? 0.2 : 1.0 ) * position.y * cardTop;
  vec3 coverPos = vec3( footXz.x + bend.x, groundY + cardY, footXz.y + bend.y );

  // lit like the ground it stands on, the tops a little like what they are: upright
  vec2 nxz = ( texture2D( uTerrainNormal, wxz / ${f(WORLD.size)} + 0.5 ).rg * 2.0 - 1.0 ) / ${f(Heightfield.NORMAL_SCALE)};
  vec3 coverNormal = normalize( vec3( nxz.x, sqrt( max( 1.0 - dot( nxz, nxz ), 0.0 ) ), nxz.y ) + vec3( faceDir.x, 0.0, faceDir.y ) * ( 0.4 * position.y ) );
  vec2 coverUv = vec2( mix( tileUv.x, tileUv.z, position.x ), mix( tileUv.w, tileUv.y, position.y ) );

  #ifndef COVER_SHADOW
    // the colour of the ground it grows from, as the ground has it, every plant a little different
    vec3 groundCol = kind > 6.5 ? vec3( 0.078, 0.118, 0.019 ) : fieldCol.rgb;
    if ( fieldType == 4.0 ) groundCol = vec3( 0.062, 0.115, 0.03 );
    float macro = cd3.g * 0.55 + cd2.r * 0.45;
    groundCol *= 0.76 + 0.48 * macro;
    groundCol = mix( groundCol, groundCol * vec3( 1.16, 1.06, 0.8 ), smoothstep( 0.52, 0.75, cd3.r ) * 0.45 );
    // (tuft by tuft and patch by patch a verge is lighter and darker: that, and not an even green, is what gives it depth)
  vec3 tint = groundCol * uTileTint[ tile ] * ( kind > 6.5 ? ( 0.62 + 0.56 * rndB ) * ( 0.72 + 0.56 * clump ) : 0.74 + 0.52 * rndB );
    // a tuft out on the gravel stands in the sun from foot to tip, and is the paler and yellower for it
    float lone = kind > 6.5 ? 1.0 - smoothstep( - 0.1, 0.7, fromEdge ) : 0.0;
    tint *= mix( vec3( 1.0 ), vec3( 1.25, 1.2, 0.9 ), lone );
    // straw is paler than the soil and chaff it stands in
    // (and golden rather than cream: cut straw in the sun)
    if ( onRow ) tint = mix( tint, vec3( 1.25 ), 0.4 ) * vec3( ${COVER_TONE.straw.map((v) => v.toFixed(3)).join(', ')} );
    // some of the grass has gone to straw
    float dry = onRow ? 0.0 : smoothstep( 0.66, 1.0, rndC ) * ( kind > 6.5 ? 0.22 : 0.3 );
    // (dried grass is the colour of straw, not a yellower green)
    // (by brightness only: weighing every channel by the picture's mean would turn its pale parts lilac)
    float tileLum = dot( 1.0 / uTileTint[ tile ], vec3( 0.3, 0.6, 0.1 ) );
    vCoverTint = mix( tint, vec3( 0.36, 0.3, 0.15 ) * ( ( 0.8 + 0.4 * rndB ) / tileLum ), dry );
    // (how steeply the plant is looked down on: from above its foot is seen among the others' tips, from low
    // down it stands in their shade)
    float lookDown = smoothstep( 0.15, 0.5, ( uEye.y - groundY ) / max( eyeD, 0.5 ) );
    vCoverLook = vec3( pick.b, mix( position.y, 0.62 + 0.38 * position.y, lone ), lookDown + ( kind > 6.5 ? 2.0 : 0.0 ) );
  #endif`;

function coverExtension(uniforms, tiles) {
  return {
    uniforms: { ...GROUND_UNIFORMS, ...SHARED, ...uniforms },
    vertexPars: coverPars(tiles),
    vertexNormal: `${COVER_MAIN}\nobjectNormal = coverNormal;`,
    vertexMain: 'transformed = coverPos;\nvMapUv = coverUv;',
    fragmentPars: 'varying vec3 vCoverTint;\nvarying vec3 vCoverLook;\nuniform float uSparse;',
    fragmentColor: `
      {
        // green takes the colour of the ground; petals, seed and straw keep their own
        vec3 texel = diffuseColor.rgb;
        float lum = dot( texel, vec3( 0.3, 0.6, 0.1 ) );
        float own = clamp( ( max( texel.r, texel.b ) - texel.g * 0.94 ) * 9.0 + ( lum - 0.28 ) * 3.5, 0.0, 1.0 ) * vCoverLook.x;
        // (late-summer green: a little olive, and never as loud as the ground's own colour)
        float verge = step( 1.5, vCoverLook.z );
        float lookDown = vCoverLook.z - 2.0 * verge;
        vec3 green = texel * vCoverTint;
        // (a blade in the light against the dark between the blades: the photographs are flatter than a sward in the sun)
        green *= mix( 1.0, mix( 0.65, 1.35, smoothstep( 0.03, 0.25, lum ) ), 0.4 + 0.6 * verge );
        // (late-summer green: a little olive, and never as loud as the ground's own colour)
        green = mix( vec3( dot( green, vec3( 0.3, 0.6, 0.1 ) ) ), green, mix( 0.7, ${COVER_TONE.sat.toFixed(3)}, verge ) )
          * mix( vec3( 1.05, 1.08, 1.15 ) * ${COVER_TONE.field.toFixed(3)}, vec3( ${COVER_TONE.hue.map((v) => v.toFixed(3)).join(', ')} ) * ${COVER_TONE.gain.toFixed(3)}, verge );
        // (the seed and the dry stems of grasses are the colour of straw; petals keep theirs)
        vec3 kept = texel * ( vCoverLook.x > 0.95 ? vec3( 0.86, 0.8, 0.64 ) : vec3( 0.62, 0.55, 0.28 ) );
        diffuseColor.rgb = mix( green, kept, own ) * mix( mix( mix( 0.5, 0.58, lookDown ), mix( mix( ${COVER_TONE.footSide.toFixed(3)}, ${COVER_TONE.footAbove.toFixed(3)}, lookDown ), ${COVER_TONE.footSparse.toFixed(3)}, uSparse ), verge ), 1.1, vCoverLook.y );
        // thin stems would be lost in a picture that is smoothed afterwards: a little more of each
        diffuseColor.a = min( diffuseColor.a * ( 1.0 + 0.3 * smoothstep( 3.0, 12.0, length( vViewPosition ) ) ), 1.0 );
      }`,
    fragmentNormal: 'normal = normalize( vNormal );',
    fragmentMaterial: `
      material.specularColor = vec3( 0.02 );
      material.specularF90 = 0.25;`,
    // A blade stands upright: a low sun strikes it far more squarely than it strikes the ground, from
    // whichever side, and what does not bounce off comes through. Looking towards the sun it glows.
    fragmentLight: `
      {
        // down among the plants the sky's blue light is mixed with what the plants around throw back:
        // in the shade straw is grey-brown, not lilac
        reflectedLight.indirectDiffuse *= vec3( 1.1, 1.0, 0.76 );
        vec3 sunView = normalize( ( viewMatrix * vec4( SUN_DIR, 0.0 ) ).xyz );
        float towards = max( dot( geometryViewDir, - sunView ), 0.0 );
        float low = sqrt( max( 1.0 - SUN_DIR.y * SUN_DIR.y, 0.0 ) );
        // (a blade stands upright: the sun shines through it for whoever is on its far side, and that
        // does not change when one looks down on it from above)
        vec3 eyeW = inverseTransformDirection( geometryViewDir, viewMatrix );
        float behind = max( - dot( normalize( eyeW.xz + vec2( 1e-5 ) ), normalize( SUN_DIR.xz + vec2( 1e-5 ) ) ), 0.0 ) * low;
        towards = max( towards, behind * 0.9 );
        float side = 0.8 * low * low * RECIPROCAL_PI + towards * towards * 0.5;
        reflectedLight.directDiffuse += diffuseColor.rgb * mix( vec3( 1.0 ), vec3( 1.25, 1.12, 0.45 ), towards ) * directLight.color * ( side * ( 0.25 + 0.75 * vCoverLook.y ) );
      }`,
  };
}

/** The material the plants' shadows are drawn with: the same cards, cut out. */
function coverDepthMaterial(uniforms, map, tiles) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide, map, alphaTest: 0.5 });
  m.defines = { COVER_SHADOW: 1 };
  const all = { ...GROUND_UNIFORMS, ...SHARED, ...uniforms };
  m.onBeforeCompile = (shader) => {
    for (const k of ['uHeight', 'uTerrainNormal', 'uMapNear', 'uMapInfo', 'uDetail', 'uRoadDist', 'uPick', 'uTileUv', 'uTileSize', 'uTileTint', 'uLayer', 'uCentre', 'uPull', 'uEye', 'uTime', 'uCar', 'uCarOn', 'uTongue']) shader.uniforms[k] = all[k];
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${coverPars(tiles)}\nvarying vec3 vCoverAt;`)
      .replace('#include <begin_vertex>', `${COVER_MAIN}\nvec3 transformed = coverPos;\nvMapUv = coverUv;\nvCoverAt = coverPos;`);
    // A blade is thinner than a texel of the shadow map, which draws it a whole texel wide: its shadow
    // would be a black needle. Blades let light through anyway: only part of a tuft's texels are
    // written (which ones is fixed in the world, not in the map), and the filtered shadow is a half-tone.
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCoverAt;')
      .replace(
        '#include <alphatest_fragment>',
        `#include <alphatest_fragment>
        {
          vec3 cell = floor( mod( vCoverAt, 48.0 ) / 0.013 );
          if ( fract( sin( dot( cell, vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 ) > 0.45 ) discard;
        }`,
      );
  };
  m.customProgramCacheKey = () => 'cover-depth-2';
  return m;
}

// --- the layers --------------------------------------------------------------------------------------

function cardGeometry(count, seed) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const r = rng(seed);
  const seeds = new Uint16Array(count * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.floor(r() * 65536);
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4, true));
  g.instanceCount = count;
  return g;
}

const MOST = 1.35; // the density the layers are built for (the game's highest setting)
const _dir = new THREE.Vector3();

export class Cover {
  /**
   * @param world  { heightfield, terrain, shadows } (the maps come from GROUND_UNIFORMS)
   * @param atlas  loadVegAtlas('cover')
   */
  constructor(world, atlas, density = 1) {
    this.world = world;
    this.group = new THREE.Group();
    this.group.name = 'grass';
    const names = Object.keys(atlas.tiles);
    SHARED.uHeight.value = world.heightfield.heightTexture(THREE);
    SHARED.uTerrainNormal.value = world.terrain.material.userData.normalMap;
    SHARED.uPick.value = pickTable(names);
    SHARED.uTileUv.value = names.map((n) => new THREE.Vector4(atlas.tiles[n].u0, atlas.tiles[n].v0, atlas.tiles[n].u1, atlas.tiles[n].v1));
    SHARED.uTileSize.value = names.map((n) => new THREE.Vector4(atlas.tiles[n].w, atlas.tiles[n].h, atlas.tiles[n].ox, atlas.tiles[n].oy));
    SHARED.uTileTint.value = names.map((n) => new THREE.Vector3(...atlas.tiles[n].mean.map((v) => 1 / Math.max(Math.pow(v, 2.2), 0.01))));

    this.layers = PLANTS.map((spec, i) => {
      const max = Math.round(spec.perSquareMetre * MOST * spec.tile * spec.tile);
      const geometry = cardGeometry(max, 11 + i * 12);
      const uniforms = {
        uLayer: { value: new THREE.Vector4(spec.tile, i * KINDS.length, spec.face, spec.wide) },
        uCentre: { value: new THREE.Vector2() },
        uPull: { value: new THREE.Vector2(...(spec.pull || [0, 0])) },
      };
      const material = extendMaterial(
        new THREE.MeshStandardMaterial({ map: atlas.map, alphaTest: 0.5, alphaToCoverage: true, roughness: 1, metalness: 0, side: THREE.DoubleSide }),
        coverExtension(uniforms, names.length),
        'cover',
      );
      const mesh = new THREE.Mesh(geometry, material);
      // Drawn after the picture's depth has been copied for the occlusion pass (a helper of the pipeline's with
      // render order 1000 does that): to that pass, plants standing 0.2-0.6 m above the ground were a field of
      // crevices, and it blackened them and the ground beside every tuft. (The group's own order stays 0.)
      mesh.renderOrder = 1001;
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      const layer = { spec, geometry, mesh, uniforms, max, count: max };
      if (spec.shadow) {
        // shadows only in the finest map around the camera, and only if that is fine enough for grass
        mesh.castShadow = true;
        mesh.customDepthMaterial = coverDepthMaterial(uniforms, atlas.map, names.length);
        mesh.onBeforeShadow = (renderer, object, camera, shadowCamera) => {
          geometry.instanceCount = shadowCamera.right <= this.shadowRadius ? layer.count : 0;
          if (geometry.instanceCount) this.shadowDraws++;
        };
        mesh.onBeforeRender = () => {
          geometry.instanceCount = layer.count;
        };
      }
      this.group.add(mesh);
      return layer;
    });
    this.shadowRadius = 0;
    this.shadowDraws = 0;
    this.setDensity(density);
  }

  setDensity(d) {
    this.group.visible = d > 0;
    const share = Math.min(d / MOST, 1);
    SHARED.uSparse.value = 1 - Math.min(1, Math.max(0, (share - 0.22) / 0.2));
    for (const l of this.layers) {
      l.count = Math.round(l.max * Math.min(d / MOST, 1));
      l.geometry.instanceCount = l.count;
    }
  }

  get triangles() {
    return this.layers.reduce((n, l) => n + l.count * 2, 0);
  }

  /** @param car optional { x, z, heading } of the car, which flattens what it stands on */
  update(camera, time, car) {
    SHARED.uTime.value = time;
    SHARED.uEye.value.copy(camera.position);
    if (!this.tongue && this.world.startPose && this.world.startS !== undefined) {
      // beside where the opening picture's camera stands (cameras.js: 2.3 m to the car's right, 4.2 m ahead of
      // it, looking back at the car), the grass has come out over the shoulder: tall blades in the picture's near corner
      const pose = this.world.startPose();
      const c = Math.cos(pose.heading);
      const sn = Math.sin(pose.heading);
      const lx = -2.55;
      const lz = 3.1;
      SHARED.uTongue.value.set(pose.position.x + lx * c + lz * sn, pose.position.z - lx * sn + lz * c, 2.4);
      this.tongue = true;
    }
    if (car) {
      SHARED.uCar.value.set(car.x, car.z, Math.sin(car.heading), Math.cos(car.heading));
      SHARED.uCarOn.value = 1;
    } else SHARED.uCarOn.value = 0;
    // the tiles lie ahead of the camera rather than around it: behind it nothing is seen
    camera.getWorldDirection(_dir);
    const flat = Math.hypot(_dir.x, _dir.z);
    for (const l of this.layers) {
      const ahead = flat > 0.2 ? (l.spec.ahead * l.spec.tile) / flat : 0;
      l.uniforms.uCentre.value.set(camera.position.x + _dir.x * ahead, camera.position.z + _dir.z * ahead);
    }
    // the finest shadow map, if it shows a tuft in more than a few texels
    const levels = (this.world.shadows && this.world.shadows.levels) || [];
    let radius = 0;
    for (const l of levels) {
      if (!l.every && (2 * l.radius) / l.size < 0.03 && (radius === 0 || l.radius < radius)) radius = l.radius;
    }
    this.shadowRadius = radius + 0.5;
  }
}
