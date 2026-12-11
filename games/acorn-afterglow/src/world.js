function AfterglowWorld(T, R, canvas) {
  'use strict';
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    powerPreference: 'high-performance',
  });
  const lens = AfterglowLens(T, renderer);
  const camera = new T.PerspectiveCamera(64, 1, 0.09, 2200);
  const scene = new T.Scene(),
    V = T.Vector3,
    rgb = (x) => new T.Color(x);
  const materials = new Map(),
    geometries = new Map();
  function group(parent, x = 0, y = 0, z = 0) {
    const obj = new T.Group();
    obj.position.set(x, y, z);
    parent.add(obj);
    return obj;
  }
  function mesh(parent, geo, mat, x = 0, y = 0, z = 0) {
    const m = new T.Mesh(geo, mat);
    parent.add(m);
    m.position.set(x, y, z);
    return m;
  }
  function paint(color, lit = false) {
    const key = color + ':' + lit;
    if (!materials.has(key))
      materials.set(
        key,
        lit
          ? new T.MeshPhongMaterial({ color, shininess: 42, specular: 0x473b5d })
          : new T.MeshBasicMaterial({ color }),
      );
    return materials.get(key);
  }
  function shape(parent, kind, color, x, y, z, w, h, d, lit = false) {
    if (!geometries.has(kind))
      geometries.set(
        kind,
        {
          box: () => new T.BoxGeometry(),
          ball: () => new T.SphereGeometry(1, 20, 14),
          orb: () => new T.SphereGeometry(1, 12, 8),
          tube: () => new T.CylinderGeometry(1, 1, 1, 14),
          cone: () => new T.ConeGeometry(1, 1, 16),
          ring: () => new T.TorusGeometry(1, 0.15, 8, 24),
          plane: () => new T.PlaneGeometry(),
        }[kind](),
      );
    const m = mesh(parent, geometries.get(kind), paint(color, lit), x, y, z);
    m.scale.set(w, h, d);
    return m;
  }
  // Bake each rigid group into a single draw per material family.
  const unlit = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide });
  const lit = new T.MeshPhongMaterial({ vertexColors: true, shininess: 34, specular: 0x43344a });
  function bake(parent) {
    parent.updateWorldMatrix(true, true);
    const inverse = parent.matrixWorld.clone().invert();
    for (const mat of [unlit, lit]) {
      const pos = [],
        norms = [],
        cols = [],
        indices = [];
      for (const obj of [...parent.children]) {
        if (!obj.isMesh || !!obj.material.isMeshPhongMaterial !== (mat === lit)) continue;
        const matrix = inverse.clone().multiply(obj.matrixWorld);
        const normal = new T.Matrix3().getNormalMatrix(matrix);
        const geo = obj.geometry,
          attr = geo.attributes,
          offset = pos.length / 3,
          v = new V();
        for (let i = 0; i < attr.position.count; i++) {
          v.fromBufferAttribute(attr.position, i).applyMatrix4(matrix).toArray(pos, pos.length);
          v.fromBufferAttribute(attr.normal, i).applyNormalMatrix(normal).toArray(norms, norms.length);
          obj.material.color.toArray(cols, cols.length);
        }
        for (const i of geo.index.array) indices.push(offset + i);
        parent.remove(obj);
      }
      if (!pos.length) continue;
      const geo = new T.BufferGeometry();
      for (const [name, data] of [
        ['position', pos],
        ['normal', norms],
        ['color', cols],
      ])
        geo.setAttribute(name, new T.Float32BufferAttribute(data, 3));
      geo.setIndex(indices);
      mesh(parent, geo, mat);
    }
  }
  function texture(w, h, draw) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d'), w, h);
    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return tex;
  }
  const flare = texture(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [d, a] of [
      [0, 1],
      [0.12, 0.66],
      [0.35, 0.22],
      [0.72, 0.05],
      [1, 0],
    ])
      g.addColorStop(d, 'rgba(255,255,255,' + a + ')');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
  function glow(parent, color, x, y, z, w, h = w, opacity = 0.77) {
    const m = new T.Sprite(
      new T.SpriteMaterial({
        map: flare,
        color,
        opacity,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    );
    m.scale.set(w, h, 1);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }
  function place(obj, frame) {
    obj.position.copy(frame.p);
    obj.quaternion.copy(frame.q);
    return obj;
  }
  const toolkit = { group, shape, mesh, paint, glow, bake, place };
  const racers = AfterglowSkaters(T, R, scene, toolkit);
  const key = new T.DirectionalLight(0xffe6c6, 2.1),
    rim = new T.DirectionalLight(0x69f5ff, 3);
  scene.add(new T.HemisphereLight(0xffeeff, 0xd990ff, 1.58), key, rim, key.target, rim.target);
  const palettes = [
    ['#080528', '#5721ae', '#ff5979', '#fff399', '#ff2685', '#28eaff'],
    ['#010b2f', '#1432a6', '#39dfed', '#e0ffff', '#9066ff', '#12ffda'],
    ['#13052c', '#8d196d', '#ff7047', '#fff394', '#ff3964', '#ffbc39'],
  ];
  let terrain,
    track,
    sky,
    nuts = [],
    seed,
    echo,
    lastTrace;
  function rand() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function shader(fragment, extra = {}) {
    const uniforms = {};
    palettes[track.index].forEach((value, i) => (uniforms['c' + i] = { value: rgb(value) }));
    for (const [k, v] of Object.entries(extra)) uniforms[k] = { value: v };
    return new T.ShaderMaterial({
      uniforms,
      side: T.DoubleSide,
      vertexShader: `
      varying vec3 world; varying vec2 st;
      void main(){st=uv;world=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);}`,
      fragmentShader: `
      uniform vec3 c0,c1,c2,c3,c4,c5;
      varying vec3 world; varying vec2 st;
      float hash(vec2 p){return fract(sin(dot(p,vec2(23.41,57.53)))*4321.22);}
      void main(){
        vec3 ray=world-cameraPosition; float dist=length(ray); vec3 dir=ray/dist;
        vec3 col=c0;
        ${fragment}
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`,
    });
  }
  function horizon() {
    sky = mesh(
      terrain,
      new T.SphereGeometry(1600, 48, 32),
      shader(`
      float ht=max(0.,dir.y);
      col=mix(c2,mix(c1,c0,smoothstep(.04,.67,ht)),smoothstep(.0,.24,ht));
      vec2 uv=vec2(atan(dir.x,-dir.z),asin(dir.y));
      vec2 s=uv*185.;
      col+=step(.985,hash(floor(s)))*(1.-smoothstep(.0,.3,length(fract(s)-.5)))*.66;
      float r=length(uv-vec2(.045,.215));
      col+=c2*.55*exp(-r*4.);
      if(r<.165 && (ht>.22 || fract(ht*51.)>.36-ht)){
        col=mix(c4,c3,smoothstep(.075,.35,ht));
      }
      col+=vec3(.3,.06,.12)*exp(-abs(r-.165)*130.);
      col=mix(col,c0,smoothstep(.0,.15,-dir.y));
    `),
    );
    const ocean = mesh(
      terrain,
      new T.PlaneGeometry(2600, 2600),
      shader(`
      vec2 uv=world.xz*.052;
      vec2 cell=abs(fract(uv)-.5);
      float grid=smoothstep(.48,.5,max(cell.x,cell.y));
      col+=c1*.16+grid*c5*.32;
      col+=c2*.36*pow(max(0.,-dir.z),38.)*(.25+hash(floor(world.xz*vec2(.25,1.))));
      col=mix(col,c1*.42,smoothstep(100.,590.,dist));
    `),
      0,
      -36,
      0,
    );
    ocean.rotation.x = -Math.PI / 2;
    const windows = texture(128, 512, (c, w, h) => {
      c.fillStyle = '#120e34';
      c.fillRect(0, 0, w, h);
      for (let j = 0; j < 64; j++)
        for (let i = 0; i < 12; i++) {
          c.fillStyle = ['#ec98fa', '#9299ff', '#6965c9', '#272368', '#49cdff', '#252147'][Math.floor(rand() * 6)];
          if (rand() < 0.38) c.fillRect(i * 11, j * 8, rand() * 8 + 2, 3);
        }
      c.fillStyle = '#5555a1';
      c.fillRect(0, 0, 2, h);
    });
    const blocks = [],
      trim = group(terrain);
    const colors = palettes[track.index];
    for (let i = 0; i < 1250; i++) {
      const x = rand() * 1550 - 750,
        z = rand() * 1550 - 780;
      let gap = Infinity;
      for (let k = 0; k < track.frames.length; k += 9) {
        const p = track.frames[k].p;
        gap = Math.min(gap, (x - p.x) ** 2 + (z - p.z) ** 2);
      }
      if (gap < 46 ** 2 || (Math.abs(x) < 105 && z < 0 && z > -650)) continue;
      const h = 32 + rand() ** 3 * 155,
        w = 12 + rand() * 22;
      const tint = [colors[4], colors[5], '#7280ff'][i % 3];
      blocks.push(new T.Matrix4().makeScale(w, h, w).setPosition(x, h / 2 - 36, z));
      if (i % 3 === 0) {
        shape(trim, 'box', tint, x, h - 36, z, w + 0.2, 1, w + 0.2);
        shape(trim, 'box', tint, x + w * 0.501, h / 2 - 36, z + w * 0.43, 0.5, h, 0.5);
        if (h > 91) {
          shape(trim, 'box', '#201948', x, h - 29, z, w * 0.55, 15, w * 0.55);
          shape(trim, 'box', tint, x, h - 15, z, 0.65, 23, 0.65);
          shape(trim, 'box', '#ffede2', x, h - 3, z, 1.4, 1.4, 1.4);
        }
      }
    }
    const towers = new T.InstancedMesh(
      new T.BoxGeometry(),
      new T.MeshBasicMaterial({ map: windows }),
      blocks.length,
    );
    blocks.forEach((m, i) => towers.setMatrixAt(i, m));
    terrain.add(towers);
    bake(trim);
  }
  function ribbon(left, right, bottom, top, mat) {
    const positions = [],
      indices = [],
      uv = [];
    const n = track.frames.length;
    for (let i = 0; i <= n; i++) {
      const d = (i * track.length) / n;
      for (const [x, y] of [
        [left, bottom],
        [right, top],
      ]) {
        const p = track.sample(d, x, y).p;
        positions.push(p.x, p.y, p.z);
        uv.push(x, d);
      }
      const j = i * 2;
      if (i < n) indices.push(j, j + 1, j + 2, j + 2, j + 1, j + 3);
    }
    const geo = new T.BufferGeometry();
    geo.setIndex(indices);
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    mesh(terrain, geo, mat);
  }
  function road() {
    ribbon(
      -10.5,
      10.5,
      0,
      0,
      shader(`
      float x=abs(st.x),z=st.y;
      float edge=10.-x;
      vec3 neon=st.x<0.?c5:c4;
      col=vec3(.018,.014,.056)+c1*.055;
      float haze=pow(1.-abs(dir.y),9.);
      col+=neon*(.08+.12*haze)*exp(-abs(edge)*.41);
      float shine=hash(floor(vec2(x*22.,z*.13)));
      col+=neon*shine*.065*exp(-abs(edge)*.24);
      col+=c2*pow(max(-dir.z,0.),22.)*haze*(.13+.12*shine);
      float grid=step(.987,fract(z/6.))*(1.-smoothstep(20.,72.,dist));
      col+=grid*vec3(.05,.037,.14);
      col+=step(.982,fract(x*.5+.5))*vec3(.025,.034,.084)*(1.-smoothstep(22.,64.,dist));
      col+=neon*.6*step(8.7,x)*step(x,9.34)*step(.5,fract((z+edge)/3.));
      col+=neon*.25*exp(-abs(x-8.5)*3.);
      if(abs(x-8.5)<.065)col=neon*1.6;
      if(abs(x-3.4)<.052 && mod(z,8.)<3.)col=vec3(.26,.26,.56);
      if(z<3.2)col=mod(floor(z/.8)+floor(st.x/.8),2.)<.5?vec3(.9):c0;
      col=mix(col,c1*.6,smoothstep(120.,470.,dist));
    `),
    );
    const colors = palettes[track.index];
    const rails = group(terrain);
    function detail(type, color, d, x, h, w, y, len, rz = 0) {
      const m = place(shape(rails, type, color, 0, 0, 0, w, y, len), track.sample(d, x, h));
      m.rotateZ(rz);
      return m;
    }
    for (const sign of [-1, 1]) {
      const x = 10.36 * sign;
      ribbon(
        x,
        x,
        -1.7,
        1.05,
        shader(`
        vec3 neon=st.x<0.?c5:c4;
        float y=fract(st.y/4.);
        col=vec3(.019,.01,.055)+neon*(.08+.29*step(.91,y));
        col=mix(col,c1*.45,smoothstep(120.,460.,dist));
      `),
      );
      for (const h of [0.09, 0.93])
        ribbon(
          x * 0.999,
          x * 0.999,
          h,
          h + 0.15,
          shader(`
        col=(st.x<0.?c5:c4)*1.6+vec3(.22);
      `),
        );
      for (let d = 0; d < track.length; d += 14) {
        detail('box', '#232044', d, x, 1, 0.54, 2.2, 0.65);
        detail('box', colors[sign < 0 ? 5 : 4], d, x, 2.12, 0.52, 0.33, 0.62);
        if (d % 56 === 0) {
          detail('box', '#251a51', d, x * 1.08, 4, 0.34, 9, 0.46);
          detail('box', '#bcfbff', d, x * 0.91, 8.48, 4.4, 0.15, 0.44, -0.16 * sign);
        }
        const { turn } = track.sample(d);
        if (turn * sign < -0.006 && (d < track.length * 0.45 - 8 || d > track.length * 0.45 + 172)) {
          const board = detail('box', '#150b32', d, x * 1.13, 3.55, 5, 3.5, 0.24);
          board.rotateY(-sign * 0.56);
          for (const j of [-1, 0, 1])
            for (const k of [-1, 1]) {
              const bar = shape(rails, 'box', '#ffdc56', 0, 0, 0, 0.39, 1.57, 0.14);
              bar.position
                .copy(board.position)
                .add(new V(j * 1.47, k * 0.57, 0.21).applyQuaternion(board.quaternion));
              bar.quaternion.copy(board.quaternion);
              bar.rotateZ(-sign * k * 0.76);
            }
        }
      }
    }
    // A ribbed light tunnel at the back of each loop.
    for (let j = 0; j < 28; j++) {
      const d = track.length * 0.45 + j * 6;
      for (let k = -4; k <= 4; k++) {
        const angle = k * 0.36;
        detail('box', '#110e32', d, Math.sin(angle) * 12, Math.cos(angle) * 12, 4.75, 0.65, 6.6, -angle);
        detail(
          'box',
          colors[4 + (j % 2)],
          d,
          Math.sin(angle) * 11.58,
          Math.cos(angle) * 11.58,
          4.35,
          0.21,
          0.56,
          -angle,
        );
      }
    }
    for (const s of [-1, 1]) {
      detail('box', '#21113a', 0, s * 10, 5, 1.45, 11, 1.85);
      detail('box', colors[4], 0.98, s * 10, 5, 0.36, 11, 0.2);
    }
    detail('box', '#181339', 0, 0, 9.4, 22, 3.5, 1.6);
    for (const y of [7.6, 11.2]) detail('box', colors[5], 0, 0, y, 22, 0.22, 1.8);
    bake(rails);
    const banner = texture(1024, 128, (c, w, h) => {
      c.fillStyle = '#140d34';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#fff';
      c.font = 'italic 900 90px sans-serif';
      c.textAlign = 'center';
      c.fillText('AFTERGLOW', 512, 98);
      for (let i = 0; i < 10; i++)
        for (let j = 0; j < 4; j++) if ((i + j) % 2 === 0) c.fillRect(i * 32 + (i < 5 ? 0 : 704), j * 32, 32, 32);
    });
    const sign = place(
      mesh(terrain, new T.PlaneGeometry(20, 2.8), new T.MeshBasicMaterial({ map: banner })),
      track.sample(0, 0, 9.42),
    );
    sign.translateZ(0.83);
  }
  function landmarks() {
    const models = group(terrain),
      colors = palettes[track.index];
    for (let d = 38; d < track.length; d += 61) {
      const f = track.sample(d),
        side = rand() < 0.5 ? -1 : 1;
      const base = f.p.clone().add(new V(side * (18 + rand() * 12), 0, 0).applyQuaternion(f.q));
      // Leave space for neighbouring sections of the circuit.
      if (track.frames.some((v, i) => i % 5 === 0 && (v.p.x - base.x) ** 2 + (v.p.z - base.z) ** 2 < 16 ** 2))
        continue;
      function bar(from, to, width, color) {
        const delta = to.clone().sub(from);
        const b = shape(models, 'box', color, 0, 0, 0, width, delta.length(), width);
        b.position.copy(from).lerp(to, 0.5);
        b.quaternion.setFromUnitVectors(new V(0, 1, 0), delta.normalize());
      }
      if (track.index === 0) {
        const top = base.clone().add(new V(side * 2, 8 + rand() * 8, 0));
        bar(base.clone().add(new V(0, -45, 0)), top, 0.48, '#150c39');
        for (let i = 0; i < 9; i++) {
          const a = 2.4 * i;
          const mid = top.clone().add(new V(Math.cos(a) * 3, 1 + rand() * 2, Math.sin(a) * 3));
          const end = top.clone().add(new V(Math.cos(a) * 7, rand() * 3 - 2, Math.sin(a) * 7));
          bar(top, mid, 0.71, '#200b36');
          bar(mid, end, 0.75, '#160d31');
          bar(mid.clone().add(new V(0, 0.41, 0)), end.clone().add(new V(0, 0.41, 0)), 0.12, colors[(i % 2) + 4]);
          for (let j = 1; j <= 4; j++) {
            const start = mid.clone().lerp(end, j / 5);
            bar(start, start.clone().add(new V(Math.sin(a), j / 7 - 1.8, -Math.cos(a))), 0.29, '#180b39');
          }
        }
      } else if (track.index === 1) {
        for (let i = 0; i < 4; i++) {
          const tip = base.clone().add(new V(side * (i * 4), 10 + rand() * 32, i * 3));
          const bottom = base.clone().add(new V(i * 2, -45, i * 4));
          if (
            track.frames.some((v, j) => j % 4 === 0 && (v.p.x - bottom.x) ** 2 + (v.p.z - bottom.z) ** 2 < 32 ** 2)
          )
            continue;
          bar(bottom, tip, 4, '#102065');
          bar(bottom, tip, 4.2, colors[4 + (i % 2)]);
          bar(bottom.clone().add(new V(0, -1, 0.3)), tip.clone().add(new V(0, -1, 0.3)), 4.25, '#1b1962');
        }
      } else {
        const center = base.clone().add(new V(side * 13, 12, 0));
        if (track.frames.some((v, j) => j % 4 === 0 && (v.p.x - center.x) ** 2 + (v.p.z - center.z) ** 2 < 26 ** 2))
          continue;
        for (let j = 0; j < 3; j++) {
          const ring = shape(models, 'ring', colors[3 + j], 0, 0, 0, 9 + j * 2, 9 + j * 2, 1.3);
          ring.position.copy(center);
          ring.quaternion.copy(f.q);
          ring.rotateY(j * 0.63);
          ring.scale.z = 0.5;
        }
      }
    }
    bake(models);
  }
  function pickups() {
    const pads = group(terrain);
    for (const item of track.items) {
      const { x, d, type } = item;
      if (type === 'nut') {
        const obj = place(group(terrain), track.sample(d, x, 1.47));
        const nut = group(obj);
        shape(nut, 'ball', '#ffad0a', 0, -0.06, 0, 0.67, 0.8, 0.67, true);
        shape(nut, 'cone', '#ffcb28', 0, -0.71, 0, 0.33, 0.56, 0.33).rotation.z = Math.PI;
        shape(nut, 'ball', '#fff990', 0, 0.47, 0, 0.8, 0.41, 0.8);
        shape(nut, 'tube', '#ffb125', 0.08, 0.94, 0, 0.105, 0.48, 0.105).rotation.z = -0.42;
        shape(nut, 'ring', '#ffde43', 0, 0.1, 0, 1.29, 1.29, 0.21);
        bake(nut);
        glow(obj, '#ffa100', 0, 0, 0, 5, 5, 0.69);
        nuts.push({ obj, nut, item });
      } else {
        const launch = type === 'jump',
          color = launch ? '#ff3eae' : '#19faff';
        const slab = place(shape(pads, 'box', color, 0, 0, 0, 5.9, 0.12, 10), track.sample(d - 4.8, x, 0.12));
        if (launch) slab.rotateX(0.122);
        slab.translateY(launch ? 0.55 : 0);
        const top = shape(pads, 'box', launch ? '#751776' : '#135ba1', 0, 0, 0, 5.25, 0.04, 9.8);
        top.position.copy(slab.position);
        top.quaternion.copy(slab.quaternion);
        top.translateY(0.078);
        for (let k = -1; k <= 1; k++)
          for (const j of [-1, 1]) {
            const m = shape(pads, 'box', '#edffff', 0, 0, 0, 2.92, 0.05, 0.69);
            m.position.copy(top.position).add(new V(j * 1.16, 0.06, k * 2.88).applyQuaternion(top.quaternion));
            m.quaternion.copy(top.quaternion);
            m.rotateY(-j * 0.51);
          }
      }
    }
    bake(pads);
  }
  function updateTrace(s) {
    if (lastTrace === s.previous) return;
    lastTrace = s.previous;
    if (echo) {
      terrain.remove(echo);
      echo.geometry.dispose();
      echo.material.dispose();
      echo = null;
    }
    if (!lastTrace) return;
    const positions = [],
      indices = [],
      uv = [];
    for (let i = 0; i < lastTrace.length; i++) {
      const d = Math.min(i * 2, track.length);
      for (const sign of [-1, 1]) {
        const v = track.sample(d, lastTrace[i] + sign * 0.93, 0.053).p;
        positions.push(v.x, v.y, v.z);
        uv.push(sign, d);
      }
      const j = 2 * i;
      if (i) indices.push(j - 2, j - 1, j, j, j - 1, j + 1);
    }
    const geo = new T.BufferGeometry();
    geo.setIndex(indices);
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    const mat = shader(`
      float x=abs(st.x);
      col=vec3(1.,.51,.069)*(.48*exp(-x*4.)+.39*exp(-abs(x-.24)*28.));
      col*=1.-smoothstep(44.,145.,dist);
    `);
    mat.blending = T.AdditiveBlending;
    mat.depthWrite = false;
    mat.transparent = true;
    echo = mesh(terrain, geo, mat);
  }
  function load(next) {
    racers.reset();
    speedFov = 0;
    cameraSlide = 0;
    if (track === next) return;
    if (terrain) {
      scene.remove(terrain);
      terrain.traverse((m) => {
        if (m.geometry) m.geometry.dispose();
        if (m.isInstancedMesh) m.dispose();
        if (m.material && m.material !== unlit && m.material !== lit) {
          if (m.material.map !== flare) m.material.map?.dispose();
          m.material.dispose();
        }
      });
    }
    echo = null;
    lastTrace = null;
    track = next;
    terrain = group(scene);
    nuts = [];
    seed = 486;
    scene.fog = new T.FogExp2(track.index === 0 ? 0x612d99 : track.index === 1 ? 0x2053ab : 0x982861, 0.00355);
    horizon();
    road();
    landmarks();
    pickups();
  }
  let quality = 1,
    slowFrames = 0;
  function resize() {
    camera.aspect = innerWidth / innerHeight;
    renderer.setPixelRatio(
      quality * Math.min(devicePixelRatio, 1.7, Math.sqrt(2350000 / (innerWidth * innerHeight))),
    );
    renderer.setSize(innerWidth, innerHeight, false);
  }
  resize();
  addEventListener('resize', resize);
  let speedFov = 0,
    cameraSlide = 0;
  function render(s, dt, countdown, snapshot, reverse = false) {
    // Give slower GPUs a smaller framebuffer before sacrificing simulation time.
    slowFrames = Math.max(0, slowFrames + (dt > 0.029 ? 1 : -2));
    if (slowFrames > 45 && quality > 0.7) {
      quality *= 0.82;
      slowFrames = 0;
      resize();
    }
    const r = s.hero,
      f = track.sample(r.d, r.x);
    const air = R.altitude(r),
      rush = R.clamp((r.speed - 57) / 40, 0, 1);
    speedFov += (rush - speedFov) * Math.min(1, dt * 6);
    cameraSlide += (R.clamp(r.vx, -19, 19) * 0.052 - cameraSlide) * (1 - Math.exp(-dt * 9));
    const portrait = camera.aspect < 0.94;
    camera.fov = (portrait ? 77 : 62) + speedFov * 13;
    camera.updateProjectionMatrix();
    const rear = portrait ? 10.3 : 7.45;
    const spin = reverse
      ? Math.PI
      : countdown > 1
        ? Math.PI * (0.5 - 0.5 * Math.cos(Math.min(1, (countdown - 1) / 2) * Math.PI))
        : 0;
    camera.position
      .copy(f.p)
      .add(
        new V(
          Math.sin(spin) * rear - cameraSlide,
          (portrait ? 5.25 : 3.72) + air * 0.47 - (1.6 * spin) / Math.PI,
          Math.cos(spin) * rear,
        ).applyQuaternion(f.q),
      );
    camera.up
      .set(0, 1, 0)
      .applyQuaternion(f.q)
      .lerp(new V(0, 1, 0), 0.34)
      .normalize();
    const aim = track.sample(r.d + 11, r.x * 0.78, 1.22 + air * 0.22).p;
    aim.lerp(f.p.clone().add(new V(0, 1.42, 0)), Math.min(1, spin * 1.3));
    camera.lookAt(aim);
    camera.rotateZ(-r.tilt * 0.044);
    sky.position.copy(camera.position);
    key.position.copy(camera.position).add(new V(0, 8, 0));
    key.target.position.copy(f.p);
    rim.position.copy(f.p).add(new V(5, 3, -7).applyQuaternion(f.q));
    rim.target.position.copy(f.p);
    for (const { obj, nut, item } of nuts) {
      obj.visible = !s.taken.has(item) && obj.position.distanceToSquared(f.p) < 310 ** 2;
      if (obj.visible) {
        nut.rotation.y = Math.sin(s.time * 3 + item.d) * 0.72;
        nut.position.y = Math.sin(s.time * 4 + item.d) * 0.17;
      }
    }
    updateTrace(s);
    racers.draw(s, dt, countdown, reverse);
    if (snapshot) {
      // A low trackside camera looks back down the trail at the same instant.
      const photo = camera.clone(),
        side = r.x > 0 ? -1 : 1;
      photo.fov = portrait ? 73 : 51;
      photo.position
        .copy(f.p)
        .add(new V(side * 3.1, 1.1 + air * 0.85, portrait ? -6.5 : -4.7).applyQuaternion(f.q));
      photo.lookAt(f.p.clone().add(new V(side * 0.82, 1.26 + air, 0.07).applyQuaternion(f.q)));
      photo.rotateZ(-side * 0.147);
      photo.updateProjectionMatrix();
      key.position.copy(photo.position).add(new V(0, 4, 0));
      lens(scene, photo);
      snapshot(canvas);
      key.position.copy(camera.position).add(new V(0, 8, 0));
    }
    lens(scene, camera);
  }
  return { load, render };
}
