// How the trees look: their models (treegen.js) dressed in photographed leaves and bark, and
// pictures of those models ("impostors") for the distance, taken here at start-up and lit like
// the models themselves by whatever sun and sky are up.
//
// Foliage is lit as leaves, not as a painted card: every leaf has its own normal (from the
// atlas), lets sunlight through from behind, is duller underneath, and gets less of the sky the
// deeper it sits in the crown.
import { THREE } from '../three.js';
import { extendMaterial } from '../render/extend.js';
import { GROUND_UNIFORMS } from './ground.js';
import { generateTree } from './treegen.js';
import { loadVegAtlas, loadBark } from './veg-assets.js';

/** The tree models: [species, seed]. Pairs of a kind follow each other. */
export const MODELS = [
  ['lime', 101],
  ['lime', 102],
  ['beech', 201],
  ['beech', 202],
  ['apple', 301],
  ['apple', 302],
  ['spruce', 401],
  ['spruceEdge', 402],
  ['bush', 501],
  ['shrub', 502],
  ['spruce', 403],
  ['spruceEdge', 404],
];
/** First model of each kind (the second follows it); from BUSH on there is no trunk to hit. */
export const V = { LIME: 0, BEECH: 2, APPLE: 4, SPRUCE: 6, BUSH: 8, SPRUCE2: 10 };
const NV = MODELS.length;

// tint: multiplies the photographed colour; sat: its saturation; crown: how much of the crown's
// facing goes into a leaf's normal [close, further off]; gloss: roughness of the upper side;
// through: colour and strength of sunlight passing through a leaf
// (the tints were raised by a fifth when the picture's contrast curve got its deeper shadows)
const LOOKS = {
  lime: { tint: [0.695, 0.732, 0.952], sat: 0.72, crown: [0.5, 0.7], gloss: 0.6, through: [1.0, 0.98, 0.42], thin: 0.85, self: 1 },
  beech: { tint: [0.488, 0.525, 0.708], sat: 0.72, crown: [0.5, 0.7], gloss: 0.55, through: [1.0, 0.98, 0.4], thin: 0.85, self: 1 },
  apple: { tint: [0.683, 0.732, 0.83], sat: 0.74, crown: [0.5, 0.7], gloss: 0.62, through: [1.0, 0.98, 0.42], thin: 0.8, self: 1 },
  spruce: { tint: [1.159, 1.196, 1.403], sat: 0.7, crown: [0.45, 0.7], gloss: 0.7, through: [1.0, 1.0, 0.5], thin: 0.35, self: 0.62 },
  bush: { tint: [0.683, 0.732, 0.854], sat: 0.72, crown: [0.5, 0.7], gloss: 0.62, through: [1.0, 0.98, 0.42], thin: 0.85, self: 1 },
  shrub: { tint: [0.537, 0.598, 0.756], sat: 0.72, crown: [0.5, 0.7], gloss: 0.6, through: [1.0, 0.98, 0.4], thin: 0.85, self: 1 },
};
// the photographed barks are paler than bark in the shade of a crown looks
const BARK_TINT = { lime: [0.8, 0.8, 0.8], beech: [0.52, 0.55, 0.55], apple: [0.7, 0.7, 0.7], spruce: [0.75, 0.72, 0.7] };
const lookOf = (species) => (species === 'spruceEdge' ? 'spruce' : species);

/** Uniforms shared by everything that draws trees. */
// Trees deep in a wood are seen between others only: they become pictures this much sooner (share of the range).
export const DEEP_SOONER = 0.45;
const DEEP = DEEP_SOONER.toFixed(3);

export const TREE_UNIFORMS = {
  uTime: { value: 0 },
  uEye: { value: new THREE.Vector3() }, // the camera of the main view, also while shadows are drawn
  uMsaa: { value: 0 }, // 1: the picture is multisampled, so cross-fades can be smooth
  uWind: { value: new THREE.Vector4(0.86, 0.5, 1, 0) }, // x, z: where it blows to; z: strength
  uLod: { value: new THREE.Vector2(85, 12) }, // pictures replace models beyond x metres; y: width of the cross-over
  uShadowReach: GROUND_UNIFORMS.uShadowReach,
  uGeomMaps: { value: 100 }, // shadow maps up to this radius hold the models themselves
};

const DITHER_GLSL = `
  float lodDither() {
    return fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
  }
  // drop part of a surface that is fading in or out; multisampled pictures do it by coverage
  void lodFade( float fade, float msaa, inout float alpha ) {
    if ( fade > 0.999 ) return;
    float n = lodDither();
    if ( msaa > 0.5 ) alpha *= clamp( fade * 1.3 - 0.15 + ( n - 0.5 ) * 0.3, 0.0, 1.0 );
    else if ( fade <= n ) discard;
  }`;

const WIND_GLSL = `
  uniform float uTime;
  uniform vec4 uWind;
  // how far the trunk leans at height h (metres), for a tree standing at "at"
  vec3 treeLean( float h, vec3 at ) {
    float phase = dot( at.xz, vec2( 0.071, 0.113 ) );
    float gust = 0.55 + 0.45 * sin( uTime * 0.37 + phase * 0.8 ) * sin( uTime * 0.11 + phase * 0.23 );
    float bend = h * h * 0.00016 * ( 1.0 + 0.7 * sin( uTime * 0.9 + phase * 5.0 ) ) * gust;
    return vec3( uWind.x, 0.0, uWind.y ) * ( bend * uWind.z );
  }
  // p: a point of the tree in its own space; along: 0 at the foot of a twig, 1 at its tip
  vec3 treeWind( vec3 p, vec3 at, float scale, float along, float rnd ) {
    float phase = dot( at.xz, vec2( 0.071, 0.113 ) );
    float gust = 0.55 + 0.45 * sin( uTime * 0.37 + phase * 0.8 ) * sin( uTime * 0.11 + phase * 0.23 );
    vec3 o = treeLean( max( p.y, 0.0 ) * scale, at );
    // boughs nod, the further out the more
    float reach = min( length( p.xz ), 7.0 );
    float nod = sin( uTime * 1.37 + dot( p, vec3( 0.43, 0.31, 0.37 ) ) + phase * 3.0 );
    o += vec3( uWind.x * 0.5, 0.6, uWind.y * 0.5 ) * ( nod * 0.011 * reach * gust * uWind.z );
    // leaves flutter at their tips
    o += vec3( sin( uTime * 4.7 + rnd * 61.0 ), sin( uTime * 5.9 + rnd * 37.0 ), sin( uTime * 5.3 + rnd * 83.0 ) ) * ( 0.012 * along * ( 0.4 + gust ) * uWind.z );
    return o;
  }`;

const WOOD_GLSL = `
  // What a tree standing in a wood gets of the sky (x) and, where no shadow map reaches, of the sun (y).
  // interior: how deep in the wood it stands; out2: the way out of the wood (shorter the deeper in);
  // depth: metres below the tree's top
  vec2 woodLight( float interior, vec2 out2, float depth, float camDist, vec3 sunDir, float reach ) {
    float inWood = clamp( ( interior + length( out2 ) ) * 3.0, 0.0, 1.0 );
    float sky = 1.0 - 0.8 * interior * smoothstep( 2.0, 11.0, depth );
    // the side of the wood that faces the sun is lit from top to bottom; elsewhere only the tops are
    float flank = clamp( dot( out2, normalize( sunDir.xz + vec2( 1e-5 ) ) ) * 1.6 + 0.1, 0.0, 1.0 );
    float tops = 1.0 - smoothstep( 1.5 + 3.0 * sunDir.y, 4.0 + 8.0 * sunDir.y, depth );
    float sun = mix( 1.0, mix( tops, 1.0, flank ), inWood * smoothstep( reach * 0.72, reach, camDist ) );
    return vec2( sky, sun );
  }
  // every tree its own green: some yellower, some darker
  vec3 treeTint( vec3 c, float t ) {
    c = mix( c, c * vec3( 1.14, 1.03, 0.72 ), smoothstep( 0.5, 1.0, t ) * 0.45 );
    return c * ( 0.86 + 0.28 * fract( t * 7.31 ) );
  }`;

const LEAF_GLSL = `
  uniform sampler2D uLeafNormal;
  uniform vec4 uLook; // saturation, share of the crown's facing in the normal, roughness of the upper side, light let through
  uniform vec3 uTint;
  vec3 leafColour( vec3 texel, float rnd, bool front ) {
    float l = dot( texel, vec3( 0.25, 0.65, 0.1 ) );
    vec3 c = mix( vec3( l ), texel, uLook.x ) * uTint;
    c *= 0.84 + 0.32 * rnd;
    // undersides are paler and duller
    if ( ! front ) c = mix( vec3( dot( c, vec3( 0.25, 0.65, 0.1 ) ) ), c, 0.82 ) * 1.14;
    return c;
  }
  // The normal of a leaf on a card, taken from the card's picture; all in view space.
  // viewPos: three.js' vViewPosition (from the fragment to the camera); crown: the way the crown faces here
  vec3 leafNormal( vec3 viewPos, vec2 uv, vec3 crown, bool front, out float thin ) {
    vec4 t = texture2D( uLeafNormal, uv );
    thin = t.b;
    vec2 n2 = t.xy * 2.0 - 1.0;
    float nz = sqrt( max( 1.0 - dot( n2, n2 ), 0.04 ) );
    vec3 fdx = dFdx( viewPos );
    vec3 fdy = dFdy( viewPos );
    vec3 face = normalize( cross( fdx, fdy ) ); // towards the viewer, whichever side is seen
    vec2 st0 = dFdx( uv );
    vec2 st1 = dFdy( uv );
    vec3 q1perp = cross( - fdy, face );
    vec3 q0perp = cross( face, - fdx );
    vec3 T = q1perp * st0.x + q0perp * st1.x;
    vec3 B = q1perp * st0.y + q0perp * st1.y;
    float det = max( dot( T, T ), dot( B, B ) );
    float sc = det == 0.0 ? 0.0 : inversesqrt( det );
    // the picture's rows run downwards, its normals' y upwards; seen from behind a leaf faces the other way
    vec3 n = ( front ? 1.0 : - 1.0 ) * ( T * ( sc * n2.x ) - B * ( sc * n2.y ) ) + face * nz;
    return normalize( mix( normalize( n ), crown, uLook.y ) );
  }`;

// what leaves, wood and impostors do with the light once three.js has added it up;
// expects: float open (share of the sky), float thin, vec2 wl (woodLight), vec3 through, float glow
const LIGHT_GLSL = `
  reflectedLight.indirectDiffuse *= open;
  reflectedLight.indirectSpecular *= open * open;
  reflectedLight.directDiffuse *= wl.y;
  reflectedLight.directSpecular *= wl.y;
  {
    // sunlight coming through the leaves from behind
    vec3 sunView = normalize( ( viewMatrix * vec4( SUN_DIR, 0.0 ) ).xyz );
    float behind = max( dot( - normal, sunView ), 0.0 );
    reflectedLight.directDiffuse += diffuseColor.rgb * through * directLight.color * ( behind * thin * wl.y * RECIPROCAL_PI );
    // and what the leaves around pass on of it: inside a sunlit crown it is dim, green, and never black
    #if NUM_DIR_LIGHTS > 0
      reflectedLight.indirectDiffuse += diffuseColor.rgb * through * directionalLights[ 0 ].color * ( ( 1.0 - open ) * glow * wl.y * ( 0.35 + 0.65 * max( SUN_DIR.y, 0.0 ) ) * RECIPROCAL_PI );
    #endif
  }`;

// a crown is not a mirror: many small leaves, each glinting on its own
const FOLIAGE_MATERIAL = `
  material.specularColor = vec3( 0.022 );
  material.specularF90 = 0.3;`;

// Sprays of the further version turn their faces to whoever looks (the camera, or the sun when shadows
// are drawn). card: the corner's offset from the spray's foot, metres; outward: the way the crown faces
// there (world); rnd: differs per spray. Returns the corner's place relative to the foot (world).
const TURN_GLSL = `
  vec3 turnCard( vec3 card, vec3 outward, float rnd, mat4 view ) {
    vec3 F = - vec3( view[ 0 ][ 2 ], view[ 1 ][ 2 ], view[ 2 ][ 2 ] );
    vec3 R = normalize( cross( F, vec3( 0.0, 1.0, 0.0 ) ) );
    vec3 U = cross( R, F );
    float a = rnd * 43.98;
    // sprays point out of the crown as it is seen, each a little its own way
    vec2 d = normalize( vec2( dot( outward, R ), dot( outward, U ) ) * 1.5 + vec2( cos( a ), sin( a ) ) * 0.6 + vec2( 0.0, 0.15 ) );
    return ( R * d.y - U * d.x ) * card.x + ( R * d.x + U * d.y ) * card.y;
  }`;

const MODEL_VERTEX_PARS = `
  attribute vec4 aLeaf;
  attribute vec3 aCard;
  ${TURN_GLSL}
  attribute vec4 aInst; // how deep in a wood, tint, unused, how much of it is drawn (cross-fade)
  attribute vec2 aOut;  // the way out of the wood
  varying vec4 vLeaf;
  varying vec4 vInst;
  varying vec2 vOut;
  ${WIND_GLSL}`;
const TURN_MAIN = `
    if ( aCard.z > 0.5 ) {
      vec3 spread = turnCard( aCard, normalize( mat3( instanceMatrix ) * normal ), aLeaf.y, viewMatrix );
      transformed += ( spread * mat3( instanceMatrix ) ) / treeScale;
    }`;
const modelVertexMain = (flutter, turn) => `
  {
    float treeScale = length( instanceMatrix[ 1 ].xyz );
    ${turn ? TURN_MAIN : ''}
    vec3 blown = treeWind( position, instanceMatrix[ 3 ].xyz, treeScale, ${flutter ? 'aLeaf.z, aLeaf.y' : '0.0, 0.0'} );
    transformed += ( blown * mat3( instanceMatrix ) ) / ( treeScale * treeScale );
    vLeaf = vec4( aLeaf.xyz, aLeaf.w * treeScale );
    vInst = aInst;
    vOut = aOut;
  }`;
const MODEL_FRAGMENT_PARS = `
  varying vec4 vLeaf;
  varying vec4 vInst;
  varying vec2 vOut;
  uniform float uMsaa;
  uniform float uShadowReach;
  ${DITHER_GLSL}
  ${WOOD_GLSL}`;

function leafExtension(uniforms, turn) {
  return {
    uniforms,
    vertexPars: MODEL_VERTEX_PARS,
    vertexMain: modelVertexMain(true, turn),
    fragmentPars: `
      ${MODEL_FRAGMENT_PARS}
      ${LEAF_GLSL}
      uniform vec3 uThrough;
      float leafThin;`,
    fragmentColor: 'diffuseColor.rgb = treeTint( leafColour( diffuseColor.rgb, vLeaf.y, gl_FrontFacing ), vInst.y );',
    fragmentSurface: `
      lodFade( vInst.w, uMsaa, diffuseColor.a );
      roughnessFactor = gl_FrontFacing ? uLook.z : 0.9;`,
    fragmentNormal: 'normal = leafNormal( vViewPosition, vMapUv, normalize( vNormal ), gl_FrontFacing, leafThin );',
    fragmentMaterial: FOLIAGE_MATERIAL,
    fragmentLight: `
      {
        vec2 wl = woodLight( vInst.x, vOut, vLeaf.w, length( vViewPosition ), SUN_DIR, uShadowReach );
        float open = vLeaf.x * wl.x;
        float thin = leafThin * uLook.w;
        vec3 through = uThrough;
        float glow = 0.09 * uLook.w;
        ${LIGHT_GLSL}
      }`,
  };
}

function barkExtension(uniforms) {
  return {
    uniforms,
    vertexPars: MODEL_VERTEX_PARS,
    vertexMain: modelVertexMain(false, false),
    fragmentPars: `${MODEL_FRAGMENT_PARS}\nuniform vec3 uBarkTint;`,
    fragmentColor: 'diffuseColor.rgb *= uBarkTint;',
    fragmentSurface: 'lodFade( vInst.w, uMsaa, diffuseColor.a );',
    fragmentLight: `
      {
        vec2 wl = woodLight( vInst.x, vOut, vLeaf.w, length( vViewPosition ), SUN_DIR, uShadowReach );
        float open = vLeaf.x * wl.x;
        float thin = 0.0;
        vec3 through = vec3( 0.6, 1.0, 0.3 );
        float glow = 0.05;
        ${LIGHT_GLSL}
      }`,
  };
}

/** The material a model's shadow is drawn with: the same wind, the leaves cut out. */
function modelDepthMaterial(leaves, map, turn = false) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  if (leaves) {
    m.map = map;
    m.alphaTest = 0.5;
  }
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = TREE_UNIFORMS.uTime;
    shader.uniforms.uWind = TREE_UNIFORMS.uWind;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 aLeaf;\nattribute vec3 aCard;\n${TURN_GLSL}\n${WIND_GLSL}`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          float treeScale = length( instanceMatrix[ 1 ].xyz );
          ${turn ? TURN_MAIN : ''}
          vec3 blown = treeWind( position, instanceMatrix[ 3 ].xyz, treeScale, ${leaves ? 'aLeaf.z, aLeaf.y' : '0.0, 0.0'} );
          transformed += ( blown * mat3( instanceMatrix ) ) / ( treeScale * treeScale );
        }`,
      );
  };
  m.customProgramCacheKey = () => (leaves ? (turn ? 'tree-leaves-depth-turn' : 'tree-leaves-depth') : 'tree-bark-depth');
  return m;
}

// --- impostors ----------------------------------------------------------------------------------

const VIEWS = 4; // pictures per model, an eighth of a turn apart; seen from behind they are mirrored
const PAD = 6; // pixels of nothing around each picture

const BAKE_VERTEX = `
  attribute vec4 aLeaf;
  attribute vec3 aCard;
  varying vec2 vUv;
  varying vec3 vViewPos;
  varying vec3 vN;
  varying vec4 vLeaf;
  ${TURN_GLSL}
  void main() {
    vUv = uv;
    vLeaf = aLeaf;
    vN = normalize( normalMatrix * normal );
    vec4 world = modelMatrix * vec4( position, 1.0 );
    if ( aCard.z > 0.5 ) world.xyz += turnCard( aCard, normalize( mat3( modelMatrix ) * normal ), aLeaf.y, viewMatrix ) * length( modelMatrix[ 1 ].xyz );
    vec4 mv = viewMatrix * world;
    vViewPos = - mv.xyz;
    gl_Position = projectionMatrix * mv;
  }`;
const BAKE_LEAVES = `
  uniform sampler2D map;
  uniform float uNormals;
  uniform float uSelf;
  varying vec2 vUv;
  varying vec3 vViewPos;
  varying vec3 vN;
  varying vec4 vLeaf;
  ${LEAF_GLSL}
  void main() {
    vec4 t = texture2D( map, vUv );
    if ( t.a < 0.5 ) discard;
    float thin;
    vec3 n = leafNormal( vViewPos, vUv, normalize( vN ), gl_FrontFacing, thin );
    gl_FragColor = uNormals > 0.5
      ? vec4( n.xy * 0.5 + 0.5, vLeaf.x * uSelf, thin * uLook.w )
      : vec4( leafColour( t.rgb, vLeaf.y, gl_FrontFacing ), 1.0 );
  }`;
const BAKE_BARK = `
  uniform sampler2D map;
  uniform float uNormals;
  uniform vec3 uBarkTint;
  varying vec2 vUv;
  varying vec3 vN;
  varying vec4 vLeaf;
  void main() {
    vec3 n = normalize( vN );
    gl_FragColor = uNormals > 0.5 ? vec4( n.xy * 0.5 + 0.5, vLeaf.x, 0.0 ) : vec4( texture2D( map, vUv ).rgb * uBarkTint, 1.0 );
  }`;
const BAKE_FILL = `
  uniform vec3 uColour;
  uniform float uNormals;
  void main() {
    gl_FragColor = uNormals > 0.5 ? vec4( 0.5, 0.5, 0.6, 0.5 ) : vec4( uColour, 0.0 );
  }`;

/**
 * Take the pictures: every model from VIEWS sides, colour (with coverage) and normals (with
 * openness to the sky and translucency), all in one go into two atlases.
 */
function bakeImpostors(renderer, models, kit) {
  // lay the pictures out in shelves, the tall ones first
  const width = Math.min(2048, renderer.capabilities.maxTextureSize);
  let layout;
  for (let ppm = 13; ppm >= 5; ppm -= 0.5) {
    const order = models.map((m, i) => i).sort((a, b) => models[b].height - models[a].height);
    let x = 0;
    let y = 0;
    let shelf = 0;
    const strips = new Array(models.length);
    for (const i of order) {
      const w = Math.ceil(models[i].radius * 2 * ppm) + PAD * 2;
      const h = Math.ceil(models[i].height * ppm) + PAD * 2;
      if (x + w * VIEWS > width) {
        x = 0;
        y += shelf;
        shelf = 0;
      }
      strips[i] = { x, y, w, h };
      x += w * VIEWS;
      shelf = Math.max(shelf, h);
    }
    layout = { ppm, strips, height: y + shelf };
    if (layout.height <= 1408) break;
  }
  const height = layout.height;

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(0, width, height, 0, -1000, 1000);
  const uNormals = { value: 0 };
  const made = [];
  const leafBake = {};
  const barkBake = {};
  const fillGeometry = new THREE.PlaneGeometry(1, 1);
  made.push(fillGeometry);
  models.forEach((model, i) => {
    const look = lookOf(model.species);
    if (!leafBake[look]) {
      const u = kit.leafUniforms[look].far;
      leafBake[look] = new THREE.ShaderMaterial({
        uniforms: { map: { value: kit.atlas.map }, uLeafNormal: u.uLeafNormal, uLook: u.uLook, uTint: u.uTint, uNormals, uSelf: { value: LOOKS[look].self } },
        vertexShader: BAKE_VERTEX,
        fragmentShader: BAKE_LEAVES,
        side: THREE.DoubleSide,
      });
      made.push(leafBake[look]);
    }
    if (!barkBake[model.bark]) {
      barkBake[model.bark] = new THREE.ShaderMaterial({
        uniforms: { map: { value: kit.barks[model.bark].map }, uNormals, uBarkTint: { value: new THREE.Vector3(...BARK_TINT[model.bark]) } },
        vertexShader: BAKE_VERTEX,
        fragmentShader: BAKE_BARK,
      });
      made.push(barkBake[model.bark]);
    }
    // behind each picture: the colour of its foliage, so that its edges do not go dark or pale
    const fill = new THREE.ShaderMaterial({ uniforms: { uColour: { value: new THREE.Vector3(...model.mean) }, uNormals }, vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }', fragmentShader: BAKE_FILL });
    made.push(fill);
    const s = layout.strips[i];
    for (let k = 0; k < VIEWS; k++) {
      const x0 = s.x + k * s.w;
      const back = new THREE.Mesh(fillGeometry, fill);
      back.position.set(x0 + s.w / 2, s.y + s.h / 2, -900);
      back.scale.set(s.w, s.h, 1);
      scene.add(back);
      // turning the tree the other way is the same as walking round it
      const turn = new THREE.Group();
      turn.position.set(x0 + s.w / 2, s.y + PAD, 0);
      turn.scale.setScalar(layout.ppm);
      turn.rotation.y = (-k * Math.PI) / VIEWS;
      turn.add(new THREE.Mesh(model.far.leaves, leafBake[look]), new THREE.Mesh(model.far.bark, barkBake[model.bark]));
      for (const m of turn.children) m.frustumCulled = false;
      scene.add(turn);
    }
  });

  const target = (srgb) => {
    const rt = new THREE.WebGLRenderTarget(width, height, { samples: 4, depthBuffer: true });
    const t = rt.texture;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return rt;
  };
  const colour = target(true);
  const normal = target(false);
  const old = { target: renderer.getRenderTarget(), clear: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha(), auto: renderer.autoClear, shadows: renderer.shadowMap.enabled };
  renderer.shadowMap.enabled = false;
  renderer.autoClear = true;
  renderer.setClearColor(0x000000, 0);
  for (const [rt, normals] of [[colour, 0], [normal, 1]]) {
    uNormals.value = normals;
    renderer.setRenderTarget(rt);
    renderer.render(scene, camera);
  }
  renderer.setRenderTarget(old.target);
  renderer.setClearColor(old.clear, old.alpha);
  renderer.autoClear = old.auto;
  renderer.shadowMap.enabled = old.shadows;
  for (const m of made) m.dispose();

  return {
    colour: colour.texture,
    normal: normal.texture,
    targets: [colour, normal],
    width,
    height,
    ppm: layout.ppm,
    // per model: where its first picture's content starts (uv), and the size of one picture's content
    strips: models.map((m, i) => {
      const s = layout.strips[i];
      return new THREE.Vector4((s.x + PAD) / width, (s.y + PAD) / height, s.w / width, (s.h - PAD * 2) / height);
    }),
    // uv width of a picture's content (the pictures of a strip are s.w apart)
    content: models.map((m, i) => (layout.strips[i].w - PAD * 2) / width),
    sizes: models.map((m, i) => new THREE.Vector2((layout.strips[i].w - PAD * 2) / layout.ppm, (layout.strips[i].h - PAD * 2) / layout.ppm)),
  };
}

const IMPOSTOR_VERTEX_PARS = `
  attribute vec4 aTree;  // x, y, z, scale
  attribute vec4 aTreeB; // turn (0..1), model / 255, tint, how deep in a wood
  attribute vec2 aTreeC; // the way out of the wood
  uniform vec3 uEye;
  uniform vec2 uLod;
  uniform vec4 uStrip[ ${NV} ];  // uv of the first picture's lower left corner, uv step to the next picture, uv height
  uniform vec3 uPicture[ ${NV} ]; // metres a picture is wide and high, uv width of a picture
  ${WIND_GLSL}
  // corner (x: -0.5..0.5, y: 0..1) of picture k of a strip, mirrored for the views from behind
  vec2 impostorUv( vec4 strip, float wide, float k, vec2 corner ) {
    float kk = mod( k, ${VIEWS}.0 );
    float u = k < ${VIEWS}.0 - 0.5 ? corner.x + 0.5 : 0.5 - corner.x;
    return strip.xy + vec2( kk * strip.z + u * wide, corner.y * strip.w );
  }
  // world x, z of picture k's right-hand and towards-the-viewer axes
  vec4 impostorAxes( float k, float turn ) {
    float a = mod( k, ${VIEWS}.0 ) * ${(Math.PI / VIEWS).toFixed(7)} + turn;
    float flip = k < ${VIEWS}.0 - 0.5 ? 1.0 : - 1.0;
    return vec4( cos( a ), - sin( a ), sin( a ) * flip, cos( a ) * flip );
  }`;

function impostorExtension(uniforms) {
  return {
    uniforms,
    vertexPars: `
      ${IMPOSTOR_VERTEX_PARS}
      varying vec4 vUvAB;
      varying vec4 vAxesA;
      varying vec4 vAxesB;
      varying vec4 vImp;  // weight of the second picture, how much is drawn, tint, how deep in a wood
      varying vec3 vWood; // the way out of the wood, metres below the top`,
    vertexNormal: `
      int model = int( floor( aTreeB.y * 255.0 + 0.5 ) );
      vec3 picture = uPicture[ model ];
      vec2 size = picture.xy * aTree.w;
      vec3 toEye = uEye - aTree.xyz;
      float eyeDist = length( toEye );
      // first the picture fades in over the model, then the model goes
      float lodX = uLod.x * ( 1.0 - ${DEEP} * aTreeB.w );
      float fade = smoothstep( lodX - uLod.y, lodX - uLod.y * 0.5, eyeDist );
      vec2 dir = normalize( toEye.xz + vec2( 1e-4 ) );
      float turn = aTreeB.x * 6.2831853;
      float view = ( atan( dir.x, dir.y ) - turn ) / ${(Math.PI / VIEWS).toFixed(7)};
      float k0 = floor( view );
      float weight = view - k0;
      k0 = mod( k0, ${VIEWS * 2}.0 );
      float k1 = mod( k0 + 1.0, ${VIEWS * 2}.0 );
      vUvAB = vec4( impostorUv( uStrip[ model ], picture.z, k0, position.xy ), impostorUv( uStrip[ model ], picture.z, k1, position.xy ) );
      vAxesA = impostorAxes( k0, turn );
      vAxesB = impostorAxes( k1, turn );
      vImp = vec4( weight, fade, aTreeB.z, aTreeB.w );
      vWood = vec3( aTreeC, ( 1.0 - position.y ) * size.y );
      vec3 cardPos = aTree.xyz + vec3( dir.y, 0.0, - dir.x ) * ( position.x * size.x ) + vec3( 0.0, position.y * size.y, 0.0 );
      cardPos += treeLean( position.y * size.y, aTree.xyz );
      if ( fade <= 0.0 ) cardPos = aTree.xyz;
      objectNormal = vec3( 0.0, 1.0, 0.0 );`,
    vertexMain: 'transformed = cardPos;',
    fragmentPars: `
      uniform sampler2D uImpNormal;
      uniform vec2 uAtlasSize;
      uniform float uMsaa;
      uniform float uShadowReach;
      varying vec4 vUvAB;
      varying vec4 vAxesA;
      varying vec4 vAxesB;
      varying vec4 vImp;
      varying vec3 vWood;
      float impLod;
      float impOpen;
      float impThin;
      float impWood;
      ${DITHER_GLSL}
      ${WOOD_GLSL}`,
    fragmentColor: `
      {
        // which size of the pictures to read: not so small that neighbours run into each other
        vec2 px = vUvAB.xy * uAtlasSize;
        vec2 dx = dFdx( px );
        vec2 dy = dFdy( px );
        impLod = clamp( 0.5 * log2( max( dot( dx, dx ), dot( dy, dy ) ) ), 0.0, 3.5 );
        vec4 c = mix( textureLod( map, vUvAB.xy, impLod ), textureLod( map, vUvAB.zw, impLod ), vImp.x );
        diffuseColor.rgb = treeTint( c.rgb, vImp.z );
        // far away a crown is closed: let fewer pixels drop out
        diffuseColor.a = c.a * ( 1.15 + 0.3 * impLod );
      }`,
    fragmentSurface: 'lodFade( vImp.y, uMsaa, diffuseColor.a );',
    fragmentNormal: `
      {
        vec4 na = textureLod( uImpNormal, vUvAB.xy, impLod );
        vec4 nb = textureLod( uImpNormal, vUvAB.zw, impLod );
        vec2 a2 = na.xy * 2.0 - 1.0;
        vec2 b2 = nb.xy * 2.0 - 1.0;
        float az = sqrt( max( 1.0 - dot( a2, a2 ), 0.0 ) );
        float bz = sqrt( max( 1.0 - dot( b2, b2 ), 0.0 ) );
        vec3 wa = vec3( vAxesA.x * a2.x + vAxesA.z * az, a2.y, vAxesA.y * a2.x + vAxesA.w * az );
        vec3 wb = vec3( vAxesB.x * b2.x + vAxesB.z * bz, b2.y, vAxesB.y * b2.x + vAxesB.w * bz );
        normal = normalize( ( viewMatrix * vec4( mix( wa, wb, vImp.x ), 0.0 ) ).xyz );
        impOpen = mix( na.b, nb.b, vImp.x );
        // light comes through a crown only where it is thin: at its rim as seen from here
        float rim = 1.0 - mix( az, bz, vImp.x );
        impWood = mix( na.a, nb.a, vImp.x ); // none of it comes through wood
        impThin = impWood * rim * rim;
      }`,
    fragmentMaterial: FOLIAGE_MATERIAL,
    fragmentLight: `
      {
        vec2 wl = woodLight( vImp.w, vWood.xy, vWood.z, length( vViewPosition ), SUN_DIR, uShadowReach );
        float open = impOpen * wl.x;
        float thin = impThin;
        vec3 through = vec3( 1.2, 1.1, 0.35 );
        float glow = 0.09;
        // the model shades itself leaf by leaf; its picture can only guess: the deeper in, the likelier
        float self = mix( 0.2, 1.0, smoothstep( 0.4, 1.0, impOpen ) ) * mix( 0.1, 1.0, smoothstep( 0.02, 0.2, impWood ) );
        reflectedLight.directDiffuse *= self;
        reflectedLight.directSpecular *= self;
        ${LIGHT_GLSL}
      }`,
  };
}

/** Shadows of the pictures: they turn to face the sun instead of the camera. */
function impostorDepthMaterial(uniforms, map) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  m.map = map;
  m.alphaTest = 0.5;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${IMPOSTOR_VERTEX_PARS}\nuniform float uGeomMaps;\nvarying vec2 vImpUv;`)
      .replace(
        '#include <begin_vertex>',
        `
        int model = int( floor( aTreeB.y * 255.0 + 0.5 ) );
        vec3 picture = uPicture[ model ];
        vec2 size = picture.xy * aTree.w;
        // the shadow camera looks along the sun's rays
        vec2 dir = normalize( vec2( viewMatrix[ 0 ][ 2 ], viewMatrix[ 2 ][ 2 ] ) + vec2( 1e-4 ) );
        float turn = aTreeB.x * 6.2831853;
        float k = mod( floor( ( atan( dir.x, dir.y ) - turn ) / ${(Math.PI / VIEWS).toFixed(7)} + 0.5 ), ${VIEWS * 2}.0 );
        vImpUv = impostorUv( uStrip[ model ], picture.z, k, position.xy );
        vec3 transformed = aTree.xyz + vec3( dir.y, 0.0, - dir.x ) * ( position.x * size.x ) + vec3( 0.0, position.y * size.y, 0.0 );
        transformed += treeLean( position.y * size.y, aTree.xyz );
        // maps that hold the models need no picture of a tree whose model is out
        bool modelsHere = 1.0 / projectionMatrix[ 0 ][ 0 ] < uGeomMaps;
        if ( modelsHere && distance( uEye, aTree.xyz ) < uLod.x * ( 1.0 - ${DEEP} * aTreeB.w ) - uLod.y * 0.5 ) transformed = aTree.xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vImpUv;')
      .replace('#include <map_fragment>', 'diffuseColor.a = texture2D( map, vImpUv ).a * 1.3;');
  };
  m.customProgramCacheKey = () => 'tree-impostor-depth';
  return m;
}

// --- the kit ------------------------------------------------------------------------------------

/**
 * Everything needed to draw trees:
 *   models[i]            { species, near: { leaves, bark }, far: { leaves, bark }, height, radius, trunkRadius, triangles }
 *   leafMaterial(i, lod) / barkMaterial(i)      materials for model i (lod: 0 close, 1 further off)
 *   leafDepth, barkDepth                        materials for their shadows
 *   impostors            { material, depthMaterial, sizes[i] (metres), … }
 */
export async function loadTreeKit(renderer, { anisotropy = 8 } = {}) {
  anisotropy = Math.min(anisotropy, renderer.capabilities.getMaxAnisotropy());
  const barkNames = ['lime', 'beech', 'apple', 'spruce'];
  const [atlas, ...barkList] = await Promise.all([loadVegAtlas('leaf', { anisotropy }), ...barkNames.map((n) => loadBark(n, { anisotropy }))]);
  const barks = Object.fromEntries(barkNames.map((n, i) => [n, barkList[i]]));
  const kit = { atlas, barks, uniforms: TREE_UNIFORMS };

  kit.models = MODELS.map(([species, seed]) => ({ species, ...generateTree(species, seed, atlas.tiles) }));

  // leaves: one material per kind of tree and version of the model
  kit.leafUniforms = {};
  const leafMaterials = {};
  for (const [name, look] of Object.entries(LOOKS)) {
    kit.leafUniforms[name] = {};
    leafMaterials[name] = [0, 1].map((lod) => {
      const uniforms = {
        ...TREE_UNIFORMS,
        uLeafNormal: { value: atlas.normal },
        uLook: { value: new THREE.Vector4(look.sat, look.crown[lod], look.gloss, look.thin) },
        uTint: { value: new THREE.Vector3(...look.tint) },
        uThrough: { value: new THREE.Vector3(...look.through) },
      };
      kit.leafUniforms[name][lod ? 'far' : 'near'] = uniforms;
      const m = new THREE.MeshStandardMaterial({ map: atlas.map, alphaTest: 0.5, alphaToCoverage: true, side: THREE.DoubleSide, roughness: look.gloss, metalness: 0 });
      return extendMaterial(m, leafExtension(uniforms, lod === 1), lod ? 'tree-leaves-far' : 'tree-leaves');
    });
  }
  const barkMaterials = {};
  for (const name of barkNames) {
    const b = barks[name];
    const m = new THREE.MeshStandardMaterial({ map: b.map, normalMap: b.normalMap, roughness: 0.92, metalness: 0, alphaToCoverage: true });
    m.normalScale.set(1.2, 1.2);
    barkMaterials[name] = extendMaterial(m, barkExtension({ ...TREE_UNIFORMS, uBarkTint: { value: new THREE.Vector3(...BARK_TINT[name]) } }), 'tree-bark');
  }
  kit.leafMaterial = (i, lod) => leafMaterials[lookOf(kit.models[i].species)][lod];
  kit.barkMaterial = (i) => barkMaterials[kit.models[i].bark];
  kit.leafDepth = modelDepthMaterial(true, atlas.map);
  kit.leafDepthTurn = modelDepthMaterial(true, atlas.map, true);
  kit.barkDepth = modelDepthMaterial(false);

  // the mean colour of each model's foliage, as its material shows it
  for (const m of kit.models) {
    const look = LOOKS[lookOf(m.species)];
    const tile = atlas.tiles[`${lookOf(m.species) === 'spruce' ? 'spruce' : { lime: 'lime', beech: 'beech', apple: 'apple', bush: 'lime', shrub: 'beech' }[m.species]}_bough1`];
    const lin = tile.mean.map((v) => Math.pow(v, 2.2));
    const l = lin[0] * 0.25 + lin[1] * 0.65 + lin[2] * 0.1;
    m.mean = lin.map((v, k) => (l + (v - l) * look.sat) * look.tint[k]);
  }

  const baked = bakeImpostors(renderer, kit.models, kit);
  const impostorUniforms = {
    ...TREE_UNIFORMS,
    uImpNormal: { value: baked.normal },
    uAtlasSize: { value: new THREE.Vector2(baked.width, baked.height) },
    uStrip: { value: baked.strips },
    uPicture: { value: baked.sizes.map((s, i) => new THREE.Vector3(s.x, s.y, baked.content[i])) },
  };
  const material = extendMaterial(
    new THREE.MeshStandardMaterial({ map: baked.colour, alphaTest: 0.5, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.8, metalness: 0 }),
    impostorExtension(impostorUniforms),
    'tree-impostors',
  );
  // A picture is flat, and the shadow it casts is another flat picture through the same trunk: it must
  // not shade itself with that. So it looks its shadow up from a crown's width nearer the sun, where
  // only other trees can be in the way.
  const extended = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    extended(shader, renderer);
    shader.vertexShader = shader.vertexShader.replace(
      '#include <fog_vertex>',
      `#include <fog_vertex>
      #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
        for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {
          vDirectionalShadowCoord[ i ].z -= size.x * 0.6 / directionalLightShadows[ i ].shadowIntensity;
        }
      #endif`,
    );
  };
  kit.impostors = { ...baked, uniforms: impostorUniforms, material, depthMaterial: impostorDepthMaterial(impostorUniforms, baked.colour) };
  return kit;
}
