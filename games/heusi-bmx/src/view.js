/* Photo-informed park and articulated rig. Every moving transform comes from a snapshot. */
(function () {
  'use strict';
  const BMX = window.BMX, T = window.THREE, R = BMX.Ramp;
  const UP = new T.Vector3(0, 1, 0);
  const palette = { metal: 0x92999a, lime: 0xbad44c, wood: 0x5c4238, ply: 0xc5b99b, forest: 0x34573c, frame: 0xd66d35 };
  function seeded(seed) { return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }; }
  function canvasTexture(size, paint) {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
    paint(canvas.getContext('2d'), size, seeded(271828));
    const map = new T.CanvasTexture(canvas); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 8;
    return map;
  }
  function wearTexture() {
    return canvasTexture(2048, (ctx, size, random) => {
      ctx.fillStyle = '#959c99'; ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 9500; i++) {
        const x = random() * size, y = random() * size, r = 3 + random() * 26;
        ctx.fillStyle = `rgba(${random() > 0.48 ? '64,69,65' : '212,212,192'},${0.015 + random() * 0.047})`;
        ctx.beginPath();
        for (let j = 0; j < 9; j++) { const a = j * Math.PI * 2 / 9, extent = r * (0.3 + random() * 0.7); ctx.lineTo(x + Math.cos(a) * extent, y + Math.sin(a) * extent * 1.8); }
        ctx.closePath(); ctx.fill();
      }
      for (let i = 0; i < 12000; i++) {
        ctx.strokeStyle = `rgba(${random() > 0.48 ? '240,239,224' : '45,51,49'},${random() * 0.15})`;
        const x = random() * size, y = random() * size;
        ctx.lineWidth = 0.3 + random() * 1.3; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (random() - 0.5) * 3, y + 2 + random() * 22); ctx.stroke();
      }
      // Wheel scuffs bend subtly rather than repeating a stamped noise tile.
      for (let i = 0; i < 110; i++) {
        ctx.strokeStyle = 'rgba(42,46,43,0.065)'; ctx.lineWidth = 1.5 + random() * 3;
        const x = random() * size, y = random() * size;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.bezierCurveTo(x + 35, y + 65, x - 25, y + 100, x + 15, y + 170); ctx.stroke();
      }
    });
  }
  function woodTexture() {
    const map = canvasTexture(512, (ctx, size, random) => {
      ctx.fillStyle = '#715b45'; ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 480; i++) {
        ctx.strokeStyle = `rgba(${random() > 0.55 ? '209,184,140' : '24,21,16'},${random() * 0.18})`; ctx.lineWidth = 0.4 + random() * 2;
        const y = random() * size; ctx.beginPath(); ctx.moveTo(0, y); ctx.bezierCurveTo(140, y + random() * 10, 350, y - random() * 10, size, y + 4); ctx.stroke();
      }
    });
    map.wrapS = map.wrapT = T.RepeatWrapping; return map;
  }
  const mat = (color, extra) => new T.MeshStandardMaterial(Object.assign({ color, roughness: 0.86 }, extra));
  function box(parent, size, center, material, cast = false) {
    const object = new T.Mesh(new T.BoxGeometry(...size), material); object.position.set(...center);
    object.castShadow = cast; object.receiveShadow = true; parent.add(object); return object;
  }
  function tube(parent, a, b, radius, material, segments = 8) {
    const start = new T.Vector3(...a), end = new T.Vector3(...b), vector = end.clone().sub(start);
    const object = new T.Mesh(new T.CylinderGeometry(radius, radius, vector.length(), segments), material);
    object.position.copy(start).add(end).multiplyScalar(0.5); object.quaternion.setFromUnitVectors(UP, vector.normalize());
    object.castShadow = true; object.receiveShadow = true; parent.add(object); return object;
  }
  function polyline(parent, points, material) {
    const geometry = new T.BufferGeometry().setFromPoints(points.map(p => new T.Vector3(...p)));
    const line = new T.Line(geometry, material); parent.add(line); return line;
  }
  function meshGeometry(definition) {
    const geometry = new T.BufferGeometry(); geometry.setAttribute('position', new T.BufferAttribute(definition.vertices, 3));
    geometry.setIndex(new T.BufferAttribute(definition.indices, 1)); geometry.computeVertexNormals();
    const uv = [];
    for (let i = 0; i < definition.vertices.length; i += 3) {
      const x = definition.vertices[i], z = definition.vertices[i + 2];
      const radius = x < 0 ? R.radiusA : R.radiusB, offset = Math.max(0, Math.abs(x) - R.halfFlat);
      const arc = Math.abs(x) <= R.halfFlat ? x : Math.sign(x) * (R.halfFlat + radius * Math.asin(Math.min(1, offset / radius)));
      uv.push((z + R.halfWidth) / R.width, (arc + 6.4) / 12.8);
    }
    geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); return geometry;
  }
  function surfacePoint(x, z, lift = 0.008) { return [x, R.surface(x, z).height + lift, z]; }
  function surfaceLine(parent, x0, x1, z, material, lift) {
    const points = [];
    for (let i = 0; i <= 90; i++) points.push(surfacePoint(x0 + (x1 - x0) * i / 90, z, lift));
    return polyline(parent, points, material);
  }
  function ridingDecal(parent, bounds, map) {
    const [x0, x1, z0, z1] = bounds, vertices = [], indices = [], uv = [], steps = 24;
    for (let i = 0; i <= steps; i++) for (let j = 0; j <= steps; j++) {
      vertices.push(...surfacePoint(x0 + (x1 - x0) * i / steps, z0 + (z1 - z0) * j / steps, 0.016));
      uv.push(1 - j / steps, 1 - i / steps);
      if (i < steps && j < steps) { const n = i * (steps + 1) + j; indices.push(n, n + 1, n + steps + 1, n + 1, n + steps + 2, n + steps + 1); }
    }
    const geometry = meshGeometry({ vertices: new Float32Array(vertices), indices: new Uint32Array(indices) }); geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    const object = new T.Mesh(geometry, mat(0xffffff, { map, transparent: true, depthWrite: false, side: T.DoubleSide, roughness: 1 })); object.receiveShadow = true; parent.add(object);
  }
  function panelPatch(parent, points, material) {
    // Fan-subdivision follows the shared analytic curve; corners alone would float above it.
    const vertices = [], indices = [], center = points.reduce((sum, p) => [sum[0] + p[0] / points.length, sum[1] + p[1] / points.length], [0, 0]);
    const resolution = 16;
    for (let edge = 0; edge < points.length; edge++) {
      const a = center, b = points[edge], c = points[(edge + 1) % points.length], base = vertices.length / 3;
      let rowBase = 0;
      for (let row = 0; row <= resolution; row++) {
        for (let col = 0; col <= row; col++) {
          const u = row / resolution, v = row ? col / row : 0;
          const x = a[0] * (1 - u) + (b[0] * (1 - v) + c[0] * v) * u;
          const z = a[1] * (1 - u) + (b[1] * (1 - v) + c[1] * v) * u;
          vertices.push(...surfacePoint(x, z, 0.011));
          if (row < resolution) {
            const current = base + rowBase + col, next = base + rowBase + row + 1 + col;
            indices.push(current, next, next + 1);
            if (col < row) indices.push(current, next + 1, current + 1);
          }
        }
        rowBase += row + 1;
      }
    }
    const object = new T.Mesh(meshGeometry({ vertices: new Float32Array(vertices), indices: new Uint32Array(indices) }), material);
    object.receiveShadow = true; parent.add(object);
    const outline = points.concat([points[0]]).map(p => surfacePoint(...p, 0.016));
    polyline(parent, outline, new T.LineBasicMaterial({ color: 0x716b59, transparent: true, opacity: 0.35 }));
  }
  function sign(parent, position, kind) {
    const wooden = kind === 'wood';
    const map = canvasTexture(512, (ctx, size, random) => {
      ctx.fillStyle = wooden ? '#9c8e70' : '#e4e6de'; ctx.fillRect(0, 0, size, size);
      if (wooden) {
        for (let i = 0; i < 250; i++) {
          ctx.strokeStyle = `rgba(48,37,25,${random() * 0.3})`; ctx.lineWidth = random() * 2;
          const y = random() * size; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(size, y + random() * 8); ctx.stroke();
        }
        ctx.fillStyle = '#292b22'; ctx.textAlign = 'center'; ctx.font = 'bold 96px Georgia, serif';
        ctx.fillText('MARK‘S', 256, 224); ctx.font = 'bold 100px Georgia, serif'; ctx.fillText('BRETT', 256, 343);
      } else {
        ctx.strokeStyle = '#323c36'; ctx.lineWidth = 12; ctx.strokeRect(12, 12, size - 24, size - 24);
        ctx.fillStyle = '#27352f'; ctx.textAlign = 'center'; ctx.font = 'bold 69px Georgia, serif'; ctx.fillText('Miniramp', 256, 166);
        ctx.font = '33px Arial, sans-serif'; ctx.fillText('Heusenstamm', 256, 244); ctx.font = '25px Arial, sans-serif';
        ctx.fillText('Respekt · Rücksicht · Helm', 256, 319);
      }
      ctx.fillStyle = '#434339'; [[29, 32], [size - 29, 32], [29, size - 32], [size - 29, size - 32]].forEach(p => { ctx.beginPath(); ctx.arc(...p, 5, 0, 6.284); ctx.fill(); });
    });
    const object = new T.Mesh(new T.BoxGeometry(0.043, wooden ? 0.54 : 0.37, wooden ? 0.81 : 0.57), [mat(0xffffff, { map }), mat(0x706753), mat(0x796a50), mat(0x796a50), mat(0x796a50), mat(0x796a50)]);
    // Box +X face maps its horizontal texture axis along -Z; the exact lettering faces into the ramp.
    object.position.set(...position); parent.add(object); object.castShadow = true;
  }
  function wireFence(parent, a, b, floor, height, wooden, materials) {
    const dx = b[0] - a[0], dz = b[1] - a[1], distance = Math.hypot(dx, dz), panels = Math.ceil(distance / 1.9);
    const frameMat = wooden ? materials.wood : materials.fence;
    for (let i = 0; i <= panels; i++) {
      const x = a[0] + dx * i / panels, z = a[1] + dz * i / panels;
      box(parent, [wooden ? 0.085 : 0.044, height + 0.045, wooden ? 0.085 : 0.044], [x, floor + height / 2, z], frameMat, false);
    }
    for (const y of [floor + 0.04, floor + height]) tube(parent, [a[0], y, a[1]], [b[0], y, b[1]], wooden ? 0.04 : 0.021, frameMat, 5);
    const vertices = [], wires = Math.ceil(distance / 0.105);
    for (let i = 0; i <= wires; i++) {
      const x = a[0] + dx * i / wires, z = a[1] + dz * i / wires;
      vertices.push(x, floor, z, x, floor + height, z);
    }
    for (let y = floor + 0.14; y < floor + height; y += 0.16) vertices.push(a[0], y, a[1], b[0], y, b[1]);
    const geometry = new T.BufferGeometry(); geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
    parent.add(new T.LineSegments(geometry, materials.wire));
  }
  function createPark(scene) {
    const park = new T.Group(); scene.add(park);
    const wear = wearTexture(), wood = woodTexture();
    const materials = { riding: mat(0xbac2bf, { map: wear, side: T.DoubleSide, metalness: 0.20, roughness: 0.89 }),
      side: mat(0x6d4540, { roughness: 1, side: T.DoubleSide }), wood: mat(0xafaca0, { map: wood }),
      fence: mat(0x7c8c84, { metalness: 0.65 }), wire: new T.LineBasicMaterial({ color: 0x5b6b63, transparent: true, opacity: 0.44 }),
      coping: mat(0x8b9292, { metalness: 0.76, roughness: 0.34 }), lime: mat(palette.lime, { map: wear, side: T.DoubleSide }),
      patch: mat(palette.ply, { map: wear, side: T.DoubleSide, roughness: 1 }) };
    for (const definition of R.collisionMeshes()) {
      const object = new T.Mesh(meshGeometry(definition), definition.name.includes('riser') || definition.name.includes('cladding') ? materials.side : materials.riding);
      object.name = definition.name; object.receiveShadow = true; object.castShadow = true; park.add(object);
    }
    const seam = new T.LineBasicMaterial({ color: 0x565e5a, transparent: true, opacity: 0.58 });
    // Full panel lengths curve continuously with the actual surface.
    for (let z = -R.halfWidth + 1.22; z < R.halfWidth; z += 1.22) {
      surfaceLine(park, R.lip(-1, z).x, R.lip(1, z).x, z, seam, 0.005);
    }
    for (const x of [-3.46, -2.28, -1.65, 0, 1.65, 2.28, 3.46]) {
      const points = []; for (let i = 0; i <= 80; i++) points.push(surfacePoint(x, -R.halfWidth + R.width * i / 80, 0.005));
      polyline(park, points, seam);
    }
    // The pale repaired panels are a conspicuous landmark in photos 1 and 3.
    panelPatch(park, [[-3.29, 3.42], [-2.16, 3.67], [-1.94, 1.47], [-2.49, 1.24]], materials.patch);
    panelPatch(park, [[-2.56, 4.01], [-1.97, 4.14], [-1.85, 2.45], [-2.58, 2.34]], mat(0xb6a88b, { map: wear, side: T.DoubleSide }));
    panelPatch(park, [[-2.66, 1.62], [-3.57, 1.28], [-3.39, -0.31], [-2.25, -0.85], [-1.97, 1.04]], materials.patch);
    panelPatch(park, [[-0.90, -3.13], [-0.14, -3.13], [-0.14, -3.67], [-0.90, -3.67]], mat(0xafb1a6, { map: wear, side: T.DoubleSide }));
    ridingDecal(park, [-3.72, -2.65, -2.20, -0.45], canvasTexture(512, (ctx) => {
      ctx.strokeStyle = 'rgba(31,36,34,.70)'; ctx.lineWidth = 10; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.ellipse(204, 270, 125, 79, -0.5, 0, Math.PI * 1.92); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(337, 260, 52, 137, 0.65, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(350, 224, 67, 39, 0.62, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(305, 337, 67, 43, 0.5, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(119, 227); ctx.bezierCurveTo(190, 420, 451, 359, 423, 124); ctx.stroke();
    }));
    ridingDecal(park, [-4.35, -4.15, 4.55, 7.04], canvasTexture(512, ctx => {
      ctx.font = 'italic 123px Georgia, serif'; ctx.fillStyle = 'rgba(238,241,224,.88)'; ctx.textAlign = 'center'; ctx.fillText('Y·CAR', 256, 312);
    }));
    for (const z of [-R.halfWidth, R.halfWidth]) {
      // End cladding follows the true asymmetric profile and reveals the 20 cm support height.
      const left = R.lip(-1, z).x, right = R.lip(1, z).x;
      const steps = 120;
      const edgeVertices = [], edgeIndices = [], inset = z > 0 ? -0.125 : 0.125;
      for (let i = 0; i <= steps; i++) {
        const x = left + (right - left) * i / steps;
        edgeVertices.push(...surfacePoint(x, z, 0.009), ...surfacePoint(x, z + inset, 0.009));
        if (i < steps) { const n = i * 2; edgeIndices.push(n, n + 2, n + 1, n + 1, n + 2, n + 3); }
      }
      park.add(new T.Mesh(meshGeometry({ vertices: new Float32Array(edgeVertices), indices: new Uint32Array(edgeIndices) }), materials.lime));
      for (let x = -1.55; x < 1.65; x += 0.35) {
        box(park, [0.075, 0.15, 0.22], [x, 0.105, z - Math.sign(z) * 0.08], materials.wood);
        box(park, [0.16, 0.035, 0.29], [x, 0.02, z - Math.sign(z) * 0.08], mat(0x969386));
      }
      box(park, [3.3, 0.035, 0.1], [0, 0.174, z], materials.wood);
    }
    for (const obstacle of R.obstacles()) {
      if (obstacle.type === 'coping') {
        const c = obstacle.center; tube(park, [c.x, c.y, c.z - obstacle.halfLength], [c.x, c.y, c.z + obstacle.halfLength], obstacle.radius, materials.coping, 10);
      } else if (obstacle.name.startsWith('fence-')) {
        const c = obstacle.center, e = obstacle.halfExtents;
        wireFence(park, [c.x, c.z - e.z], [c.x, c.z + e.z], c.y - e.y, e.y * 2, true, materials);
      } else if (obstacle.name.startsWith('deck-end-fence')) {
        const c = obstacle.center, e = obstacle.halfExtents;
        wireFence(park, [c.x - e.x, c.z], [c.x + e.x, c.z], c.y - e.y, e.y * 2, true, materials);
      } else if (obstacle.name === 'green-box') {
        const c = obstacle.center, e = obstacle.halfExtents;
        const graffiti = canvasTexture(1024, (ctx, size, random) => {
          ctx.fillStyle = '#8a9e40'; ctx.fillRect(0, 0, size, size);
          for (let i = 0; i < 3000; i++) { ctx.fillStyle = `rgba(60,64,42,${random() * 0.08})`; ctx.fillRect(random() * size, random() * size, 2, 40); }
          ctx.font = 'italic bold 292px Arial, sans-serif'; ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.lineWidth = 36; ctx.strokeStyle = '#42464b'; ctx.strokeText('RIDE', 490, 570);
          ctx.fillStyle = '#19676d'; ctx.fillText('RIDE', 490, 570); ctx.lineWidth = 9; ctx.strokeStyle = '#6a963e'; ctx.strokeText('RIDE', 490, 570);
        });
        box(park, [e.x * 2, e.y * 2, e.z * 2], [c.x, c.y, c.z], [mat(0xffffff, { map: graffiti }), mat(0xffffff, { map: graffiti }), mat(0x787d5a), mat(0x57643e), mat(0x858879), mat(0x858879)], true);
      }
    }
    const middle = R.lip(-1, 0); sign(park, [middle.x - R.deckDepth + 0.088, middle.height + 1.05, -0.50], 'wood');
    sign(park, [middle.x - R.deckDepth + 0.088, middle.height + 1.03, -2.10], 'white');
    // Edge strips frame both abrupt extension returns, as in the photos.
    for (const zone of [R.zones[0], R.zones[2]]) {
      const boundary = zone === R.zones[0] ? zone.end : zone.start, inset = zone === R.zones[0] ? -0.10 : 0.10;
      const edge = R.lip(-1, (zone.start + zone.end) / 2), lower = R.lip(-1, 0);
      panelPatch(park, [[edge.x, boundary + inset], [edge.x, boundary + inset * 2], [lower.x, boundary + inset * 2], [lower.x, boundary + inset]], materials.lime);
    }
    const asphalt = canvasTexture(512, (ctx, size, random) => {
      ctx.fillStyle = '#777b74'; ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 44000; i++) { ctx.fillStyle = random() > 0.5 ? '#94968a' : '#5b625b'; ctx.globalAlpha = 0.2 + random() * 0.28; ctx.fillRect(random() * size, random() * size, 1.1, 1.1); }
    });
    asphalt.wrapS = asphalt.wrapT = T.RepeatWrapping; asphalt.repeat.set(20, 20);
    const site = new T.Mesh(new T.PlaneGeometry(130, 130), mat(0xffffff, { map: asphalt })); site.rotation.x = -Math.PI / 2; site.position.y = -0.005; site.receiveShadow = true; park.add(site);
    box(park, [37, 0.02, 62], [28, 0, -5], mat(0x678447));
    // The shared football/rugby pitch sits beyond wall A. Its long axis follows Z;
    // the skateboard scene's opposite-facing nets/H posts establish the landmark relationship.
    const field = { centerX: -26, halfWidth: 11.2, tryZ: 18.8, endZ: 21.8 };
    box(park, [31, 0.02, 54], [field.centerX, 0, 0], mat(0x5b7444));
    for (let i = 0; i < 10; i++) box(park, [field.halfWidth * 2, 0.01, 4.36], [field.centerX, 0.025, -19.62 + i * 4.36], mat(i % 2 ? 0x68834b : 0x617b45));
    const paint = mat(0xe3e7d6), goalPaint = mat(0xe5eadf, { metalness: 0.26, roughness: 0.55 });
    const fieldLine = new T.LineBasicMaterial({ color: 0xe1e6d6, transparent: true, opacity: 0.90 });
    for (const x of [field.centerX - field.halfWidth, field.centerX + field.halfWidth]) box(park, [0.075, 0.018, field.endZ * 2], [x, 0.041, 0], paint);
    for (const z of [-field.endZ, -field.tryZ, 0, field.tryZ, field.endZ, -11, 11]) box(park, [field.halfWidth * 2, 0.018, 0.075], [field.centerX, 0.041, z], paint);
    for (const z of [-4, 4]) for (let x = field.centerX - 10.5; x < field.centerX + 10.5; x += 2) box(park, [1, 0.018, 0.06], [x, 0.041, z], paint);
    for (const x of [field.centerX - 9.1, field.centerX + 9.1]) for (let z = -17.8; z < 18; z += 2.8) box(park, [0.06, 0.018, 1], [x, 0.041, z], paint);
    const centerCircle = [];
    for (let i = 0; i <= 72; i++) centerCircle.push([field.centerX + Math.cos(i * Math.PI / 36) * 3.1, 0.054, Math.sin(i * Math.PI / 36) * 3.1]);
    polyline(park, centerCircle, fieldLine);
    for (const outward of [-1, 1]) {
      const z = outward * field.tryZ, inside = z - outward * 5.4;
      polyline(park, [[field.centerX - 7.2, 0.054, z], [field.centerX - 7.2, 0.054, inside], [field.centerX + 7.2, 0.054, inside], [field.centerX + 7.2, 0.054, z]], fieldLine);
      const goal = new T.Group(); goal.name = outward < 0 ? 'south-shared-goal' : 'north-shared-goal'; park.add(goal);
      const half = 3.66, depth = 1.65, base = 0.055;
      const point = (d, y, across) => [field.centerX + across, base + y, z + outward * d];
      const beam = (a, b, radius = 0.052) => tube(goal, point(...a), point(...b), radius, goalPaint, 6);
      for (const across of [-half, half]) {
        beam([0, 0, across], [0, 2.44, across], 0.071);
        beam([0, 2.44, across], [depth, 1.9, across], 0.032);
        beam([depth, 0, across], [depth, 1.9, across], 0.032);
        beam([0, 0, across], [depth, 0, across], 0.032);
      }
      beam([0, 2.44, -half], [0, 2.44, half], 0.071);
      beam([depth, 1.9, -half], [depth, 1.9, half], 0.032);
      const net = [], netLine = (a, b) => net.push(...point(...a), ...point(...b));
      for (let across = -half; across <= half; across += 0.24) { netLine([depth, 0, across], [depth, 1.9, across]); netLine([0, 2.44, across], [depth, 1.9, across]); }
      for (let y = 0; y <= 1.9; y += 0.22) netLine([depth, y, -half], [depth, y, half]);
      for (const across of [-half, half]) for (let d = 0; d <= depth; d += 0.24) netLine([d, 0, across], [d, 2.44 - 0.54 * d / depth, across]);
      const netGeometry = new T.BufferGeometry(); netGeometry.setAttribute('position', new T.Float32BufferAttribute(net, 3));
      goal.add(new T.LineSegments(netGeometry, new T.LineBasicMaterial({ color: 0xdae3d4, transparent: true, opacity: 0.60 })));
      for (const across of [-2.8, 2.8]) {
        beam([0, 0, across], [0, 7.2, across], 0.058);
        box(goal, [0.22, 1.1, 0.22], [field.centerX + across, base + 0.55, z], mat(0x3d614c));
      }
      beam([0, 3, -2.8], [0, 3, 2.8], 0.058);
    }
    wireFence(park, [-10.5, -26], [-10.5, 26], 0, 4.2, false, materials);
    wireFence(park, [-41.5, -26], [-41.5, 26], 0, 4.2, false, materials);
    wireFence(park, [-41.5, -26], [-10.5, -26], 0, 4.2, false, materials);
    wireFence(park, [-41.5, 26], [-10.5, 26], 0, 4.2, false, materials);
    wireFence(park, [-10.5, -15.5], [12, -15.5], 0, 2.3, false, materials);
    wireFence(park, [-10.5, 15.5], [12, 15.5], 0, 2.3, false, materials);
    for (const p of [[-10.7, 24, 13], [-10.7, -24, 13], [-41, 24, 14], [-41, -24, 14]]) {
      tube(park, [p[0], 0, p[1]], [p[0], p[2], p[1]], 0.053, materials.fence);
      const head = box(park, [0.65, 0.39, 0.14], [p[0], p[2], p[1]], mat(0x343d3b)); head.rotation.x = -0.25;
      box(head, [0.54, 0.28, 0.02], [0, 0, 0.08], mat(0xcbd4cc, { metalness: 0.7, roughness: 0.3 }));
    }
    // Woodland is on the camera side of the ramp (positive X), opposite the pitch.
    const random = seeded(314159), leaves = [], trunks = [];
    for (let i = 0; i < 128; i++) {
      const z = -(random() - 0.5) * 105, x = 14 + random() * 29;
      trunks.push({ x, z, height: 6 + random() * 10, radius: 0.095 + random() * 0.13, pine: random() > 0.64 });
    }
    for (let i = 0; i < 24; i++) trunks.push({ x: 13 + random() * 30, z: (random() > 0.5 ? -1 : 1) * (25 + random() * 12), height: 7 + random() * 9, radius: 0.12, pine: false });
    const bark = mat(0x685f49, { map: wood, roughness: 1 });
    for (const tree of trunks) {
      tube(park, [tree.x, 0, tree.z], [tree.x + 0.12, tree.height, tree.z], tree.radius, bark, 5);
      const count = tree.pine ? 4 : 6;
      for (let i = 0; i < count; i++) {
        const y = tree.height * (tree.pine ? 0.69 + i * 0.07 : 0.77 + random() * 0.24);
        const radius = tree.pine ? 1.8 - i * 0.24 : 1.2 + random() * 1.4;
        leaves.push({ x: tree.x + (random() - 0.5) * (tree.pine ? 0.6 : 2.6), y, z: tree.z + (random() - 0.5) * (tree.pine ? 0.6 : 2.6), radius, pine: tree.pine, shade: random() });
      }
    }
    for (let i = 0; i < 205; i++) {
      leaves.push({ x: 13 + random() * 20, y: 1.1 + random() * 2.1, z: -(random() - 0.5) * 96, radius: 1.0 + random() * 1.4, pine: false, shade: random() });
    }
    const leafMap = canvasTexture(256, (ctx, size, random) => {
      ctx.fillStyle = '#cbd1b9'; ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 4200; i++) {
        ctx.fillStyle = random() > 0.52 ? 'rgba(58,75,38,.22)' : 'rgba(243,241,197,.18)';
        ctx.beginPath(); ctx.ellipse(random() * size, random() * size, 1.2 + random() * 3.0, 0.7 + random() * 2.0, random() * Math.PI, 0, Math.PI * 2); ctx.fill();
      }
    });
    const foliage = new T.InstancedMesh(new T.IcosahedronGeometry(1, 1), mat(0xffffff, { map: leafMap, roughness: 1 }), leaves.length), dummy = new T.Object3D();
    leaves.forEach((leaf, i) => {
      dummy.position.set(leaf.x, leaf.y, leaf.z); dummy.scale.set(leaf.radius, leaf.radius * (leaf.pine ? 0.52 : 0.91), leaf.radius * 0.87);
      dummy.rotation.set(leaf.shade, leaf.shade * 6, 0.2); dummy.updateMatrix(); foliage.setMatrixAt(i, dummy.matrix);
      foliage.setColorAt(i, new T.Color().setHSL(0.25 + leaf.shade * 0.065, 0.22 + leaf.shade * 0.19, 0.19 + leaf.shade * 0.12));
    });
    foliage.receiveShadow = true; park.add(foliage);
    return park;
  }
  function createBike(scene) {
    const rig = { limbs: [] }, metal = mat(0xaeb8b7, { metalness: 0.8, roughness: 0.27 }), black = mat(0x202729, { roughness: 0.77 }), frame = mat(palette.frame, { metalness: 0.45, roughness: 0.4 });
    for (const name of ['frame', 'fork', 'frontWheel', 'rearWheel', 'pelvis', 'torso']) { rig[name] = new T.Group(); rig[name].name = name; scene.add(rig[name]); }
    const rear = [-0.52, -0.18, 0], bottom = [-0.13, -0.12, 0], seat = [-0.24, 0.34, 0], headBottom = [0.39, 0.20, 0], headTop = [0.33, 0.37, 0];
    tube(rig.frame, seat, headTop, 0.020, frame); tube(rig.frame, bottom, headBottom, 0.025, frame); tube(rig.frame, bottom, seat, 0.020, frame);
    tube(rig.frame, headBottom, headTop, 0.028, frame);
    for (const z of [-0.048, 0.048]) { tube(rig.frame, [rear[0], rear[1], z], [bottom[0], bottom[1], z], 0.014, frame); tube(rig.frame, [rear[0], rear[1], z], seat, 0.014, frame); }
    tube(rig.frame, seat, [-0.255, 0.405, 0], 0.014, metal);
    const saddle = new T.Mesh(new T.SphereGeometry(1, 14, 8), black); saddle.scale.set(0.125, 0.033, 0.073); saddle.position.set(-0.265, 0.428, 0); rig.frame.add(saddle); saddle.castShadow = true;
    const chainRing = new T.Mesh(new T.CylinderGeometry(0.064, 0.064, 0.012, 24), metal); chainRing.rotation.x = Math.PI / 2; chainRing.position.set(bottom[0], bottom[1], 0.064); rig.frame.add(chainRing);
    tube(rig.frame, [bottom[0], bottom[1], 0.082], [bottom[0] + 0.137, bottom[1] - 0.028, 0.082], 0.012, metal);
    tube(rig.frame, [bottom[0], bottom[1], -0.082], [bottom[0] - 0.137, bottom[1] + 0.028, -0.082], 0.012, metal);
    for (const side of [-1, 1]) box(rig.frame, [0.095, 0.02, 0.073], [bottom[0] + side * 0.137, bottom[1] - side * 0.028, side * 0.118], black, true);
    tube(rig.frame, [-0.51, -0.152, 0.064], [-0.13, -0.057, 0.064], 0.0035, black, 4);
    tube(rig.frame, [-0.51, -0.208, 0.064], [-0.13, -0.183, 0.064], 0.0035, black, 4);
    for (const z of [-0.04, 0.04]) tube(rig.fork, [0, 0, z], [-0.19, 0.55, z], 0.018, frame);
    tube(rig.fork, [-0.19, 0.55, 0], [-0.215, 0.63, 0], 0.018, metal);
    tube(rig.fork, [-0.215, 0.63, 0], [-0.13, 0.65, 0], 0.025, black);
    for (const s of [-1, 1]) {
      tube(rig.fork, [-0.13, 0.65, 0], [-0.14, 0.68, s * 0.075], 0.0105, metal);
      tube(rig.fork, [-0.14, 0.68, s * 0.075], [-0.18, 0.85, s * 0.20], 0.0105, metal);
      tube(rig.fork, [-0.18, 0.85, s * 0.20], [-0.21, 0.85, s * 0.345], 0.014, black);
    }
    tube(rig.fork, [-0.165, 0.782, -0.15], [-0.165, 0.782, 0.15], 0.009, metal);
    const spokes = new T.LineBasicMaterial({ color: 0xa5b6b9, transparent: true, opacity: 0.9 });
    for (const name of ['frontWheel', 'rearWheel']) {
      const wheel = rig[name];
      const tire = new T.Mesh(new T.TorusGeometry(0.230, 0.024, 8, 40), black); wheel.add(tire); tire.castShadow = true;
      wheel.add(new T.Mesh(new T.TorusGeometry(0.211, 0.009, 6, 40), metal));
      const hub = new T.Mesh(new T.CylinderGeometry(0.023, 0.023, 0.094, 12), metal); hub.rotation.x = Math.PI / 2; wheel.add(hub);
      const points = [];
      for (let i = 0; i < 32; i++) {
        const theta = i * Math.PI * 2 / 32, hubTheta = theta + (i % 2 ? -0.28 : 0.28);
        points.push(Math.cos(theta) * 0.204, Math.sin(theta) * 0.204, 0, Math.cos(hubTheta) * 0.018, Math.sin(hubTheta) * 0.018, i % 2 ? 0.035 : -0.035);
      }
      const geometry = new T.BufferGeometry(); geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3)); wheel.add(new T.LineSegments(geometry, spokes));
      for (const s of [-1, 1]) tube(wheel, [0, 0, s * 0.049], [0, 0, s * 0.128], 0.019, black);
      const valve = box(wheel, [0.010, 0.023, 0.007], [0, 0.191, 0], black); valve.castShadow = false;
    }
    const skin = mat(0xc48c6d, { roughness: 0.9 }), shirt = mat(0x263a43), shorts = mat(0x766f5b), shoe = mat(0x373d3b), helmetMat = mat(0xc8d6cf, { roughness: 0.48 });
    // A fitted shirt tapers from shoulders to waist. This changes the silhouette only;
    // all torso/pelvis transforms, limb anchors and segment lengths remain physical.
    const torsoVertices = [], torsoIndices = [], torsoRings = [
      { y: -0.34, centerX: -0.205, depth: 0.084, width: 0.108 },
      { y: -0.22, centerX: -0.140, depth: 0.078, width: 0.104 },
      { y: -0.10, centerX: -0.060, depth: 0.086, width: 0.125 },
      { y: 0.02, centerX: 0.008, depth: 0.108, width: 0.157 },
      { y: 0.11, centerX: 0.008, depth: 0.115, width: 0.171 },
      { y: 0.20, centerX: 0.008, depth: 0.070, width: 0.078 }
    ], torsoSides = 12;
    torsoRings.forEach((ring, row) => {
      for (let i = 0; i < torsoSides; i++) {
        const angle = i * Math.PI * 2 / torsoSides;
        torsoVertices.push(ring.centerX + Math.cos(angle) * ring.depth, ring.y, Math.sin(angle) * ring.width);
        if (row < torsoRings.length - 1) {
          const a = row * torsoSides + i, b = row * torsoSides + (i + 1) % torsoSides;
          torsoIndices.push(a, a + torsoSides, b, b, a + torsoSides, b + torsoSides);
        }
      }
    });
    for (const row of [0, torsoRings.length - 1]) {
      const center = torsoVertices.length / 3; torsoVertices.push(torsoRings[row].centerX, torsoRings[row].y, 0);
      for (let i = 0; i < torsoSides; i++) {
        const a = row * torsoSides + i, b = row * torsoSides + (i + 1) % torsoSides;
        torsoIndices.push(center, row === 0 ? a : b, row === 0 ? b : a);
      }
    }
    const torsoGeometry = new T.BufferGeometry(); torsoGeometry.setAttribute('position', new T.Float32BufferAttribute(torsoVertices, 3));
    torsoGeometry.setIndex(torsoIndices); torsoGeometry.computeVertexNormals();
    const torso = new T.Mesh(torsoGeometry, shirt); rig.torso.add(torso); torso.castShadow = true;
    const chestMark = box(rig.torso, [0.009, 0.075, 0.083], [0.119, 0.041, 0], mat(0xd9ded3)); chestMark.rotation.z = -0.04;
    const hips = new T.Mesh(new T.SphereGeometry(1, 12, 10), shorts); hips.scale.set(0.092, 0.105, 0.145); hips.position.y = -0.01; rig.pelvis.add(hips); hips.castShadow = true;
    tube(rig.torso, [0.015, 0.18, 0], [0.045, 0.275, 0], 0.054, skin);
    const head = new T.Mesh(new T.SphereGeometry(0.115, 14, 12), skin); head.scale.set(0.88, 1.17, 0.87); head.position.set(0.04, 0.348, 0); rig.torso.add(head); head.castShadow = true;
    const nose = new T.Mesh(new T.SphereGeometry(0.026, 7, 6), skin); nose.position.set(0.141, 0.337, 0); nose.scale.set(1.15, 0.65, 0.65); rig.torso.add(nose);
    const helmet = new T.Mesh(new T.SphereGeometry(0.128, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.66), helmetMat); helmet.position.set(0.025, 0.383, 0); helmet.scale.set(1.04, 0.83, 1); rig.torso.add(helmet); helmet.castShadow = true;
    for (const z of [-0.035, 0.035]) {
      const vent = box(rig.torso, [0.073, 0.009, 0.014], [0.045, 0.485, z], black); vent.rotation.z = -0.10;
      tube(rig.torso, [0.035, 0.35, Math.sign(z) * 0.101], [0.05, 0.245, Math.sign(z) * 0.05], 0.003, black, 4);
    }
    const beard = new T.Mesh(new T.SphereGeometry(0.094, 10, 8, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.40), mat(0x61554a)); beard.position.set(0.052, 0.324, 0); beard.scale.set(0.93, 0.88, 0.98); rig.torso.add(beard);
    for (const side of [-1, 1]) {
      const limb = { side };
      limb.upperArm = tube(scene, [0, 0, 0], [0, 1, 0], 0.047, shirt);
      limb.forearm = tube(scene, [0, 0, 0], [0, 1, 0], 0.032, skin);
      limb.thigh = tube(scene, [0, 0, 0], [0, 1, 0], 0.066, shorts);
      limb.shin = tube(scene, [0, 0, 0], [0, 1, 0], 0.036, skin);
      limb.hand = new T.Mesh(new T.SphereGeometry(0.038, 8, 6), black); scene.add(limb.hand);
      limb.foot = new T.Mesh(new T.BoxGeometry(0.19, 0.07, 0.083), shoe); limb.foot.castShadow = true; scene.add(limb.foot);
      rig.limbs.push(limb);
    }
    return rig;
  }
  function transform(group, pose) {
    if (!pose) return;
    const p = pose.position || pose.translation, q = pose.quaternion || pose.rotation;
    if (p) group.position.set(p.x, p.y, p.z);
    if (q) group.quaternion.set(q.x, q.y, q.z, q.w);
    group.updateMatrixWorld(true);
  }
  function attachSegment(segment, start, end) {
    const vector = end.clone().sub(start); segment.position.copy(start).add(end).multiplyScalar(0.5);
    segment.scale.y = vector.length(); segment.quaternion.setFromUnitVectors(UP, vector.normalize());
  }
  function joint(start, end, upper, lower, pole) {
    const vector = end.clone().sub(start), distance = Math.min(upper + lower - 1e-5, Math.max(0.02, vector.length()));
    const direction = vector.normalize(), along = (upper * upper - lower * lower + distance * distance) / (2 * distance);
    const bend = pole.clone().addScaledVector(direction, -pole.dot(direction)).normalize();
    return start.clone().addScaledVector(direction, along).addScaledVector(bend, Math.sqrt(Math.max(0, upper * upper - along * along)));
  }
  function world(group, position) { return group.localToWorld(new T.Vector3(...position)); }
  class View {
    constructor(canvas) {
      this.canvas = canvas; this.cameraIndex = 0; this.overview = false; this.snapCamera = true;
      this.renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); this.renderer.outputColorSpace = T.SRGBColorSpace;
      this.renderer.toneMapping = T.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.12;
      this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = T.PCFSoftShadowMap;
      this.scene = new T.Scene(); this.scene.background = new T.Color(0x83bfe8); this.scene.fog = new T.Fog(0xa2c5d0, 38, 112);
      this.camera = new T.PerspectiveCamera(47, 1, 0.06, 150);
      this.scene.add(new T.HemisphereLight(0xd9efff, 0x707358, 2.25));
      const sun = new T.DirectionalLight(0xfff2d9, 3.2); sun.position.set(11, 20, -12); sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048); sun.shadow.camera.left = -13; sun.shadow.camera.right = 13; sun.shadow.camera.top = 16; sun.shadow.camera.bottom = -16;
      sun.shadow.camera.near = 0.5; sun.shadow.camera.far = 65; sun.shadow.normalBias = 0.018; sun.shadow.bias = -0.0003; this.scene.add(sun);
      this.park = createPark(this.scene); this.rig = createBike(this.scene); this.target = new T.Vector3(0, 0.9, 0);
      this.travel = new T.Vector3(1, 0, 0);
      const shadowMap = canvasTexture(128, (ctx, size) => {
        const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
        gradient.addColorStop(0, 'rgba(0,0,0,.32)'); gradient.addColorStop(0.6, 'rgba(0,0,0,.12)'); gradient.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = gradient; ctx.fillRect(0, 0, size, size);
      });
      this.shadow = new T.Mesh(new T.PlaneGeometry(1.7, 0.65), new T.MeshBasicMaterial({ map: shadowMap, transparent: true, depthWrite: false })); this.shadow.rotation.x = -Math.PI / 2; this.scene.add(this.shadow);
      this.resize();
    }
    resize() {
      const width = Math.max(1, this.canvas.clientWidth || window.innerWidth), height = Math.max(1, this.canvas.clientHeight || window.innerHeight);
      this.renderer.setSize(width, height, false); this.camera.aspect = width / height; this.camera.updateProjectionMatrix(); this.mobile = width < 700; this.snapCamera = true;
    }
    setCamera(index) { this.cameraIndex = ((index % 4) + 4) % 4; this.referenceIndex = undefined; this.snapCamera = true; }
    setOverview(value) { this.overview = !!value; this.snapCamera = true; }
    setReferenceCamera(index) { this.referenceIndex = Math.max(0, Math.min(4, index)); this.snapCamera = true; }
    render(snapshot, dt) {
      if (!snapshot) return;
      const bodies = snapshot.bodies || {};
      for (const name of ['frame', 'fork', 'frontWheel', 'rearWheel', 'pelvis', 'torso']) transform(this.rig[name], bodies[name]);
      if (!bodies.frame) transform(this.rig.frame, snapshot);
      const rig = this.rig, q = rig.frame.quaternion;
      const forward = new T.Vector3(1, 0, 0).applyQuaternion(q), normal = new T.Vector3(0, 1, 0).applyQuaternion(q);
      for (const limb of rig.limbs) {
        const side = limb.side;
        const shoulder = world(rig.torso, [0, 0.105, side * 0.16]);
        let hand = world(rig.fork, [-0.21, 0.85, side * 0.304]);
        const release = snapshot.support && snapshot.support.hands === false;
        if (release) hand = world(rig.torso, [0.34, -0.14, side * 0.31]);
        const elbow = joint(shoulder, hand, 0.31, 0.29, normal.clone().multiplyScalar(-0.15).add(new T.Vector3(0, 0, side).applyQuaternion(q)));
        attachSegment(limb.upperArm, shoulder, elbow); attachSegment(limb.forearm, elbow, hand); limb.hand.position.copy(hand);
        const hip = world(rig.pelvis, [0, -0.025, side * 0.11]);
        let foot = world(rig.frame, [-0.13 + side * 0.137, -0.12 - side * 0.028 + 0.041, side * 0.118]);
        if (snapshot.support && snapshot.support.feet === false) foot = world(rig.pelvis, [0.13, -0.53, side * 0.35]);
        const knee = joint(hip, foot, 0.43, 0.43, forward.clone().addScaledVector(normal, 0.1));
        attachSegment(limb.thigh, hip, knee); attachSegment(limb.shin, knee, foot); limb.foot.position.copy(foot); limb.foot.quaternion.copy(q);
      }
      const p = snapshot.position || rig.frame.position, surface = R.surface(p.x, p.z);
      this.shadow.position.set(p.x, surface.height + 0.006, p.z); this.shadow.material.opacity = Math.max(0, 1 - Math.max(0, p.y - surface.height - 0.45) / 3);
      this.shadow.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), new T.Vector3(surface.normal.x, surface.normal.y, surface.normal.z));
      const target = new T.Vector3(p.x * 0.38, Math.max(0.85, p.y * 0.58), p.z * 0.7);
      let camera;
      if (this.referenceIndex !== undefined) {
        const poses = [[1.0, 2.4, -10.8], [-1.1, 2.6, 11.3], [1.1, 2.8, 11.8], [-1.2, 2.7, -11.7], [0.2, 3.2, 14.8]];
        camera = new T.Vector3(...poses[this.referenceIndex]); target.set([ -1.8, 1.6, -1.8, 1.6, 0 ][this.referenceIndex], 1.15, 0);
      } else if (this.overview || this.cameraIndex === 2) {
        camera = new T.Vector3(this.mobile ? 17 : 13, this.mobile ? 20 : 15, this.mobile ? -28 : -21); target.set(0, 1.15, 0);
      } else if (this.cameraIndex === 1) {
        const velocity = snapshot.velocity || { x: 0, y: 0, z: 0 };
        const travel = new T.Vector3(velocity.x || 0, 0, velocity.z || 0);
        if (travel.length() >= 0.5) {
          travel.normalize();
          this.travel.lerp(travel, this.snapCamera ? 1 : 1 - Math.exp(-Math.min(0.08, Math.max(0, dt || 0)) * 4));
          if (this.travel.lengthSq() < 1e-6) this.travel.copy(travel); else this.travel.normalize();
        }
        const dir = this.travel;
        camera = new T.Vector3(Math.max(-6, Math.min(6, p.x - dir.x * 4.6)), p.y + 2.4, p.z - dir.z * 4.6 + 0.8);
        target.set(p.x + dir.x * 1.2, p.y + 0.5, p.z + dir.z * 1.2);
      } else if (this.cameraIndex === 3) {
        camera = new T.Vector3(this.mobile ? 5.5 : 7.0, this.mobile ? 7.1 : 6.4, p.z * 0.72 - (this.mobile ? 11.7 : 10.8));
        target.x = p.x * 0.48; target.y = Math.max(0.85, p.y * 0.7);
      } else if (this.mobile) {
        camera = new T.Vector3(p.x * 0.5, 4.4, 11.6);
        target.set(p.x * 0.92, Math.max(1.0, p.y * 0.8), p.z * 0.3);
      } else {
        camera = new T.Vector3(p.x * 0.35, 3.4 + Math.max(0, p.y - 1.7) * 0.35, 10.2);
        target.set(p.x * 0.55, Math.max(1.0, p.y * 0.7), p.z * 0.35);
      }
      const alpha = this.snapCamera ? 1 : 1 - Math.exp(-Math.min(0.08, Math.max(0, dt || 0)) * 5);
      this.camera.position.lerp(camera, alpha); this.target.lerp(target, alpha); this.camera.lookAt(this.target); this.snapCamera = false;
      this.renderer.render(this.scene, this.camera);
    }
    dispose() {
      const materials = new Set(), geometries = new Set(), textures = new Set();
      this.scene.traverse(object => {
        if (object.geometry) geometries.add(object.geometry);
        if (object.material) for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
      });
      for (const material of materials) { for (const value of Object.values(material)) if (value && value.isTexture) textures.add(value); material.dispose(); }
      for (const geometry of geometries) geometry.dispose(); for (const texture of textures) texture.dispose(); this.renderer.dispose();
    }
  }
  BMX.View = View;
})();
