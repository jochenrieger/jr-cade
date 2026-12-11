// Quarter-resolution glow pass. Keep the HUD separate so type stays sharp.
function AfterglowLens(T, renderer) {
  const size = new T.Vector2();
  const full = new T.WebGLRenderTarget(1, 1, { samples: renderer.capabilities.isWebGL2 ? 2 : 0 });
  const soft = new T.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const blur = soft.clone();
  const uniforms = {
    base: { value: full.texture },
    source: { value: soft.texture },
    axis: { value: new T.Vector2() },
    pass: { value: 0 },
  };
  const filter = new T.ShaderMaterial({
    uniforms,
    vertexShader: `varying vec2 st;
      void main(){st=uv; gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `
      varying vec2 st; uniform sampler2D base,source; uniform vec2 axis;uniform int pass;
      vec3 bright(vec2 uv) {
        vec3 c=texture2D(base,uv).rgb;
        float peak=max(c.r,max(c.g,c.b));
        float low=min(c.r,min(c.g,c.b));
        return c*smoothstep(.5,1.,peak)*(.23+.77*(peak-low));
      }
      void main(){
        vec3 c;
        if(pass==0){
          c=.25*(bright(st-axis)+bright(st+axis)+bright(st+vec2(-axis.x,axis.y))+bright(st+vec2(axis.x,-axis.y)));
        }else{
          c=.22*texture2D(source,st).rgb;
          c+=.265*(texture2D(source,st+1.4*axis).rgb+texture2D(source,st-1.4*axis).rgb);
          c+=.125*(texture2D(source,st+3.3*axis).rgb+texture2D(source,st-3.3*axis).rgb);
        }
        if(pass==2){
          vec2 offset=st-.5;
          c=texture2D(base,st).rgb+.54*c;
          c*=1.08-.72*dot(offset,offset);
        }
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  });
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  scene.add(new T.Mesh(new T.PlaneGeometry(2, 2), filter));
  function step(target, pass, x, y) {
    uniforms.pass.value = pass;
    uniforms.axis.value.set(x, y);
    uniforms.source.value = pass === 1 ? soft.texture : blur.texture;
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
  }
  return (world, view) => {
    renderer.getDrawingBufferSize(size);
    const w = Math.ceil(size.x / 4),
      h = Math.ceil(size.y / 4);
    full.setSize(size.x, size.y);
    soft.setSize(w, h);
    blur.setSize(w, h);
    renderer.setRenderTarget(full);
    renderer.render(world, view);
    step(soft, 0, 1 / size.x, 1 / size.y);
    step(blur, 1, 1 / w, 0);
    step(null, 2, 0, 1 / h);
  };
}
