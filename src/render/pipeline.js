// From the lit scene to the picture on screen: multisampled HDR rendering,
// a little bloom around the brightest highlights, then the "camera":
// exposure, film-like tone curve and vignette (the developed picture), and
// last the print: edges smoothed, detail sharpened, a trace of grain.
import { THREE } from '../three.js';

// One triangle that covers the screen, for the passes that work on whole pictures.
const SCREEN_VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';

function screenTriangle() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2));
  return g;
}

const passMaterial = (o) => new THREE.ShaderMaterial({ vertexShader: SCREEN_VERTEX, depthTest: false, depthWrite: false, toneMapped: false, ...o });

// --- bloom ---------------------------------------------------------------------------------------
// What is brighter than the threshold is blurred at five sizes, each half the one before, and
// the blurs are laid back over the picture: light spilling round chrome glints and lamps.
const BLOOM_LEVELS = 5;
const KERNELS = [3, 5, 7, 9, 11];
const LEVEL_WEIGHTS = [1.0, 0.8, 0.6, 0.4, 0.2];
// the threshold in the light of the scene, and the exposure of the sky it was set under (Fair)
const BLOOM_THRESHOLD = 2.2;
const BLOOM_EXPOSURE = 0.78;

const BRIGHT_FRAGMENT = `
  #include <common>
  uniform sampler2D tDiffuse;
  uniform float uThreshold;
  varying vec2 vUv;
  void main() {
    vec4 texel = texture2D( tDiffuse, vUv );
    float keep = smoothstep( uThreshold, uThreshold + 0.01, luminance( texel.rgb ) );
    gl_FragColor = vec4( texel.rgb * keep, 1.0 );
  }`;

const BLUR_FRAGMENT = `
  uniform sampler2D tDiffuse;
  uniform vec2 uStep; // one texel along the direction of this pass
  uniform float uWeights[ KERNEL ];
  varying vec2 vUv;
  void main() {
    float total = uWeights[ 0 ];
    vec3 sum = texture2D( tDiffuse, vUv ).rgb * total;
    for ( int i = 1; i < KERNEL; i ++ ) {
      vec2 o = uStep * float( i );
      sum += ( texture2D( tDiffuse, vUv + o ).rgb + texture2D( tDiffuse, vUv - o ).rgb ) * uWeights[ i ];
      total += 2.0 * uWeights[ i ];
    }
    gl_FragColor = vec4( sum / total, 1.0 );
  }`;

function gaussian(radius) {
  const w = [];
  for (let i = 0; i < radius; i++) w.push((0.39894 * Math.exp((-0.5 * i * i) / (radius * radius))) / radius);
  return w;
}

class Bloom {
  constructor(width, height, { strength = 0.16, radius = 0.55, threshold = BLOOM_THRESHOLD } = {}) {
    this.strength = strength;
    this.radius = radius;
    const target = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.brightTarget = target();
    this.levels = [];
    for (let i = 0; i < BLOOM_LEVELS; i++) {
      this.levels.push({
        across: target(),
        down: target(),
        material: passMaterial({
          defines: { KERNEL: KERNELS[i] },
          uniforms: { tDiffuse: { value: null }, uStep: { value: new THREE.Vector2() }, uWeights: { value: gaussian(KERNELS[i]) } },
          fragmentShader: BLUR_FRAGMENT,
        }),
        texel: new THREE.Vector2(),
      });
    }
    this.bright = passMaterial({ uniforms: { tDiffuse: { value: null }, uThreshold: { value: threshold } }, fragmentShader: BRIGHT_FRAGMENT });
    this.setSize(width, height);
  }

  /** How much of each blur goes into the picture. */
  get weights() {
    return LEVEL_WEIGHTS.map((f) => this.strength * (f + (1.2 - 2 * f) * this.radius));
  }

  get textures() {
    return this.levels.map((l) => l.down.texture);
  }

  setSize(width, height) {
    let w = Math.max(1, Math.round(width / 2));
    let h = Math.max(1, Math.round(height / 2));
    this.brightTarget.setSize(w, h);
    for (const level of this.levels) {
      level.across.setSize(w, h);
      level.down.setSize(w, h);
      level.texel.set(1 / w, 1 / h);
      w = Math.max(1, Math.round(w / 2));
      h = Math.max(1, Math.round(h / 2));
    }
  }

  render(renderer, draw, source) {
    this.bright.uniforms.tDiffuse.value = source;
    draw(this.bright, this.brightTarget);
    let from = this.brightTarget;
    for (const level of this.levels) {
      const u = level.material.uniforms;
      u.tDiffuse.value = from.texture;
      u.uStep.value.set(level.texel.x, 0);
      draw(level.material, level.across);
      u.tDiffuse.value = level.across.texture;
      u.uStep.value.set(0, level.texel.y);
      draw(level.material, level.down);
      from = level.down;
    }
  }

  dispose() {
    this.brightTarget.dispose();
    this.bright.dispose();
    for (const level of this.levels) {
      level.across.dispose();
      level.down.dispose();
      level.material.dispose();
    }
  }
}

// --- ambient occlusion ---------------------------------------------------------------------------
// Corners, creases and the ground under things receive less of the sky's light. It is worked
// out from the depth of the picture alone: every pixel looks at a handful of its neighbours and
// asks how much of the hemisphere above its surface they block.
const AO_COMMON = `
  #include <packing>
  uniform sampler2D tDepth;
  uniform vec2 uNearFar;
  uniform vec4 uProj; // x, y: tangent of half the field of view; z, w: size of the depth picture
  varying vec2 vUv;
  // depths are read at the centres of the depth picture's pixels, so that none is read twice by accident
  vec2 snap( vec2 uv ) {
    return ( floor( uv * uProj.zw ) + 0.5 ) / uProj.zw;
  }
  // (read without the automatic choice of a smaller copy: the depth picture has none, and that choice is undefined
  // inside the loop below, which the shader compiler warns of)
  float viewZ( vec2 uv ) {
    return perspectiveDepthToViewZ( textureLod( tDepth, uv, 0.0 ).x, uNearFar.x, uNearFar.y );
  }
  vec3 viewPos( vec2 uv, float z ) {
    return vec3( ( uv * 2.0 - 1.0 ) * uProj.xy * - z, z );
  }
  vec3 viewAt( vec2 uv ) {
    uv = snap( uv );
    return viewPos( uv, viewZ( uv ) );
  }`;

const AO_FRAGMENT = `
  ${AO_COMMON}
  uniform float uRadius; // metres
  const int SAMPLES = 12;
  void main() {
    vec2 here = snap( vUv );
    float depth = textureLod( tDepth, here, 0.0 ).x;
    if ( depth >= 0.99999 ) {
      gl_FragColor = vec4( 1.0 );
      return;
    }
    float z = perspectiveDepthToViewZ( depth, uNearFar.x, uNearFar.y );
    vec3 p = viewPos( here, z );
    // the surface's direction, from whichever neighbours lie on the same surface
    vec2 t = 1.0 / uProj.zw;
    vec3 l = viewAt( here - vec2( t.x, 0.0 ) );
    vec3 r = viewAt( here + vec2( t.x, 0.0 ) );
    vec3 d = viewAt( here - vec2( 0.0, t.y ) );
    vec3 u = viewAt( here + vec2( 0.0, t.y ) );
    vec3 dx = abs( r.z - p.z ) < abs( p.z - l.z ) ? r - p : p - l;
    vec3 dy = abs( u.z - p.z ) < abs( p.z - d.z ) ? u - p : p - d;
    vec3 n = cross( dx, dy );
    float nn = dot( n, n );
    if ( nn < 1e-20 ) {
      gl_FragColor = vec4( 1.0 );
      return;
    }
    n *= inversesqrt( nn );

    float radius = uRadius * ( 1.0 + 0.012 * - z ); // wider far away, where detail is lost anyway
    // the radius on screen, in units of the picture's height
    float disc = min( radius / ( - z * uProj.y * 2.0 ), 0.14 );
    float turn = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) * 6.2831853;
    float aspect = uProj.y / uProj.x;
    float sum = 0.0;
    for ( int i = 0; i < SAMPLES; i ++ ) {
      float f = ( float( i ) + 0.5 ) / float( SAMPLES );
      float a = float( i ) * 2.399963 + turn;
      vec2 uv = vUv + vec2( cos( a ) * aspect, sin( a ) ) * ( f * disc );
      vec3 v = viewAt( uv ) - p;
      float vv = dot( v, v );
      // a surface must rise clearly above this one's plane to count
      float vn = dot( v, n ) - 0.0016 * - z - 0.012;
      float inside = 1.0 - smoothstep( radius * radius * 0.5, radius * radius, vv );
      sum += max( vn, 0.0 ) / ( vv + 0.003 ) * inside;
    }
    float ao = max( 0.0, 1.0 - 1.15 * radius * sum / float( SAMPLES ) );
    // nothing to see of it far off
    ao = mix( ao, 1.0, smoothstep( 120.0, 260.0, - z ) );
    gl_FragColor = vec4( ao, 0.0, 0.0, 1.0 );
  }`;

// smooths the noise away without letting it bleed across edges
const AO_BLUR_FRAGMENT = `
  ${AO_COMMON}
  uniform sampler2D tAo;
  uniform vec2 uStep;
  void main() {
    float z = viewZ( snap( vUv ) );
    // how the depth runs along the direction of the blur, so that sloping surfaces are smoothed too
    float zp = viewZ( snap( vUv + uStep ) );
    float zm = viewZ( snap( vUv - uStep ) );
    float run = abs( zp - z ) < abs( z - zm ) ? zp - z : z - zm;
    float total = 1.0;
    float sum = texture2D( tAo, vUv ).r;
    for ( int i = 1; i <= 4; i ++ ) {
      for ( int s = -1; s <= 1; s += 2 ) {
        float k = float( i * s );
        vec2 uv = vUv + uStep * k;
        float off = abs( viewZ( snap( uv ) ) - ( z + run * k ) );
        float w = ( 1.0 - 0.17 * float( i ) ) * max( 0.0, 1.0 - off / ( 0.004 * - z + 0.02 ) );
        sum += texture2D( tAo, uv ).r * w;
        total += w;
      }
    }
    gl_FragColor = vec4( sum / total, 0.0, 0.0, 1.0 );
  }`;

class Occlusion {
  constructor(width, height, depthTexture, camera, scale = 1) {
    this.camera = camera;
    this.scale = scale; // share of the picture's size at which it is worked out
    const target = () => new THREE.WebGLRenderTarget(1, 1, { format: THREE.RedFormat, type: THREE.UnsignedByteType, depthBuffer: false });
    this.raw = target();
    this.across = target();
    this.done = target();
    const shared = { tDepth: { value: depthTexture }, uNearFar: { value: new THREE.Vector2() }, uProj: { value: new THREE.Vector4() } };
    this.shared = shared;
    this.material = passMaterial({ uniforms: { ...shared, uRadius: { value: 1.1 } }, fragmentShader: AO_FRAGMENT });
    this.blur = passMaterial({ uniforms: { ...shared, tAo: { value: null }, uStep: { value: new THREE.Vector2() } }, fragmentShader: AO_BLUR_FRAGMENT });
    this.setSize(width, height);
  }

  get texture() {
    return this.done.texture;
  }

  setSize(width, height) {
    this.w = Math.max(1, Math.round(width * this.scale));
    this.h = Math.max(1, Math.round(height * this.scale));
    for (const t of [this.raw, this.across, this.done]) t.setSize(this.w, this.h);
    this.shared.uProj.value.z = width;
    this.shared.uProj.value.w = height;
  }

  render(draw) {
    const c = this.camera;
    const tanY = Math.tan((c.fov * Math.PI) / 360) / (c.zoom || 1);
    this.shared.uNearFar.value.set(c.near, c.far);
    this.shared.uProj.value.x = tanY * c.aspect;
    this.shared.uProj.value.y = tanY;
    if (this.unblurred) {
      draw(this.material, this.done);
      return;
    }
    draw(this.material, this.raw);
    const u = this.blur.uniforms;
    u.tAo.value = this.raw.texture;
    u.uStep.value.set(1 / this.w, 0);
    draw(this.blur, this.across);
    u.tAo.value = this.across.texture;
    u.uStep.value.set(0, 1 / this.h);
    draw(this.blur, this.done);
  }

  dispose() {
    for (const t of [this.raw, this.across, this.done]) t.dispose();
    this.material.dispose();
    this.blur.dispose();
  }
}

// --- the camera ----------------------------------------------------------------------------------
const FINISH_FRAGMENT = `
  #include <common>
  #include <tonemapping_pars_fragment>
  uniform sampler2D tDiffuse;
  #ifdef BLOOM
    uniform sampler2D tBloom0;
    uniform sampler2D tBloom1;
    uniform sampler2D tBloom2;
    uniform sampler2D tBloom3;
    uniform sampler2D tBloom4;
    uniform float uBloom[ 5 ];
  #endif
  #ifdef OCCLUSION
    uniform sampler2D tAo;
    uniform float uAo;
  #endif
  uniform float uExposure;
  uniform vec2 uLook; // contrast and saturation of the print
  uniform vec3 uShade; // colour balance of the darkest tones
  uniform float uVignette;
  uniform float uSaturation;
  uniform float uGrain;
  uniform float uTime;
  uniform float uSpeed;   // metres travelled while the shutter is open
  uniform vec2 uCentre;   // where in the picture the camera is heading
  #if defined( MOTION_DEPTH ) || defined( OCCLUSION )
    uniform sampler2D tDepth;
    uniform vec2 uNearFar;
    // how far from the camera, in metres, a depth of the picture lies
    float distanceOf( float depth ) {
      return uNearFar.x * uNearFar.y / ( uNearFar.y - depth * ( uNearFar.y - uNearFar.x ) );
    }
  #endif
  #ifdef OCCLUSION
    uniform sampler2D tEarly; // the depth as the occlusion saw it (see the marker in the pipeline)
  #endif
  varying vec2 vUv;
  float hash12( vec2 p ) {
    vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.x + p3.y ) * p3.z );
  }
  #ifdef LENS
    uniform vec2 uLens;  // (sharpening: see the print), colour fringing
    vec3 picture( vec2 uv ) {
      // a lens does not bring all colours to the same point: red and blue part ways in the corners
      // (kept out of the middle of the picture, where it would only put red specks beside thin dark wires)
      vec2 c = uv - 0.5;
      float c2 = dot( c, c );
      vec2 fringe = c * c2 * c2 * uLens.y;
      return vec3( texture2D( tDiffuse, uv + fringe ).r, texture2D( tDiffuse, uv ).g, texture2D( tDiffuse, uv - fringe ).b );
    }
  #else
    #define picture( uv ) texture2D( tDiffuse, uv ).rgb
  #endif
  // The AgX film curve with a print "look" (contrast, saturation) applied where it belongs,
  // inside the curve's own logarithmic space.
  vec3 filmCurve( vec3 x ) {
    vec3 x2 = x * x;
    vec3 x4 = x2 * x2;
    return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
  }
  vec3 FilmToneMapping( vec3 color ) {
    const mat3 inset = mat3( vec3( 0.856627153315983, 0.137318972929847, 0.11189821299995 ), vec3( 0.0951212405381588, 0.761241990602591, 0.0767994186031903 ), vec3( 0.0482516061458583, 0.101439036467562, 0.811302368396859 ) );
    const mat3 outset = mat3( vec3( 1.1271005818144368, - 0.1413297634984383, - 0.14132976349843826 ), vec3( - 0.11060664309660323, 1.157823702216272, - 0.11060664309660294 ), vec3( - 0.016493938717834573, - 0.016493938717834257, 1.2519364065950405 ) );
    const float minEv = - 12.47393;
    const float maxEv = 4.026069;
    color = LINEAR_SRGB_TO_LINEAR_REC2020 * color;
    color = inset * color;
    color = log2( max( color, 1e-10 ) );
    color = clamp( ( color - minEv ) / ( maxEv - minEv ), 0.0, 1.0 );
    color = filmCurve( color );
    // the look: an S-shaped rise in contrast about the middle grey, which stays where it is
    // (deeper shadows and brighter lights, not a darker picture)
    color = clamp( color, 0.0, 1.0 );
    vec3 up = pow( color, vec3( uLook.x ) );
    vec3 down = pow( 1.0 - color, vec3( uLook.x ) );
    color = up / max( up + down, 1e-6 );
    float l = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );
    color = l + uLook.y * ( color - l );
    // (shade under an open sky comes out blue on film; a print is balanced so that it reads as dark, not as blue)
    color *= mix( uShade, vec3( 1.0 ), smoothstep( 0.0, 0.42, l ) );
    color = outset * color;
    color = pow( max( vec3( 0.0 ), color ), vec3( 2.2 ) );
    color = LINEAR_REC2020_TO_LINEAR_SRGB * color;
    return clamp( color, 0.0, 1.0 );
  }
  void main() {
    vec3 col = picture( vUv );
    #ifdef SPEED_BLUR
      // What the camera's own travel smears while the shutter is open: things streak away from the point
      // the camera is heading for, the more the nearer they are. Far land and sky stay sharp, and so
      // does whatever rides along with the camera (the car marks itself with alpha 0).
      vec2 dir = vUv - uCentre;
      #ifdef MOTION_DEPTH
        float zView = distanceOf( texture2D( tDepth, vUv ).x );
        float amount = min( uSpeed / max( zView, 0.6 ), 0.1 ) * texture2D( tDiffuse, vUv ).a;
      #else
        float amount = min( uSpeed, 0.75 ) * smoothstep( 0.18, 0.75, length( dir ) ) * 0.09;
      #endif
      float smear = smoothstep( 0.0006, 0.003, amount * length( dir ) );
      float shade = 0.0; // the shade of nooks and corners streaks along with what it lies on
      if ( smear > 0.0 ) {
        float jitter = hash12( gl_FragCoord.xy + uTime ) - 0.5;
        vec4 streak = vec4( 0.0 );
        for ( int i = 0; i < 8; i ++ ) {
          float t = ( float( i ) + jitter ) / 8.0 - 0.5;
          vec4 tap = texture2D( tDiffuse, vUv + dir * amount * t );
          // (what rides along does not bleed into the streaks beside it)
          float w = 0.04 + tap.a;
          streak += vec4( tap.rgb * w, w );
          #ifdef OCCLUSION
            shade += texture2D( tAo, vUv + dir * amount * t ).r * w;
          #endif
        }
        col = mix( col, streak.rgb / streak.a, smear );
        shade /= streak.a;
      }
    #endif
    #ifdef OCCLUSION
      {
        // bright, sunlit surfaces show less of it than shaded ones: it is skylight that is being held back
        float ao = texture2D( tAo, vUv ).r;
        #ifdef SPEED_BLUR
          ao = mix( ao, shade, smear );
        #endif
        // What was drawn after the occlusion took its depth (the ground's plants, the car's glass) stands in
        // front of the surface that shade was worked out for, and takes none of it.
        float zNow = distanceOf( texture2D( tDepth, vUv ).x );
        float zThen = distanceOf( texture2D( tEarly, vUv ).x );
        ao = mix( ao, 1.0, smoothstep( 0.02, 0.06, ( zThen - zNow ) / ( 1.0 + 0.02 * zNow ) ) );
        float sunlit = smoothstep( 0.25, 1.6, luminance( col ) );
        col *= mix( 1.0, ao, uAo * ( 1.0 - 0.55 * sunlit ) );
        #ifdef SHOW_OCCLUSION
          col = vec3( ao * 0.5 );
        #endif
      }
    #endif
    #ifdef BLOOM
      col += uBloom[ 0 ] * texture2D( tBloom0, vUv ).rgb + uBloom[ 1 ] * texture2D( tBloom1, vUv ).rgb + uBloom[ 2 ] * texture2D( tBloom2, vUv ).rgb
        + uBloom[ 3 ] * texture2D( tBloom3, vUv ).rgb + uBloom[ 4 ] * texture2D( tBloom4, vUv ).rgb;
    #endif
    col *= uExposure;
    vec2 v = vUv - 0.5;
    col *= 1.0 - uVignette * smoothstep( 0.25, 1.0, dot( v, v ) * 2.2 );
    col = TONE_MAP( col );
    // a touch of contrast and colour, as a lab would print it
    float l = dot( col, vec3( 0.2126, 0.7152, 0.0722 ) );
    col = mix( vec3( l ), col, uSaturation );
    col = clamp( col, 0.0, 1.0 );
    gl_FragColor = sRGBTransferOETF( vec4( col, 1.0 ) );
    #ifdef PRINT
      // the print works on brightness as the eye sees it: it rides along
      gl_FragColor.a = dot( gl_FragColor.rgb, vec3( 0.299, 0.587, 0.114 ) );
    #else
      gl_FragColor.rgb += ( hash12( gl_FragCoord.xy + fract( uTime ) * 61.0 ) - 0.5 ) * uGrain;
    #endif
  }`;

// --- the print -----------------------------------------------------------------------------------
// The scene's samples are averaged while they still hold light as it is, before the tone curve; where
// something dark stands against the sky, one sky sample then outweighs three dark ones and the edge
// comes out in steps however many samples there are. So edges are smoothed once more here, on the
// developed picture: where brightness jumps between neighbours, the run of the edge is followed to
// both its ends, and the pixel takes in as much of its neighbour across the edge as the edge's true
// line covers of it. Everywhere else the picture gets the sharpening every camera applies.
const PRINT_FRAGMENT = `
  uniform sampler2D tPicture; // display values, their brightness in alpha
  uniform vec2 uTexel;
  uniform float uSharpen;
  uniform float uGrain;
  uniform float uTime;
  varying vec2 vUv;
  #define PIC( uv ) textureLod( tPicture, uv, 0.0 )
  float hash12( vec2 p ) {
    vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.x + p3.y ) * p3.z );
  }
  void main() {
    vec4 m = PIC( vUv );
    vec3 col = m.rgb;
    #ifdef SMOOTH_EDGES
      vec4 n = PIC( vUv + vec2( 0.0, uTexel.y ) );
      vec4 s = PIC( vUv - vec2( 0.0, uTexel.y ) );
      vec4 e = PIC( vUv + vec2( uTexel.x, 0.0 ) );
      vec4 w = PIC( vUv - vec2( uTexel.x, 0.0 ) );
      float hi = max( m.a, max( max( n.a, s.a ), max( e.a, w.a ) ) );
      float lo = min( m.a, min( min( n.a, s.a ), min( e.a, w.a ) ) );
      float range = hi - lo;
      float limit = max( 0.035, hi * 0.11 );
      if ( range < limit ) {
        // no edge: sharpen, less and less as an edge is approached, so that no steps are dug up again
        vec3 around = ( n.rgb + s.rgb + e.rgb + w.rgb ) * 0.25;
        col += ( col - around ) * uSharpen * ( 1.0 - smoothstep( 0.4 * limit, limit, range ) );
      } else {
        float ne = PIC( vUv + uTexel ).a;
        float sw = PIC( vUv - uTexel ).a;
        float nw = PIC( vUv + vec2( - uTexel.x, uTexel.y ) ).a;
        float se = PIC( vUv + vec2( uTexel.x, - uTexel.y ) ).a;
        // does the edge run across or up and down?
        float across = abs( nw + sw - 2.0 * w.a ) + 2.0 * abs( n.a + s.a - 2.0 * m.a ) + abs( ne + se - 2.0 * e.a );
        float upright = abs( sw + se - 2.0 * s.a ) + 2.0 * abs( w.a + e.a - 2.0 * m.a ) + abs( nw + ne - 2.0 * n.a );
        bool level = across >= upright;
        // the neighbour on the far side of it
        float a1 = level ? s.a : w.a;
        float a2 = level ? n.a : e.a;
        float g1 = abs( a1 - m.a );
        float g2 = abs( a2 - m.a );
        bool first = g1 >= g2;
        float jump = 0.25 * max( g1, g2 );
        float side = ( level ? uTexel.y : uTexel.x ) * ( first ? - 1.0 : 1.0 );
        float mean = 0.5 * ( ( first ? a1 : a2 ) + m.a );
        // walk along the edge, on the line between the two rows, until it ends in each direction
        vec2 on = vUv + ( level ? vec2( 0.0, side * 0.5 ) : vec2( side * 0.5, 0.0 ) );
        vec2 along = level ? vec2( uTexel.x, 0.0 ) : vec2( 0.0, uTexel.y );
        vec2 p1 = on - along;
        vec2 p2 = on + along;
        float e1 = PIC( p1 ).a - mean;
        float e2 = PIC( p2 ).a - mean;
        bool done1 = abs( e1 ) >= jump;
        bool done2 = abs( e2 ) >= jump;
        for ( int i = 0; i < 10; i ++ ) {
          if ( done1 && done2 ) break;
          float stride = i < 4 ? 1.0 : i < 6 ? 1.5 : i < 8 ? 2.0 : i < 9 ? 4.0 : 8.0;
          if ( ! done1 ) {
            p1 -= along * stride;
            e1 = PIC( p1 ).a - mean;
            done1 = abs( e1 ) >= jump;
          }
          if ( ! done2 ) {
            p2 += along * stride;
            e2 = PIC( p2 ).a - mean;
            done2 = abs( e2 ) >= jump;
          }
        }
        float d1 = level ? vUv.x - p1.x : vUv.y - p1.y;
        float d2 = level ? p2.x - vUv.x : p2.y - vUv.y;
        float nearer = min( d1, d2 );
        float endSide = d1 < d2 ? e1 : e2;
        // only the end at which the edge turns towards this pixel's side moves it
        float shift = ( endSide < 0.0 ) != ( m.a < mean ) ? 0.5 - nearer / ( d1 + d2 ) : 0.0;
        // a pixel that stands out from all around it (a speck, the end of a line) is eased a little too
        float soft = clamp( abs( ( 2.0 * ( n.a + s.a + e.a + w.a ) + ne + nw + se + sw ) / 12.0 - m.a ) / range, 0.0, 1.0 );
        soft = soft * soft * ( 3.0 - 2.0 * soft );
        shift = max( shift, soft * soft * 0.5 );
        col = PIC( vUv + ( level ? vec2( 0.0, shift * side ) : vec2( shift * side, 0.0 ) ) ).rgb;
      }
    #endif
    col += ( hash12( gl_FragCoord.xy + fract( uTime ) * 61.0 ) - 0.5 ) * uGrain;
    gl_FragColor = vec4( col, 1.0 );
  }`;

const TONE_MAPS = { film: 'FilmToneMapping', aces: 'ACESFilmicToneMapping', agx: 'AgXToneMapping', neutral: 'NeutralToneMapping', reinhard: 'ReinhardToneMapping' };

// Opaque things with this `renderOrder` or a higher one are drawn after the occlusion has taken its depth:
// they are left out of it (see the marker in the constructor). The ground's plants use it.
export const PLANTS_AFTER_DEPTH = 1001;

export class Pipeline {
  /**
   * @param options { samples, bloom, ao, lens (sharpening and colour fringing), smooth (edges smoothed in the print), toneMap ('film' | 'aces' | 'agx' | 'neutral'), exposure, contrast, saturation, speedBlur }
   */
  constructor(renderer, scene, camera, options = {}) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.options = { samples: 4, bloom: true, ao: true, lens: true, smooth: true, toneMap: 'film', exposure: 1, contrast: 1.35, saturation: 1.12, speedBlur: true, ...options };
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    // the scene itself: high dynamic range, multisampled
    this.target = new THREE.WebGLRenderTarget(size.x, size.y, {
      type: THREE.HalfFloatType,
      samples: this.options.samples,
      depthBuffer: true,
    });
    if (this.options.ao) {
      // the depth of the picture is needed afterwards
      const depthPicture = () => {
        const depth = new THREE.DepthTexture(size.x, size.y);
        depth.type = THREE.UnsignedIntType;
        depth.minFilter = depth.magFilter = THREE.NearestFilter;
        return depth;
      };
      this.target.depthTexture = depthPicture();
      // The occlusion does not read that depth but a copy taken part-way through the picture, by a marker that
      // draws nothing itself. Opaque things are drawn in the order of their `renderOrder`: what comes before
      // the marker is in the copy, what comes after it (PLANTS_AFTER_DEPTH and above: the grass and herbs of
      // the ground, whose thousand stalks would read as a field of crevices and lay black halos round every
      // tuft) is not, so it lays no shade on anything and takes only what the ground behind it takes.
      this.early = new THREE.WebGLRenderTarget(size.x, size.y, { format: THREE.RedFormat, type: THREE.UnsignedByteType, depthBuffer: true });
      this.early.depthTexture = depthPicture();
      this.occlusion = new Occlusion(size.x, size.y, this.early.depthTexture, camera, this.options.ao === 'half' ? 0.5 : 1);
      this.marker = new THREE.Mesh(
        new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)),
        new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false }),
      );
      this.marker.name = 'depth copy';
      this.marker.frustumCulled = false;
      this.marker.renderOrder = PLANTS_AFTER_DEPTH - 1;
      this.marker.onBeforeRender = (r, s, c) => {
        if (c === this.camera && r.getRenderTarget() === this.target) this.copyDepth();
      };
      scene.add(this.marker);
    }
    this.triangle = new THREE.Mesh(screenTriangle(), null);
    this.triangle.frustumCulled = false;
    this.flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    // What glows is what lies well above white in the developed picture. The threshold is counted in the light of the
    // scene, before the exposure: under a sky that is developed with a small exposure (a strong sun) it is raised by as
    // much, or sunlit paint and road markings would glow where under the other skies only glints and lamps do.
    this.bloom = this.options.bloom ? new Bloom(size.x, size.y, { threshold: Math.max(BLOOM_THRESHOLD, (BLOOM_THRESHOLD * BLOOM_EXPOSURE) / this.options.exposure) }) : null;

    const uniforms = {
      tDiffuse: { value: this.target.texture },
      uExposure: { value: this.options.exposure },
      uLook: { value: new THREE.Vector2(this.options.contrast, this.options.saturation) },
      uShade: { value: new THREE.Vector3(1.015, 1.0, 0.93) },
      toneMappingExposure: { value: 1 },
      uVignette: { value: 0.22 },
      uSaturation: { value: 1.0 },
      uGrain: { value: 0.018 },
      uTime: { value: 0 },
      uSpeed: { value: 0 }, // metres travelled while the shutter is open
      uCentre: { value: new THREE.Vector2(0.5, 0.5) }, // where in the picture the camera is heading
      uNearFar: { value: new THREE.Vector2(0.1, 1000) },
    };
    const defines = { TONE_MAP: TONE_MAPS[this.options.toneMap] || TONE_MAPS.film, PRINT: '' };
    if (this.occlusion) {
      defines.OCCLUSION = '';
      uniforms.tAo = { value: this.occlusion.texture };
      uniforms.uAo = { value: 0.85 };
      uniforms.tDepth = { value: this.target.depthTexture };
      uniforms.tEarly = { value: this.early.depthTexture };
      if (this.options.debug === 'ao' || this.options.debug === 'aoraw') defines.SHOW_OCCLUSION = '';
      this.occlusion.unblurred = this.options.debug === 'aoraw';
    }
    if (this.options.speedBlur) {
      defines.SPEED_BLUR = '';
      // with the picture's depth at hand (and several samples a pixel, so that the depth read here is not
      // the one being drawn into), the blur follows the distance of things
      if (this.target.depthTexture && this.options.samples > 0) {
        defines.MOTION_DEPTH = '';
        uniforms.tDepth = { value: this.target.depthTexture };
      }
    }
    if (this.options.lens) {
      defines.LENS = '';
      uniforms.uLens = { value: new THREE.Vector2(0.4, 0.0042) };
    }
    if (this.bloom) {
      defines.BLOOM = '';
      this.bloom.textures.forEach((t, i) => (uniforms[`tBloom${i}`] = { value: t }));
      uniforms.uBloom = { value: this.bloom.weights };
    }
    this.finish = passMaterial({ name: 'Finish', uniforms, defines, fragmentShader: FINISH_FRAGMENT });
    // the developed picture, as the print takes it up (more than eight bits a colour, so that skies do not band)
    this.developed = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, depthBuffer: false });
    this.print = passMaterial({
      name: 'Print',
      uniforms: {
        tPicture: { value: this.developed.texture },
        uTexel: { value: new THREE.Vector2(1 / size.x, 1 / size.y) },
        uSharpen: { value: this.options.lens ? 0.45 : 0 },
        uGrain: uniforms.uGrain,
        uTime: uniforms.uTime,
      },
      defines: this.options.smooth ? { SMOOTH_EDGES: '' } : {},
      fragmentShader: PRINT_FRAGMENT,
    });
    // tone mapping happens in the finish pass; the renderer itself must not add its own
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.toneMappingExposure = 1;
    this.draw = (material, target) => {
      this.triangle.material = material;
      renderer.setRenderTarget(target);
      renderer.render(this.triangle, this.flat);
    };
  }

  /** Copies the depth of the picture as drawn so far into `early` (called in the middle of a render). */
  copyDepth() {
    const renderer = this.renderer;
    const gl = renderer.getContext();
    const state = renderer.state;
    const from = renderer.properties.get(this.target);
    const to = renderer.properties.get(this.early).__webglFramebuffer;
    const source = from.__webglMultisampledFramebuffer || from.__webglFramebuffer;
    if (!source || !to) return;
    const w = this.target.width;
    const h = this.target.height;
    // (bound through three's own book-keeping, and left as three leaves them after resolving a picture)
    state.bindFramebuffer(gl.READ_FRAMEBUFFER, source);
    state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    state.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, source);
  }

  setSize(width, height) {
    this.target.setSize(width, height);
    if (this.early) this.early.setSize(width, height);
    this.developed.setSize(width, height);
    this.print.uniforms.uTexel.value.set(1 / width, 1 / height);
    if (this.bloom) this.bloom.setSize(width, height);
    if (this.occlusion) this.occlusion.setSize(width, height);
  }

  /**
   * @param motion  metres the camera travels while the shutter is open (0: no blur)
   * @param heading where in the picture it is heading (THREE.Vector2, 0..1), if not the middle
   */
  render(dt, time = 0, motion = 0, heading = null) {
    const renderer = this.renderer;
    if (this.early) renderer.initRenderTarget(this.early); // (made anew after a change of size)
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, this.camera);
    if (this.occlusion) this.occlusion.render(this.draw);
    if (this.bloom) this.bloom.render(renderer, this.draw, this.target.texture);
    const u = this.finish.uniforms;
    u.uTime.value = time;
    u.uSpeed.value = motion;
    if (heading) u.uCentre.value.copy(heading);
    else u.uCentre.value.set(0.5, 0.5);
    u.uNearFar.value.set(this.camera.near, this.camera.far);
    this.draw(this.finish, this.developed);
    this.draw(this.print, null);
  }

  dispose() {
    this.target.dispose();
    this.finish.dispose();
    this.developed.dispose();
    this.print.dispose();
    this.triangle.geometry.dispose();
    if (this.bloom) this.bloom.dispose();
    if (this.occlusion) {
      this.occlusion.dispose();
      this.target.depthTexture.dispose();
      this.scene.remove(this.marker);
      this.marker.geometry.dispose();
      this.marker.material.dispose();
      this.early.depthTexture.dispose();
      this.early.dispose();
    }
  }
}
