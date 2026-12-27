'use strict';

// Sample the baked field on a small grid, including for the full offline volumes.
const particleCount = 48000;
let cloud, particles, morph;
function sampleCloud(index, size, bytes) {
  const step = Math.max(1, Math.round(size / 56));
  const n = Math.floor(size / step);
  const weights = new Float32Array(n ** 3);
  const colors = new Float32Array(weights.length * 3);
  let total = 0;
  for (let i = 0; i < weights.length; i++) {
    const x = i % n,
      y = Math.floor(i / n) % n,
      z = Math.floor(i / (n * n));
    const j = 4 * (step * (x + size * (y + size * z)) + Math.floor(step / 2) * (1 + size + size * size));
    let r = bytes[j],
      g = bytes[j + 1],
      b = bytes[j + 2];
    if (!index) {
      // The Pillars encode dust, gas, incident light and haze instead of RGB.
      const warm = r * (0.1 + b / 64),
        cool = g + bytes[j + 3] * 0.4;
      r = warm + 0.09 * cool;
      g = 0.52 * warm + 0.68 * cool;
      b = 0.28 * warm + cool;
    }
    const peak = Math.max(1, r, g, b);
    colors[3 * i] = Math.sqrt(r / peak);
    colors[3 * i + 1] = Math.sqrt(g / peak);
    colors[3 * i + 2] = Math.sqrt(b / peak);
    weights[i] = total += r + g + b;
  }
  let seed = 473 + index;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const points = new Float32Array(particleCount * 6);
  for (let i = 0, cell = 0; i < particleCount; i++) {
    const threshold = (total * (i + random())) / particleCount;
    while (cell < weights.length - 1 && weights[cell] <= threshold) cell++;
    for (let axis = 0, k = cell; axis < 3; axis++, k = Math.floor(k / n)) {
      points[6 * i + axis] = ((k % n) + random()) / n - 0.5;
      points[6 * i + axis + 3] = colors[3 * cell + axis];
    }
  }
  return points;
}

// Sort camera-space samples in Morton order so adjacent regions travel together.
function projectCloud(points) {
  const basis = camera();
  const eye =
    flight &&
    basis.map(
      (b) => (-1.12 + 1.49 * cameraState.travel) * flight.axis.reduce((sum, v, j) => sum + v * b[j], 0),
    );
  const view = new Float32Array(points.length);
  const order = new Float64Array(particleCount);
  const spread = (x) => {
    x = (x | (x << 8)) & 0xf00f;
    x = (x | (x << 4)) & 0xc30c3;
    return (x | (x << 2)) & 0x249249;
  };
  for (let i = 0; i < particleCount; i++) {
    const k = i * 6;
    let key = 0;
    for (let axis = 0; axis < 3; axis++) {
      const b = basis[axis];
      let p = points[k] * b[0] + points[k + 1] * b[1] + points[k + 2] * b[2];
      if (eye) p -= eye[axis];
      view[k + axis] = p;
      view[k + axis + 3] = points[k + axis + 3];
      key |= spread(clamp(Math.floor(64 + p * 84), 0, 127)) << axis;
    }
    const factor = flight ? 1 / Math.max(0.02, view[k + 2]) : zoom;
    for (let a = 0; a < 2; a++) view[k + a] = clamp((view[k + a] + pan[a]) * factor, -2, 2);
    order[i] = key * particleCount + i;
  }
  order.sort();
  const sorted = new Float32Array(points.length);
  for (let i = 0; i < particleCount; i++) {
    const k = (order[i] % particleCount) * 6;
    for (let j = 0; j < 6; j++) sorted[i * 6 + j] = view[k + j];
  }
  return sorted;
}

function captureScene() {
  // Freeze the outgoing radiance and stars. Only one full volume stays resident.
  render(false);
  const image = gl.createTexture();
  gl.activeTexture(gl.TEXTURE3);
  gl.bindTexture(gl.TEXTURE_2D, image);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGB, 0, 0, width, height, 0);
  return {
    image,
    source: projectCloud(cloud),
    guidesView: morph && morph.progress < 0.5 ? morph.guidesView : { basis: camera(), pan, zoom, flight },
  };
}

function finishMorph() {
  if (!morph) return;
  morph.tween.kill();
  gl.deleteTexture(morph.image);
  gl.deleteVertexArray(morph.vao);
  for (const buffer of morph.buffers) gl.deleteBuffer(buffer);
  morph = null;
  invalidate(true);
}

function beginMorph({ image, source, guidesView }) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buffers = [source, projectCloud(cloud)].map((data, i) => {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    for (let j = 0; j < 2; j++) {
      gl.enableVertexAttribArray(2 * i + j);
      gl.vertexAttribPointer(2 * i + j, 3, gl.FLOAT, false, 24, j * 12);
    }
    return buffer;
  });
  gl.bindVertexArray(null);
  morph = { image, vao, buffers, guidesView, progress: 0 };
  morph.tween = gsap.to(morph, {
    progress: 1,
    duration: 1.55,
    ease: 'none',
    onUpdate: () => invalidate(),
    onComplete: finishMorph,
  });
}

function drawParticles() {
  const { progress, vao } = morph;
  gl.useProgram(particles.p);
  gl.uniform2f(particles.u.viewport, width, height);
  gl.uniform1f(particles.u.progress, progress);
  gl.bindVertexArray(vao);
  gl.enable(gl.BLEND);
  gl.blendColor(0, 0, 0, Math.sin(Math.PI * progress));
  gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE);
  gl.drawArrays(gl.POINTS, 0, particleCount);
  gl.disable(gl.BLEND);
  gl.bindVertexArray(null);
}
