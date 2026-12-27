'use strict';

// The volume warp and visible dust share the same paired light samples.
const tracerCount = 8192,
  gridSize = 18;
let cloud, morph, dust;
function sampleCloud(index, size, bytes) {
  const step = Math.max(1, Math.round(size / 56));
  const n = Math.floor(size / step);
  const weights = new Float32Array(n ** 3);
  let total = 0;
  for (let i = 0; i < weights.length; i++) {
    const x = i % n,
      y = Math.floor(i / n) % n,
      z = Math.floor(i / (n * n));
    const j = 4 * (step * (x + size * (y + size * z)) + Math.floor(step / 2) * (1 + size + size * size));
    const r = bytes[j],
      g = bytes[j + 1],
      b = bytes[j + 2];
    // Pillars encode dust, gas, incident light and haze instead of RGB.
    total += index ? r + g + b : r * (0.1 + b / 64) + g + bytes[j + 3] * 0.4;
    weights[i] = total;
  }
  let seed = 473 + index;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const points = new Float32Array(tracerCount * 3);
  for (let i = 0, cell = 0; i < tracerCount; i++) {
    const threshold = (total * (i + random())) / tracerCount;
    while (cell < weights.length - 1 && weights[cell] <= threshold) cell++;
    for (let axis = 0, k = cell; axis < 3; axis++, k = Math.floor(k / n))
      points[3 * i + axis] = ((k % n) + random()) / n;
  }
  // Matching median splits give each octant the same number of tracers.
  const order = Uint16Array.from({ length: tracerCount }, (_, i) => i);
  function split(ids, axis) {
    ids.sort((a, b) => points[3 * a + axis] - points[3 * b + axis]);
    if (ids.length <= 8) return;
    split(ids.subarray(0, ids.length / 2), (axis + 1) % 3);
    split(ids.subarray(ids.length / 2), (axis + 1) % 3);
  }
  split(order, 0);
  return points.map((_, i) => points[3 * order[Math.floor(i / 3)] + (i % 3)]);
}

// Scatter displacement at each tracer's current 3D position. Smooth the weighted
// sums before dividing so sparse outskirts follow adjacent, denser filaments.
function updateFlow(t) {
  const { source, grid, scratch } = morph;
  const n = gridSize;
  grid.fill(0);
  for (let i = 0; i < source.length; i += 3) {
    const dx = cloud[i] - source[i],
      dy = cloud[i + 1] - source[i + 1],
      dz = cloud[i + 2] - source[i + 2];
    const x = (source[i] + t * dx) * (n - 1),
      y = (source[i + 1] + t * dy) * (n - 1),
      z = (source[i + 2] + t * dz) * (n - 1);
    const a = Math.floor(x),
      b = Math.floor(y),
      c = Math.floor(z);
    for (let corner = 0; corner < 8; corner++) {
      const u = corner & 1,
        v = (corner >> 1) & 1,
        w = corner >> 2;
      const j = 4 * (a + u + n * (b + v + n * (c + w)));
      const mass = (u ? x - a : 1 - x + a) * (v ? y - b : 1 - y + b) * (w ? z - c : 1 - z + c);
      grid[j] += mass * dx;
      grid[j + 1] += mass * dy;
      grid[j + 2] += mass * dz;
      grid[j + 3] += mass;
    }
  }
  let src = grid,
    dst = scratch;
  for (const stride of [4, 4 * n, 4 * n * n, 4, 4 * n, 4 * n * n]) {
    for (let j = 0; j < src.length; j++) {
      const axis = Math.floor(j / stride) % n;
      dst[j] = 0.5 * src[j] + 0.25 * ((axis ? src[j - stride] : 0) + (axis < n - 1 ? src[j + stride] : 0));
    }
    [src, dst] = [dst, src];
  }
  gl.activeTexture(gl.TEXTURE3);
  gl.bindTexture(gl.TEXTURE_3D, morph.flow);
  gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, n, n, n, gl.RGBA, gl.FLOAT, grid);
}

function transitionView() {
  if (!morph) return { yaw, pitch, zoom, pan };
  const remaining = 1 - morph.progress;
  return {
    yaw: yaw + remaining * morph.turn,
    pitch: pitch + remaining * (morph.pitch - pitch),
    zoom: zoom * morph.zoom ** remaining,
    pan: pan.map((v, i) => v + remaining * (morph.pan[i] - v)),
  };
}

function retainScene() {
  const view = transitionView();
  // During rapid cycling, keep the dominant volume and current camera.
  if (morph && morph.progress < 0.5) {
    const { scene, fieldTexture, vao, starBuffer, count, source } = morph;
    morph.fieldTexture = morph.vao = morph.starBuffer = null;
    return { scene, fieldTexture, vao, starBuffer, count, source, ...view };
  }
  const prior = { scene, fieldTexture, vao, starBuffer, count, source: cloud, ...view };
  fieldTexture = vao = starBuffer = null;
  return prior;
}

function finishMorph() {
  if (!morph) return;
  morph.tween.kill();
  gl.deleteVertexArray(morph.dustVao);
  for (const buffer of morph.dustBuffers) gl.deleteBuffer(buffer);
  gl.deleteTexture(morph.flow);
  gl.deleteTexture(morph.fieldTexture);
  gl.deleteVertexArray(morph.vao);
  gl.deleteBuffer(morph.starBuffer);
  morph = null;
  invalidate(true);
}

function beginMorph(prior) {
  const n = gridSize;
  const flow = gl.createTexture();
  gl.activeTexture(gl.TEXTURE3);
  gl.bindTexture(gl.TEXTURE_3D, flow);
  gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA16F, n, n, n);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R])
    gl.texParameteri(gl.TEXTURE_3D, axis, gl.CLAMP_TO_EDGE);
  const dustVao = gl.createVertexArray();
  gl.bindVertexArray(dustVao);
  const dustBuffers = [prior.source, cloud].map((points, i) => {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 0, 0);
    return buffer;
  });
  gl.bindVertexArray(null);
  const delta = prior.yaw - yaw;
  morph = {
    ...prior,
    dustVao,
    dustBuffers,
    flow,
    grid: new Float32Array(4 * n ** 3),
    scratch: new Float32Array(4 * n ** 3),
    turn: Math.atan2(Math.sin(delta), Math.cos(delta)),
    progress: 0,
  };
  morph.tween = gsap.to(morph, {
    progress: 1,
    duration: 1.1,
    ease: 'sine.inOut',
    onUpdate: () => invalidate(),
    onComplete: finishMorph,
  });
}
