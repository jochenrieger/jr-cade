/* Pure geometry contract. Runs in the browser or Node with window.BMX.Ramp loaded. */
(() => {
  'use strict';
  const ramp = window.BMX.Ramp, out = {}, checks = [], near = (a, b, tolerance = 1e-7) => Math.abs(a - b) < tolerance;
  const test = (name, body) => {
    try { const result = body(); out[name] = result === true ? true : { fail: result }; }
    catch (error) { out[name] = { error: String(error && error.stack || error) }; }
    checks.push(name);
  };
  const riding = ramp.collisionMeshes().filter(mesh => mesh.name === 'flat' || mesh.name.startsWith('transition-') || /^deck-(large|central|small|opposite)/.test(mesh.name));
  const vertex = (mesh, index) => Array.from(mesh.vertices.slice(index * 3, index * 3 + 3));
  const zoneForMesh = mesh => ramp.zones.find(zone => mesh.name.includes(zone.name));
  const expectedHeight = (mesh, x, z) => {
    const zone = zoneForMesh(mesh); // At a step, each side owns its own boundary vertices.
    return ramp.surface(x, zone ? (zone.start + zone.end) / 2 : z).height;
  };
  test('supplied_dimensions_and_site_datum', () => near(ramp.width, 14.72) && near(ramp.flat, 3.30) && near(ramp.ground, 0.20) && near(ramp.halfWidth * 2, 14.72) && near(ramp.surface(0, 0).height, 0.20) && near(ramp.surface(10, 0).height, 0));
  test('coping_heights_include_separate_ground_offset', () => near(ramp.lip(-1, 6).height, 2.67) && near(ramp.lip(-1, 0).height, 1.60) && near(ramp.lip(-1, -6).height, 2.05) && [-6, 0, 6].every(z => near(ramp.lip(1, z).height, 1.70)));
  test('photo_handedness_large_extension_left_from_inside', () => ramp.lip(-1, 6).region === 'large-extension' && ramp.lip(-1, -6).region === 'small-extension' && near(ramp.zones.find(zone => zone.name === 'large-extension').start, 3.06) && near(ramp.zones.find(zone => zone.name === 'small-extension').end, -4.00) && ramp.obstacles().find(obstacle => obstacle.name === 'green-box').center.z < 0);
  test('wider_large_extension_preserves_total_width_and_center_lane', () => {
    const high = ramp.zones.find(zone => zone.name === 'large-extension');
    return near(high.end - high.start, 4.30) && near(ramp.zones.reduce((sum, zone) => sum + zone.end - zone.start, 0), 14.72) && ramp.lip(-1, 0).region === 'central-wall' && near(ramp.lip(-1, 0).x, -4.05) && near(ramp.lip(-1, 0).height, 1.60);
  });
  test('base_coping_span_and_flat_endpoints', () => near(ramp.lip(1, 0).x - ramp.lip(-1, 0).x, 8.10) && near(ramp.halfFlat * 2, 3.30) && near(ramp.lip(1, 0).x - ramp.lip(-1, 0).x - ramp.flat, 4.80) && [-1, 1].every(side => near(ramp.surface(side * 1.65, 0).height, .20)));
  test('extensions_continue_common_circle_without_vert', () => [-6, 6].every(z => ramp.lip(-1, z).radius === ramp.radiusA && Math.abs(ramp.lip(-1, z).x) > 4.05 && ramp.lip(-1, z).angle < Math.PI / 2) && !near(ramp.radiusA, ramp.radiusB));
  test('surface_normals_unit_upward_and_flat_tangent_continuous', () => {
    for (const z of [-6, 0, 6]) for (const side of [-1, 1]) {
      const lip = ramp.lip(side, z);
      for (let i = 0; i <= 100; i++) {
        const x = side * 1.65 + (lip.x - side * 1.65) * i / 100, n = ramp.surface(x, z).normal;
        if (!near(Math.hypot(n.x, n.y, n.z), 1) || n.y <= 0 || n.x * side > 1e-8) return { x, z, normal: n };
      }
      const n = ramp.surface(side * (1.65 + 1e-8), z).normal;
      if (Math.abs(n.x) > 1e-7 || Math.abs(n.y - 1) > 1e-7) return n;
    }
    return true;
  });
  let maximumVertexError = 0, maximumTriangleHeightError = 0, maximumNormalError = 0, triangleCount = 0;
  test('riding_mesh_vertices_match_analytic_surface', () => {
    for (const mesh of riding) for (let i = 0; i < mesh.vertices.length; i += 3) {
      const [x, y, z] = Array.from(mesh.vertices.slice(i, i + 3));
      maximumVertexError = Math.max(maximumVertexError, Math.abs(y - expectedHeight(mesh, x, z)));
    }
    return maximumVertexError < 0.000003 || { maximumVertexError };
  });
  test('triangle_midpoints_track_profile_within_1_2mm_vertical', () => {
    for (const mesh of riding) for (let i = 0; i < mesh.indices.length; i += 3) {
      const points = Array.from(mesh.indices.slice(i, i + 3), index => vertex(mesh, index));
      const samples = [[1 / 3, 1 / 3, 1 / 3], [.5, .5, 0], [.5, 0, .5], [0, .5, .5]];
      for (const weights of samples) {
        const p = [0, 0, 0]; for (let j = 0; j < 3; j++) for (let axis = 0; axis < 3; axis++) p[axis] += points[j][axis] * weights[j];
        const error = Math.abs(p[1] - expectedHeight(mesh, p[0], p[2]));
        maximumTriangleHeightError = Math.max(maximumTriangleHeightError, error);
        const zone = zoneForMesh(mesh), normal = ramp.surface(p[0], zone ? (zone.start + zone.end) / 2 : p[2]).normal;
        maximumNormalError = Math.max(maximumNormalError, error * normal.y);
      }
    }
    return maximumTriangleHeightError < 0.0012 || { maximumTriangleHeightError };
  });
  test('riding_triangles_have_positive_y_winding', () => {
    for (const mesh of riding) for (let i = 0; i < mesh.indices.length; i += 3) {
      const [a, b, c] = Array.from(mesh.indices.slice(i, i + 3), index => vertex(mesh, index));
      const normalY = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]); triangleCount++;
      if (normalY <= 0) return { mesh: mesh.name, triangle: i / 3, normalY };
    }
    return true;
  });
  test('all_collision_meshes_are_finite_with_valid_indices', () => ramp.collisionMeshes().every(mesh => mesh.vertices.length % 3 === 0 && mesh.indices.length % 3 === 0 && Array.from(mesh.vertices).every(Number.isFinite) && Array.from(mesh.indices).every(index => index >= 0 && index < mesh.vertices.length / 3)));
  test('extension_step_faces_and_level_decks_are_explicit', () => {
    const meshes = ramp.collisionMeshes();
    if (meshes.filter(mesh => mesh.name.startsWith('extension-riser-')).length !== 2 || meshes.filter(mesh => mesh.name.startsWith('extension-deck-riser-')).length !== 2) return false;
    for (const z of [-6, 0, 6]) for (const side of [-1, 1]) {
      const lip = ramp.lip(side, z), s = ramp.surface(lip.x + side * ramp.deckDepth / 2, z);
      if (s.region !== 'deck' || !near(s.height, lip.height) || s.normal.y !== 1) return { side, z, s };
    }
    return ramp.lip(-1, 3.060001).height > ramp.lip(-1, 3.059999).height && ramp.lip(-1, -4.000001).height > ramp.lip(-1, -3.999999).height;
  });
  test('copings_fences_box_and_exterior_faces_have_collision', () => {
    const obstacles = ramp.obstacles(), box = obstacles.find(obstacle => obstacle.name === 'green-box');
    return obstacles.filter(obstacle => obstacle.type === 'coping').length === 4 && obstacles.filter(obstacle => obstacle.name.includes('fence')).length === 8 && !!box && near(box.center.y - box.halfExtents.y, ramp.lip(1, 0).height) && ramp.collisionMeshes().filter(mesh => mesh.name.includes('cladding')).length === 10;
  });
  test('measured_values_and_geometric_estimates_have_provenance', () => !!ramp.provenance.source && ramp.provenance.estimated.length >= 6 && near(ramp.provenance.measured.alongCoping, 14.72) && near(ramp.provenance.measured.centerCopingSpan, 8.10) && ramp.provenance.heightDatum.includes('separately'));
  out.metrics = { meshCount: ramp.collisionMeshes().length, ridingTriangles: triangleCount, maximumVertexErrorMetres: maximumVertexError, maximumTriangleHeightErrorMetres: maximumTriangleHeightError, maximumNormalDistanceEstimateMetres: maximumNormalError };
  out.provenance = ramp.provenance;
  out.allPass = checks.every(name => out[name] === true);
  return JSON.stringify(out);
})();
