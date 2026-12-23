// The road you can see: a ribbon of asphalt with its verges and grassy banks,
// cut into stretches so that only the visible ones are drawn.
import { THREE } from '../three.js';
import { extendMaterial } from '../render/extend.js';
import { GROUND_GLSL, GROUND_UNIFORMS, LAYERS } from './ground.js';
import { ROAD, WORLD, START_NEAR } from './layout.js';
import { WEAR, makeWearTexture } from './roadwear.js';

// Lateral positions of the ribbon's vertices (metres, positive = left).
const PROFILE = [-ROAD.skirt, -ROAD.shoulder, -3.7, -ROAD.halfWidth, -1.6, 0, 1.6, ROAD.halfWidth, 3.7, ROAD.shoulder, ROAD.skirt];
const STRETCH = 48; // road samples per mesh

const hw = ROAD.halfWidth.toFixed(2);

const OLD = LAYERS.indexOf('oldroad');
const DIRT = LAYERS.indexOf('dirt');

const f1 = (v) => v.toFixed(3);

const ASPHALT = {
  // uWear: where the damage texture's first repeat begins (metres along the lap), the length of a repeat, repeats per lap
  uniforms: { ...GROUND_UNIFORMS, uDash: { value: 18 }, uWearMap: { value: null }, uWear: { value: new THREE.Vector4(0, WEAR.length, 2, 0) } },
  vertexPars: 'varying vec3 vWPos;\nvarying vec2 vRoad;',
  vertexMain: 'vWPos = position;\nvRoad = uv;',
  fragmentPars: `
    varying vec3 vWPos;
    varying vec2 vRoad;
    uniform float uDash;
    uniform sampler2D uAsphaltColour;
    uniform sampler2D uAsphaltSurface;
    uniform vec4 uAsphalt;
    uniform sampler2D uWearMap;
    uniform vec4 uWear;
    ${GROUND_GLSL}
    vec2 roadTilt = vec2( 0.0 );
    float roadRough = 0.9;
    float roadSpecular = 1.0;
    float roadScatter = 1.0;
    float lineMask( float d, float halfWidth ) {
      float aa = fwidth( d ) * 0.7;
      return 1.0 - smoothstep( halfWidth - aa, halfWidth + aa, abs( d ) );
    }
    // How much of a pixel a line covers that lies within halfWidth of where the distance dist is nought.
    // Far away, where the line is thinner than a pixel, it fades instead of breaking up into dots.
    float thinLine( float dist, float halfWidth ) {
      float px = max( fwidth( dist ), 1e-4 );
      return clamp( ( halfWidth - dist ) / px + 0.5, 0.0, 1.0 ) * min( 1.0, 3.0 * halfWidth / px );
    }
    #define ROAD_STONES 1
    // (between the texels of the damage texture a line's distance never quite reaches nought: about a third of a texel is taken off)
    #define WEAR_BIAS 0.0047
    vec3 hash32( vec2 p ) {
      vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.103, 0.0973 ) );
      p3 += dot( p3, p3.yxz + 33.33 );
      return fract( ( p3.xxy + p3.yzz ) * p3.zyx );
    }
    // Single stones lying in a surface: broken ones, longer than wide, with a corner knocked off, each a
    // low dome. q: the place, in cells of the stones' size; w: fwidth( q ), taken where every pixel passes;
    // presence: how many of the cells hold a stone; small: how many of the stones are small ones.
    struct Stones {
      float cover; // how much of the pixel is stone
      float id;    // a number of the stone's own, 0..1
      vec2 slope;  // which way its face slopes here
      float gap;   // distance to the nearest stone's rim, in cells (negative inside it)
      float sharp; // 1 from close by; 0 where the stones are as small as the pixels and only their mean is left
    };
    Stones aggregate( vec2 q, vec2 w, float presence, float small ) {
      Stones st;
      st.cover = 0.0; st.id = 0.5; st.slope = vec2( 0.0 ); st.gap = 1.0; st.sharp = 0.0;
      vec2 i = floor( q );
      vec2 f = q - i;
      float best = 1e3;
      vec2 dir = vec2( 1.0, 0.0 );
      for ( int y = -1; y <= 1; y ++ ) {
        for ( int x = -1; x <= 1; x ++ ) {
          vec2 o = vec2( float( x ), float( y ) );
          vec3 h = hash32( i + o );
          vec2 v = f - o - 0.2 - 0.6 * h.xy;
          float ang = h.z * 6.2832;
          vec2 e = vec2( cos( ang ), sin( ang ) );
          vec2 u = vec2( dot( v, e ) * ( 1.25 + 0.7 * h.x ), dot( v, vec2( - e.y, e.x ) ) );
          float k = fract( h.z * 7.13 );
          float r = ( 0.13 + 0.4 * pow( k, 1.0 + 2.5 * small ) ) * step( fract( h.x * 5.37 + h.y * 3.11 ), presence );
          // (a block, one corner cut off, its edges rounded)
          float sd = max( max( max( abs( u.x ), abs( u.y ) ), abs( u.x + u.y * ( h.y - 0.5 ) * 2.0 ) * 0.85 + ( u.x + u.y ) * 0.25 ), length( u ) * 0.86 ) - r;
          if ( sd < best ) {
            best = sd;
            st.id = fract( h.x * 13.7 + h.z );
            st.slope = v / max( r, 0.1 );
            dir = v;
          }
        }
      }
      float px = max( dot( abs( normalize( dir + 1e-5 ) ), w ) * 1.1, 1e-3 );
      st.sharp = 1.0 - smoothstep( 0.3, 0.85, px );
      st.cover = clamp( 0.5 - best / px, 0.0, 1.0 );
      st.gap = best;
      return st;
    }`,
  fragmentColor: `
    {
      float camDist = length( vViewPosition );
      float d = vRoad.x;
      float s = vRoad.y;
      float a = abs( d );
      vec2 ruv = vec2( d, s );
      vec4 n1 = texture2D( uDetail, ruv * 0.93 );
      vec4 n2 = texture2D( uDetail, ruv * 0.083 + 0.21 );
      vec4 n3 = texture2D( uDetail, vec2( d * 0.19, s * 0.0127 ) );
      float close = 1.0 - smoothstep( 20.0, 60.0, camDist );
      vec2 stoneW = fwidth( vWPos.xz );
      // (grit, for what the eye meets from a metre away)
      float near = 1.0 - smoothstep( 6.0, 14.0, camDist );
      vec4 n0 = texture2D( uDetail, vWPos.xz * 5.7 );

      // the edge of the asphalt has broken away in bites, large and small
      float ragged = ( smoothstep( 0.3, 0.7, n1.r ) - 0.5 ) * 0.2 + ( n2.r - 0.5 ) * 0.3 + ( ( n2.a - 0.3 ) * 0.05 + ( n1.b - 0.5 ) * 0.07 ) * close
        + ( smoothstep( 0.35, 0.65, n0.r ) - 0.5 ) * 0.07 * near;
      float onAsphalt = 1.0 - smoothstep( ${hw} - 0.02, ${hw} + 0.02, a + ragged );

      // scanned asphalt: old and sun-bleached, its stone chips showing. A second,
      // larger and turned copy hides the repetition of the first.
      vec2 auv = vWPos.xz * uAsphalt.a;
      const mat2 turned = mat2( 0.731, - 0.682, 0.682, 0.731 );
      vec3 scan = texture2D( uAsphaltColour, auv ).rgb * uAsphalt.rgb;
      vec3 scan2 = texture2D( uAsphaltColour, turned * auv * 0.23 ).rgb * uAsphalt.rgb;
      vec3 surface = texture2D( uAsphaltSurface, auv ).rgb;
      // (the scanned road is a brown one, ours is grey: its light and dark are kept, and only
      // a little of its colour; and the stones stand out from the binder more than in the scan)
      float chips = dot( scan, vec3( 0.3, 0.5, 0.2 ) );
      scan = mix( vec3( chips ), scan, 0.3 ) * mix( 1.0, chips, 0.46 );
      scan2 = mix( vec3( dot( scan2, vec3( 0.3, 0.5, 0.2 ) ) ), scan2, 0.3 );
      vec3 asphalt = vec3( 0.1715, 0.1587, 0.1322 ) * scan * mix( vec3( 1.0 ), scan2, 0.5 );
      // (its light and dark patches are faint and run along the road: across it, from a low eye, they would read as smears)
      asphalt *= ( 0.91 + 0.18 * n2.r ) * ( 0.93 + 0.14 * n3.g );
      vec2 tilt = ( surface.xy * 2.0 - 1.0 ) * 1.1;
      float rough = surface.z - 0.05;

      // stretches of an older surface, bleached greyer and paler
      float aged = smoothstep( 0.44, 0.64, n3.g + ( n2.b - 0.5 ) * 0.08 );
      vec3 old = texture( uLayerColour, vec3( ruv / 3.0, ${OLD}.0 ) ).rgb * uLayer[ ${OLD} ].rgb;
      asphalt = mix( asphalt, vec3( 0.1825, 0.1725, 0.1484 ) * old * mix( vec3( 1.0 ), scan2, 0.5 ), aged * 0.6 );
      // long patches of newer, darker surfacing with a sharp edge
      float resurfaced = smoothstep( 0.6, 0.63, n3.r ) * step( 0.0, d * ( n3.b - 0.5 ) );
      asphalt *= 1.0 - 0.22 * resurfaced;
      rough -= 0.06 * resurfaced;

      // wheel tracks: the binder is worn off the stones there, and the stones polished
      float track = smoothstep( 0.5, 0.12, abs( abs( a - 1.6 ) - 0.78 ) );

      // the coarse stones of the mix, worn pale and standing a little proud of the binder
      float crumbling = smoothstep( ${hw} - 0.19, ${hw} - 0.02, a + ragged + ( n1.b - 0.5 ) * 0.1 );
      vec2 sunSide = normalize( uSunDir.xz + 1e-5 );
      float stoneTex = 0.0;
      #if ROAD_STONES
      if ( onAsphalt > 0.0 && camDist < 30.0 ) {
        // (a fine, dense mix: most stones the size of a fingernail)
        Stones mixStones = aggregate( vWPos.xz * 46.0, stoneW * 46.0, 0.85, 0.3 );
        float sharp = mixStones.sharp * ( 1.0 - smoothstep( 20.0, 30.0, camDist ) );
        float stone = mix( 0.17, mixStones.cover, sharp );
        float stoneShown = mixStones.cover * sharp;
        stoneTex = stoneShown;
        // (at the broken edge and in the tracks they stand out more)
        float proud = 1.0 + 0.5 * crumbling + 0.2 * track;
        asphalt *= mix( 1.0 - 0.22 * proud, ( 1.0 + 0.88 * proud ) * mix( 1.0, 0.6 + 0.8 * mixStones.id, sharp ), stone );
        // (and the binder between them is pitted)
        asphalt *= 1.0 - 0.3 * ( 1.0 - stoneShown ) * ( n0.b - 0.5 ) * near;
        tilt = tilt * ( 1.0 - 0.5 * stoneShown ) + mixStones.slope * ( 0.5 * stoneShown );
        // (and here and there a bigger one, pale where the wheels have polished it)
        if ( camDist < 16.0 ) {
          Stones big = aggregate( vWPos.xz * 27.0 + 7.7, stoneW * 27.0, 0.11, 0.0 );
          float bigShown = big.cover * big.sharp * ( 1.0 - smoothstep( 10.0, 16.0, camDist ) );
          float bigTone = fract( big.id * 5.3 );
          asphalt = mix( asphalt, asphalt * ( bigTone < 0.75 ? 1.5 + 1.3 * bigTone : 0.55 ) * ( 1.0 + 0.25 * dot( big.slope, sunSide ) ), bigShown * 0.85 );
          tilt = mix( tilt, big.slope * 0.6, bigShown );
          stoneTex = max( stoneTex, bigShown );
        }
      }
      #endif

      // --- what the years have done to it (drawn once, roadwear.js): the texture repeats along the
      // road; every other repeat lies the other way round, and each shows only some of its damage
      vec2 wuv = vec2( d / ${f1(WEAR.width)} + 0.5, ( s - uWear.x ) / uWear.y );
      vec2 wdx = dFdx( wuv );
      vec2 wdy = dFdy( wuv );
      float repeat = floor( wuv.y );
      if ( mod( repeat, 2.0 ) > 0.5 ) wuv = vec2( 1.0 - wuv.x, - wuv.y );
      vec4 wear = textureGrad( uWearMap, wuv, wdx, wdy );
      float repeatId = mod( repeat, uWear.z );
      vec4 pick = fract( textureLod( uDetail, vec2( repeatId * 0.3713 + 0.17, repeatId * 0.0917 + 0.43 ), 0.0 ) * vec4( 17.0, 29.0, 23.0, 31.0 ) );
      float hero = 1.0 - step( 0.5, abs( repeat ) ); // the repeat at the start line shows all it has
      float part = texture2D( uDetail, ruv * vec2( 0.11, 0.031 ) + pick.xy ).r;

      // repairs: newer asphalt let into the old, finer and darker, its joint sealed with tar
      float pd = ( wear.b - 0.5 ) * ${f1(2 * WEAR.patch)} + ( n1.r - 0.5 ) * 0.016;
      // (each of a repeat's three repairs is there or not by itself: about one to every fifty metres of road)
      float zone = floor( fract( wuv.y ) * ${f1(WEAR.length)} / 11.0 );
      float showPatch = max( hero, step( 0.76, fract( pick.z * ( 3.7 + 5.9 * zone ) + zone * 0.37 ) ) ) * ( 1.0 - smoothstep( 90.0, 160.0, camDist ) );
      float fresh = clamp( pd / max( fwidth( pd ), 1e-4 ) + 0.5, 0.0, 1.0 ) * showPatch;
      // (the joint was poured with tar by hand: a band two fingers wide, with blobs where the can lingered)
      float joint = thinLine( abs( pd ), 0.011 + 0.01 * n1.g + 0.013 * smoothstep( 0.55, 0.8, n1.b ) ) * showPatch * ( 1.0 - smoothstep( 45.0, 100.0, camDist ) );
      // (the repair has weathered too: the same stones as the road's, in a darker, bluer binder; paler
      // where the wheels have worn it, and its rim has settled and holds the dirt)
      vec3 repair = vec3( 0.075, 0.073, 0.075 ) * scan * mix( vec3( 1.0 ), scan2, 0.5 ) * ( 0.78 + 0.44 * n1.b ) * ( 0.9 + 0.2 * n2.r ) * ( 0.87 + 0.26 * n0.b ) * ( 1.0 + 0.5 * stoneTex );
      repair *= ( 1.0 + 0.3 * track ) * ( 1.0 - 0.22 * ( 1.0 - smoothstep( 0.0, 0.1, pd ) ) );
      asphalt = mix( asphalt, repair, fresh * ( 0.85 + 0.15 * n2.b ) );
      rough += 0.05 * fresh;
      tilt *= 1.0 - 0.4 * fresh;

      asphalt *= 1.0 - 0.1 * track;
      rough -= 0.1 * track;
      // drips of oil between the tracks
      asphalt *= 1.0 - 0.12 * smoothstep( 0.55, 0.1, abs( a - 1.6 ) ) * smoothstep( 0.4, 0.7, n2.a + n1.r * 0.4 );

      // where the surface is old, the wheel tracks have broken up into a net of fine cracks
      float showNet = max( hero, smoothstep( 0.4, 0.7, aged * 0.6 + pick.w * 0.5 ) ) * close;
      float net = thinLine( max( wear.a * ${f1(WEAR.net)} - WEAR_BIAS, 0.0 ), 0.0026 + 0.003 * n1.g ) * showNet;
      float brokenUp = ( 1.0 - smoothstep( 0.25, 0.95, wear.a ) ) * showNet;
      asphalt *= 1.0 - 0.14 * brokenUp;
      asphalt = mix( asphalt, vec3( 0.02, 0.018, 0.016 ), net * 0.8 );

      // (looking down, one sees into the dark hollows between the stones; at a flat angle only their
      // pale, worn tops: a road is lighter in the distance than at one's feet)
      float facing = clamp( ( cameraPosition.y - vWPos.y ) / camDist, 0.0, 1.0 );
      asphalt *= mix( 0.95, 0.65, smoothstep( 0.0, 0.24, facing ) );

      // dust and soil washed in from the fields along the edges
      float dusty = smoothstep( ${hw} - 1.0, ${hw}, a + ( n2.r - 0.5 ) * 0.5 ) * ( 0.25 + 0.5 * n2.b );
      asphalt = mix( asphalt, vec3( 0.2, 0.178, 0.145 ) * ( 0.6 + 0.8 * scan.g ), dusty * 0.5 );

      // in the woods: damp shade, and needles and leaves gathering along the edges
      float wood = smoothstep( 0.42, 0.6, texture2D( uMapFar, vWPos.xz / ${WORLD.size.toFixed(1)} + 0.5 ).a );
      asphalt *= 1.0 - 0.14 * wood;
      float litter = wood * smoothstep( ${hw} - 1.7, ${hw} - 0.2, a + ( n2.r - 0.5 ) * 1.4 ) * smoothstep( 0.3, 0.6, n1.g + n2.b * 0.5 );
      asphalt = mix( asphalt, vec3( 0.17, 0.115, 0.065 ) * ( 0.55 + 0.9 * n1.b ), litter * 0.75 );
      rough = mix( rough, 0.95, litter * 0.75 );

      // markings, worn by the years: the paint stays in the hollows between the stones
      // (flaked off in patches, and thin where the stones stand proud); a repair has none
      float flaked = smoothstep( 0.34, 0.6, n2.b * 0.62 + n1.r * 0.42 + ( n3.r - 0.5 ) * 0.3 );
      float wearOff = mix( 0.12, 1.0, flaked ) * smoothstep( 0.5, 1.0, chips + n1.b * 0.45 );
      float dash = step( fract( s / uDash ), 1.0 / 3.0 );
      // (and chipped along its edges, in small bites and a few larger ones)
      // (each edge by itself: bites on both sides at once would make a line of beads)
      float biteOut = ( smoothstep( 0.5, 0.8, n0.g ) * 0.011 + smoothstep( 0.62, 0.85, n1.b ) * 0.022 ) * close;
      float biteIn = ( smoothstep( 0.5, 0.8, n0.r ) * 0.011 + smoothstep( 0.6, 0.85, n1.r * 0.6 + n2.a * 0.5 ) * 0.022 ) * close;
      float dashD = d + ( n1.g - 0.5 ) * 0.012;
      float edgeD = a - ( ${hw} - 0.3 ) + ( n1.g - 0.5 ) * 0.012;
      float marks = lineMask( dashD, 0.072 - ( dashD > 0.0 ? biteOut : biteIn ) ) * dash + lineMask( edgeD, 0.096 - ( edgeD > 0.0 ? biteOut : biteIn ) );
      marks *= mix( 0.8, 0.22 + 0.78 * wearOff, close ) * ( 1.0 - fresh );
      asphalt = mix( asphalt, vec3( 0.49, 0.42, 0.325 ) * ( 0.72 + 0.28 * chips ) * ( 0.85 + 0.3 * n2.r ), marks );
      rough = mix( rough, 0.62, marks * 0.8 );
      tilt *= 1.0 - 0.6 * marks;

      // cracks: they wander, fork and thin out; some have been poured with tar, which shines
      float showCracks = max( hero, smoothstep( 0.3, 0.46, part + ( pick.x - 0.5 ) * 0.5 ) ) * ( 1.0 - fresh ) * ( 1.0 - smoothstep( 45.0, 110.0, camDist ) );
      float cd = max( wear.r * ${f1(WEAR.crack)} - WEAR_BIAS, 0.0 );
      float cw = ( 0.003 + 0.006 * n1.r ) * ( 0.6 + 0.8 * n2.b ) * ( 0.55 + 0.9 * n0.g );
      float crack = thinLine( cd, cw ) * showCracks;
      // (thick paint bridges a crack: on a marking it shows only in places)
      crack *= 1.0 - marks * mix( 0.5, 1.0, smoothstep( 0.35, 0.6, n0.b ) );
      // (an open crack is a dark line with a crumbled lip; dirt and damp darken the surface beside it)
      float lip = thinLine( cd, cw + 0.008 ) * showCracks * close;
      float stain = ( 1.0 - smoothstep( 0.0, 0.04 + 0.03 * n1.g, cd ) ) * showCracks;
      asphalt *= 1.0 - 0.24 * stain * stain * ( 1.0 - 0.6 * marks );
      asphalt = mix( asphalt * ( 1.0 + 0.12 * ( lip - crack ) ), vec3( 0.034, 0.031, 0.028 ), crack * 0.88 );
      float showSeals = max( ( 1.0 - hero ) * step( 0.55, pick.y ), hero * smoothstep( 0.25, 0.4, d ) ) * ( 1.0 - fresh ) * ( 1.0 - smoothstep( 60.0, 140.0, camDist ) );
      float seal = thinLine( max( wear.g * ${f1(WEAR.seal)} - WEAR_BIAS, 0.0 ), 0.015 + 0.012 * n1.g + 0.006 * n2.a ) * showSeals;
      // the joint between the two strips the road was laid in runs beside the centre line: poured with
      // tar on some stretches, and worn through in places
      float centreJoint = thinLine( abs( d - 0.15 - ( n2.g - 0.5 ) * 0.06 ), 0.011 + 0.009 * n1.g )
        * max( hero, smoothstep( 0.42, 0.56, n3.b + ( pick.y - 0.5 ) * 0.3 ) ) * ( 1.0 - fresh ) * ( 1.0 - smoothstep( 60.0, 140.0, camDist ) );
      seal = max( seal, centreJoint * ( 0.35 + 0.65 * smoothstep( 0.3, 0.55, n1.b + n2.a * 0.3 ) ) );
      // (tar: black when new, grey with dust after a few summers; it shines where the tyres keep it clean)
      asphalt = mix( asphalt, vec3( 0.03, 0.03, 0.032 ) * ( 0.7 + 0.6 * n1.b ), max( seal, joint ) * 0.88 );
      // (old tar is dusty and matt: smooth and shining it would mirror the sky, and read as a chalk line)
      rough = mix( rough, 0.62, seal );
      tilt *= 1.0 - max( 0.8 * seal, 0.45 * joint );

      // what is left of the asphalt at its broken edge is crumbling: dark, rough, dirt in its hollows
      asphalt *= 1.0 - 0.36 * crumbling * ( 0.35 + 1.3 * n1.b );
      asphalt = mix( asphalt, vec3( 0.14, 0.104, 0.07 ) * ( 0.6 + 0.8 * n0.b ), crumbling * smoothstep( 0.42, 0.62, n0.g * 0.6 + n1.r * 0.45 ) * 0.7 * close );
      rough += 0.1 * crumbling;
      tilt *= 1.0 + 0.8 * crumbling;

      // then a shoulder of trodden earth and gravel, then the field
      Ground g = groundAt( vWPos, camDist );
      vec2 gx = dFdx( vWPos.xz );
      vec2 gy = dFdy( vWPos.xz );
      vec3 stones;
      vec3 stoneSurface;
      groundLayer( ${DIRT}, vWPos.xz, gx, gy, stones, stoneSurface );
      // (dry earth with stones trodden into it; paler where the wheels of those who pull over run)
      vec3 shoulder = vec3( 0.128, 0.089, 0.058 ) * stones * mix( 1.0, dot( stones, vec3( 0.34 ) ), 0.35 ) * ( 0.72 + 0.5 * n1.a ) * ( 0.85 + 0.3 * n2.g );
      shoulder *= 1.0 + ( n0.b - 0.5 ) * 0.8 * near;
      // (trodden, but not flat: the low sun finds every lump)
      stoneSurface.xy += ( n0.rg - 0.5 ) * ( 0.7 * near );
      shoulder *= 1.0 + 0.22 * ( 1.0 - smoothstep( 0.12, 0.34, abs( a - ${hw} - 0.42 + ( n2.b - 0.5 ) * 0.2 ) ) );
      // chippings thrown out of the lanes lie on it, thickest against the asphalt and thinning out
      // towards the grass: dusty like the earth, some pale, some dark, each in a little shade of its own
      float off = a - ${hw} + ragged;
      float thick = 1.0 - smoothstep( 0.05, 1.0, off + ( n2.g - 0.5 ) * 0.6 );
      float resolved = 0.0;
      #if ROAD_STONES
      if ( onAsphalt < 1.0 && off < 1.6 && camDist < 26.0 ) {
        Stones gravel = aggregate( vWPos.xz * 34.0 + 17.3, stoneW * 34.0, 0.3 + 0.42 * thick, 0.5 );
        resolved = gravel.sharp * ( 1.0 - smoothstep( 18.0, 26.0, camDist ) );
        float lying = gravel.cover * resolved;
        float kind = fract( gravel.id * 9.7 );
        vec3 chipping = kind < 0.45 ? vec3( 0.237, 0.175, 0.109 ) : ( kind < 0.7 ? vec3( 0.304, 0.256, 0.19 ) : ( kind < 0.88 ? vec3( 0.142, 0.1, 0.065 ) : vec3( 0.086, 0.068, 0.052 ) ) );
        // (each has a side to the sun and a side in its own shade, and lays a little shade on the earth)
        float sunward = dot( normalize( gravel.slope + 1e-5 ), sunSide );
        chipping *= ( 0.7 + 0.6 * gravel.id ) * ( 0.8 + 0.4 * stones.g ) * ( 1.0 + 0.3 * sunward * min( 1.0, length( gravel.slope ) ) );
        shoulder *= 1.0 - 0.62 * ( 1.0 - smoothstep( 0.0, 0.3, gravel.gap ) ) * smoothstep( - 0.2, 0.7, - sunward ) * gravel.sharp;
        shoulder = mix( shoulder, chipping, lying );
        stoneSurface.xy = mix( stoneSurface.xy, gravel.slope * 0.6, lying );
      }
      #endif
      // (too far away to be seen one by one, the chippings still pale the earth they lie on)
      shoulder = mix( shoulder, vec3( 0.219, 0.169, 0.114 ) * ( 0.8 + 0.4 * stones.g ), 0.5 * ( 0.3 + 0.42 * thick ) * ( 1.0 - smoothstep( 1.2, 1.6, off ) ) * ( 1.0 - resolved ) );
      // the asphalt stands a finger above the shoulder: a dark line of shade and dirt under its edge
      shoulder *= 1.0 - 0.6 * ( 1.0 - smoothstep( 0.0, 0.06, off ) );
      // the grass comes in from the bank in tongues and single tufts; where it gives up, last year's
      // blades lie flat and bleached on the earth
      // (the green of the sward begins where the plants stand thick, veg-cover.js: nearer the road the
      // earth shows between the single tufts)
      float creep = ( n2.g - 0.5 ) * 0.6 + ( n1.g - 0.5 ) * 0.5 + ( n1.a - 0.3 ) * 0.25;
      float grassy = smoothstep( ${hw} + 0.8, ${hw} + 1.35, a + creep );
      float thatch = ( 0.25 + 0.75 * smoothstep( ${hw} + 0.35, ${hw} + 0.85, a + creep + ( n1.r - 0.5 ) * 0.3 ) ) * ( 1.0 - grassy ) * smoothstep( 0.3, 0.55, n1.b * 0.6 + n1.g * 0.5 );
      shoulder = mix( shoulder, vec3( 0.17, 0.142, 0.075 ) * ( 0.6 + 0.8 * n1.b ), thatch * 0.7 );
      vec3 verge = mix( shoulder, g.albedo, grassy );

      diffuseColor.rgb = mix( verge, asphalt, onAsphalt );
      roadTilt = mix( mix( stoneSurface.xy * 1.3, g.tilt, grassy ), tilt, onAsphalt );
      roadRough = mix( mix( stoneSurface.z, g.rough, grassy ), clamp( rough, 0.3, 1.0 ), onAsphalt );
      roadSpecular = mix( 0.55, mix( 0.21, 0.6, track * 0.4 ) * ( 1.0 - 0.7 * max( seal, joint ) ), onAsphalt );
      // a rough surface throws more of a low sun's light back towards the sun than a smooth one would
      // (Oren and Nayar): with the evening sun behind one's back the road lights up
      vec3 toEye = ( cameraPosition - vWPos ) / max( camDist, 1e-3 );
      float cosI = max( uSunDir.y, 0.03 );
      float cosR = max( toEye.y, 0.03 );
      float towardsSun = max( dot( normalize( toEye.xz + 1e-5 ), sunSide ), 0.0 );
      float thrownBack = sqrt( ( 1.0 - cosI * cosI ) * ( 1.0 - cosR * cosR ) ) / max( cosI, cosR );
      roadScatter = mix( min( 1.0 + 0.36 * towardsSun * thrownBack, 2.4 ), 1.0, grassy );
    }`,
  fragmentSurface: 'roughnessFactor = roadRough;',
  fragmentNormal: 'normal = normalize( normal + ( viewMatrix * vec4( roadTilt.x, 0.0, roadTilt.y, 0.0 ) ).xyz );',
  fragmentMaterial: `
    material.specularColor *= roadSpecular;
    material.specularF90 = mix( 0.25, 1.0, clamp( roadSpecular * 2.2 - 0.46, 0.0, 1.0 ) );`,
  fragmentLight: 'reflectedLight.directDiffuse *= roadScatter;',
};

export function buildRoadMeshes(road) {
  const n = road.count;
  const m = PROFILE.length;
  const rings = n + 1; // the last ring repeats the first, with the lap's full length as its distance
  const pos = new Float32Array(rings * m * 3);
  const nor = new Float32Array(rings * m * 3);
  const uv = new Float32Array(rings * m * 2);
  for (let r = 0; r < rings; r++) {
    const i = r % n;
    for (let k = 0; k < m; k++) {
      const d = PROFILE[k];
      const a = Math.abs(d);
      const o = (r * m + k) * 3;
      pos[o] = road.x[i] + road.tz[i] * d;
      pos[o + 2] = road.z[i] - road.tx[i] * d;
      pos[o + 1] = a <= ROAD.shoulder ? road.surface(i, 0, d) : road.surface(i, 0, Math.sign(d) * ROAD.shoulder) - ROAD.skirtDrop;
      uv[(r * m + k) * 2] = d;
      uv[(r * m + k) * 2 + 1] = r * road.step;
    }
  }
  // smooth normals over the whole ribbon (the first and last ring share theirs)
  const A = new THREE.Vector3();
  const B = new THREE.Vector3();
  const C = new THREE.Vector3();
  const add = (o, v) => {
    nor[o] += v.x;
    nor[o + 1] += v.y;
    nor[o + 2] += v.z;
  };
  for (let r = 0; r < n; r++) {
    // the banks (outermost strips) are left out: they take the verge's normal, so
    // that they are lit like the land they merge into
    for (let k = 1; k < m - 2; k++) {
      const a = (r * m + k) * 3;
      const b = (r * m + k + 1) * 3;
      const c = ((r + 1) * m + k) * 3;
      const d = ((r + 1) * m + k + 1) * 3;
      A.fromArray(pos, a);
      B.fromArray(pos, b).sub(A);
      C.fromArray(pos, c).sub(A);
      C.cross(B); // forward x left = up
      add(a, C);
      add(b, C);
      add(c, C);
      add(d, C);
    }
  }
  for (let k = 0; k < m; k++) {
    for (let c = 0; c < 3; c++) {
      const sum = nor[k * 3 + c] + nor[(n * m + k) * 3 + c];
      nor[k * 3 + c] = sum;
      nor[(n * m + k) * 3 + c] = sum;
    }
  }
  for (let r = 0; r < rings; r++) {
    for (let c = 0; c < 3; c++) {
      nor[(r * m) * 3 + c] = nor[(r * m + 1) * 3 + c];
      nor[(r * m + m - 1) * 3 + c] = nor[(r * m + m - 2) * 3 + c];
    }
  }
  for (let o = 0; o < nor.length; o += 3) {
    const l = Math.hypot(nor[o], nor[o + 1], nor[o + 2]) || 1;
    nor[o] /= l;
    nor[o + 1] /= l;
    nor[o + 2] /= l;
  }

  // dashes of the centre line: a whole number of them per lap
  ASPHALT.uniforms.uDash.value = road.length / Math.round(road.length / 18);
  // the damage: an even number of repeats per lap (every other one is turned round), laid so that the
  // stretch drawn for it lies around the car at the start line (weak machines get a coarser texture)
  {
    const layers = GROUND_UNIFORMS.uLayerColour.value;
    const coarse = layers && layers.image && layers.image.width < 1024;
    if (coarse) ASPHALT.fragmentPars = ASPHALT.fragmentPars.replace('#define ROAD_STONES 1', '#define ROAD_STONES 0').replace('#define WEAR_BIAS 0.0047', '#define WEAR_BIAS 0.0095');
    ASPHALT.uniforms.uWearMap.value = makeWearTexture({ scale: coarse ? 0.5 : 1 });
    const repeats = 2 * Math.round(road.length / (2 * WEAR.length));
    const start = road.nearest(START_NEAR[0], START_NEAR[1], {});
    ASPHALT.uniforms.uWear.value.set((start ? start.s : 0) - 14, road.length / repeats, repeats, 0);
  }
  const material = extendMaterial(new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 }), ASPHALT, 'road');
  const group = new THREE.Group();
  group.name = 'road';
  for (let start = 0; start < n; start += STRETCH) {
    const end = Math.min(start + STRETCH, n);
    const count = end - start + 1;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos.slice(start * m * 3, (end + 1) * m * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor.slice(start * m * 3, (end + 1) * m * 3), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv.slice(start * m * 2, (end + 1) * m * 2), 2));
    const idx = [];
    for (let r = 0; r < count - 1; r++) {
      for (let k = 0; k < m - 1; k++) {
        const a = r * m + k;
        const b = a + 1;
        const c = a + m;
        const d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    g.setIndex(idx);
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, material);
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
  return group;
}
