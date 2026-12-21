// Evaluate once in the built game with ?test=1 after __skate is ready.
// Save the displayed image as cover.jpg (1488 × 837). Reload to resume play.
(() => {
  const T = THREE,
    h = window.__skate,
    { scene, camera, renderer } = h;
  h.initial();
  h.setState("paused");
  h.setCharacter("male", false);
  h.setAtmosphere("night");

  h.render(0);
  let original = h.torso;
  while (original.parent !== scene) original = original.parent;
  original.visible = false;
  const V = (...xyz) => new T.Vector3(...xyz);
  const up = V(0, 1, 0);
  const between = (a, b, t) => a.clone().lerp(b, t);
  function group(parent, p) {
    const g = new T.Group();
    parent.add(g);
    g.position.copy(p);
    return g;
  }
  function part(parent, p, geometry, color) {
    const mesh = new T.Mesh(
      geometry,
      new T.MeshStandardMaterial({ color, flatShading: true, roughness: 0.82 }),
    );
    parent.add(mesh);
    mesh.position.copy(p);
    return mesh;
  }
  function box(parent, p, w, h, d, color) {
    return part(parent, p, new T.BoxGeometry(w, h, d), color);
  }
  function oval(parent, p, w, h, d, color) {
    const m = part(parent, p, new T.SphereGeometry(1, 10, 8), color);
    m.scale.set(w / 2, h / 2, d / 2);
    return m;
  }
  function link(parent, a, b, r1, r2, color) {
    const m = part(
      parent,
      between(a, b, 0.5),
      new T.CylinderGeometry(r2, r1, a.distanceTo(b), 10),
      color,
    );
    m.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize());
    return m;
  }
  // Two-link solution in the plane selected by the bend direction.
  function joint(a, b, bend, upper, lower) {
    const axis = b.clone().sub(a),
      d = axis.length();
    axis.normalize();
    const along = (d * d + upper * upper - lower * lower) / (2 * d);
    if (d > upper + lower) throw Error("unreachable " + d);
    const out = bend.addScaledVector(axis, -bend.dot(axis)).normalize();
    return a
      .clone()
      .addScaledVector(axis, along)
      .addScaledVector(out, Math.sqrt(upper * upper - along * along));
  }
  const skin = 0xc38c77,
    ink = 0x16181a,
    shorts = 0x303738,
    cream = 0xf3e4c4,
    metal = 0xc1c6d4;
  const shirt = 0x2a3140,
    accent = 0xff8a3d,
    cap = ink,
    brim = ink,
    hair = 0xb9b09a;

  const rider = group(scene, V(7, 5.87, 2));
  function headAt(p, turn) {
    const head = group(rider, p);
    head.rotation.set(0.22, turn, 0, "YXZ");
    oval(head, V(0, 0, 0), 0.21, 0.259, 0.222, skin);
    oval(head, V(0, -0.048, 0.025), 0.177, 0.157, 0.18, skin);
    oval(head, V(0, 0.026, -0.036), 0.22, 0.202, 0.18, hair);
    for (const side of [-1, 1]) {
      oval(head, V(0.099 * side, -0.012, 0), 0.037, 0.064, 0.041, skin);
      oval(head, V(0.042 * side, 0.006, 0.102), 0.022, 0.025, 0.014, ink);
      box(
        head,
        V(0.041 * side, 0.029, 0.103),
        0.043,
        0.009,
        0.012,
        ink,
      ).rotation.z = side * 0.16;
    }
    oval(head, V(0, -0.02, 0.108), 0.04, 0.052, 0.044, skin);

    box(head, V(0, -0.066, 0.111), 0.051, 0.009, 0.012, 0x522d26);
    oval(head, V(0, 0.082, -0.006), 0.243, 0.17, 0.252, cap);
    link(head, V(0, 0.042, 0), V(0, 0.069, 0), 0.12, 0.119, cap);
    oval(head, V(0, 0.047, 0.107), 0.229, 0.025, 0.195, brim).rotation.x =
      0.075;
    box(head, V(0, 0.096, 0.116), 0.039, 0.034, 0.008, cream);
  }
  function torso(hip, shoulders, turn) {
    oval(rider, hip, 0.369, 0.239, 0.262, shorts);
    const chest = group(rider, hip);
    const length = shoulders.distanceTo(hip);
    chest.quaternion.setFromUnitVectors(
      up,
      shoulders.clone().sub(hip).normalize(),
    );
    const shirtBody = link(
      chest,
      V(0, 0.023, 0),
      V(0, length, 0),
      0.192,
      0.234,
      shirt,
    );
    shirtBody.scale.z = 0.67;
    oval(chest, V(0, length, 0), 0.467, 0.194, 0.305, shirt);
    box(chest, V(0, 0.208, 0.143), 0.296, 0.035, 0.02, accent);
    box(chest, V(0.077, 0.35, 0.146), 0.065, 0.079, 0.014, cream);

    const neck = shoulders.clone().add(V(0, 0.172, 0.074));
    link(rider, shoulders, neck, 0.089, 0.067, skin);
    headAt(neck.clone().add(V(0, 0.046, 0.014)), turn);
  }
  function arm(start, elbow, wrist) {
    link(rider, start, elbow, 0.084, 0.056, skin);
    oval(rider, start, 0.189, 0.19, 0.19, shirt);
    link(rider, start, between(start, elbow, 0.67), 0.096, 0.084, shirt);
    oval(rider, elbow, 0.118, 0.123, 0.119, skin);
    link(rider, elbow, wrist, 0.061, 0.035, skin);
    link(
      rider,
      between(elbow, wrist, 0.74),
      between(elbow, wrist, 0.92),
      0.047,
      0.043,
      ink,
    );
  }
  function balance(start, elbow, wrist) {
    arm(start, elbow, wrist);
    const hand = group(rider, wrist);
    hand.quaternion.setFromUnitVectors(
      up,
      wrist.clone().sub(elbow).normalize(),
    );
    oval(hand, V(0, 0.044, 0), 0.091, 0.122, 0.056, skin);
    for (let i = 0; i < 4; i++)
      link(
        hand,
        V((i - 1.5) * 0.02, 0.073, 0),
        V((i - 1.5) * 0.032, 0.15 - Math.abs(i - 1) * 0.012, 0.013),
        0.012,
        0.008,
        skin,
      );
    oval(hand, V(0.049, 0.044, 0.014), 0.035, 0.069, 0.032, skin).rotation.z =
      -0.66;
  }
  function leg(hip, knee, ankle) {
    link(rider, hip, knee, 0.11, 0.075, skin);
    link(rider, hip, between(hip, knee, 0.77), 0.127, 0.106, shorts);
    oval(rider, knee, 0.162, 0.169, 0.165, skin);
    link(rider, knee, between(knee, ankle, 0.38), 0.073, 0.078, skin);
    link(rider, between(knee, ankle, 0.38), ankle, 0.078, 0.044, skin);
    link(rider, between(knee, ankle, 0.64), ankle, 0.062, 0.054, cream);
    link(
      rider,
      between(knee, ankle, 0.69),
      between(knee, ankle, 0.75),
      0.063,
      0.062,
      accent,
    );
    oval(rider, knee, 0.194, 0.207, 0.19, ink);
    oval(
      rider,
      knee.clone().add(V(0, 0, 0.068)),
      0.159,
      0.165,
      0.099,
      0xe5e4d5,
    );
  }
  function shoe(foot) {
    box(foot, V(0, -0.089, 0.061), 0.124, 0.029, 0.281, ink);
    oval(foot, V(0, -0.051, 0.062), 0.14, 0.111, 0.301, cream);
    oval(foot, V(0, -0.009, 0), 0.135, 0.145, 0.154, cream);
    for (let i = 0; i < 4; i++)
      box(
        foot,
        V(0, 0.025 - i * 0.009, 0.059 + i * 0.018),
        0.082,
        0.009,
        0.012,
        ink,
      );
  }
  // Local +Z points toward the toe. Hardware and boot share one ankle frame.
  function quad(knee, ankle) {
    const foot = group(rider, ankle);
    foot.quaternion.setFromUnitVectors(up, knee.clone().sub(ankle).normalize());
    shoe(foot);
    link(foot, V(0, 0.027, 0), V(0, 0.069, 0), 0.074, 0.071, cream);
    box(foot, V(0, -0.112, 0.055), 0.091, 0.02, 0.253, metal);
    for (const z of [-0.03, 0.15]) {
      box(foot, V(0, -0.133, z), 0.063, 0.041, 0.045, metal);
      link(
        foot,
        V(-0.089, -0.151, z),
        V(0.089, -0.151, z),
        0.012,
        0.012,
        metal,
      );
      for (const s of [-1, 1]) {
        const at = (x) => V(s * x, -0.151, z);
        link(foot, at(0.043), at(0.088), 0.043, 0.043, 0xa8d50d);
        link(foot, at(0.088), at(0.09), 0.021, 0.021, ink);
        link(foot, at(0.09), at(0.093), 0.009, 0.009, metal);
      }
    }
    link(foot, V(0, -0.105, 0.18), V(0, -0.147, 0.209), 0.019, 0.029, 0xff6f9a);
    return foot;
  }
  // Safety grab at the apex. The far knee leads and the near heel tucks back.
  const hips = V(0, 0.68, 0),
    shoulders = V(0.055, 1.015, 0.335);
  torso(hips, shoulders, 0.27);
  for (const s of [-1, 1]) {
    const hip = hips.clone().add(V(0.105 * s, 0, 0));
    const ankle = s > 0 ? V(0.225, 0.482, 0.091) : V(-0.16, 0.243, 0.401);
    const knee = joint(hip, ankle, V(0.22 * s, 0, 1), 0.43, 0.418);
    leg(hip, knee, ankle);
    const foot = quad(knee, ankle);
    if (s > 0) {
      const shoulder = shoulders.clone().add(V(0.204, 0, 0));
      const palm = V(0.069, 0.014, 0.017)
        .applyQuaternion(foot.quaternion)
        .add(ankle);
      const wrist = palm.clone().add(V(0.021, 0.089, 0.018));
      arm(shoulder, joint(shoulder, wrist, V(1, 0, -0.6), 0.35, 0.324), wrist);
      oval(rider, between(wrist, palm, 0.68), 0.077, 0.129, 0.09, skin);
      for (let i = 0; i < 4; i++)
        link(
          foot,
          V(0.081, 0.022, i * 0.02 - 0.023),
          V(0.052, -0.04, i * 0.02 - 0.026),
          0.012,
          0.01,
          skin,
        );
    }
  }
  balance(
    V(-0.145, 1.015, 0.335),
    V(-0.435, 1.135, 0.391),
    V(-0.65, 1.19, 0.58),
  );
  const origin = rider.position;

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
      (_, i) => 255 * Math.pow(i / 255, 0.74),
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
  rider.rotation.y = -2.124;

  capture(-1.184, -0.05, 28, 0.939, 0.18, 30);
})();
