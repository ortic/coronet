#!/usr/bin/env python3
"""Round 2, batch B of the car work: WRITTEN BUT NEVER RUN.

It was about to be applied when work stopped for the day, so nothing in it has been
built or looked at. Run it from the project root:

    python3 dev/car-tools/round2-batch-b.py

Every replacement must find its anchor exactly once; if one does not, nothing is
written. Afterwards build to a scratch file, look at it in the car viewer and only
then write the real asset:

    node tools/build-car.mjs --out assets/car/wip.json
    dev/car-tools/sheet.sh k 2 title photo nose drv
    node tools/build-car.mjs --out assets/car/next.json && mv assets/car/next.json assets/coronet.json

What it changes
  src/car/materials.js
    - paint: the extra clearcoat reflection only where the paint is seen squarely
      (factor 2.0 facing, 1.1 at a glancing angle: the hood and roof went white from
      the title camera with the sun behind the car); base colour 0xf3d96a; panel gaps
      get rolled edges (a bump either side of the dark line, also on the clearcoat)
    - grille: coarser, lighter mesh (pitch 16 mm, light grey wire, less metallic)
    - tyre rubber 0x232323 (the side wall measured 1/1/1 in shade, the target is 8/10/11)
    - headlamp lens: stronger mirror (ior 1.9, envMapIntensity 2.2), wider flutes, stays
      sharp at a distance; bowl darker and a little rougher
  tools/coronet/exterior.mjs
    - front bumper: one unbroken, gently swelling face (sky above, road below, horizon
      line along the blade) instead of the leaning flat one
    - parking lamps: a clear fluted lens (material headlamp) before a small reflector;
      the mesh lamp_turn_front (material lampAmber) is no longer written
    - grille: a slim bright bar across the middle; headlamp bowl pressed in rings; a bulb
      shield in front of the bulb
"""
import sys

files = {}


def load(path):
    files[path] = open(path).read()


def rep(path, old, new):
    s = files[path]
    n = s.count(old)
    if n != 1:
        sys.exit(f'{path}: anchor found {n} times, nothing written:\n{old[:120]}')
    files[path] = s.replace(old, new)


M = 'src/car/materials.js'
E = 'tools/coronet/exterior.mjs'
load(M)
load(E)

# ---- materials: paint ------------------------------------------------------------------
rep(M, """    varying vec3 vBodyNormal;
    float panelGap = 0.0;
    float roundBox2(""", """    varying vec3 vBodyNormal;
    ${BUMP_GLSL}
    float panelGap = 0.0;
    float gapDist = 1.0;
    float roundBox2(""")
rep(M, """    panelGap = lineAt( door, 0.0019 ) * step( 0.7, ax ) * step( vBodyPos.y, 1.0 );""", """    float doorMask = step( 0.7, ax ) * step( vBodyPos.y, 1.0 );
    panelGap = lineAt( door, 0.0019 ) * doorMask;
    gapDist = min( gapDist, abs( door ) + 1.0 - doorMask );""")
rep(M, """    panelGap = max( panelGap, lineAt( hood, 0.0019 ) * onTop * step( 0.7, vBodyPos.z ) );""", """    panelGap = max( panelGap, lineAt( hood, 0.0019 ) * onTop * step( 0.7, vBodyPos.z ) );
    gapDist = min( gapDist, abs( hood ) + 2.0 - onTop - step( 0.7, vBodyPos.z ) );""")
rep(M, """    panelGap = max( panelGap, lineAt( trunk, 0.0019 ) * onTop * step( vBodyPos.z, -1.6 ) );""", """    panelGap = max( panelGap, lineAt( trunk, 0.0019 ) * onTop * step( vBodyPos.z, -1.6 ) );
    gapDist = min( gapDist, abs( trunk ) + 2.0 - onTop - step( vBodyPos.z, -1.6 ) );""")
rep(M, """  fragmentLight: `${AO.fragmentLight}
    #ifdef USE_CLEARCOAT
      clearcoatSpecularIndirect *= 2.0;
    #endif`,
  fragmentOutput: 'gl_FragColor.rgb *= 1.0 - 0.94 * panelGap;',""", """  // (only where the paint is looked at squarely: at a glancing angle Fresnel does it alone)
  fragmentLight: `${AO.fragmentLight}
    #ifdef USE_CLEARCOAT
      clearcoatSpecularIndirect *= mix( 1.1, 2.0, saturate( dot( geometryClearcoatNormal, geometryViewDir ) ) );
    #endif`,
  // the panels' edges are rolled over into the gaps: the one towards the light catches it
  // (nonPerturbedNormal is what three.js gives the clearcoat)
  fragmentNormal: `
    {
      float gapKeep = 1.0 - smoothstep( 0.0012, 0.0035, fwidth( gapDist ) );
      float h = - 0.0011 * ( 1.0 - smoothstep( 0.0012, 0.0052, gapDist ) ) * gapKeep;
      normal = bumpNormal( - vViewPosition, normal, vec2( dFdx( h ), dFdy( h ) ) );
      nonPerturbedNormal = normal;
    }`,
  fragmentOutput: 'gl_FragColor.rgb *= 1.0 - 0.94 * panelGap;',""")
rep(M, "new THREE.MeshPhysicalMaterial({ color: 0xf4dc74, roughness: 0.5, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03 }),",
    "new THREE.MeshPhysicalMaterial({ color: 0xf3d96a, roughness: 0.5, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03 }),")

# ---- materials: grille, tyre, lamps --------------------------------------------------------
rep(M, "    const float GRILLE_PITCH = 0.0105;\n    const float GRILLE_WIRE = 0.27;", "    const float GRILLE_PITCH = 0.016;\n    const float GRILLE_WIRE = 0.26;")
rep(M, "    diffuseColor.rgb = mix( vec3( 0.006 ), diffuseColor.rgb, grilleCover );`,", "    diffuseColor.rgb = mix( vec3( 0.014 ), diffuseColor.rgb, grilleCover );`,")
rep(M, "      float h = max( cos( grilleU * 6.2832 ), cos( grilleV * 6.2832 ) ) * 0.0009 * grilleDetail;",
    "      float h = max( cos( grilleU * 6.2832 ), cos( grilleV * 6.2832 ) ) * 0.0012 * grilleDetail;")
rep(M, "m.grilleBar = extendMaterial(std({ color: 0x8d9296, roughness: 0.4, metalness: 0.8 }), GRILLE, 'grille');",
    "m.grilleBar = extendMaterial(std({ color: 0xc9cbcc, roughness: 0.5, metalness: 0.3 }), GRILLE, 'grille');")
rep(M, "m.rubber = extendMaterial(std({ color: 0x101010, roughness: 0.84 }), TYRE, 'tyre');",
    "m.rubber = extendMaterial(std({ color: 0x232323, roughness: 0.84 }), TYRE, 'tyre');")
rep(M, "    const float LENS_FLUTES = 126.0;", "    const float LENS_FLUTES = 92.0;")
rep(M, "    roughnessFactor = mix( 0.4, roughnessFactor, lensKeep );`,", "    roughnessFactor = mix( 0.2, roughnessFactor, lensKeep );`,")
rep(M, "m.headlamp = glass(0xf4f6f7, 0.3, 'headlamp', LENS, { roughness: 0.05, emissive: 0xfff1d2, emissiveIntensity: 0 });",
    "m.headlamp = glass(0xf4f6f7, 0.3, 'headlamp', LENS, { roughness: 0.05, ior: 1.9, envMapIntensity: 2.2, emissive: 0xfff1d2, emissiveIntensity: 0 });")
rep(M, "m.reflector = std({ color: 0xeef0f1, roughness: 0.09, metalness: 1, emissive: 0xfff0cc, emissiveIntensity: 0 });",
    "m.reflector = std({ color: 0xa9adb0, roughness: 0.16, metalness: 1, emissive: 0xfff0cc, emissiveIntensity: 0 });")

# ---- exterior: bumper face, parking lamps ----------------------------------------------------
rep(E, """    [0.0035, 0.075],
    [0.0098, 0.062],
    [0.0098, 0.04],
    [0.0084, 0.02],
    [SLOT.u0, SLOT.v0],
    [SLOT.u1, SLOT.v1],
    [-0.008, -0.068],
    [-0.028, -0.084],
    [-0.08, -0.09],
  ];
  const sm = smoothProfile(base, 3, [0, 7, 8, 11]);""", """    [0.0015, 0.0745],
    [0.0078, 0.058],
    [0.0108, 0.036],
    [0.0118, 0.014],
    [SLOT.u0, SLOT.v0],
    [SLOT.u1, SLOT.v1],
    [-0.004, -0.068],
    [-0.026, -0.084],
    [-0.08, -0.09],
  ];
  // one unbroken curve, so that the blade mirrors sky, horizon and road without a seam
  const sm = smoothProfile(base, 3, [0, 11]);""")
rep(E, "// [forward, up]: a level top, a tight lip, then a face that leans in towards the road",
    "// [forward, up]: a level top, a rounded lip and a gently swelling face: sky in its upper part, road below")
rep(E, "const SLOT = { x0: 0.612, x1: 0.752, v0: -0.004, v1: -0.05, u0: 0.0064, u1: 0.001 };",
    "const SLOT = { x0: 0.612, x1: 0.752, v0: -0.004, v1: -0.05, u0: 0.0112, u1: 0.0058 };")
rep(E, """    lens.push(place(box(w - 0.004, h - 0.004, 0.006, 0.002, 2), { pos: [xm, yc, zc - 0.012], rot: [tilt, 0, 0] }));""",
    """    // a clear fluted lens before a small bright reflector
    lens.push(place(new THREE.PlaneGeometry(w - 0.004, h - 0.004, 4, 2), { pos: [xm, yc, zc - 0.011], rot: [tilt, 0, 0] }));
    silver.push(place(box(w - 0.008, h - 0.008, 0.004), { pos: [xm, yc, zc - 0.024], rot: [tilt, 0, 0] }));""")
rep(E, """  const lens = [];
  const dark = [];
  const bright = [];
  for (const s of [1, -1]) {
    const xm = (s * (SLOT.x0 + SLOT.x1)) / 2;""", """  const lens = [];
  const silver = [];
  const dark = [];
  const bright = [];
  for (const s of [1, -1]) {
    const xm = (s * (SLOT.x0 + SLOT.x1)) / 2;""")
rep(E, "  return { bar, lens: merge(lens), dark: merge(dark), bright: merge(bright), rubber: merge(rubber) };",
    "  return { bar, lens, silver, dark: merge(dark), bright: merge(bright), rubber: merge(rubber) };")
rep(E, "  add2('headlamp_lens', 'headlamp', merge(gr.headlamp));", "  add2('headlamp_lens', 'headlamp', merge([...gr.headlamp, ...fb.lens]));")
rep(E, "  add2('headlamp_reflector', 'reflector', join(gr.reflector));", "  add2('headlamp_reflector', 'reflector', join([...gr.reflector, ...fb.silver]));")
rep(E, "  add2('lamp_turn_front', 'lampAmber', fb.lens);\n", "")

# ---- exterior: grille bar, lamp bowl, bulb shield -----------------------------------------------
rep(E, """    // and the shadow gap between it and the bumper""", """    // a slim bright bar across the middle of the mesh
    parts.chrome.push(place(box(2 * mouthX(end, g.lampY) - 0.05, 0.008, 0.014, 0.003, 1), { pos: [0, g.lampY, zAt(g.lampY) + 0.019] }));
    // and the shadow gap between it and the bumper""")
rep(E, """      const bowl = [];
      for (let i = 0; i <= 10; i++) {
        const r = 0.074 - (0.066 * i) / 10;
        bowl.push([0.002 - 0.05 * (1 - (r / 0.074) ** 2), r]);
      }
      parts.reflector.push(place(latheZ(bowl, 40), at));
      parts.lampGlow.push(place(new THREE.SphereGeometry(0.013, 14, 10), { pos: [s * ax, g.lampY, at.pos[2] - 0.03] }));""",
    """      // (pressed in rings, as these bowls are: that is what shows through the glass)
      const bowl = [];
      for (let i = 0; i <= 16; i++) {
        const r = 0.074 - (0.064 * i) / 16;
        bowl.push([0.002 - 0.052 * (1 - (r / 0.074) ** 2) + (i % 2 ? 0.0028 : 0), r]);
      }
      parts.reflector.push(place(latheZ(bowl, 40, 12), at));
      // the bulb and the little cap that shields it from the front
      parts.lampGlow.push(place(new THREE.SphereGeometry(0.011, 14, 10), { pos: [s * ax, g.lampY, at.pos[2] - 0.034] }));
      const shield = [];
      for (let i = 0; i <= 6; i++) {
        const a = (i / 6) * (Math.PI / 2);
        shield.push([-0.018 + 0.009 * Math.cos(a), 0.0005 + 0.0175 * Math.sin(a)]);
      }
      shield.push([-0.03, 0.0165]);
      parts.lampGlow.push(place(latheZ(shield, 20), at));""")

for path, text in files.items():
    open(path, 'w').write(text)
print('applied to', ', '.join(files))
