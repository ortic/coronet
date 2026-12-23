# NOT APPLIED, NEVER RENDERED: the next step of round 2 on the trees, written on 2026-12-22 when work paused.
# What it does to src/world/treegen.js and src/world/veg-trees.js (state of that evening):
#   - broadleaf crowns: smaller sprays and twigs at the outside of every bough (larger ones within), more of them,
#     28 lumps for the lime, smaller dim cores, a finer far model (42-45 % of the near cards, 1.35 times their size)
#   - leaf normal: the crown's facing shapes the light from afar, and every leaf keeps its own tilt in it
#   - light seen against the sun (the fair sun now stands ahead of the title view): transmission by how nearly
#     the view looks towards the sun, reaching the viewer at the rim of the crown and of every bough (rimLit),
#     the same term for models and impostors; the impostor's own shade goes through LIGHT_GLSL (selfShade)
# Use, from the project folder:   python3 tools/veg/pending/round2_trees_backlight.py           (dry run: checks only)
#                                 python3 tools/veg/pending/round2_trees_backlight.py --apply
# then node --check both files and look at near / far / picture, lit from the front, the side and from behind:
#   tools/veg/dev/trees.sh <tag> 60 lime      (az=142 front, 52 side, 322 against the light, for the fair sky's old sun)
import sys
apply = '--apply' in sys.argv

p1 = 'src/world/treegen.js'
s = open(p1).read()
rep = [("lumps: 32, ", "lumps: 28, "),
("twigs: 190, twigScale: 0.72, sprayScale: 0.4, farShare: 0.36, farSize: 1.45, inner: 4, tiles: 'lime'", "twigs: 250, twigScale: 0.56, sprayScale: 0.31, farShare: 0.42, farSize: 1.35, inner: 3, tiles: 'lime'"),
("twigs: 140, twigScale: 0.78, sprayScale: 0.42, farShare: 0.36, farSize: 1.45, inner: 4, tiles: 'beech'", "twigs: 185, twigScale: 0.6, sprayScale: 0.33, farShare: 0.42, farSize: 1.35, inner: 3, tiles: 'beech'"),
("twigs: 80, twigScale: 0.8, sprayScale: 0.5, farShare: 0.4, farSize: 1.4, inner: 3, tiles: 'apple'", "twigs: 105, twigScale: 0.66, sprayScale: 0.41, farShare: 0.45, farSize: 1.35, inner: 3, tiles: 'apple'"),
("twigs: 70, twigScale: 0.72, sprayScale: 0.38, farShare: 0.42, farSize: 1.4, inner: 3, tiles: 'lime'", "twigs: 90, twigScale: 0.6, sprayScale: 0.31, farShare: 0.45, farSize: 1.35, inner: 3, tiles: 'lime'"),
("twigs: 70, twigScale: 0.7, sprayScale: 0.36, farShare: 0.42, farSize: 1.4, inner: 3, tiles: 'beech'", "twigs: 90, twigScale: 0.58, sprayScale: 0.3, farShare: 0.45, farSize: 1.35, inner: 3, tiles: 'beech'"),
("r: R * 0.46, out: UP, core: true });", "r: R * 0.4, out: UP, core: true });"),
("""      const f = 1.06 - 0.55 * deep * deep;
      if (rand() < 0.62) {
        const tile = boughTiles[Math.floor(rand() * 2)];
        surface(targets, tile, f, tile.h * S.sprayScale * (0.8 + rand() * 0.45), 0.6, S.droop);
      } else {
        const tile = twigTiles[Math.floor(rand() * 3)];
        surface(targets, tile, f + 0.03, tile.h * S.twigScale * (0.85 + rand() * 0.4), 0.6, S.droop);
      }""", """      const f = 1.06 - 0.55 * deep * deep;
      // small at the outside, where single sprays stand against the sky; larger within, where they close the bough
      const grown = 1 + 0.5 * deep * deep;
      if (rand() < 0.62) {
        const tile = boughTiles[Math.floor(rand() * 2)];
        surface(targets, tile, f, tile.h * S.sprayScale * grown * (0.8 + rand() * 0.45), 0.6, S.droop);
      } else {
        const tile = twigTiles[Math.floor(rand() * 3)];
        surface(targets, tile, f + 0.03, tile.h * S.twigScale * grown * (0.85 + rand() * 0.4), 0.6, S.droop);
      }"""),
]
for a, b in rep:
    assert s.count(a) == 1, a[:60]
    s = s.replace(a, b, 1)
out1 = s

p2 = 'src/world/veg-trees.js'
s = open(p2).read()
rep = [
("""  vec3 leafNormal( vec3 viewPos, vec2 uv, vec3 crown, bool front, vec2 at, float share, out float thin ) {
    vec4 t = texture2D( uLeafNormal, uv );""", """  vec3 leafNormal( vec3 viewPos, vec2 uv, vec3 crown, bool front, vec2 at, float share, float bias, out float thin ) {
    vec4 t = texture2D( uLeafNormal, uv, bias );"""),
("""    vec3 n = normalize( ( front ? 1.0 : - 1.0 ) * ( T * ( sc * n2.x ) - B * ( sc * n2.y ) ) + face * nz );
    // a spray of leaves is no flat thing: it rounds off towards its edges, like the small mass of leaves it is
    n += ( T * ( sc * at.x ) - B * ( sc * at.y ) ) * 1.5;
    return normalize( mix( normalize( n ), crown, share ) );""", """    vec3 tilt = ( front ? 1.0 : - 1.0 ) * ( T * ( sc * n2.x ) - B * ( sc * n2.y ) );
    // a spray of leaves is no flat thing: it rounds off towards its edges, like the small mass of leaves it is
    vec3 own = normalize( tilt + ( T * ( sc * at.x ) - B * ( sc * at.y ) ) * 1.5 + face * nz );
    // from afar the crown and its boughs shape the light, and every leaf still tilts its own way in it
    return normalize( mix( own, crown, share ) + tilt * share );"""),
("gl_FrontFacing, vCard, crownShare( length( vViewPosition ) ), leafThin );", "gl_FrontFacing, vCard, crownShare( length( vViewPosition ) ), uLeafBias, leafThin );"),
("gl_FrontFacing, vCard, uLook.y, thin );", "gl_FrontFacing, vCard, uLook.y, 0.0, thin );"),
("""// float soft and float soften (see below)""", """// float soft and float soften (see below), float selfShade (what a picture guesses of its own shadow; 1 for a
// model), float rimLit (how likely the sun reaches the place and passes on to the viewer: the thin rim of a crown)"""),
("""      float got = dot( directLight.color, vec3( 0.3333 ) ) / max( dot( sunFull, vec3( 0.3333 ) ), 1e-4 );
      float want = mix( got, soft, soften );""", """      float got = dot( directLight.color, vec3( 0.3333 ) ) / max( dot( sunFull, vec3( 0.3333 ) ), 1e-4 ) * selfShade;
      reflectedLight.directDiffuse *= selfShade;
      reflectedLight.directSpecular *= selfShade;
      float want = mix( got, soft, soften );"""),
("""      vec3 sunHere = sunFull * want;
    #else
      vec3 sunHere = vec3( 0.0 );
    #endif
    // sunlight coming through the leaves from behind
    float behind = max( dot( - normal, sunView ), 0.0 );
    reflectedLight.directDiffuse += diffuseColor.rgb * through * sunHere * ( behind * thin * wl.y * RECIPROCAL_PI );""", """      // Sunlight coming through the leaves: whoever looks towards the sun sees the leaves' far sides,
      // and they glow wherever the sun reaches them, which is the rim of the crown and of every bough.
      float against = 0.5 - 0.5 * dot( geometryViewDir, sunView );
      float reached = mix( got, rimLit, 0.25 + soften * 1.1 );
      reflectedLight.directDiffuse += diffuseColor.rgb * through * sunFull * ( against * against * reached * thin * wl.y * 1.5 * RECIPROCAL_PI );
    #endif"""),
("""        impWood = mix( na.a, nb.a, vImp.x ); // none of it comes through wood
        impThin = impWood * rim * rim;""", """        impWood = mix( na.a, nb.a, vImp.x ); // none of it comes through wood
        impThin = rim * rim * smoothstep( - 0.5, 0.3, dot( normal, sunViewOf( viewMatrix ) ) );"""),
("const LEAF_GLSL = `", """const LEAF_GLSL = `
  vec3 sunViewOf( mat4 view ) {
    return normalize( ( view * vec4( SUN_DIR, 0.0 ) ).xyz );
  }"""),
]
for a, b in rep:
    assert s.count(a) == 1, a[:70]
    s = s.replace(a, b, 1)
# leaves
a = s.index("function leafExtension")
old = """        float soften = 0.15 + 0.3 * smoothstep( 8.0, 30.0, length( vViewPosition ) );"""
i = s.index(old, a)
s = s[:i] + old + """
        float selfShade = 1.0;
        vec3 crownView = normalize( vNormal );
        float rim = 1.0 - max( dot( crownView, geometryViewDir ), 0.0 );
        float rimLit = rim * rim * smoothstep( - 0.5, 0.3, dot( crownView, sunViewOf( viewMatrix ) ) ) * soft;""" + s[i + len(old):]
# bark
a = s.index("function barkExtension")
old = """        float soft = 0.0;
        float soften = 0.0;"""
i = s.index(old, a)
s = s[:i] + old + """
        float selfShade = 1.0;
        float rimLit = 0.0;""" + s[i + len(old):]
# pictures: their own shade and the softening go the same way as the models'
a = s.index("        float thin = impThin;\n")
b = s.index("        ${LIGHT_GLSL}", a)
s = s[:a] + """        float thin = impWood;
        vec3 through = vec3( 1.0, 0.98, 0.42 );
        float glow = 0.15;
        // the model shades itself leaf by leaf; its picture can only guess: the deeper in, the likelier
        float leaves = smoothstep( 0.02, 0.2, impWood );
        float selfShade = mix( 0.2, 1.0, smoothstep( 0.4, 1.0, impOpen ) ) * mix( 0.04, 1.0, leaves );
        float soft = smoothstep( 0.2, 0.85, impOpen ) * leaves;
        float soften = 0.45 * leaves;
        float rimLit = impThin * soft;
""" + s[b:]
out2 = s

if apply:
    open(p1, 'w').write(out1)
    open(p2, 'w').write(out2)
    print('applied: now node --check both files and render')
else:
    print('dry run: every replacement found its place; nothing written')
