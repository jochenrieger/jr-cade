function AfterglowSkaters(T, R, scene, tools) {
  'use strict';
  const { shape, mesh, group, glow, bake, place } = tools;
  const V = T.Vector3,
    PI = Math.PI,
    cream = '#ffe5bc',
    ink = '#161333',
    white = '#fff6e2';
  const teams = [
    ['#ef6e21', '#ef1837', '#ffa928'],
    ['#b494df', '#6f38ed', '#be75ff'],
    ['#ff9147', '#008a97', '#1fffe8'],
    ['#fbeada', '#ff3990', '#ff54af'],
    ['#88829b', '#224ad5', '#578bff'],
    ['#f4af64', '#6aad22', '#beff44'],
  ];
  let sphere;
  function ball(g, c, x, y, z, w, h, d, lit = true) {
    return shape(g, sphere, c, x, y, z, w, h, d, lit);
  }
  function link(g, c, p, q, r) {
    const diff = q.clone().sub(p),
      mid = p.clone().lerp(q, 0.5);
    const m = ball(g, c, mid.x, mid.y, mid.z, r, diff.length() / 2 + r * 0.45, r);
    m.quaternion.setFromUnitVectors(new V(0, 1, 0), diff.normalize());
    return m;
  }
  function tail(parent, fur, id) {
    const tail = group(parent, 0, 0.91, 0.2);
    const pts = [
      [0, 0, 0],
      [0.22, 0.14, 0.56],
      [0.53, 0.61, 0.89],
      [0.72, 1.3, 1.01],
      [0.77, 1.7, 0.74],
      [0.68, 1.87, 0.34],
      [0.54, 1.72, 0.05],
    ];
    const path = new T.CatmullRomCurve3(pts.map((p) => new V(...p)));
    const girth = [0.09, 0.22, 0.37, 0.449, 0.402, 0.26, 0.008];
    const bands = 42,
      slices = 18;
    const frames = path.computeFrenetFrames(bands, false);
    const positions = [],
      colors = [],
      indices = [];
    for (let i = 0; i <= bands; i++) {
      const t = i / bands,
        u = t * 6,
        k = Math.min(5, Math.floor(u));
      const center = path.getPointAt(t),
        r = girth[k] + (girth[k + 1] - girth[k]) * (u - k);
      for (let j = 0; j < slices; j++) {
        const a = (j * 2 * PI) / slices;
        center
          .clone()
          .addScaledVector(frames.normals[i], Math.cos(a) * r)
          .addScaledVector(frames.binormals[i], Math.sin(a) * r)
          .toArray(positions, positions.length);
        const stripe = id === 4 && Math.floor(i / 6) % 2 === 1;
        const color = new T.Color(stripe ? ink : t > 0.8 + 0.04 * Math.cos(a * 4) ? cream : fur);
        color
          .multiplyScalar(0.84 + 0.13 * Math.cos(a * 3) + 0.07 * Math.sin(a * 7 + t * 2))
          .toArray(colors, colors.length);
        if (i < bands) {
          const a0 = i * slices + j,
            a1 = i * slices + ((j + 1) % slices);
          indices.push(a0, a1, a0 + slices, a1, a1 + slices, a0 + slices);
        }
      }
    }
    const geo = new T.BufferGeometry();
    geo.setIndex(indices);
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    mesh(
      tail,
      geo,
      new T.MeshPhongMaterial({ vertexColors: true, side: T.DoubleSide, shininess: 8, specular: 0x311316 }),
    );
    return tail;
  }
  function skater(id) {
    sphere = id ? 'orb' : 'ball';
    const [fur, coat, light] = teams[id],
      frame = group(scene),
      body = group(frame),
      trunk = group(body);
    const head = group(trunk, 0, 1.98, -0.38);
    ball(trunk, ink, 0, 0.9, 0, 0.39, 0.273, 0.352);
    ball(trunk, coat, 0, 1.28, -0.147, 0.412, 0.56, 0.345).rotation.x = -0.3;
    ball(trunk, cream, 0, 1.35, -0.32, 0.31, 0.423, 0.244).rotation.x = -0.38;
    ball(trunk, white, 0, 1.05, -0.068, 0.404, 0.102, 0.339);
    ball(trunk, coat, 0, 1.6, -0.273, 0.44, 0.159, 0.372);
    ball(head, fur, 0, 0.064, 0, 0.63, 0.604, 0.573);
    ball(head, fur, 0, -0.116, 0, 0.695, 0.38, 0.536);
    ball(head, cream, 0, -0.214, -0.4, 0.51, 0.28, 0.315);
    ball(head, ink, 0, -0.14, -0.71, 0.133, 0.084, 0.085);
    ball(head, ink, 0, -0.306, -0.684, 0.106, 0.039, 0.023);
    ball(head, white, 0, -0.281, -0.709, 0.07, 0.036, 0.013);
    ball(head, coat, 0, 0.371, 0.05, 0.704, 0.546, 0.65);
    ball(head, ink, 0, 0.23, 0.048, 0.719, 0.072, 0.67);
    ball(head, coat, 0, 0.29, -0.44, 0.648, 0.084, 0.384);
    ball(head, white, 0, 0.391, 0.052, 0.125, 0.554, 0.674);
    ball(head, coat, 0, 0.14, 0.33, 0.68, 0.459, 0.386);
    ball(head, white, 0, 0.156, 0.352, 0.122, 0.49, 0.406);
    shape(head, 'box', ink, 0, 0.118, 0.738, 0.5, 0.131, 0.053);
    shape(head, 'box', '#68ffff', 0, 0.125, 0.77, 0.412, 0.064, 0.03);
    for (const j of [-1, 1]) {
      const earHeight = id === 3 ? 0.64 : 0.3;
      const ear = ball(head, fur, j * 0.446, 0.738, 0, 0.162, earHeight, 0.158);
      ear.rotation.z = -j * 0.32;
      ear.rotation.x = 0.25;
      ball(head, '#e98473', j * 0.452, 0.782, -0.105, 0.093, earHeight * 0.7, 0.079).rotation.z = -j * 0.32;
      for (const [delta, c, rad] of [
        [0, ink, 0.24],
        [0.067, '#39fbff', 0.186],
        [0.093, coat, 0.144],
      ]) {
        ball(head, c, j * (0.632 + delta), 0.066, 0.04, 0.082, rad, rad);
      }
      ball(head, cream, j * 0.403, -0.189, -0.325, 0.272, 0.157, 0.181).rotation.z = j * 0.24;
      ball(head, white, j * 0.27, 0.018, -0.489, 0.186, 0.217, 0.092);
      ball(head, '#512024', j * 0.251, 0.008, -0.566, 0.117, 0.175, 0.057);
      ball(head, '#180f22', j * 0.24, 0.012, -0.588, 0.083, 0.128, 0.057);
      ball(head, white, j * 0.213, 0.083, -0.64, 0.035, 0.045, 0.02, false);
      ball(head, '#68251b', j * 0.261, 0.174, -0.572, 0.201, 0.052, 0.053).rotation.z = j * 0.31;
    }
    bake(head);
    bake(trunk);
    const plume = tail(trunk, fur, id);
    if (!id) {
      glow(plume, '#ffb835', 0.65, 1.85, 0.46, 0.93, 0.88, 0.67);
      glow(head, '#38fbff', 0, 0.12, 0.805, 0.84, 0.42, 0.55);
    }
    if (id === 3) plume.scale.set(0.65, 0.29, 0.62);
    const limbs = [];
    for (const j of [-1, 1]) {
      const arm = group(trunk, j * 0.32, 1.522, -0.204),
        leg = group(body, j * 0.197, 0.91, 0);
      link(arm, coat, new V(), new V(j * 0.264, -0.36, 0.121), 0.162);
      link(arm, white, new V(j * 0.175, -0.228, 0.079), new V(j * 0.207, -0.272, 0.091), 0.169);
      ball(arm, ink, j * 0.265, -0.368, 0.115, 0.162, 0.151, 0.151);
      link(arm, fur, new V(j * 0.264, -0.36, 0.121), new V(j * 0.42, -0.612, -0.114), 0.115);
      ball(arm, ink, j * 0.451, -0.64, -0.166, 0.152, 0.151, 0.183);
      ball(arm, coat, j * 0.502, -0.644, -0.16, 0.135, 0.108, 0.142);
      ball(arm, ink, j * 0.38, -0.625, -0.288, 0.081, 0.078, 0.084);
      bake(arm);
      const knee = new V(j * 0.113, -0.326, -0.29),
        ankle = new V(j * 0.187, -0.685, 0.018);
      link(leg, fur, new V(), knee, 0.154);
      link(leg, ink, knee, ankle, 0.131);
      ball(leg, cream, knee.x, knee.y, knee.z - 0.054, 0.166, 0.171, 0.171);
      ball(leg, white, ankle.x, -0.582, 0.009, 0.166, 0.21, 0.172);
      ball(leg, coat, ankle.x, -0.558, 0.038, 0.171, 0.088, 0.178);
      const skate = group(leg, ankle.x, ankle.y, ankle.z);
      ball(skate, white, 0, 0.04, -0.087, 0.188, 0.142, 0.333);
      ball(skate, coat, 0, 0.026, -0.283, 0.19, 0.114, 0.157);
      ball(skate, coat, 0, 0.069, 0.112, 0.156, 0.144, 0.069);
      shape(skate, 'box', ink, 0, -0.081, -0.1, 0.312, 0.095, 0.592);
      for (const x of [-0.139, 0.139])
        for (const z of [-0.296, 0.086]) {
          shape(skate, 'tube', light, x, -0.147, z, 0.093, 0.106, 0.093).rotation.z = PI / 2;
          shape(skate, 'tube', white, x, -0.147, z, 0.049, 0.119, 0.049).rotation.z = PI / 2;
        }
      bake(leg);
      bake(skate);
      glow(skate, light, 0, -0.106, 0.151, 0.83, 0.56, 0.86);
      limbs.push({ arm, leg, skate, j });
    }
    const shadow = mesh(
      frame,
      new T.CircleGeometry(1, 24),
      new T.MeshBasicMaterial({ color: 0x04031c, transparent: true, opacity: 0.66, depthWrite: false }),
    );
    shadow.rotation.x = -PI / 2;
    shadow.scale.set(0.98, 1.1, 1);
    shadow.position.y = 0.045;
    glow(frame, light, 0, 0.08, 0, 3.8, 0.56, 0.33);
    const trails = [trail(id ? light : '#ff2994'), trail(id ? light : '#27faff')];
    return { frame, body, trunk, head, plume, limbs, trails, shadow };
  }
  // Both wheel ribbons follow actual animated boot positions in world space.
  function trail(color) {
    const n = 72,
      pos = new T.BufferAttribute(new Float32Array(n * 6), 3);
    const geo = new T.BufferGeometry(),
      uv = [],
      indices = [],
      history = [];
    for (let i = 0; i < n; i++) {
      uv.push(-1, i / n, 1, i / n);
      const j = 2 * i;
      if (i) indices.push(j - 2, j - 1, j, j, j - 1, j + 1);
    }
    geo.setAttribute('position', pos);
    geo.setIndex(indices);
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    const mat = new T.ShaderMaterial({
      uniforms: { light: { value: new T.Color(color) }, power: { value: 0 }, clock: { value: 0 } },
      vertexShader: `varying vec2 st;
        void main(){st=uv; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 st;uniform vec3 light;uniform float power,clock;
        void main(){float x=abs(st.x);
          vec3 c=mix(light,.6+.4*cos(vec3(0.,2.,4.)+clock*6.+st.y*14.),power);
          float a=pow(1.-st.y,1.35);
          gl_FragColor=vec4((c*(1.15-x)+vec3(.8)*(1.-smoothstep(.0,.15,x))),a*(.68*exp(-3.*x)+.78*(1.-smoothstep(.0,.33,x))));
          #include <colorspace_fragment>
        }`,
      transparent: true,
      blending: T.AdditiveBlending,
      side: T.DoubleSide,
      depthWrite: false,
    });
    const m = mesh(scene, geo, mat);
    m.frustumCulled = false;
    function update(point, side, s) {
      mat.uniforms.power.value = s.drive ? 1 : 0;
      mat.uniforms.clock.value = s.time;
      if (!history.length || point.distanceToSquared(history[0].point) > 0.35) history.unshift({ point, side });
      if (history.length > n) history.pop();
      m.visible = history.length > 1;
      for (let i = 0; i < n; i++) {
        const { point: p, side: d } = history[Math.min(i, history.length - 1)];
        pos.setXYZ(2 * i, p.x - d.x, p.y - d.y, p.z - d.z);
        pos.setXYZ(2 * i + 1, p.x + d.x, p.y + d.y, p.z + d.z);
      }
      pos.needsUpdate = true;
    }
    return {
      update,
      reset() {
        history.length = 0;
        m.visible = false;
      },
    };
  }
  const pack = teams.map((_, i) => skater(i));
  function draw(s, dt, countdown, reverse) {
    s.riders.forEach((r, i) => {
      const { frame, trunk, head, plume, body, limbs, trails, shadow } = pack[i];
      const ahead = (r.d - s.hero.d) * (reverse ? -1 : 1);
      frame.visible = !i || (ahead < 280 && ahead > -1.6 && (!countdown || countdown < 1.6));
      if (!frame.visible) {
        trails.forEach((t) => t.reset());
        return;
      }
      place(frame, s.track.sample(r.d, r.x));
      const lean = r.tilt,
        phase = s.time * 9.3 + i,
        step = Math.sin(phase),
        air = R.altitude(r);
      const tuck = !i && s.carving ? 1 : 0,
        sprint = (i || !s.drive) && !r.air && !r.boost && !countdown;
      body.position.y = air;
      body.rotation.y = -r.vx * 0.016 - lean * 0.17 + (r.air ? PI * 2 * (1 - r.air / R.jumpTime) : 0);
      shadow.material.opacity = 0.67 - air * 0.106;
      trunk.rotation.z = -lean * 0.43;
      trunk.position.x = -lean * 0.35;
      trunk.position.y = Math.sin(phase * 2) * 0.037 - tuck * 0.163;
      trunk.rotation.x = -0.093 * tuck;
      head.rotation.y = -lean * 0.24;
      head.rotation.z = lean * 0.23;
      plume.rotation.z = 0.12 * Math.sin(phase * 0.47) - 0.25 + lean * 0.19;
      plume.rotation.x = 0.28 + 0.175 * tuck + 0.052 * Math.sin(phase * 0.9);
      plume.rotation.y = 0.27 + lean * 0.57;
      for (const [k, { arm, leg, skate, j }] of limbs.entries()) {
        arm.rotation.x = (sprint ? step * j * 0.85 : -0.85) + lean * 0.49 * j;
        arm.rotation.z = j * (0.19 + air * 0.24) + lean * 0.46;
        leg.rotation.x = sprint ? step * j * 0.43 : 0;
        leg.rotation.z = j * ((sprint ? 0.13 + 0.15 * step * j : 0.09) + tuck * 0.19);
        leg.position.y = 0.91 - Math.abs(leg.rotation.x) * 0.052;
        skate.rotation.x = -leg.rotation.x;
        skate.rotation.z = -leg.rotation.z;
        if (!countdown) {
          const p = skate.localToWorld(new V(0, -0.066, 0.13));
          const side = new V(i ? 0.54 : r.boost || s.drive ? 1.12 : 0.72, 0.08 * j, 0).applyQuaternion(
            frame.quaternion,
          );
          trails[k].update(p, side, s);
        }
      }
    });
  }
  return {
    draw,
    reset() {
      pack.forEach((p) => p.trails.forEach((t) => t.reset()));
    },
  };
}
