// Evaluate once in the built game with ?test=1 after __bmx.ready.
// Save the displayed image as cover.jpg (1488 × 837). Reload to resume play.
(() => {
  const h = window.__bmx,
    T = THREE,
    V = (...xyz) => new T.Vector3(...xyz);
  const { renderer, camera, scene } = h.view;
  h.manual(true);
  h.start();
  // Stage the airborne bike just over the lip at x = 4.05 m, travelling back in.
  const quaternion = new T.Quaternion().setFromEuler(
    new T.Euler(0.57, -0.606, 0.18, "YZX"),
  );
  h.reset({
    x: 4.04,
    y: 2.18,
    z: 3,
    quaternion,
    velocity: { x: -0.65, y: 2.8, z: 0 },
  });
  for (let tick = 0; tick < 35; tick++) {
    h.physics.step({ tabletop: true, assisted: false, noRecovery: true });
  }
  const state = h.physics.snapshot();
  if (state.bail || state.trick?.name !== "tabletop") {
    throw new Error("Expected an airborne tabletop");
  }
  h.render();
  const origin = V().copy(h.physics.snapshot().position);
  // Preserve the simulated bike. Build the cover pose in world coordinates
  // relative to the frame centre, using the fork and pedals as contact points.
  const { rig } = h.view;
  rig.torso.visible = rig.pelvis.visible = false;
  for (const limb of rig.limbs) {
    for (const part of Object.values(limb))
      if (part.isObject3D) part.visible = false;
  }
  const up = V(0, 1, 0),
    skin = 0xc48c6d,
    tee = 0x263a43,
    khaki = 0x766f5b,
    rubber = 0x202729,
    shell = 0xd4e2dc,
    shoe = 0x373d3b;
  function group(parent, position) {
    const g = new T.Group();
    g.position.copy(position);
    parent.add(g);
    return g;
  }
  const rider = group(scene, origin);
  function mesh(parent, p, geometry, color) {
    const m = new T.Mesh(
      geometry,
      new T.MeshStandardMaterial({ color, flatShading: true, roughness: 0.72 }),
    );
    m.position.copy(p);
    m.castShadow = true;
    parent.add(m);
    return m;
  }
  function oval(parent, p, w, h, d, color) {
    const m = mesh(parent, p, new T.SphereGeometry(1, 12, 10), color);
    m.scale.set(w / 2, h / 2, d / 2);
    return m;
  }
  function link(parent, a, b, r1, r2, color) {
    const m = mesh(
      parent,
      a.clone().lerp(b, 0.5),
      new T.CylinderGeometry(r2, r1, a.distanceTo(b), 10),
      color,
    );
    m.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize());
    return m;
  }
  // The helmet rim dips at the back. Its forward edge clears the brow.
  // Local +Z points out of the face.
  function helmet(head) {
    const point = (azimuth, t) => {
      const rear = Math.max(0, -Math.cos(azimuth));
      const angle = t * (1.55 + 0.72 * rear * rear);
      return V(
        0.125 * Math.sin(angle) * Math.sin(azimuth),
        0.055 + 0.121 * Math.cos(angle),
        -0.012 + 0.145 * Math.sin(angle) * Math.cos(azimuth),
      );
    };
    const vertices = [],
      indices = [],
      sides = 32,
      rows = 14;
    for (let row = 0; row <= rows; row++) {
      for (let i = 0; i < sides; i++) {
        const a = (i * 2 * Math.PI) / sides;
        vertices.push(...point(a, row / rows).toArray());
        if (row === rows) {
          link(
            head,
            point(a, 1),
            point(a + (2 * Math.PI) / sides, 1),
            0.006,
            0.006,
            rubber,
          );
          continue;
        }
        // Four openings between the crown and the sides expose the dark liner.
        if (row >= 3 && row < 6 && [4, 11, 20, 27].includes(i)) continue;
        const j = row * sides + i,
          k = row * sides + ((i + 1) % sides);
        indices.push(j, j + sides, k, k, j + sides, k + sides);
      }
    }
    const liner = mesh(
      head,
      V(0, 0.055, -0.012),
      new T.SphereGeometry(1, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2),
      rubber,
    );
    liner.scale.set(0.12, 0.115, 0.139);
    const geometry = new T.BufferGeometry();
    geometry.setAttribute(
      "position",
      new T.Float32BufferAttribute(vertices, 3),
    );
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    mesh(head, V(), geometry, shell).material.side = T.DoubleSide;
    for (const s of [-1, 1]) {
      const buckle = V(s * 0.085, -0.073, 0.012);
      for (const z of [-0.066, 0.062])
        link(
          head,
          V(s * 0.107, z > 0 ? 0.056 : 0.033, z),
          buckle,
          0.007,
          0.007,
          rubber,
        );
      link(head, buckle, V(s * 0.042, -0.13, 0.052), 0.008, 0.008, rubber);
    }
    link(
      head,
      V(-0.042, -0.13, 0.052),
      V(0.042, -0.13, 0.052),
      0.008,
      0.008,
      rubber,
    );
  }
  function buildHead(shoulders) {
    const centre = V(-0.353, 0.914, 0.423);
    const head = group(rider, centre);
    head.rotation.set(0.24, 0.91, -0.12, "YXZ");
    link(
      rider,
      shoulders,
      centre.clone().add(V(-0.033, -0.04, -0.028)),
      0.086,
      0.066,
      skin,
    );
    oval(head, V(), 0.204, 0.252, 0.225, skin);
    oval(head, V(0, -0.056, 0.027), 0.176, 0.148, 0.175, skin);
    oval(head, V(0, -0.01, -0.047), 0.213, 0.196, 0.165, 0x48342c);
    for (const s of [-1, 1]) {
      oval(head, V(0.106 * s, -0.022, 0), 0.038, 0.064, 0.04, skin);
      oval(head, V(0.043 * s, 0.005, 0.103), 0.021, 0.025, 0.014, 0x221b1d);
      link(
        head,
        V(0.022 * s, 0.027, 0.111),
        V(0.065 * s, 0.034, 0.09),
        0.006,
        0.007,
        0x422a21,
      );
    }
    oval(head, V(0, -0.026, 0.111), 0.039, 0.051, 0.046, skin);
    oval(head, V(0, -0.069, 0.113), 0.059, 0.011, 0.008, 0x66362d);
    helmet(head);
  }
  function joint(start, end, bend, upper, lower) {
    const axis = end.clone().sub(start),
      d = axis.length();
    axis.normalize();
    const along = (d * d + upper * upper - lower * lower) / (2 * d);
    if (Math.abs(along) > upper) throw Error("Contact out of reach: " + d);
    bend.addScaledVector(axis, -bend.dot(axis)).normalize();
    return start
      .clone()
      .addScaledVector(axis, along)
      .addScaledVector(bend, Math.sqrt(upper * upper - along * along));
  }
  function contact(body, point) {
    return point
      .applyQuaternion(body.quaternion)
      .add(body.position)
      .sub(origin);
  }
  function arm(shoulder, s) {
    const grip = contact(rig.fork, V(-0.199, 0.85, s * 0.296));
    const elbow = joint(
      shoulder,
      grip,
      V(-0.75, -0.85 * s, 0.58 * s),
      0.305,
      0.31,
    );
    oval(rider, shoulder, 0.18, 0.18, 0.18, tee);
    link(rider, shoulder, elbow, 0.083, 0.05, skin);
    link(
      rider,
      shoulder,
      shoulder.clone().lerp(elbow, 0.65),
      0.098,
      0.086,
      tee,
    );
    oval(rider, elbow, 0.113, 0.113, 0.113, skin);
    link(rider, elbow, grip, 0.061, 0.034, skin);
    link(rider, elbow.clone().lerp(grip, 0.72), grip, 0.043, 0.039, rubber);
    const glove = group(rider, grip);
    glove.quaternion.copy(rig.fork.quaternion);
    oval(glove, V(), 0.093, 0.092, 0.116, rubber);
    for (let i = 0; i < 4; i++)
      oval(
        glove,
        V(0.028, -0.008, (i - 1.5) * 0.021),
        0.048,
        0.065,
        0.023,
        shoe,
      );
    oval(glove, V(-0.019, -0.025, -s * 0.042), 0.058, 0.039, 0.043, rubber);
  }
  function leg(hip, s) {
    const pedal = contact(
      rig.frame,
      V(-0.13 + s * 0.137, -0.12 - s * 0.028, s * 0.118),
    );
    const foot = group(rider, pedal);
    foot.quaternion.copy(rig.frame.quaternion);
    const ankle = V(-0.066, 0.108, 0)
      .applyQuaternion(foot.quaternion)
      .add(pedal);
    const knee = joint(hip, ankle, V(1, 0.26, 0.25 * s), 0.435, 0.425);
    link(rider, hip, knee, 0.108, 0.073, skin);
    link(rider, hip, hip.clone().lerp(knee, 0.76), 0.123, 0.102, khaki);
    oval(rider, knee, 0.151, 0.156, 0.15, skin);
    const calf = knee.clone().lerp(ankle, 0.35);
    link(rider, knee, calf, 0.068, 0.074, skin);
    link(rider, calf, ankle, 0.074, 0.042, skin);
    link(rider, knee.clone().lerp(ankle, 0.69), ankle, 0.057, 0.05, rubber);
    mesh(
      foot,
      V(-0.009, 0.023, 0),
      new T.BoxGeometry(0.267, 0.026, 0.117),
      0xbab9a7,
    );
    oval(foot, V(-0.01, 0.058, 0), 0.289, 0.092, 0.13, shoe);
    oval(foot, V(-0.073, 0.082, 0), 0.143, 0.107, 0.126, shoe);
  }
  const hips = V(-0.416, 0.434, -0.124),
    shoulders = V(-0.34, 0.677, 0.267);
  const across = V(-0.45, -0.58, 0.68).normalize();
  oval(rider, hips, 0.285, 0.23, 0.337, khaki);
  const chest = link(rider, hips, shoulders, 0.165, 0.214, tee);
  chest.scale.x = 0.75;
  oval(rider, shoulders, 0.273, 0.249, 0.269, tee);
  buildHead(shoulders);
  for (const side of [-1, 1]) {
    arm(shoulders.clone().addScaledVector(across, side * 0.174), side);
    leg(
      hips.clone().addScaledVector(V(-0.37, -0.048, 0.928), side * 0.106),
      side,
    );
  }
  // Render directly to a still so the live HUD is excluded.
  function capture(angle, elevation, fov, height, roll, offset) {
    renderer.setPixelRatio(1);
    renderer.setSize(2976, 1674, false);
    camera.aspect = 16 / 9;
    camera.fov = fov;
    camera.setViewOffset(2976, 1674, offset, 0, 2976, 1674);
    camera.position
      .copy(origin)
      .add(V(4 * Math.sin(angle), elevation, 4 * Math.cos(angle)));
    camera.lookAt(origin.clone().add(V(0, height, 0)));
    camera.rotateZ(roll);
    renderer.render(scene, camera);
    const output = document.createElement("canvas");
    output.width = 1488;
    output.height = 837;
    const ctx = output.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(renderer.domElement, 0, 0, output.width, output.height);
    // Lift shadow detail without changing the park's sky hue.
    const pixels = ctx.getImageData(0, 0, output.width, output.height);
    const curve = Uint8ClampedArray.from(
      { length: 256 },
      (_, i) => 255 * Math.pow(i / 255, 0.9),
    );
    for (let i = 0; i < pixels.data.length; i += 4) {
      for (let channel = i; channel < i + 3; channel++)
        pixels.data[channel] = curve[pixels.data[channel]];
    }
    ctx.putImageData(pixels, 0, 0);
    const still = new Image();
    still.src = output.toDataURL("image/jpeg", 0.93);
    still.style =
      "position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647";
    document.body.append(still);
  }
  capture(0.26, 0.15, 29, 0.207, -0.35, 0);
})();
