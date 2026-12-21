/* Measured dimensions and explicitly estimated circular profiles. No renderer or solver state. */
(function () {
  'use strict';
  const BMX = window.BMX;
  const ground = 0.20, width = 14.72, halfWidth = width / 2, flat = 3.30;
  const halfFlat = flat / 2, baseRun = 2.40, deckDepth = 0.95, deckDepthB = 1.60, copingRadius = 0.024;
  const deckOf = side => side < 0 ? deckDepth : deckDepthB;
  const heights = { center: 1.40, large: 2.47, small: 1.85, opposite: 1.50 };
  const radiusA = (baseRun * baseRun + heights.center * heights.center) / (2 * heights.center);
  const radiusB = (baseRun * baseRun + heights.opposite * heights.opposite) / (2 * heights.opposite);
  const zones = [
    { name: 'small-extension', start: -halfWidth, end: -4.00, height: heights.small },
    { name: 'central-wall', start: -4.00, end: 3.06, height: heights.center },
    { name: 'large-extension', start: 3.06, end: halfWidth, height: heights.large }
  ];
  const provenance = Object.freeze({ source: 'User-supplied dimensions, 6 September 2026; five user photographs',
    heightDatum: 'Coping heights above the riding flat; site ground offset is added separately',
    measured: Object.freeze({ alongCoping: width, centerCopingSpan: 8.10, flat, ground, centerHeight: 1.40, largeHeight: 2.47, smallHeight: 1.85, oppositeHeight: 1.50 }),
    estimated: Object.freeze(['8.10 m span assigned to lower center cross-section', 'Equal 2.40 m horizontal base runs', 'Circular transitions; extensions continue wall A circle', 'Large extension widened to 4.30 m following user visual feedback; other extension widths and deck depth estimated', 'Coping diameter and fence height', 'Green box dimensions and setback']) });
  const zoneAt = z => zones.find(zone => z >= zone.start && z < zone.end) || (z < 0 ? zones[0] : zones[2]);
  function lip(side, z) {
    const height = side < 0 ? zoneAt(z).height : heights.opposite;
    const radius = side < 0 ? radiusA : radiusB;
    const run = Math.sqrt(2 * radius * height - height * height);
    return { x: side * (halfFlat + run), height: ground + height, radius,
      angle: Math.acos(1 - height / radius), side, region: side < 0 ? zoneAt(z).name : 'opposite-wall' };
  }
  function surface(x, z) {
    // One micrometre accommodates Float32 mesh boundary coordinates without a false ground query.
    if (Math.abs(z) > halfWidth + 1e-6) return { height: 0, normal: { x: 0, y: 1, z: 0 }, region: 'site', side: 0 };
    const side = x < 0 ? -1 : 1;
    const edge = lip(side, z), distance = Math.abs(x);
    if (distance <= halfFlat) return { height: ground, normal: { x: 0, y: 1, z: 0 }, region: 'flat', side: 0 };
    if (distance <= Math.abs(edge.x) + 1e-6) {
      const offset = distance - halfFlat;
      const rise = edge.radius - Math.sqrt(Math.max(0, edge.radius * edge.radius - offset * offset));
      const cosine = Math.sqrt(Math.max(0, edge.radius * edge.radius - offset * offset)) / edge.radius;
      return { height: ground + rise, normal: { x: -side * offset / edge.radius, y: cosine, z: 0 }, region: edge.region, side };
    }
    if (distance <= Math.abs(edge.x) + deckOf(side) + 1e-6) return { height: edge.height, normal: { x: 0, y: 1, z: 0 }, region: 'deck', side };
    return { height: 0, normal: { x: 0, y: 1, z: 0 }, region: 'site', side: 0 };
  }
  function mesh(name, vertices, indices) {
    return { name, vertices: new Float32Array(vertices), indices: new Uint32Array(indices) };
  }
  function quad(name, points, flip) {
    return mesh(name, points.flat(), flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]);
  }
  function transition(side, z0, z1) {
    const edge = lip(side, (z0 + z1) / 2), steps = Math.ceil(edge.angle / 0.018);
    const vertices = [], indices = [];
    // Z-major rows share their edge vertices within each continuous transition.
    for (const z of [z0, z1]) {
      for (let i = 0; i <= steps; i++) {
        const angle = edge.angle * i / steps;
        vertices.push(side * (halfFlat + edge.radius * Math.sin(angle)), ground + edge.radius * (1 - Math.cos(angle)), z);
      }
    }
    for (let i = 0; i < steps; i++) {
      const a = i, b = i + 1, c = i + steps + 1, d = c + 1;
      if (side > 0) indices.push(a, c, b, b, c, d);
      else indices.push(a, b, c, b, d, c);
    }
    return mesh('transition-' + (side < 0 ? edge.region : 'opposite-wall'), vertices, indices);
  }
  let cachedMeshes;
  function collisionMeshes() {
    if (cachedMeshes) return cachedMeshes;
    const result = [quad('flat', [[-halfFlat, ground, -halfWidth], [-halfFlat, ground, halfWidth], [halfFlat, ground, halfWidth], [halfFlat, ground, -halfWidth]])];
    const strips = zones.map(zone => ({ side: -1, z0: zone.start, z1: zone.end })).concat([{ side: 1, z0: -halfWidth, z1: halfWidth }]);
    for (const strip of strips) {
      const { side, z0, z1 } = strip, edge = lip(side, (z0 + z1) / 2), back = edge.x + side * deckOf(side);
      result.push(transition(side, z0, z1));
      result.push(quad('deck-' + edge.region, [[edge.x, edge.height, z0], [edge.x, edge.height, z1], [back, edge.height, z1], [back, edge.height, z0]], side < 0));
      result.push(quad('back-cladding-' + edge.region, [[back, 0, z0], [back, edge.height, z0], [back, edge.height, z1], [back, 0, z1]], side < 0));
      for (const z of [z0, z1]) if (Math.abs(z) === halfWidth) {
        result.push(quad('deck-end-cladding-' + edge.region + '-' + z, [[edge.x, 0, z], [edge.x, edge.height, z], [back, edge.height, z], [back, 0, z]]));
      }
    }
    for (const z of [-halfWidth, halfWidth]) {
      const vertices = [], indices = [], left = lip(-1, z).x, right = lip(1, z).x, steps = 120;
      for (let i = 0; i <= steps; i++) {
        const x = left + (right - left) * i / steps;
        vertices.push(x, 0, z, x, surface(x, z).height, z);
        if (i < steps && Math.abs(x) > halfFlat) { const n = i * 2; indices.push(n, n + 1, n + 2, n + 1, n + 3, n + 2); }
      }
      result.push(mesh('side-cladding-' + z, vertices, indices));
    }
    // Vertical side faces at height changes are genuine obstacles, not blended hips.
    for (const high of zones.filter(zone => zone.name !== 'central-wall')) {
      const boundary = { z: high.start < 0 ? high.end : high.start, high };
      const lower = lip(-1, 0), upper = lip(-1, (boundary.high.start + boundary.high.end) / 2);
      const verts = [], indices = [], steps = 32;
      for (let i = 0; i <= steps; i++) {
        const x = lower.x + (upper.x - lower.x) * i / steps;
        const height = surface(x, (boundary.high.start + boundary.high.end) / 2).height;
        verts.push(x, lower.height, boundary.z, x, height, boundary.z);
      }
      for (let i = 0; i < steps; i++) { const a = i * 2; indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      result.push(mesh('extension-riser-' + boundary.z, verts, indices));
      result.push(quad('extension-deck-riser-' + boundary.z, [[upper.x, lower.height, boundary.z], [upper.x, upper.height, boundary.z], [upper.x - deckDepth, upper.height, boundary.z], [upper.x - deckDepth, lower.height, boundary.z]]));
    }
    cachedMeshes = result;
    return cachedMeshes;
  }
  function obstacles() {
    const items = [{ name: 'site-ground', type: 'box', center: { x: 0, y: -0.12, z: 0 }, halfExtents: { x: 65, y: 0.12, z: 65 } }];
    const strips = zones.map(zone => ({ side: -1, z0: zone.start, z1: zone.end })).concat([{ side: 1, z0: -halfWidth, z1: halfWidth }]);
    for (const { side, z0, z1 } of strips) {
      const edge = lip(side, (z0 + z1) / 2);
      // The collider sits almost flush with the deck so a wheel can roll back over the lip; the rendered coping keeps its protrusion.
      items.push({ name: 'coping-' + edge.region, type: 'coping', center: { x: edge.x, y: edge.height - copingRadius + 0.012, z: (z0 + z1) / 2 }, radius: copingRadius, halfLength: (z1 - z0) / 2, axis: 'z' });
      items.push({ name: 'fence-' + edge.region, type: 'box', center: { x: edge.x + side * (deckOf(side) - 0.04), y: edge.height + 0.68, z: (z0 + z1) / 2 }, halfExtents: { x: 0.035, y: 0.68, z: (z1 - z0) / 2 } });
    }
    for (const z of [-halfWidth, halfWidth]) {
      const edgeA = lip(-1, z), edgeB = lip(1, z);
      for (const edge of [edgeA, edgeB]) items.push({ name: 'deck-end-fence-' + edge.side + '-' + z, type: 'box', center: { x: edge.x + edge.side * deckOf(edge.side) / 2, y: edge.height + 0.68, z }, halfExtents: { x: deckOf(edge.side) / 2, y: 0.68, z: 0.035 } });
    }
    // The box stands at the back of wall B's deck. Dimensions and setback are photo estimates; the deeper wall B deck
    // keeps the box clear of a wheel that rises above the coping during a climb.
    const edgeB = lip(1, 0);
    items.push({ name: 'green-box', type: 'box', center: { x: edgeB.x + deckDepthB - 0.40, y: 2.19, z: -0.85 }, halfExtents: { x: 0.38, y: 0.49, z: 1.55 } });
    return items;
  }
  BMX.Ramp = Object.freeze({ width, halfWidth, flat, halfFlat, ground, heights, zones, provenance, radiusA, radiusB, baseRun, deckDepth, deckDepthB, deckOf, copingRadius, surface, lip, collisionMeshes, obstacles });
})();
