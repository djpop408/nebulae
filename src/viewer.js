'use strict';
let viewerTuning = JSON.parse('@@tuningDefaults@@');
const $ = (id) => document.getElementById(id);
const canvas = $('view'),
  edges = $('edges'),
  main = document.querySelector('main');
const gl = canvas.getContext('webgl2', {
  antialias: false,
  alpha: false,
  depth: false,
  powerPreference: 'high-performance',
});
const ctx = edges.getContext('2d');
const N = Number('@@size@@'),
  T = 96;
const plane = `#version 300 es
out vec2 uv;
void main(){
 uv=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
 gl_Position=vec4(uv*2.-1.,0.,1.);
}`;
function program(vert, frag) {
  const p = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vert],
    [gl.FRAGMENT_SHADER, $(frag).textContent],
  ]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, source.trim());
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
    gl.deleteShader(s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
  const u = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const name = gl.getActiveUniform(p, i).name;
    u[name] = gl.getUniformLocation(p, name);
  }
  return { p, u };
}
function upload(unit, size, bytes, wrap, levels = 1) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  const t = gl.TEXTURE_3D;
  const texture = gl.createTexture();
  gl.bindTexture(t, texture);
  // Two radii of local illumination for the currently selected emission field.
  gl.texStorage3D(t, levels, gl.RGBA8, size, size, size);
  gl.texSubImage3D(t, 0, 0, 0, 0, size, size, size, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
  for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R])
    gl.texParameteri(t, axis, wrap);
  for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(t, f, gl.LINEAR);
  if (levels > 1) {
    gl.generateMipmap(t);
    gl.texParameteri(t, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST);
  }
  return texture;
}
function decode(s) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(s);
  // Limit temporary allocations in browsers with only the string decoder.
  const out = new Uint8Array(Math.ceil((s.length * 3) / 4));
  let j = 0;
  for (let i = 0; i < s.length; i += 65536) {
    const part = atob(s.slice(i, i + 65536));
    for (let k = 0; k < part.length; k++) out[j++] = part.charCodeAt(k);
  }
  return out.subarray(0, j);
}
const scenes = [
  ['Pillars of Creation', 'M16', 1.019, -0.672],
  ['Helix Nebula', 'NGC 7293', -0.43, -0.42],
  ['Veil Nebula', 'Cygnus Loop', 0.31, -0.24],
  ['Butterfly Nebula', 'NGC 6302', -0.25, 0.34],
  ['Lagoon Nebula', 'M8', 0.14, -0.26],
  ['Horsehead Nebula', 'B33', 0.07, -0.06],
  ['Crab Nebula', 'M1', -0.18, 0.21],
  ['Bubble Nebula', 'NGC 7635', 0.13, -0.1],
  ["Cat’s Eye Nebula", 'NGC 6543', 0.15, -0.23],
  ['Wolf-Rayet 140', 'WR 140', 0.21, 0.28],
];
const picker = $('scene');
const choices = $('choices');
const previews = @@previews@@;
let requestedScene = 0;
const options = scenes.map(([name, catalog], index) => {
  const button = document.createElement('button');
  button.innerHTML = `<img alt="" src="${previews[index]}"><span>${name}</span><small>${catalog}</small>
    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m2 8 4 4 8-8"/></svg>`;
  button.onclick = () => {
    closeChoices(true);
    if (index !== requestedScene) showScene(index);
  };
  choices.append(button);
  return button;
});
function closeChoices(restore = false) {
  choices.hidden = true;
  picker.setAttribute('aria-expanded', 'false');
  if (restore) picker.focus({preventScroll: true});
}
function openChoices() {
  toggleNotes(false);
  choices.hidden = false;
  picker.setAttribute('aria-expanded', 'true');
  options[requestedScene].focus({preventScroll: true});
  options[requestedScene].scrollIntoView({block: 'nearest'});
}
picker.onclick = () => choices.hidden ? openChoices() : closeChoices();
picker.onkeydown = e => {
  if (['ArrowDown','ArrowUp'].includes(e.key)) {
    e.preventDefault();
    openChoices();
  }
};
choices.onkeydown = e => {
  const i = options.indexOf(e.target);
  const n = options.length;
  const dest = {ArrowDown:(i+1)%n, ArrowUp:(i+n-1)%n, Home:0, End:n-1}[e.key];
  if (dest !== undefined) {
    e.preventDefault();
    options[dest].focus();
  }
};
function dismissChoices(e) {
  if (!choices.hidden && !choices.contains(e.target) && !picker.contains(e.target)) closeChoices();
}
document.addEventListener('pointerdown', dismissChoices);
document.addEventListener('focusin', dismissChoices);
let scene = 0,
  fieldTexture,
  generation = 0;
const assets = @@manifest@@;
let sceneLoad, detailTexture, detailReady = false, previewOnly = false;
// Some browsers skip the HTTP cache for large files. Persist only complete,
// validated volumes. Storage restrictions must never block rendering.
const volumeCache = assets && window.isSecureContext
  ? (async () => {
      const cache = await caches.open('nebulae-full-v1');
      const current = new Set(assets.map(a => new URL(a.full, location.href).href));
      for (const key of await cache.keys()) {
        if (!current.has(key.url)) await cache.delete(key);
      }
      return cache;
    })().catch(() => null)
  : null;

async function unpack(index, size, preview = false, signal) {
  let stream, cache, pending, url;
  if (assets) {
    url = preview ? assets[index].preview : assets[index].full;
    cache = !preview && await volumeCache;
    const cached = cache && await cache.match(url).catch(() => null);
    const response = cached || await fetch(url, {signal});
    if (!response.ok) throw Error('Unable to load volume. Check your connection and retry.');
    if (cache && !cached) pending = response.clone();
    stream = response.body;
  } else {
    stream = new Blob([decode($('texture' + index).textContent)]).stream();
  }
  const decoded = stream.pipeThrough(new DecompressionStream('gzip'));
  const v = new Uint8Array(await new Response(decoded).arrayBuffer());
  if (v.length !== 4 * size ** 3) throw Error('Incomplete volume data');
  if (pending) cache.put(url, pending).catch(() => {});
  return v;
}
function setField(index, size, bytes) {
  if (fieldTexture) gl.deleteTexture(fieldTexture);
  fieldTexture = upload(0, size, bytes, gl.CLAMP_TO_EDGE, index > 0 && index < 9 ? 4 : 1);
}
function warmNeighbors(index) {
  const connection = navigator.connection;
  if (connection?.saveData || /2g|3g/.test(connection?.effectiveType) || document.hidden) return;
  for (const step of [-1, 1]) {
    const neighbor = (index + step + scenes.length) % scenes.length;
    // Only warm the small previews. Let the HTTP cache own the response.
    fetch(assets[neighbor].preview, { priority: 'low' }).then(r => r.arrayBuffer()).catch(() => {});
  }
}
async function refineScene(index, size, request, signal) {
  $('quality').hidden = false;
  $('quality').textContent = 'Loading detail…';
  $('quality').disabled = true;
  try {
    if (!detailReady) {
      const noise = await unpack(scenes.length, T, false, signal);
      if (request !== generation) return;
      gl.deleteTexture(detailTexture);
      detailTexture = upload(1, T, noise, gl.REPEAT);
      detailReady = true;
      invalidate(true);
    }
    const bytes = await unpack(index, size, false, signal);
    if (request !== generation) return;
    setField(index, size, bytes);
    previewOnly = false;
    $('quality').hidden = true;
    invalidate(true);
    warmNeighbors(index);
  } catch (error) {
    if (request !== generation) return;
    $('quality').textContent = 'Preview · Retry detail';
    $('quality').disabled = false;
    $('quality').onclick = () => refineScene(index, size, request, signal);
    console.warn(error);
  }
}
async function showScene(index) {
  const request = ++generation;
  sceneLoad?.abort();
  sceneLoad = new AbortController();
  $('quality').hidden = true;
  $('loading').textContent = ready ? '' : 'Loading volume…';
  requestedScene = index;
  const size = index === 0 ? N : Number('@@sceneSize@@');
  const wait = setTimeout(() => {
    if (request === generation) $('loading').textContent = 'Loading ' + scenes[index][0] + '…';
  }, 240);
  try {
    const initial = assets ? assets[index].low : size;
    const bytes = await unpack(index, initial, !!assets, sceneLoad.signal);
    if (request !== generation) return;
    const nextCloud = sampleCloud(index, initial, bytes);
    if (flight) toggleFlight();
    const outgoing = ready && !reducedMotion.matches && index !== scene ? retainScene() : null;
    finishMorph();
    cloud = nextCloud;
    setField(index, initial, bytes);
    previewOnly = !!assets;
    scene = index;
    renderStudy();
    const [name, catalog, azimuth, tilt] = scenes[index];
    $('name').textContent = name;
    $('preview').src = previews[index];
    options.forEach((option, i) => option.setAttribute('aria-current', String(i === index)));
    picker.setAttribute('aria-label', `${name}, choose nebula, ${index + 1} of ${scenes.length}`);
    picker.title = `${name} · ${catalog} (${index + 1} of ${scenes.length})`;
    document.title = name + ' · Nebulae';
    yaw = azimuth;
    pitch = tilt;
    zoom = 1;
    pan = [0, 0];
    stopCameraMotion();
    applyCamera();
    constellation();
    if (outgoing) beginMorph(outgoing);
    last = 0;
    $('loading').textContent = '';
    invalidate(true);
    if (assets) refineScene(index, size, request, sceneLoad.signal);
  } catch (error) {
    if (request !== generation) return;
    requestedScene = scene;
    if (fieldTexture && previewOnly) {
      const priorSize = scene === 0 ? N : Number('@@sceneSize@@');
      refineScene(scene, priorSize, request, sceneLoad.signal);
    }
    $('loading').textContent = 'Scene unavailable. Choose another scene or reload.';
    setTimeout(() => { if (request === generation && ready) $('loading').textContent = ''; }, 3500);
    console.error(error);
  } finally {
    clearTimeout(wait);
  }
}
function cycle(direction) {
  showScene((requestedScene + direction + scenes.length) % scenes.length);
}
$('next').onclick = () => cycle(1);
$('prev').onclick = () => cycle(-1);
let count, vao, starBuffer;
function constellation() {
  let seed = 34028 + 117 * scene;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const points = [];
  for (let i = 0; i < 4600; i++) {
    const power = 0.15 + 0.7 * rand() ** 4;
    points.push(rand() - 0.5, rand() - 0.5, rand() - 0.5, power, rand(), 0);
  }
  function star(x, h, d, p, c, f) {
    points.push(x, (h + d) * Math.SQRT1_2, (h - d) * Math.SQRT1_2, p, c, f);
  }
  if (scene === 0) {
    star(-0.094, 0.488, 0.084, 2.26, 0.22, 1);
    star(0.314, -0.112, -0.185, 1.94, 0.65, 0.91);
    star(-0.167, 0.021, 0.153, 2.1, 0.48, 0.83);
    star(-0.239, 0.146, 0.132, 1.55, 0.65, 0.55);
    star(0.018, 0.107, -0.083, 1.23, 0.82, 0.45);
  } else {
    for (let i = 0; i < 9; i++)
      points.push(rand() - 0.5, rand() - 0.5, rand() - 0.5, 1.14 + rand(), rand(), 0.36 + rand() * 0.5);
    if (scene === 1) points.push(0, 0, 0, 2.6, 0.42, 1.18);
    if (scene === 6) points.push(0, 0, 0, 1.9, 0.16, 0.72);
    if (scene === 7) points.push(-0.116, 0.089, 0, 2.7, 0.15, 1.18);
    if (scene === 8) points.push(0, 0, 0, 2.3, 0.17, 1);
    if (scene === 9) points.push(-.048, .048, 0, 2.8, .68, 1.24);
    if (scene === 4) {
      for (let i = 0; i < 330; i++) {
        const spread = () => (rand() + rand() + rand() - 1.5) * 0.173;
        points.push(
          0.066 + spread(),
          -0.04 + spread(),
          spread(),
          0.52 + rand() * 1.45,
          rand(),
          i % 19 === 0 ? 0.55 : 0,
        );
      }
    }
  }
  if (vao) gl.deleteVertexArray(vao);
  if (starBuffer) gl.deleteBuffer(starBuffer);
  count = points.length / 6;
  vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  starBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, starBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
  for (let i = 0; i < 2; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12);
  }
  gl.bindVertexArray(null);
}
let volume, display, stars, frame, fbo, fw, fh, width, height, dpr;
let yaw = 1.019,
  pitch = -0.672,
  zoom = 1,
  pan = [0, 0],
  guides = true;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let playing = !reducedMotion.matches;
let drifting = !reducedMotion.matches, flowTime = 0, flowLast = 0, lastFine = 0;
$('drift').setAttribute('aria-pressed', drifting);
function setDrift(on) {
  drifting = on;
  flowLast = 0;
  $('drift').setAttribute('aria-pressed', on);
  invalidate(true);
}
reducedMotion.addEventListener('change', e => {
  if (e.matches) { finishMorph(); setDrift(false); }
});
let flight = null;
const cameraTarget = { travel: 0, yaw, pitch, inverseZoom: 1 / zoom, panX: pan[0], panY: pan[1] };
const cameraState = { ...cameraTarget };
let cameraTween;
let ready = false,
  dirty = true,
  raf = 0,
  last = 0,
  settle = 0,
  quality = 1;
const clamp = (x, l, h) => Math.min(h, Math.max(l, x));
function resize() {
  dpr = Math.min(devicePixelRatio, 2, 3200 / Math.max(main.clientWidth, main.clientHeight));
  width = edges.width = canvas.width = Math.round(main.clientWidth * dpr);
  height = edges.height = canvas.height = Math.round(main.clientHeight * dpr);
  invalidate();
}
function camera(yawAngle = yaw, pitchAngle = pitch) {
  const c = Math.cos(yawAngle),
    s = Math.sin(yawAngle),
    a = Math.cos(pitchAngle),
    b = Math.sin(pitchAngle);
  return [
    [c, 0, s],
    [s * b, a, -c * b],
    [-s * a, b, c * a],
  ];
}
// Only the silhouette carries ticks. Pick one endpoint of each of the two
// parallel projected edges using the sign of the outward screen normal.
function drawEdges({ basis: [u, v], pan, zoom, flight }) {
  const scale = .566 * Math.min(width, height) * zoom;
  ctx.clearRect(0, 0, width, height);
  if (!guides || flight) return;
  const k = clamp(Math.min(width, height) / 990, 0.72, 2.1);
  const cx = width / 2 + scale * pan[0],
    cy = height / 2 - scale * pan[1];
  const axes = u.map((x, i) => [x * scale, -v[i] * scale]);
  const line = (x, y, X, Y) => {
    ctx.moveTo(x, y);
    ctx.lineTo(X, Y);
  };
  ctx.font = 10 * k + 'px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < 3; i++) {
    const [dx, dy] = axes[i],
      len = Math.hypot(dx, dy);
    if (len < 0.5) continue;
    for (const sign of [-1, 1]) {
      const nx = (-dy / len) * sign,
        ny = (dx / len) * sign;
      let x = cx - dx / 2,
        y = cy - dy / 2;
      axes.forEach(([a, b], j) => {
        if (j === i) return;
        const f = a * nx + b * ny >= 0 ? 0.5 : -0.5;
        x += a * f;
        y += b * f;
      });
      ctx.lineWidth = 0.65 * k;
      ctx.strokeStyle = 'rgba(211,223,239,.46)';
      ctx.beginPath();
      line(x, y, x + dx, y + dy);
      ctx.stroke();
      const frac = Math.min(0.13, (17 * k) / len);
      ctx.beginPath();
      line(x, y, x + dx * frac, y + dy * frac);
      line(x + dx, y + dy, x + dx * (1 - frac), y + dy * (1 - frac));
      ctx.strokeStyle = 'rgba(245,250,255,.89)';
      ctx.lineWidth = 1.13 * k;
      ctx.stroke();
      if (len < 70 * k) continue;
      ctx.lineWidth = 0.6 * k;
      ctx.beginPath();
      for (let j = 1; j < 20; j++) {
        const a = x + (dx * j) / 20,
          b = y + (dy * j) / 20,
          r = k * (j === 10 ? 9 : j % 5 === 0 ? 5 : 2);
        line(a + nx * 1.5 * k, b + ny * 1.5 * k, a + nx * r, b + ny * r);
      }
      ctx.strokeStyle = 'rgba(209,220,231,.62)';
      ctx.stroke();
      const offset = (18 + 13 * Math.abs(nx)) * k;
      ctx.fillStyle = 'rgba(226,231,240,.84)';
      ctx.fillText('XYZ'[i] + '  1/2', x + dx * 0.5 + nx * offset, y + dy * 0.5 + ny * offset);
    }
  }
}
// Refine only a settled camera. The existing RGBA target holds the running
// mean of encoded radiance and transmission, including the star occlusion mask.
let refinement = 0;
function render(fine) {
  const t = morph?.progress ?? 1;
  const view = transitionView();
  const basis = camera(view.yaw, view.pitch);
  const mat = basis.flat();
  const scale = .566 * Math.min(width, height) * view.zoom;
  if (morph) updateFlow(t);
  const factor = Math.min(1, Math.sqrt((fine ? 3400000 : (morph ? 590000 : 960000) * quality) / (width * height)));
  const w = Math.max(1, Math.round(width * factor)),
    h = Math.max(1, Math.round(height * factor));
  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_2D, frame);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  if (fw !== w || fh !== h) {
    fw = w;
    fh = h;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, frame, 0);
  }
  function use({ p, u }) {
    gl.useProgram(p);
    if (u.basis) {
      gl.uniformMatrix3fv(u.basis, false, mat);
      gl.uniform2f(u.span, width / scale, height / scale);
      gl.uniform2fv(u.pan, view.pan);
      gl.uniform1i(u.flying, flight ? 1 : 0);
      if (flight) {
        const distance = -1.12 + 1.49 * cameraState.travel;
        gl.uniform3fv(u.eye, flight.axis.map(v => v * distance));
      }
    }
    if (u.frame) gl.uniform1i(u.frame, 2);
    return u;
  }
  gl.viewport(0, 0, w, h);
  let u = use(volume);
  gl.uniform1i(u.scene, scene);
  gl.uniform1i(u.field, 0);
  gl.uniform1i(u.detail, 1);
  gl.uniform1i(u.fine, fine ? 1 : 0);
  gl.uniform1f(u.rate, fine ? 492 : morph ? 158 : 208);
  gl.uniform1f(u.rimScattering, viewerTuning.rimScattering);
  const phase = flowTime * Math.PI * 2 / 96;
  gl.uniform3f(u.flowPhase, phase * 3, phase * 4, phase * 5);
  gl.uniform1f(u.offsetRay, (refinement % 3) / 3);
  gl.uniform1i(u.transport, morph ? 3 : 0);
  gl.uniform1f(u.gridSize, gridSize);
  gl.uniform1f(u.travel, 0);
  if (morph) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_3D, morph.fieldTexture);
    gl.uniform1i(u.scene, morph.scene);
    gl.uniform1f(u.travel, -t);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindTexture(gl.TEXTURE_3D, fieldTexture);
    gl.uniform1i(u.scene, scene);
    gl.uniform1f(u.travel, 1-t);
    gl.activeTexture(gl.TEXTURE2);
    gl.enable(gl.BLEND);
    gl.blendColor(0, 0, 0, t*t*(3-2*t));
    gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
  } else if (refinement) {
    gl.enable(gl.BLEND);
    gl.blendColor(0, 0, 0, 1 / Math.min(3, refinement + 1));
    gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
  }
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.disable(gl.BLEND);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.viewport(0, 0, width, height);
  u = use(display);
  gl.uniform1f(u.gasGain, 1 - .46 * 4 * t * (1 - t));
  gl.uniform1f(u.blur, Math.max(1, Math.log2(scale * factor * 0.022)));
  gl.uniform1f(u.exposure, viewerTuning.exposure);
  gl.uniform1f(u.bloom, viewerTuning.bloom);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  u = use(stars);
  gl.uniform1f(u.gain, t);
  gl.uniform1f(u.pixels, clamp(0.00113 * Math.min(width, height) * Math.sqrt(view.zoom), 0.62, 3));
  gl.bindVertexArray(vao);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE);
  gl.drawArrays(gl.POINTS, 0, count);
  if (morph) {
    gl.bindVertexArray(morph.vao);
    gl.uniform1f(u.gain, 1-t);
    gl.drawArrays(gl.POINTS, 0, morph.count);
    u = use(dust);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_3D, morph.fieldTexture);
    gl.uniform1i(u.oldField, 4);
    gl.uniform1i(u.field, 0);
    gl.uniform1i(u.oldScene, morph.scene);
    gl.uniform1i(u.scene, scene);
    gl.uniform1f(u.progress, t);
    gl.uniform1f(u.pixels, Math.min(width, height) / 730);
    gl.bindVertexArray(morph.dustVao);
    gl.drawArraysInstanced(gl.POINTS, 0, tracerCount, 3);
  }
  gl.disable(gl.BLEND);
  gl.bindVertexArray(null);
  drawEdges({ basis, ...view, flight });
}
let elapsed = 0,
  samples = 0;
function tick(t) {
  if (drifting) {
    if (flowLast) flowTime = (flowTime + Math.min(150, t - flowLast) / 1000) % 96;
    flowLast = t;
  }
  if (playing && last) {
    const dt = Math.min(100, t - last);
    if (flight) {
      cameraState.travel = cameraTarget.travel = Math.min(1, cameraState.travel + dt / 26000);
      updateReadout();
      if (cameraState.travel === 1) play(false);
    } else if (!morph) yaw += (dt * 2 * Math.PI) / (viewerTuning.orbitPeriod * 1000);
    elapsed += dt;
    if (++samples === 28) {
      if (elapsed / samples > 29 && quality > 0.3) quality *= 0.76;
      else if (elapsed / samples < 19 && quality < 1) quality = Math.min(1, quality * 1.15);
      samples = elapsed = 0;
    }
  }
  last = t;
  const fine = !morph && !playing && !cameraTween && t >= settle;
  // Limit GPU work for slow gas movement with a stationary camera.
  if (fine && drifting && refinement >= 3 && t - lastFine < 1000 / 15) {
    raf = requestAnimationFrame(tick);
    return;
  }
  if (fine) lastFine = t;
  if (playing || dirty || fine) {
    render(fine);
    dirty = false;
  }
  refinement = fine ? refinement + 1 : 0;
  if (drifting || refinement < 3) raf = requestAnimationFrame(tick);
  else {
    refinement = 0;
    raf = 0;
  }
}
function invalidate(immediate = false) {
  refinement = 0;
  dirty = true;
  settle = immediate ? 0 : performance.now() + 130;
  if (!raf && ready) raf = requestAnimationFrame(tick);
}
function play(on) {
  if (on || playing) stopCameraMotion();
  if (on && flight && cameraState.travel >= 1) cameraState.travel = cameraTarget.travel = 0;
  playing = on;
  last = 0;
  $('playIcon').setAttribute('d', on ? 'M8 5V19 M16 5V19' : 'M7 5L18 12L7 19Z');
  const label = (on ? 'Pause ' : 'Play ') + (flight ? 'flight' : 'orbit');
  $('play').dataset.hint = label + ' (Space)';
  $('play').setAttribute('aria-label', label);
  invalidate();
}
function stopCameraMotion() {
  cameraTween?.kill();
  cameraTween = null;
  Object.assign(cameraTarget, { travel: cameraState.travel, yaw, pitch, inverseZoom: 1 / zoom, panX: pan[0], panY: pan[1] });
  Object.assign(cameraState, cameraTarget);
}
function applyCamera() {
  yaw = cameraState.yaw;
  pitch = cameraState.pitch;
  zoom = 1 / cameraState.inverseZoom;
  pan = [cameraState.panX, cameraState.panY];
  updateReadout();
}
function updateReadout() {
  const label = Math.round((flight ? cameraState.travel : zoom) * 100) + '%';
  if ($('zoom').textContent !== label) $('zoom').textContent = label;
}
function moveCamera(duration, ease = 'power3.out') {
  finishMorph();
  cameraTween?.kill();
  if (reducedMotion.matches) {
    cameraTween = null;
    Object.assign(cameraState, cameraTarget);
    applyCamera();
    invalidate(true);
    return;
  }
  cameraTween = gsap.to(cameraState, {
    ...cameraTarget,
    duration,
    ease,
    onUpdate() {
      applyCamera();
      invalidate();
    },
    onComplete() {
      cameraTween = null;
      Object.assign(cameraState, cameraTarget);
      applyCamera();
      invalidate(true);
    },
  });
}
function constrainPan() {
  const bound = Math.max(0, 0.62 - 0.31 * cameraTarget.inverseZoom);
  cameraTarget.panX = clamp(cameraTarget.panX, -bound, bound);
  cameraTarget.panY = clamp(cameraTarget.panY, -bound, bound);
}
function cameraSpan() {
  return 0.566 * Math.min(main.clientWidth, main.clientHeight);
}
function magnify(factor, x = main.offsetLeft + main.clientWidth / 2, y = main.offsetTop + main.clientHeight / 2) {
  if (flight) {
    cameraTarget.travel = clamp(cameraTarget.travel + Math.log(Math.max(.001, factor)) * .42, 0, 1);
    return;
  }
  const oldInverse = cameraTarget.inverseZoom;
  cameraTarget.inverseZoom = clamp(oldInverse / factor, 1 / 6, 1 / 0.55);
  const delta = (cameraTarget.inverseZoom - oldInverse) / cameraSpan();
  cameraTarget.panX += (x - main.offsetLeft - main.clientWidth / 2) * delta;
  cameraTarget.panY -= (y - main.offsetTop - main.clientHeight / 2) * delta;
  constrainPan();
}
function panBy(dx, dy) {
  cameraTarget.panX += (dx * cameraTarget.inverseZoom) / cameraSpan();
  cameraTarget.panY -= (dy * cameraTarget.inverseZoom) / cameraSpan();
  constrainPan();
}
function rotate(dx, dy) {
  cameraTarget.yaw += dx;
  cameraTarget.pitch += dy;
}
const bar = document.querySelector('aside');
let timer;
function wake() {
  bar.classList.add('active');
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (!matchMedia('(hover:hover)').matches || !bar.matches(':hover')) bar.classList.remove('active');
  }, 2600);
}
bar.onpointerleave = wake;
window.addEventListener('pointermove', wake);
window.addEventListener('pointerdown', wake);
if (matchMedia('(pointer:coarse)').matches)
  $('prompt').textContent = 'Drag or flick to rotate · Pinch to zoom';
function interact() {
  $('prompt').hidden = true;
  wake();
}
const pointers = new Map();
let flick;
main.onpointerdown = (e) => {
  if (!pointers.size) {
    stopCameraMotion();
    dragOrigin = [e.clientX, e.clientY];
    dragged = false;
  } else dragged = true;
  flick = null;
  main.focus({ preventScroll: true });
  main.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, [e.clientX, e.clientY, e.timeStamp]);
  main.classList.add('drag');
  interact();
  play(false);
};
main.oncontextmenu = (e) => e.preventDefault();
main.onpointermove = (e) => {
  if (!pointers.has(e.pointerId)) return;
  if (Math.hypot(e.clientX-dragOrigin[0], e.clientY-dragOrigin[1])>5) dragged=true;
  const [x, y, time] = pointers.get(e.pointerId);
  const dx = e.clientX - x,
    dy = e.clientY - y;
  pointers.set(e.pointerId, [e.clientX, e.clientY, e.timeStamp]);
  if (!dx && !dy) return;
  if (pointers.size === 2) {
    flick = null;
    const [a, b] = Array.from(pointers.entries()).find(([id]) => id !== e.pointerId)[1];
    magnify(
      Math.hypot(e.clientX - a, e.clientY - b) / Math.max(1, Math.hypot(x - a, y - b)),
      (a + x) / 2,
      (b + y) / 2,
    );
    panBy(dx * 0.5, dy * 0.5);
  } else if (pointers.size === 1) {
    if (e.shiftKey || e.buttons === 2) {
      flick = null;
      panBy(dx, dy);
    } else {
      const yawDelta = (-dx * 2.25) / cameraSpan();
      const pitchDelta = (-dy * 2.25) / cameraSpan();
      rotate(yawDelta, pitchDelta);
      const dt = Math.max(8, e.timeStamp - time);
      const previous = flick && dt < 80 ? flick : { x: 0, y: 0 };
      flick = {
        x: 0.4 * previous.x + (0.6 * yawDelta) / dt,
        y: 0.4 * previous.y + (0.6 * pitchDelta) / dt,
        time: e.timeStamp,
      };
    }
  } else {
    flick = null;
    return;
  }
  moveCamera(0.14);
};
function releasePointer(e) {
  if (!pointers.delete(e.pointerId) || pointers.size) return;
  main.classList.remove('drag');
  if (e.type === 'pointerup' && flick && !reducedMotion.matches) {
    const freshness = clamp(1 - (e.timeStamp - flick.time) / 95, 0, 1);
    const speed = Math.hypot(flick.x, flick.y) * freshness;
    if (speed > 0.0012) {
      const reach = Math.min(170 * freshness, 1.15 / Math.hypot(flick.x, flick.y));
      rotate(flick.x * reach, flick.y * reach);
      moveCamera(0.72, 'power3.out');
    }
  }
  flick = null;
}
main.onlostpointercapture = main.onpointerup = main.onpointercancel = releasePointer;
main.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    interact();
    play(false);
    magnify(
      Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : e.deltaMode ? 0.045 : 0.0016)),
      e.clientX,
      e.clientY,
    );
    moveCamera(0.25);
  },
  { passive: false },
);
function resetZoom() {
  Object.assign(cameraTarget, { travel: 0, inverseZoom: 1, panX: 0, panY: 0 });
  moveCamera(0.35);
}
function zoomBy(factor) {
  play(false);
  magnify(factor);
  moveCamera(0.3);
}
function toggleFlight() {
  finishMorph();
  stopCameraMotion();
  const saved = flight;
  flight = saved ? null : { axis: camera()[2], view: { ...cameraState }, playing };
  Object.assign(cameraTarget, saved ? saved.view : { travel: 0, inverseZoom: 1, panX: 0, panY: 0 });
  Object.assign(cameraState, cameraTarget);
  applyCamera();
  $('fly').setAttribute('aria-pressed', !!flight);
  $('fly').dataset.hint = flight ? 'Exit flight (V)' : 'Fly through (V)';
  $('guides').hidden = !!flight;
  $('fly').setAttribute('aria-label', flight ? 'Exit flight' : 'Fly through');
  for (const [id, orbit, fly] of [['minus','Zoom out','Move backward'],['plus','Zoom in','Move forward'],['zoom','Reset zoom','Restart path']]) {
    $(id).dataset.hint = flight ? fly : orbit;
    $(id).setAttribute('aria-label', $(id).dataset.hint);
  }
  $('prompt').hidden = !flight;
  $('prompt').textContent = 'Drag to look around · Scroll or pinch to travel';
  play(saved ? saved.playing : !reducedMotion.matches);
}
function toggleClean() {
  toggleNotes(false);
  closeChoices();
  const clean = document.body.classList.toggle('clean');
  main.focus({preventScroll:true});
  if (!clean) wake();
}
main.addEventListener('click', e => {
  if (document.body.classList.contains('clean') && !dragged) toggleClean();
});
let dragOrigin, dragged = false;
const actions = {
  clean: toggleClean,
  drift: () => setDrift(!drifting),
  fly: toggleFlight,
  play: () => play(!playing),
  minus: () => zoomBy(1 / 1.24),
  plus: () => zoomBy(1.24),
  zoom: () => {
    play(false);
    resetZoom();
  },
  guides: () => {
    $('guides').setAttribute('aria-pressed', (guides = !guides));
    invalidate();
  },
  home: () => {
    if (flight) toggleFlight();
    play(false);
    // Choose the closest equivalent angle so reset never unwinds full turns.
    const shortestTurn = (angle, home) =>
      home + Math.round((angle - home) / (2 * Math.PI)) * 2 * Math.PI;
    cameraTarget.yaw = shortestTurn(yaw, scenes[scene][2]);
    cameraTarget.pitch = shortestTurn(pitch, scenes[scene][3]);
    resetZoom();
  },
  full: () =>
    document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen?.(),
};
if (!document.fullscreenEnabled) $('full').hidden = true;
for (const [id, fn] of Object.entries(actions))
  $(id).onclick = (e) => {
    interact();
    const fromTools = more.getAttribute('aria-expanded') === 'true';
    setTools(false);
    fn();
    if (fromTools && !e.detail && id !== 'clean') more.focus();
    if (e.detail) main.focus({ preventScroll: true });
  };
const more = $('more');
const tools = $('tools');
function setTools(open) {
  more.setAttribute('aria-expanded', String(open));
  if (open) wake();
}
more.onclick = () => setTools(more.getAttribute('aria-expanded') !== 'true');
function dismissTools(e) {
  if (!more.contains(e.target) && !tools.contains(e.target)) setTools(false);
}
document.addEventListener('pointerdown', dismissTools);
document.addEventListener('focusin', dismissTools);
matchMedia('(max-width:460px)').addEventListener('change', () => setTools(false));
@@studies.js@@
window.onkeydown = (e) => {
  if (!ready || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.target instanceof Element && e.target.closest('.dialkit-root')) return;
  if (e.key.toLowerCase() === 'i' && !e.repeat) {
    if (!document.body.classList.contains('clean')) toggleNotes(notes.hidden);
    return;
  }
  if (!notes.hidden && e.key === 'Escape') {
    toggleNotes(false);
    return;
  }
  if (notes.contains(e.target) && ['ArrowDown','ArrowUp',' '].includes(e.key)) return;
  if (e.key === ' ' && e.target.tagName === 'BUTTON') return;
  if (e.key === 'Escape' && more.getAttribute('aria-expanded') === 'true') {
    setTools(false);
    more.focus();
    return;
  }
  if (!choices.hidden) {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeChoices(true);
    }
    return;
  }
  if (e.key === 'Escape' && document.body.classList.contains('clean')) {
    toggleClean();
    return;
  }
  const key = e.key.toLowerCase();
  if (/^[1-9]$/.test(key)) return showScene(Number(key) - 1);
  const id = {
    ' ': 'play',
    h: 'clean',
    g: 'guides',
    v: 'fly',
    m: 'drift',
    escape: flight ? 'fly' : null,
    f: 'full',
    r: 'home',
    '+': 'plus',
    '=': 'plus',
    '-': 'minus',
    0: 'zoom',
  }[key];
  if ((id === 'fly' || id === 'drift' || id === 'clean') && e.repeat) return;
  if (id) {
    e.preventDefault();
    interact();
    actions[id]();
  } else if (key.startsWith('arrow')) {
    e.preventDefault();
    play(false);
    interact();
    rotate(
      ({ arrowleft: 1, arrowright: -1 }[key] || 0) * 0.07,
      ({ arrowup: 1, arrowdown: -1 }[key] || 0) * 0.07,
    );
    moveCamera(0.19);
  }
};
main.ondblclick = (e) => {
  interact();
  play(false);
  magnify(1.65, e.clientX, e.clientY);
  moveCamera(0.38);
};
window.onresize = resize;
new ResizeObserver(resize).observe(main);
document.onvisibilitychange = () => {
  flowLast = 0;
  last = 0;
};
canvas.onwebglcontextlost = (e) => {
  e.preventDefault();
  cancelAnimationFrame(raf);
  $('loading').textContent = 'Waiting for graphics device…';
};
canvas.onwebglcontextrestored = () => location.reload();
async function init() {
  if (!gl || !window.DecompressionStream) throw Error('A current browser with WebGL2 is required.');
  if (gl.getParameter(gl.MAX_3D_TEXTURE_SIZE) < N) throw Error('This GPU needs a smaller volume.');
  resize();
  volume = program(plane, 'volumeFrag');
  display = program(plane, 'displayFrag');
  stars = program($('starVert').textContent, 'starFrag');
  dust = program($('dustVert').textContent, 'dustFrag');
  const initialDetail = assets ? assets[scenes.length].low : T;
  detailTexture = upload(1, initialDetail, await unpack(scenes.length, initialDetail, !!assets), gl.REPEAT);
  await showScene(0);
  if (!fieldTexture) throw Error('Could not load volume');
  frame = gl.createTexture();
  fbo = gl.createFramebuffer();
  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_2D, frame);
  for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
    gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  $('loading').textContent = '';
  ready = true;
  document.querySelector('header').hidden = false;
  play(playing);
  if (!playing) invalidate(true);
  wake();
}
init().catch((error) => {
  $('loading').textContent = error.message;
  console.error(error);
});
