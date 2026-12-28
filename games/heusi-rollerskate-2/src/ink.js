/* Ink printer for Heusi Rollerskate 2. Every surface is drawn as flat colour, violet shadow and engraved strokes into
   two targets (colour + contour weight, normal + depth + id). The print pass draws the ink lines from normal, depth
   and id edges, the heavy contour with its paper edge around the skater, speed lines and the halftone border.
   Adapted from Heusi Flow for this game. Needs WebGL 2. */
(function (root) {
  const RS2 = root.RS2 = root.RS2 || {};
  RS2.Ink = function (T, canvas, low) {
    T.ColorManagement.enabled = false;   // print colours reach the page exactly as written
    const renderer = new T.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' });
    if (!renderer.capabilities.isWebGL2) throw new Error('WebGL 2 is required.');
    const gl = renderer.getContext();
    gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
    renderer.outputColorSpace = T.LinearSRGBColorSpace; renderer.toneMapping = T.NoToneMapping;
    renderer.setPixelRatio(1); renderer.autoClear = false; renderer.info.autoReset = false;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap;
    const col = c => new T.Color(c), val = v => ({ value: v });

    // One light and one palette for the whole page.
    const look = {
      uSun: val(new T.Vector3(-.40, .74, .54).normalize()), uTint: val(col(0x74509c)), uDeep: val(col(0x2a1658)), uBlack: val(col(0x0e0a1c)), uRim: val(col(0xffa552)),
      uShadeA: val(col(0x1a1038)), uShadeB: val(col(0x8a5c94)), uHaze: val(col(0xd9806c)), uHazeR: val(new T.Vector2(21, 110)), uKey: val(col(0xfff3df)),
      uTime: val(0), uHype: val(0), uJump: val(0), uBeat: val(0), uShut: val(0), uCrowd: val(new T.Vector4()), uWave: val(new T.Vector4(0, 0, 1, 0)), uLine: val(6), uDpr: val(1), uRes: val(new T.Vector2(1, 1)),
    };
    const MRT = 'layout(location=0) out vec4 gColor; layout(location=1) out vec4 gData;\n';
    const VERT = `
#include <common>
#include <shadowmap_pars_vertex>
attribute float aH; attribute vec2 aFx;   // hatch coordinate; outline id, distance shade (-1: polished, catches a highlight)
uniform float uTime, uHype, uJump, uBeat, uId;
#ifdef CROWD
  attribute vec4 life;
  uniform float uShut;
  uniform vec4 uCrowd, uWave;   // decks in turn, both together, phase of the jump, extra height; wave front along the path deck, yard, deck, its strength and direction, placards lifted
#endif
varying vec3 vCol, vNw, vNv; varying vec2 vUvI; varying float vH, vShade, vZ; flat varying float vId;
void main(){
  #include <beginnormal_vertex>
  #include <defaultnormal_vertex>
  #include <begin_vertex>
  vCol = vec3(1.); vId = uId + aFx.x; vShade = aFx.y;
  #ifdef USE_COLOR
    vCol = color;
  #endif
  #ifdef USE_INSTANCING_COLOR
    vCol *= instanceColor;
  #endif
  #ifdef USE_INSTANCING
    vId += float(gl_InstanceID % 97) * 3.;
  #endif
  #ifdef CROWD
  if (life.w < 0.) transformed.y += life.x * 2.65 * uShut;   // the scoreboard folds up
  else {   // feet stay planted: knees, shoulders and fists bounce with hype, a wave runs along the deck
    float t = uBeat + life.x * 6.28, w = max(0., sin(uTime * 1.6 + transformed.z * .8 + transformed.x * .15));
    transformed.x += sin(t) * (.010 + .02 * uHype) * life.y; transformed.z += life.z * cos(t) * .025 * uHype;
    transformed.y += life.y * ((.5 + .5 * sin(t)) * (.012 + .035 * uHype) + w * w * w * uHype * .05) + life.z * sin(t) * (.015 + .03 * uHype) ;
    float deck = transformed.y > 4. ? sign(transformed.x) : 0., deep = -transformed.z - 2.4, own = .5 - .5 * cos(uTime * 6. + life.x * 2.), turns = deck == 0. ? own : max(0., sin(uCrowd.z + life.x * .5) * deck);
    transformed.y += life.w * uJump * (.10 + .16 * life.x) * (1. + uCrowd.w) * mix(mix(own, turns, uCrowd.x), .5 - .5 * cos(uCrowd.z + life.x * .7), uCrowd.y);
    float path = deck == 0. ? 4.6 + (transformed.x * uWave.z + (uWave.z > 0. ? 12.2 : -1.7)) * .42 : deck * uWave.z < 0. ? deep : 13.5 - deep, swell = (path - uWave.x) / 1.3;
    transformed.y += (life.w * .24 + life.z * .22 + life.y * .05) * uWave.y * exp(-swell * swell) + (1. - life.w) * life.z * uWave.w * .16;
  }
  #endif
  vH = aH; vUvI = uv;
  #include <project_vertex>
  #include <worldpos_vertex>
  #include <shadowmap_vertex>
  vNv = normalize(transformedNormal); vNw = inverseTransformDirection(transformedNormal, viewMatrix); vZ = -mvPosition.z;
}`;
    const FRAG = MRT + `
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
uniform vec3 uColor, uSun, uTint, uDeep, uBlack, uRim, uShadeA, uShadeB, uHaze, uKey; uniform vec2 uHazeR; uniform float uLine, uWeight, uStroke, uLift, uFlat, uMatt, uEyes;
uniform sampler2D uMap;
varying vec3 vCol, vNw, vNv; varying vec2 vUvI; varying float vH, vShade, vZ; flat varying float vId;
float engrave(float h, float w){   // constant stroke distance on the page, whatever the distance in the world
  float d = max(fwidth(h), 1e-6), lg = log2(d * uLine), k = floor(lg), f = lg - k, s = exp2(k + 1.);
  float a = abs(fract(h / s) - .5) * s / d, b = abs(fract(h / s + .5) - .5) * s / d, wb = w * (1. - f) - .6 * f;
  return max(1. - smoothstep(w - .55, w + .55, a), 1. - smoothstep(wb - .55, wb + .55, b));
}
void main(){
  vec3 base = vCol * uColor; float keep = 0.;
  #ifdef INK_MAP
    if (vUvI.x > -.5) { vec4 tx = texture2D(uMap, vUvI); if (tx.a < .5) discard; base *= tx.rgb; keep = smoothstep(.96, .80, tx.a) * uEyes; }
  #endif
  vec3 N = normalize(vNw), Nv = normalize(vNv); if (!gl_FrontFacing) { N = -N; Nv = -Nv; }
  float shade = max(0., vShade), polish = step(vShade, -.5), lum = dot(base, vec3(.3, .55, .15));
  base = mix(base, mix(mix(uShadeA, uShadeB, smoothstep(0., 1., lum)), base, .34), shade);
  float ndl = dot(N, uSun), sm = smoothstep(.35, .65, getShadowMask()), lit = smoothstep(.02, .07, ndl) * sm;
  vec3 dark = mix(mix(base * uTint, uDeep * (.25 + lum), .36), base * mix(uTint, vec3(1.), .45), uLift), c = mix(dark, base * uKey, lit);
  c = mix(c, mix(base, vec3(1.), .38), lit * smoothstep(.915, .93, ndl) * polish * .7);
  float w = uLine * .5;
  // Lit: fine strokes swell towards the edge of the light. Shadow: they close into solid black.
  float lw = mix(-.9, w * .8, smoothstep(.62, 0., ndl)), dw = mix(w * .30, w * 1.2, smoothstep(.12, -.66, ndl)); if (sm < .5 && ndl > 0.) dw = w * .42;
  c = mix(c, base * mix(vec3(.86, .80, .94), uKey, lit), keep);   // eyes stay clear of shadow and strokes, her nose and mouth nearly so
  float e = engrave(vH, mix(dw, lw, lit)) * uStroke * (1. - min(1., keep * 1.3));
  c = mix(c, mix(mix(dark, uBlack, .84), mix(dark, uBlack, .22), lit), e * mix(.94, .78, lit) * mix(1., .55, shade));
  float fr = 1. - max(0., Nv.z), rim = smoothstep(.70, .76, fr) * (1. - smoothstep(-.05, .3, ndl)) * (1. - shade) * (1. - uMatt);
  c = mix(c, mix(base, uRim, .66), rim * .9);
  c = mix(c, vCol * uColor, uFlat);
  c = mix(c, uHaze, smoothstep(uHazeR.x, uHazeR.y, vZ) * .74);
  gColor = vec4(c, uWeight); gData = vec4(Nv.xy, vZ, vId);
}`;
    function material(o) {
      o = o || {};
      const m = new T.ShaderMaterial({
        glslVersion: T.GLSL3, lights: true, vertexColors: !!o.vc, side: o.double ? T.DoubleSide : T.FrontSide, vertexShader: VERT, fragmentShader: FRAG, defines: {},
        uniforms: Object.assign(T.UniformsUtils.clone(T.UniformsLib.lights), look, {
          uColor: val(col(o.color === undefined ? 0xffffff : o.color)), uId: val(o.id || 0), uWeight: val(o.weight || 0), uStroke: val(o.stroke === undefined ? 1 : o.stroke),
          uFlat: val(o.flat ? 1 : 0), uMatt: val(o.matt ? 1 : 0), uLift: val(o.lift || 0), uMap: val(o.map || null), uEyes: val(o.eyes ? 1 : 0),
        }),
      });
      if (o.map) m.defines.INK_MAP = ''; if (o.crowd) m.defines.CROWD = '';
      return m;
    }
    // Decals on top of the picture (ribbons, cues, shadow marks): they blend into the colour and leave normal, depth and id alone.
    function decal(vertexShader, fragment, uniforms, o) {
      return new T.ShaderMaterial(Object.assign({
        glslVersion: T.GLSL3, transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: Object.assign({}, look, uniforms),
        blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor,
        vertexShader, fragmentShader: MRT + 'vec4 ink();\nvoid main(){ vec4 c = ink(); gColor = vec4(c.rgb * c.a, c.a); gData = vec4(0.); }\n' + fragment,
      }, o));
    }
    // Free shaders that still fill both targets: `ink()` returns the colour, the depth is far away unless given.
    const plain = (vertexShader, fragment, uniforms, o) => new T.ShaderMaterial(Object.assign({
      glslVersion: T.GLSL3, uniforms: Object.assign({}, look, uniforms), vertexShader, fragmentShader: MRT + 'uniform float uId, uDepth; vec3 ink();\nvoid main(){ gColor = vec4(ink(), 0.); gData = vec4(0., 0., uDepth, uId); }\n' + fragment,
    }, o));

    const print = {
      tC: val(null), tD: val(null), uPx: val(new T.Vector2()), uS: val(1), uInk: val(col(0x0b0816)), uFar: val(col(0x4a2450)), uPaper: val(col(0xf6efdf)), uBox: val(new T.Vector4(0, 0, 1, 1)), uEdge: val(1),
      uSpeed: val(0), uFocus: val(new T.Vector2(.5, .5)), uAspect: val(1),
    };
    const PRINT = `
precision highp float; precision highp sampler2D; in vec2 vUv; out vec4 o;
uniform sampler2D tC, tD; uniform vec2 uPx, uFocus; uniform vec4 uBox; uniform vec3 uInk, uFar, uPaper; uniform float uS, uSpeed, uAspect, uEdge;
float hash(float n){ return fract(sin(n) * 43758.5453); }
vec3 nrm(vec4 d){ return vec3(d.xy, sqrt(max(0., 1. - dot(d.xy, d.xy)))); }
void main(){
  vec4 c = texture(tC, vUv), d = texture(tD, vUv); vec3 col = c.rgb, n = nrm(d);
  float e = 0., near = d.z, r = mix(1.25, .8, smoothstep(20., 60., d.z)) * uS * mix(1., mix(.3, 1.1, uEdge), step(.4, c.a));   // a small figure keeps its colours: thinner, lighter inner lines
  for (int i = 0; i < 4; i++) {
    float a = float(i) * .7854; vec2 v = vec2(cos(a), sin(a)) * uPx * r; vec4 p = texture(tD, vUv + v), q = texture(tD, vUv - v);
    float id = max(step(.5, abs(p.w - d.w)), step(.5, abs(q.w - d.w)));
    float dz = smoothstep(.5, 1., abs(p.z + q.z - 2. * d.z) / (.0175 * d.z + .12)), cr = smoothstep(.35, .7, 1. - dot(nrm(p), nrm(q)));
    e += max(id, max(dz, cr * .8)); near = min(near, min(p.z, q.z));
  }
  e = smoothstep(.25, 1.6, e) * mix(1., mix(.5, 1., smoothstep(.36, .62, uEdge)), step(.4, c.a));
  float far = smoothstep(22., 46., near); col = mix(col, mix(uInk, uFar, far), e * mix(1., .42, far));
  if (c.a < .4 && vUv.x > uBox.x && vUv.y > uBox.y && vUv.x < uBox.z && vUv.y < uBox.w) {   // brush contour, heavier below and on the right, inside a paper edge
    float big = 0., ring = 0.; vec2 heavy = vec2(-.55, .7) * uPx * uS * uEdge;
    for (int i = 0; i < 14; i++) {
      float a = float(i) * .4488; vec2 v = vec2(cos(a), sin(a)) * uPx * uS * uEdge, u1 = vUv + v * 2.7 + heavy, u2 = vUv + v * 4.7 + heavy;
      if (texture(tC, u1).a > .4 && texture(tD, u1).z < d.z + .4) big += 1.;
      if (texture(tC, u2).a > .9 && texture(tD, u2).z < d.z + .4) ring += 1.;
    }
    col = mix(col, uPaper, smoothstep(.4, 1.6, ring)); col = mix(col, uInk, smoothstep(.4, 1.6, big));
  }
  if (uSpeed > .01) {   // every streak keeps its place, only its strength changes
    vec2 f = (vUv - uFocus) * vec2(uAspect, 1.) / max(1., uAspect) * 2.; float rad = length(f), ang = (atan(f.y, f.x) / 6.28318 + .5) * 120., k = hash(floor(ang)), s = 1. + hash(floor(ang) * 3.) * .35;
    float wd = .27 * smoothstep(s, s + .8, rad) * step(.72, k), q = abs(fract(ang) - .5), aa = fwidth(ang) + .002;
    if (wd > .03 && aa < .5) col = mix(col, k > .92 ? uPaper : uInk, .5 * uSpeed * smoothstep(wd + aa, wd - aa, q));
  }
  vec2 cell = mat2(.866, .5, -.5, .866) * gl_FragCoord.xy / (5.5 * uS); float dots = length(fract(cell) - .5), vg = smoothstep(.86, 1.4, length((vUv - .5) * vec2(1.25, 1.1)) * 1.35);
  col = mix(col, col * vec3(.58, .46, .74), smoothstep(vg * .75, vg * .75 - .12, dots) * step(.02, vg) * .55);
  col += (hash(dot(floor(gl_FragCoord.xy / uS), vec2(12.99, 78.23))) - .5) * .045;   // paper tooth
  o = vec4(col, 1.);
}`;
    const rt = new T.WebGLMultipleRenderTargets(4, 4, 2, { minFilter: T.NearestFilter, magFilter: T.NearestFilter, type: T.HalfFloatType, depthBuffer: true, stencilBuffer: false });
    rt.texture[0].type = T.UnsignedByteType; rt.texture[0].minFilter = rt.texture[0].magFilter = T.LinearFilter;
    print.tC.value = rt.texture[0]; print.tD.value = rt.texture[1];
    const quad = new T.Mesh(new T.PlaneGeometry(2, 2), new T.RawShaderMaterial({ glslVersion: T.GLSL3, uniforms: print, depthTest: false, depthWrite: false, vertexShader: 'in vec3 position; in vec2 uv; out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: PRINT }));
    quad.frustumCulled = false; const page = new T.Scene(); page.add(quad); const flat = new T.Camera();
    return {
      renderer, look, print, material, decal, plain,
      // scale = drawn pixels per CSS pixel, so ink keeps its width on the page
      setSize(w, h, scale) {
        renderer.setSize(w, h, false); rt.setSize(w, h); print.uPx.value.set(1 / w, 1 / h); print.uS.value = look.uDpr.value = scale; print.uAspect.value = w / h;
        look.uRes.value.set(w, h); look.uLine.value = Math.max(4.4, (low ? 6 : 5.4) * scale);
      },
      render(scene, camera) { renderer.info.reset(); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, camera); renderer.setRenderTarget(null); renderer.render(page, flat); },
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
