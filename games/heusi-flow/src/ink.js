/* Ink renderer: every surface is drawn as flat colour, violet shadow and engraved hatching into two targets
   (colour + outline weight, normal + depth + id). The print pass then draws the ink lines, the sticker
   contour around the rider, speed lines, impact frames and halftone. Needs WebGL 2. */
const Ink = (() => {
  'use strict';
  const T = THREE;
  T.ColorManagement.enabled = false;   // colours are print colours: they reach the page exactly as written

  // ---- Geometry with a hatch coordinate: aH runs across the engraved lines ------------------------
  function hatch(geo, fn) {
    const p = geo.attributes.position, n = geo.attributes.normal, h = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) h[i] = fn(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i));
    geo.setAttribute('aH', new T.BufferAttribute(h, 1)); return geo;
  }
  const along = (x, y, z, nx, ny, nz) => Math.abs(ny) > 0.7 ? x * 0.55 + z * 0.83 : y + 0.3 * (x + z);
  const P = {
    box: (w, h, d) => hatch(new T.BoxGeometry(w, h, d), along),
    /** Ball with rings tilted like the strokes on an engraved globe. */
    ball: (r, sx = 1, sy = 1, sz = 1, seg = 28) => { const g = new T.SphereGeometry(r, seg, Math.round(seg * 0.7)); g.scale(sx, sy, sz); g.computeVertexNormals(); weldPoles(g); return hatch(g, (x, y, z) => y * 0.9 + x * 0.34 + z * 0.2); },
    dome: (r, sx = 1, sy = 1, sz = 1, seg = 28, part = 0.5) => { const g = new T.SphereGeometry(r, seg, Math.round(seg * 0.5), 0, Math.PI * 2, 0, Math.PI * part); g.scale(sx, sy, sz); g.computeVertexNormals(); weldPoles(g); return hatch(g, (x, y, z) => y * 0.9 + x * 0.34 + z * 0.2); },
    tube: (r1, r2, len, seg = 16, open = false) => hatch(new T.CylinderGeometry(r1, r2, len, seg, 1, open), (x, y, z, nx, ny) => Math.abs(ny) > 0.9 ? x : y),
    /** Limb of unit length along y, centred, with round ends. */
    limb: (r1, r2, seg = 14) => hatch(new T.CylinderGeometry(r1, r2, 1, seg, 3), (x, y) => y * 0.5),
    lathe: (pts, seg = 28) => hatch(new T.LatheGeometry(pts.map(p => new T.Vector2(p[0], p[1])), seg), (x, y, z) => y + x * 0.15),
    torus: (r, t, arc = Math.PI * 2, seg = 28) => hatch(new T.TorusGeometry(r, t, 10, seg, arc), (x, y, z) => y + x * 0.4),
    plane: (w, h) => hatch(new T.PlaneGeometry(w, h), along),
    extrude: (shape, depth, bevel = 0) => hatch(new T.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 14 }), along),
    raw: g => hatch(g, along),
  };
  function weldPoles(g) { // computeVertexNormals leaves a seam at the first meridian
    const p = g.attributes.position, n = g.attributes.normal, seen = new Map();
    for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => Math.round(v * 1e4)).join(); const s = seen.get(k) || [0, 0, 0, []]; s[0] += n.getX(i); s[1] += n.getY(i); s[2] += n.getZ(i); s[3].push(i); seen.set(k, s); }
    for (const s of seen.values()) { const l = Math.hypot(s[0], s[1], s[2]) || 1; for (const i of s[3]) n.setXYZ(i, s[0] / l, s[1] / l, s[2] / l); }
  }

  /** Collects many shapes into one draw call. Colour, outline id and background shade travel per vertex. */
  class Batch {
    constructor() { this.pos = []; this.nor = []; this.uv = []; this.h = []; this.col = []; this.fx = []; this.idx = []; this.n = 0; this.nextId = 1; }
    add(geo, color, o = {}) {
      const m = o.matrix || new T.Matrix4().compose(new T.Vector3(...(o.at || [0, 0, 0])), new T.Quaternion().setFromEuler(new T.Euler(...(o.rot || [0, 0, 0]))), typeof o.scale === 'number' ? new T.Vector3(o.scale, o.scale, o.scale) : new T.Vector3(...(o.scale || [1, 1, 1])));
      const nm = new T.Matrix3().getNormalMatrix(m), v = new T.Vector3(), c = new T.Color(), p = geo.attributes.position, n = geo.attributes.normal, u = geo.attributes.uv, h = geo.attributes.aH;
      const id = o.id ?? this.nextId++, flip = m.determinant() < 0;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i); c.set(typeof color === 'function' ? color(v.x, v.y, v.z, i) : color);
        v.applyMatrix4(m); this.pos.push(v.x, v.y, v.z); v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); this.nor.push(v.x, v.y, v.z);
        this.uv.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0); this.h.push(h ? h.getX(i) * (o.hs || 1) : 0); this.col.push(c.r, c.g, c.b); this.fx.push(id, o.tint || 0, o.shade || 0);
      }
      const ix = geo.index; const count = ix ? ix.count : p.count;
      for (let i = 0; i < count; i += 3) { const a = ix ? ix.getX(i) : i, b = ix ? ix.getX(i + 1) : i + 1, d = ix ? ix.getX(i + 2) : i + 2; if (flip) this.idx.push(this.n + a, this.n + d, this.n + b); else this.idx.push(this.n + a, this.n + b, this.n + d); }
      this.n += p.count; return id;
    }
    geometry() {
      const g = new T.BufferGeometry(), f = (a, s) => new T.Float32BufferAttribute(a, s);
      g.setAttribute('position', f(this.pos, 3)); g.setAttribute('normal', f(this.nor, 3)); g.setAttribute('uv', f(this.uv, 2)); g.setAttribute('aH', f(this.h, 1)); g.setAttribute('aCol', f(this.col, 3)); g.setAttribute('aFx', f(this.fx, 3)); g.setIndex(this.idx);
      return g;
    }
  }

  // ---- Shared look: one set of uniforms for the light and palette ---------------------------------
  const look = {
    uOla: { value: new T.Vector3() }, // screen x, strength, travelling (0 for a single salute)
    uSun: { value: new T.Vector3(-0.45, 0.75, 0.5).normalize() }, uTint: { value: new T.Color(0x7d6bd6) }, uDeep: { value: new T.Color(0x3a2f86) }, uBlack: { value: new T.Color(0x0e0a1c) }, uRim: { value: new T.Color(0x9fd8ff) },
    uShadeA: { value: new T.Color(0x2b2a66) }, uShadeB: { value: new T.Color(0x9a8fd6) }, uHaze: { value: new T.Color(0xf3c08d) }, uHazeR: { value: new T.Vector2(45, 150) },
    uTime: { value: 0 }, uHype: { value: 0 }, uDuck: { value: new T.Vector4(0, 0, 0, 14) }, uLine: { value: 6.5 }, uKey: { value: new T.Color(0xffffff) },
  };
  const VERT = `
#include <common>
#include <shadowmap_pars_vertex>
attribute float aH; attribute vec3 aCol; attribute vec3 aFx;
#ifdef STAND
  attribute vec3 aSalute; uniform vec3 uOla;
#endif
uniform float uTime,uHype,uCrowd,uId; uniform vec3 uColor; uniform vec4 uDuck; // half angle, inner and outer radius, centre z
varying vec3 vCol,vNw,vNv,vPw; varying vec2 vUvI; varying float vH,vShade,vZ; flat varying float vId;
void main(){
  #include <beginnormal_vertex>
  #include <defaultnormal_vertex>
  #include <begin_vertex>
  float id=uId;
  #ifdef INK_BATCH
    vCol=aCol*uColor; vShade=aFx.z; id+=aFx.x;
    #ifdef USE_INSTANCING_COLOR
      vCol=mix(vCol,instanceColor,aFx.y);
    #endif
  #else
    vCol=uColor; vShade=0.;
    #ifdef USE_INSTANCING_COLOR
      vCol*=instanceColor;
    #endif
  #endif
  #ifdef USE_INSTANCING
    id+=float(gl_InstanceID%90)*9.;
    if(uCrowd>.5){ float ph=fract(sin(dot(instanceMatrix[3].xz,vec2(12.9,78.2)))*43758.5); float beat=uTime*(5.2+ph*1.6)+ph*6.28;
      transformed.y+=max(0.,sin(beat))*(.05+uHype*.55); transformed.x+=sin(beat*.5)*.05*position.y;
      #ifdef STAND
        if(uOla.y>0.){
          // Project each seat, so the crest crosses the entire view even as the camera follows the rider.
          vec4 seat=projectionMatrix*modelViewMatrix*instanceMatrix[3];
          float up=1.-smoothstep(.06,.38,abs(seat.x/max(.1,seat.w)-uOla.x)*uOla.z);
          vec3 pose=aSalute;
          if(aFx.x==2.||aFx.x==3.){ // swing sleeves and fists forward from the shoulder
            float angle=(1.-up)*2.5, c=cos(angle), s=sin(angle);
            pose.yz=mat2(c,s,-s,c)*(pose.yz-vec2(.72,0.))+vec2(.72,0.);
            pose.z*=.4; // keep the first row behind the wall
          }
          pose.y+=(up*1.04-.36)*smoothstep(0.,.42,pose.y)*uOla.z;
          transformed=mix(transformed,pose,uOla.y);
        }
      #endif
      vec2 st=vec2(instanceMatrix[3].x,uDuck.w-instanceMatrix[3].z); float sr=length(st); if(abs(atan(st.x,st.y))<uDuck.x&&sr>uDuck.y&&sr<uDuck.z) transformed.y-=.95; }
  #endif
  vH=aH; vUvI=uv; vId=id;
  #include <project_vertex>
  #include <worldpos_vertex>
  #include <shadowmap_vertex>
  vNv=normalize(transformedNormal); vNw=inverseTransformDirection(transformedNormal,viewMatrix); vZ=-mvPosition.z;
  vec4 wp=vec4(transformed,1.);
  #ifdef USE_INSTANCING
    wp=instanceMatrix*wp;
  #endif
  vPw=(modelMatrix*wp).xyz;
}`;
  const FRAG = `
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
layout(location=0) out vec4 gColor; layout(location=1) out vec4 gData;
uniform vec3 uSun,uTint,uDeep,uBlack,uRim,uShadeA,uShadeB,uHaze,uKey; uniform vec2 uHazeR; uniform float uLine,uWeight,uGlow,uHatch,uFlat,uFlash,uShadeAll,uMatt;
uniform sampler2D uMap;
varying vec3 vCol,vNw,vNv,vPw; varying vec2 vUvI; varying float vH,vShade,vZ; flat varying float vId;
float engrave(float h,float w){ // constant line distance on the page, whatever the distance in the world
  float d=max(fwidth(h),1e-6),lg=log2(d*uLine),k=floor(lg),f=lg-k,s=exp2(k+1.);
  float a=abs(fract(h/s)-.5)*s/d,b=abs(fract(h/s+.5)-.5)*s/d,wb=w*(1.-f)-.6*f;
  return max(1.-smoothstep(w-.55,w+.55,a),1.-smoothstep(wb-.55,wb+.55,b));
}
void main(){
  vec4 tx=vec4(1.);
  #ifdef INK_MAP
    tx=texture2D(uMap,vUvI); if(tx.a<.5) discard;
  #endif
  vec3 base=vCol*tx.rgb,N=normalize(vNw),Nv=normalize(vNv); if(!gl_FrontFacing){N=-N;Nv=-Nv;}
  float shade=max(vShade,uShadeAll);
  float lum=dot(base,vec3(.3,.55,.15));
  base=mix(base,mix(mix(uShadeA,uShadeB,smoothstep(.0,1.,lum)),base,.28),shade);
  float ndl=dot(N,uSun),sm=smoothstep(.35,.65,getShadowMask());
  float lit=smoothstep(.02,.07,ndl)*sm;
  vec3 dark=mix(base*uTint,uDeep*(.25+lum),.38);
  vec3 col=mix(dark,base*uKey,lit);
  col=mix(col,mix(base,vec3(1.),.34),lit*smoothstep(.93,.95,ndl)*(1.-shade)*(1.-uMatt)*.6);
  float w=uLine*.5;
  // Lit: fine strokes thicken towards the edge of the light. Shadow: they close into solid black.
  float lw=mix(-.9,w*.8,smoothstep(.66,.0,ndl)),dw=mix(w*.30,w*1.25,smoothstep(.12,-.62,ndl)); if(sm<.5&&ndl>.0)dw=w*.5;
  float e=engrave(vH*uHatch,mix(dw,lw,lit))*(1.-uFlat);
  vec3 line=mix(mix(dark,uBlack,.86),mix(dark,uBlack,.25),lit);
  col=mix(col,line,e*mix(.95,.8,lit)*mix(1.,.6,shade));
  float fr=1.-max(0.,Nv.z),rim=smoothstep(.70,.76,fr)*(1.-smoothstep(-.05,.3,ndl))*(1.-shade);
  col=mix(col,mix(base,uRim,.62),rim*.92*(1.-uFlat));
  col=mix(col,uRim,smoothstep(.62,.7,fr)*smoothstep(.0,.25,-Nv.x+Nv.y*.4)*shade*.8*(1.-uFlat));
  col=mix(col,base,max(uGlow,uFlat));
  col=mix(col,vec3(1.),uFlash);
  float hz=smoothstep(uHazeR.x,uHazeR.y,vZ); col=mix(col,uHaze,hz*.75);
  gColor=vec4(col,uWeight); gData=vec4(Nv.xy,vZ,vId);
}`;
  const materials = [];
  function material(o = {}) {
    const m = new T.ShaderMaterial({
      glslVersion: T.GLSL3, lights: true, side: o.double ? T.DoubleSide : T.FrontSide, vertexShader: VERT, fragmentShader: FRAG, defines: {},
      uniforms: Object.assign(T.UniformsUtils.clone(T.UniformsLib.lights), look, {
        uColor: { value: new T.Color(o.color ?? 0xffffff) }, uId: { value: o.id || 0 }, uWeight: { value: o.weight || 0 }, uGlow: { value: o.glow || 0 }, uFlat: { value: o.flat ? 1 : 0 }, uHatch: { value: o.hatch || 1 },
        uCrowd: { value: o.crowd ? 1 : 0 }, uMap: { value: o.map || null }, uFlash: { value: 0 }, uShadeAll: { value: o.shade || 0 }, uMatt: { value: o.matt ? 1 : 0 },
      }),
    });
    if (o.batch) m.defines.INK_BATCH = ''; if (o.map) m.defines.INK_MAP = '';
    materials.push(m); return m;
  }

  // ---- Print pass ---------------------------------------------------------------------------------
  const print = {
    tC: { value: null }, tD: { value: null }, uPx: { value: new T.Vector2() }, uS: { value: 1 }, uInk: { value: new T.Color(0x0b0816) }, uFar: { value: new T.Color(0x1b1438) }, uSticker: { value: new T.Color(0xf3ead6) },
    uSpeed: { value: 0 }, uFocus: { value: new T.Vector2(0.5, 0.5) }, uTick: { value: 0 }, uImpact: { value: 0 }, uImpactA: { value: new T.Color(0xffffff) }, uImpactB: { value: new T.Color(0x0b0816) }, uMis: { value: 0 }, uVig: { value: 1 }, uAspect: { value: 1 }, uDim: { value: 0 },
  };
  const PRINT = `
precision highp float; precision highp sampler2D; in vec2 vUv; out vec4 o;
uniform sampler2D tC,tD; uniform vec2 uPx,uFocus; uniform vec3 uInk,uFar,uSticker,uImpactA,uImpactB; uniform float uS,uSpeed,uTick,uImpact,uMis,uVig,uAspect,uDim;
float hash(float n){return fract(sin(n)*43758.5453);}
vec3 nrm(vec4 d){return vec3(d.xy,sqrt(max(0.,1.-dot(d.xy,d.xy))));}
void main(){
  vec4 c=texture(tC,vUv),d=texture(tD,vUv); vec3 col=c.rgb,n=nrm(d);
  if(uMis>.01){ vec2 m=vec2(uMis,-.6*uMis)*uPx*uS; col.r=texture(tC,vUv+m).r; col.b=texture(tC,vUv-m).b; }
  float e=0.,near=d.z; float r=mix(1.3,.8,smoothstep(20.,70.,d.z))*uS;
  for(int i=0;i<4;i++){
    float a=float(i)*.7854; vec2 v=vec2(cos(a),sin(a))*uPx*r; vec4 p=texture(tD,vUv+v),q=texture(tD,vUv-v);
    float id=max(step(.5,abs(p.w-d.w)),step(.5,abs(q.w-d.w)));
    float dz=smoothstep(.5,1.,abs(p.z+q.z-2.*d.z)/(.05*d.z*.35+.12));
    float cr=smoothstep(.35,.7,1.-dot(nrm(p),nrm(q)));
    e+=max(id,max(dz,cr*.8)); near=min(near,min(p.z,q.z));
  }
  e=smoothstep(.25,1.6,e);
  float far=smoothstep(26.,62.,near); col=mix(col,mix(uInk,uFar,far),e*mix(1.,.55,far));
  float big=0.,ring=0.;
  for(int i=0;i<14;i++){
    float a=float(i)*.4488; vec2 v=vec2(cos(a),sin(a));
    vec2 u1=vUv+v*uPx*3.0*uS,u2=vUv+v*uPx*4.7*uS; float w1=texture(tC,u1).a,w2=texture(tC,u2).a;
    if(w1>.4&&c.a<.4&&texture(tD,u1).z<d.z+.3) big+=1.;
    if(w2>.9&&c.a<.4&&texture(tD,u2).z<d.z+.3) ring+=1.;
  }
  col=mix(col,uSticker,smoothstep(.4,1.6,ring)); col=mix(col,uInk,smoothstep(.4,1.6,big));
  vec2 f=(vUv-uFocus)*vec2(uAspect,1.); float rad=length(f),ang=atan(f.y,f.x);
  if(uSpeed>.01){
    float k=floor(ang*34.),s=hash(k+floor(uTick)*17.),t=fract(ang*34.);
    float len=mix(.95,.34,uSpeed*(.55+.45*hash(k*3.1+floor(uTick)))),wd=smoothstep(len,len+.7,rad)*.5*step(.45,s);
    float ln=smoothstep(wd,wd-.12,abs(t-.5))*step(.001,wd); col=mix(col,s>.72?uInk:uSticker,ln*min(1.,uSpeed*1.5));
  }
  if(uImpact>.01){
    float l=dot(col,vec3(.35,.5,.15)); float k=floor(ang*22.),t=fract(ang*22.),wd=smoothstep(.16,.9,rad+.18*hash(k+floor(uTick)))*.5; float ln=step(abs(t-.5),wd*step(.35,hash(k*1.7)));
    vec3 im=mix(uImpactB,uImpactA,smoothstep(.40,.46,l)); im=mix(im,uImpactB,ln*(1.-step(.4,c.a))); col=mix(col,im,step(.5,uImpact));
  }
  vec2 cell=gl_FragCoord.xy/(5.5*uS); cell=mat2(.866,.5,-.5,.866)*cell; float dots=length(fract(cell)-.5),vg=smoothstep(.80,1.32,length((vUv-.5)*vec2(1.25,1.1))*1.35);
  col=mix(col,col*vec3(.55,.48,.78),smoothstep(vg*.75,vg*.75-.12,dots)*step(.02,vg)*uVig);
  col*=1.-uDim*.55;
  col+=(hash(dot(floor(gl_FragCoord.xy/uS),vec2(12.99,78.23)))-.5)*.05;
  o=vec4(col,1.);
}`;

  function create(canvas) {
    const renderer = new T.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false });
    if (!renderer.capabilities.isWebGL2) throw new Error('WebGL 2 fehlt.');
    renderer.getContext().getExtension('EXT_color_buffer_float') || renderer.getContext().getExtension('EXT_color_buffer_half_float');
    renderer.setPixelRatio(1); renderer.autoClear = false; renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap; renderer.toneMapping = T.NoToneMapping; renderer.outputColorSpace = T.LinearSRGBColorSpace;
    const rt = new T.WebGLMultipleRenderTargets(4, 4, 2, { minFilter: T.NearestFilter, magFilter: T.NearestFilter, type: T.HalfFloatType, depthBuffer: true, stencilBuffer: false });
    rt.texture[0].type = T.UnsignedByteType; rt.texture[0].minFilter = rt.texture[0].magFilter = T.LinearFilter;
    print.tC.value = rt.texture[0]; print.tD.value = rt.texture[1];
    const quad = new T.Mesh(new T.PlaneGeometry(2, 2), new T.RawShaderMaterial({ glslVersion: T.GLSL3, uniforms: print, depthTest: false, depthWrite: false, vertexShader: 'in vec3 position;in vec2 uv;out vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: PRINT }));
    quad.frustumCulled = false; const page = new T.Scene(); page.add(quad); const flat = new T.Camera();
    let W = 0, H = 0;
    return {
      renderer, print, look,
      /** Size in device pixels; scale = device pixels per CSS pixel, so ink keeps its width on the page. */
      setSize(w, h, scale) { if (w === W && h === H) return; W = w; H = h; renderer.setSize(w, h, false); rt.setSize(w, h); print.uPx.value.set(1 / w, 1 / h); print.uS.value = scale; print.uAspect.value = w / h; look.uLine.value = Math.max(4.6, 6 * scale); },
      render(scene, camera) { renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, camera); renderer.setRenderTarget(null); renderer.render(page, flat); },
    };
  }
  return { create, material, Batch, P, look, print, hatch, materials };
})();
