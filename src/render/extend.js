// Hook for adding GLSL to three.js' built-in materials.
import { THREE } from '../three.js';
import { ATMOSPHERE_UNIFORMS, ATMOSPHERE_DECLARATIONS } from './atmosphere.js';

const ENV_LOOKUP = 'reflectVec = inverseTransformDirection( reflectVec, viewMatrix );';

/**
 * Add GLSL to one of three.js' built-in materials at fixed points:
 *   vertexPars / fragmentPars   declarations
 *   vertexMain                  after `transformed` (object-space position) exists
 *   vertexNormal                after `objectNormal` exists
 *   fragmentColor               after diffuseColor is set
 *   fragmentSurface             after roughnessFactor / metalnessFactor are set
 *   fragmentNormal              after the shading normal is set
 *   fragmentMaterial            after the material struct is filled in
 *   fragmentLight               after all lighting is accumulated
 *   fragmentEnv                 where the surroundings are looked up for a mirror image, after `reflectVec`
 *                               (the ray's direction in the world) is set
 *   fragmentOutput              after gl_FragColor is written
 * Every extended material also takes part in the shared atmosphere (haze, cloud shadows).
 * `key` must differ between different extensions of the same material type.
 */
export function extendMaterial(material, ext = {}, key = 'plain') {
  material.defines = { ...(material.defines || {}), USE_ATMOSPHERE: '' };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, ATMOSPHERE_UNIFORMS, ext.uniforms || {});
    const after = (src, anchor, code) => (code ? src.replace(anchor, `${anchor}\n${code}`) : src);
    let v = shader.vertexShader;
    v = after(v, '#include <common>', ext.vertexPars);
    v = after(v, '#include <beginnormal_vertex>', ext.vertexNormal);
    v = after(v, '#include <begin_vertex>', ext.vertexMain);
    shader.vertexShader = v;
    let f = shader.fragmentShader;
    f = after(f, '#include <common>', `${ATMOSPHERE_DECLARATIONS}\n${ext.fragmentPars || ''}`);
    f = after(f, '#include <color_fragment>', ext.fragmentColor);
    f = after(f, '#include <metalnessmap_fragment>', ext.fragmentSurface);
    f = after(f, '#include <normal_fragment_maps>', ext.fragmentNormal);
    f = after(f, '#include <lights_physical_fragment>', ext.fragmentMaterial);
    f = after(f, '#include <aomap_fragment>', ext.fragmentLight);
    if (ext.fragmentEnv) {
      const lookup = THREE.ShaderChunk.envmap_physical_pars_fragment;
      if (lookup.includes(ENV_LOOKUP)) f = f.replace('#include <envmap_physical_pars_fragment>', lookup.replace(ENV_LOOKUP, `${ENV_LOOKUP}\n${ext.fragmentEnv}`));
    }
    f = after(f, '#include <opaque_fragment>', ext.fragmentOutput);
    // what rides along with the camera says so in alpha: the blur of travel leaves it alone (see the pipeline)
    f = after(f, '#include <dithering_fragment>', '#ifdef RIDES_ALONG\n  gl_FragColor.a = 0.0;\n#endif');
    shader.fragmentShader = f;
  };
  material.customProgramCacheKey = () => key;
  return material;
}

/** Perturb a normal by the screen-space gradient of a height value (bump mapping). */
export const BUMP_GLSL = `
  vec3 bumpNormal( vec3 surfPos, vec3 surfNormal, vec2 dHdxy ) {
    vec3 sigmaX = dFdx( surfPos );
    vec3 sigmaY = dFdy( surfPos );
    vec3 r1 = cross( sigmaY, surfNormal );
    vec3 r2 = cross( surfNormal, sigmaX );
    float det = dot( sigmaX, r1 );
    vec3 grad = sign( det ) * ( dHdxy.x * r1 + dHdxy.y * r2 );
    return normalize( abs( det ) * surfNormal - grad );
  }`;
