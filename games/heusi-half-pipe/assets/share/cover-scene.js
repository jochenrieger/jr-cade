// Evaluate once in the built game with ?test=1 after __skate is ready.
// Save the displayed image as cover.jpg (1488 × 837). Reload to resume play.
(() => {
  const T = THREE,
    h = window.__skate,
    { scene, camera, renderer } = h;
  h.initial();
  h.setState("paused");
  h.setAtmosphere("sunset");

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
  const shirt = 0xa8d50d,
    accent = 0xff6a2b,
    cap = accent,
    brim = 0xb54920,
    hair = 0x492c24;

  const rider = group(scene, V(7, 5.99, 1));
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
    for (const s of [-1, 1])
      box(
        head,
        V(0.05 * s, 0.008, 0.102),
        0.093,
        0.048,
        0.024,
        0x302c58,
      ).rotation.y = 0.29 * s;
    box(head, V(0, 0.014, 0.113), 0.037, 0.014, 0.013, ink);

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
    box(chest, V(0, 0.29, 0.145), 0.099, 0.185, 0.021, ink);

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
  // Deck top is y=0. Truck centres and foot positions share the same stance.
  box(rider, V(0, -0.014, 0), 0.736, 0.028, 0.245, ink);
  box(rider, V(0, -0.032, 0), 0.735, 0.011, 0.245, 0xc6b68f);
  const hips = V(0, 0.505, -0.245),
    shoulders = V(-0.073, 0.765, 0.155);
  torso(hips, shoulders, -0.92);
  for (const s of [-1, 1]) {
    const kick = group(rider, V(0.36 * s, -0.013, 0));
    kick.rotation.z = s * 0.31;
    box(kick, V(0.057 * s, 0, 0), 0.12, 0.032, 0.245, accent);
    oval(kick, V(0.116 * s, 0, 0), 0.139, 0.035, 0.244, accent);
    const x = s * 0.285;
    box(rider, V(x, -0.055, 0), 0.071, 0.048, 0.074, metal);
    link(rider, V(x, -0.083, -0.108), V(x, -0.083, 0.108), 0.016, 0.016, metal);
    for (const side of [-1, 1]) {
      const at = (z) => V(x, -0.083, z * side);
      link(rider, at(0.065), at(0.112), 0.039, 0.039, cream);
      link(rider, at(0.112), at(0.115), 0.012, 0.012, ink);
    }
    const ankle = V(x, 0.104, -0.055),
      hip = hips.clone().add(V(0.11 * s, 0, 0));
    const knee = joint(hip, ankle, V(s * 0.69, 0, 1), 0.43, 0.418);
    leg(hip, knee, ankle);
    const foot = group(rider, ankle);
    foot.rotation.y = s * 0.48;
    shoe(foot);
  }
  // Indy. The trailing hand wraps around the toe-side rail between the trucks.
  const shoulder = V(0.13, 0.745, 0.155),
    wrist = V(0.067, 0.098, 0.157);
  arm(shoulder, joint(shoulder, wrist, V(1, 0, 0.4), 0.355, 0.33), wrist);
  oval(rider, V(0.065, 0.046, 0.148), 0.104, 0.142, 0.064, skin);
  for (let i = 0; i < 4; i++) {
    const x = 0.029 + i * 0.023;
    link(rider, V(x, 0.029, 0.149), V(x, -0.047, 0.139), 0.014, 0.012, skin);
    link(rider, V(x, -0.047, 0.139), V(x, -0.051, 0.095), 0.013, 0.011, skin);
  }
  link(
    rider,
    V(0.029, 0.068, 0.142),
    V(0.009, 0.013, 0.081),
    0.021,
    0.015,
    skin,
  );
  balance(
    V(-0.276, 0.765, 0.155),
    V(-0.534, 0.89, 0.003),
    V(-0.728, 0.967, -0.202),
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
  rider.rotation.y = -0.86;
  capture(-0.65, -0.168, 24, 0.54, -0.26, 165);
})();
