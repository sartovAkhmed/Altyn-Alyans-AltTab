// 3D-комната вахтового общежития на чистом WebGL (без библиотек и интернета).
// Вращение — мышью или пальцем, масштаб — колесом, клик по койке показывает место.
(function () {
  const canvas = document.getElementById('room3d');
  if (!canvas) return;
  const gl = canvas.getContext('webgl', { antialias: true, alpha: true });
  if (!gl) { canvas.replaceWith(Object.assign(document.createElement('p'), { textContent: 'Браузер не поддерживает WebGL.' })); return; }

  // ---------- Сцена (единицы — метры примерно; x, y — пол, z — вверх) ----------
  const RX = 6.2, RY = 5.6, H = 2.9;
  const hex = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
  const COL = {
    wall: '#ECEAE6', floor: '#C49A6C', floorEdge: '#7A5A3C', base: '#8E8A84', metal: '#30353B', matt: '#F2F2F0',
    pillow: '#FFFFFF', locker: '#9AA3AB', wood: '#B98B5E', woodTop: '#A87C50', yellow: '#FCB018', orange: '#FF760D',
    frame: '#3B4450', sky: '#BFD6E6', hill: '#6F8E74', rug: '#8C5A3C', boots: '#4A3A2C', thermos: '#2F6F6A', door: '#7D6A58',
  };
  // Места в комнате (условные данные): статус задаёт цвет одеяла
  const STATUS = {
    busy: { color: '#5B6B7C', label: 'Занято' },
    free: { color: '#00948D', label: 'Свободно' },
    pair: { color: '#FCB018', label: 'Закреплено за сменщиком' },
    repair: { color: '#E22D00', label: 'Ремонт' },
  };
  const PLACES = {
    1: { no: 'П1-214 · место 1', tier: 'нижний ярус', status: 'busy', who: 'Жолдошев Мирлан', role: 'Горный мастер · дневная смена', dates: 'на вахте 10.12 – 23.12', note: 'Сменщик дома, вернётся на эту же койку 24.12' },
    2: { no: 'П1-214 · место 2', tier: 'верхний ярус', status: 'busy', who: 'Орозбеков Жаныбек', role: 'Машинист ПДМ · дневная смена', dates: 'на вахте 10.12 – 23.12', note: 'Сосед из того же подразделения «Рудник» (+4 балла)' },
    3: { no: 'П1-214 · место 3', tier: 'нижний ярус', status: 'free', who: 'Свободно', role: 'Только дневная смена (правило 2)', dates: 'свободно с 14.12', note: 'Подходит новичку из подразделения «Рудник»' },
    4: { no: 'П1-214 · место 4', tier: 'верхний ярус', status: 'pair', who: 'Закреплено за парой сменщиков', role: 'Касымалиев Б. / Токтогулов Н.', dates: 'заезд 20.12', note: 'Гостей и новичков сюда не селим (правило 3)' },
  };

  // Группы: 0 — всё постоянное; 1..4 — стены (рисуются, только если камера смотрит на их внутреннюю сторону)
  const groups = [[], [], [], [], []];
  const pick = []; // { id, min, max } — области мест для клика
  const ID = { none: 0 };
  function quad(g, a, b, c, d, n, col, id) { for (const v of [a, b, c, a, c, d]) g.push(v[0], v[2], v[1], n[0], n[2], n[1], col[0], col[1], col[2], id); }
  function box(x, y, z, w, d, h, color, opt = {}) {
    const g = groups[opt.g || 0], c = typeof color === 'string' ? hex(color) : color, id = opt.id || 0;
    const x1 = x + w, y1 = y + d, z1 = z + h;
    quad(g, [x, y, z1], [x1, y, z1], [x1, y1, z1], [x, y1, z1], [0, 0, 1], c, id);      // верх
    quad(g, [x, y, z], [x, y1, z], [x1, y1, z], [x1, y, z], [0, 0, -1], c, id);         // низ
    quad(g, [x1, y, z], [x1, y1, z], [x1, y1, z1], [x1, y, z1], [1, 0, 0], c, id);      // +x
    quad(g, [x, y, z], [x, y, z1], [x, y1, z1], [x, y1, z], [-1, 0, 0], c, id);         // −x
    quad(g, [x, y1, z], [x, y1, z1], [x1, y1, z1], [x1, y1, z], [0, 1, 0], c, id);      // +y
    quad(g, [x, y, z], [x1, y, z], [x1, y, z1], [x, y, z1], [0, -1, 0], c, id);         // −y
  }

  // Пол и стены
  box(-0.15, -0.15, -0.18, RX + 0.3, RY + 0.3, 0.18, COL.floor);
  for (let i = 1; i < 14; i++) box((RX / 14) * i - 0.006, 0, 0, 0.012, RY, 0.003, '#A9835A');
  box(-0.15, -0.15, 0, 0.15, RY + 0.3, H, COL.wall, { g: 1 });          // x = 0
  box(RX, -0.15, 0, 0.15, RY + 0.3, H, COL.wall, { g: 2 });             // x = RX
  box(0, -0.15, 0, RX, 0.15, H, COL.wall, { g: 3 });                    // y = 0
  box(0, RY, 0, RX, 0.15, H, COL.wall, { g: 4 });                       // y = RY
  box(0, 0, 0, 0.03, RY, 0.1, COL.base, { g: 1 }); box(RX - 0.03, 0, 0, 0.03, RY, 0.1, COL.base, { g: 2 });
  box(0, 0, 0, RX, 0.03, 0.1, COL.base, { g: 3 }); box(0, RY - 0.03, 0, RX, 0.03, 0.1, COL.base, { g: 4 });
  // Окно с видом на горы (стена y = 0)
  box(1.7, 0, 1.2, 1.6, 0.04, 1.2, COL.frame, { g: 3 });
  box(1.77, 0.04, 1.27, 1.46, 0.005, 1.06, COL.sky, { g: 3 });
  box(1.77, 0.045, 1.27, 1.46, 0.005, 0.4, COL.hill, { g: 3 });
  box(2.48, 0.05, 1.27, 0.04, 0.01, 1.06, COL.frame, { g: 3 });
  box(1.6, 0, 1.12, 1.8, 0.18, 0.06, '#D8D5CF', { g: 3 });
  // Дверь (стена y = RY) и плафон (стена x = 0)
  box(4.3, RY - 0.05, 0, 1.0, 0.05, 2.1, COL.door, { g: 4 });
  box(5.15, RY - 0.09, 1.0, 0.1, 0.04, 0.04, '#C9C9C9', { g: 4 });
  box(0, 3.1, 2.4, 0.06, 0.3, 0.25, '#FFF3D0', { g: 1 });

  // Двухъярусная койка; ярусы — кликабельные места
  function bunk(x, y, idLow, idUp) {
    const W = 1.05, L = 2.1, T = 0.07, HT = 1.95, M = COL.metal;
    for (const [px, py] of [[x, y], [x + W - T, y], [x, y + L - T], [x + W - T, y + L - T]]) box(px, py, 0, T, T, HT, M);
    for (const [z, id] of [[0.32, idLow], [1.32, idUp]]) {
      const st = STATUS[PLACES[id].status];
      box(x + T, y + T, z, W - 2 * T, L - 2 * T, 0.06, M);
      box(x + T, y + T, z + 0.06, W - 2 * T, L - 2 * T, 0.14, COL.matt, { id });
      box(x + T + 0.08, y + T + 0.1, z + 0.2, W - 2 * T - 0.16, 0.36, 0.11, COL.pillow, { id });
      box(x + T - 0.01, y + T + 0.6, z + 0.2, W - 2 * T + 0.02, L - 2 * T - 0.6, 0.07, st.color, { id });
      box(x + T - 0.01, y + T + 0.6, z + 0.27, W - 2 * T + 0.02, 0.16, 0.015, '#FFFFFF', { id });
      pick.push({ id, min: [x, y, z], max: [x + W, y + L, z + 0.45] });
    }
    for (const z of [0.55, 1.6]) { box(x + T, y, z, W - 2 * T, 0.04, 0.03, M); box(x + T, y + L - 0.04, z, W - 2 * T, 0.04, 0.03, M); }
    box(x + W - 0.05, y + 0.4, 1.72, 0.04, L - 0.8, 0.04, M);
    for (let i = 0; i < 4; i++) box(x + W - 0.01, y + L - 0.55, 0.45 + i * 0.32, 0.04, 0.4, 0.035, M);
    box(x + W - 0.01, y + L - 0.57, 0, 0.04, 0.04, 1.75, M); box(x + W - 0.01, y + L - 0.15, 0, 0.04, 0.04, 1.75, M);
  }
  bunk(0.18, 0.2, 1, 2);
  bunk(3.75, 0.2, 3, 4);

  // Тумбочка и каска
  box(2.0, 0.15, 0, 0.75, 0.6, 0.62, COL.wood); box(2.0, 0.15, 0.62, 0.75, 0.6, 0.04, COL.woodTop);
  box(2.75, 0.3, 0.4, 0.01, 0.35, 0.03, '#5C4630');
  (function hat(cx, cy, cz, r) {
    const g = groups[0], c = hex(COL.yellow), cd = hex('#E39A0E'), N = 24, M = 8;
    const P = (a, b, rr = r) => [cx + rr * Math.cos(b) * Math.cos(a), cy + rr * Math.cos(b) * Math.sin(a), cz + r * 0.9 * Math.sin(b)];
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
      const a0 = (i / N) * 2 * Math.PI, a1 = ((i + 1) / N) * 2 * Math.PI, b0 = (j / M) * Math.PI / 2, b1 = ((j + 1) / M) * Math.PI / 2;
      const p = [P(a0, b0), P(a1, b0), P(a1, b1), P(a0, b1)];
      const n = [Math.cos((a0 + a1) / 2) * Math.cos((b0 + b1) / 2), Math.sin((a0 + a1) / 2) * Math.cos((b0 + b1) / 2), Math.sin((b0 + b1) / 2)];
      quad(g, p[0], p[1], p[2], p[3], n, c, 0);
    }
    // поля каски
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * 2 * Math.PI, a1 = ((i + 1) / N) * 2 * Math.PI, R = r * 1.35;
      quad(g, [cx + r * Math.cos(a0), cy + r * Math.sin(a0), cz + 0.01], [cx + R * Math.cos(a0), cy + R * Math.sin(a0), cz + 0.01], [cx + R * Math.cos(a1), cy + R * Math.sin(a1), cz + 0.01], [cx + r * Math.cos(a1), cy + r * Math.sin(a1), cz + 0.01], [0, 0, 1], cd, 0);
    }
  })(2.38, 0.45, 0.66, 0.2);

  // Шкафчики, сигнальный жилет
  for (let i = 0; i < 3; i++) {
    const y0 = 3.05 + i * 0.78;
    box(0.02, y0, 0, 0.6, 0.74, 2.1, COL.locker);
    box(0.62, y0 + 0.2, 1.05, 0.02, 0.03, 0.22, '#2E3338');
    for (let v = 0; v < 3; v++) box(0.62, y0 + 0.2, 1.8 - v * 0.07, 0.005, 0.34, 0.02, '#6E767E');
  }
  box(0.63, 4.4, 1.05, 0.04, 0.45, 0.7, COL.orange);
  box(0.67, 4.4, 1.28, 0.005, 0.45, 0.05, '#E6E6E6'); box(0.67, 4.4, 1.5, 0.005, 0.45, 0.05, '#E6E6E6');
  // Коврик, ботинки, стол, табурет, термос, кружка
  box(1.5, 2.55, 0, 2.1, 1.55, 0.012, COL.rug);
  box(1.62, 2.67, 0.012, 1.86, 0.03, 0.003, COL.yellow); box(1.62, 4.0, 0.012, 1.86, 0.03, 0.003, COL.yellow);
  box(1.62, 2.67, 0.012, 0.03, 1.36, 0.003, COL.yellow); box(3.45, 2.67, 0.012, 0.03, 1.36, 0.003, COL.yellow);
  box(1.35, 2.5, 0, 0.18, 0.4, 0.16, COL.boots); box(1.6, 2.5, 0, 0.18, 0.4, 0.16, COL.boots);
  box(4.4, 3.35, 0.72, 1.5, 0.75, 0.05, COL.wood);
  for (const [lx, ly] of [[4.45, 3.4], [5.8, 3.4], [4.45, 4.0], [5.8, 4.0]]) box(lx, ly, 0, 0.05, 0.05, 0.72, COL.metal);
  box(4.9, 4.45, 0.42, 0.5, 0.45, 0.05, COL.wood);
  for (const [lx, ly] of [[4.92, 4.47], [5.34, 4.47], [4.92, 4.84], [5.34, 4.84]]) box(lx, ly, 0, 0.04, 0.04, 0.42, COL.metal);
  box(5.4, 3.55, 0.77, 0.14, 0.14, 0.38, COL.thermos); box(4.75, 3.6, 0.77, 0.12, 0.12, 0.12, '#FFFFFF');

  // ---------- WebGL ----------
  const vs = `attribute vec3 p; attribute vec3 n; attribute vec3 c; attribute float id;
    uniform mat4 m; uniform float hov; uniform float sel; varying vec3 vc; varying vec3 vn; varying float hl;
    void main(){ gl_Position = m * vec4(p,1.0); vc = c; vn = n; hl = (id > 0.5 && (abs(id-hov)<0.5 || abs(id-sel)<0.5)) ? 1.0 : 0.0; }`;
  const fs = `precision mediump float; varying vec3 vc; varying vec3 vn; varying float hl;
    void main(){ vec3 L = normalize(vec3(0.45,0.9,0.35)); vec3 L2 = normalize(vec3(-0.6,0.4,-0.5));
      float d = 0.58 + 0.42*max(dot(vn,L),0.0) + 0.12*max(dot(vn,L2),0.0);
      vec3 col = vc*d; col = mix(col, col*1.18 + vec3(0.06), hl); gl_FragColor = vec4(col,1.0); }`;
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
  const prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(prog); gl.useProgram(prog);
  // все группы в одном буфере, у каждой свой диапазон
  const ranges = []; const all = [];
  for (const g of groups) { ranges.push([all.length / 10, g.length / 10]); all.push(...g); }
  // центрируем: GL-координаты = (x − RX/2, z, y − RY/2)
  for (let i = 0; i < all.length; i += 10) { all[i] -= RX / 2; all[i + 2] -= RY / 2; }
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(all), gl.STATIC_DRAW);
  const F = 4 * 10;
  for (const [name, size, off] of [['p', 3, 0], ['n', 3, 3], ['c', 3, 6], ['id', 1, 9]]) {
    const loc = gl.getAttribLocation(prog, name); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, F, off * 4);
  }
  const uM = gl.getUniformLocation(prog, 'm'), uH = gl.getUniformLocation(prog, 'hov'), uS = gl.getUniformLocation(prog, 'sel');
  gl.enable(gl.DEPTH_TEST);

  // ---------- Матрицы ----------
  const persp = (fov, a, n, f) => { const t = 1 / Math.tan(fov / 2); return [t / a, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]; };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const lookAt = (e, t) => { const z = norm(sub(e, t)), x = norm(cross([0, 1, 0], z)), y = cross(z, x); return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]; };
  const mul = (a, b) => { const o = new Array(16).fill(0); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) o[j * 4 + i] += a[k * 4 + i] * b[j * 4 + k]; return o; };

  const cam = { yaw: 0.78, pitch: 0.62, dist: 13, target: [0, 0.7, 0] };
  let auto = true, hov = 0, sel = 0, eye = [0, 0, 0], vp = null, W = 0, Hh = 0;
  function resize() {
    const r = canvas.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(1, Math.round(r.width * dpr)); Hh = Math.max(1, Math.round(r.height * dpr));
    if (canvas.width !== W || canvas.height !== Hh) { canvas.width = W; canvas.height = Hh; }
  }
  function frame(t) {
    resize();
    if (auto) cam.yaw = 0.78 + Math.sin(t / 4200) * 0.55;
    const cp = Math.cos(cam.pitch);
    eye = [cam.target[0] + cam.dist * cp * Math.sin(cam.yaw), cam.target[1] + cam.dist * Math.sin(cam.pitch), cam.target[2] + cam.dist * cp * Math.cos(cam.yaw)];
    vp = mul(persp(0.62, W / Hh, 0.1, 100), lookAt(eye, cam.target));
    gl.viewport(0, 0, W, Hh); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(uM, false, new Float32Array(vp)); gl.uniform1f(uH, hov); gl.uniform1f(uS, sel);
    // стена рисуется, если камера с внутренней стороны («кукольный домик»)
    const ex = eye[0] + RX / 2, ez = eye[2] + RY / 2;
    const show = [true, ex > 0, ex < RX, ez > 0, ez < RY];
    ranges.forEach(([s, n], i) => { if (show[i] && n) gl.drawArrays(gl.TRIANGLES, s, n); });
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // ---------- Луч из камеры для клика по месту ----------
  function inv(m) { // обратная 4×4
    const a = m, o = new Array(16);
    const b00 = a[0] * a[5] - a[1] * a[4], b01 = a[0] * a[6] - a[2] * a[4], b02 = a[0] * a[7] - a[3] * a[4], b03 = a[1] * a[6] - a[2] * a[5], b04 = a[1] * a[7] - a[3] * a[5], b05 = a[2] * a[7] - a[3] * a[6];
    const b06 = a[8] * a[13] - a[9] * a[12], b07 = a[8] * a[14] - a[10] * a[12], b08 = a[8] * a[15] - a[11] * a[12], b09 = a[9] * a[14] - a[10] * a[13], b10 = a[9] * a[15] - a[11] * a[13], b11 = a[10] * a[15] - a[11] * a[14];
    const d = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06);
    o[0] = (a[5] * b11 - a[6] * b10 + a[7] * b09) * d; o[1] = (a[2] * b10 - a[1] * b11 - a[3] * b09) * d; o[2] = (a[13] * b05 - a[14] * b04 + a[15] * b03) * d; o[3] = (a[10] * b04 - a[9] * b05 - a[11] * b03) * d;
    o[4] = (a[6] * b08 - a[4] * b11 - a[7] * b07) * d; o[5] = (a[0] * b11 - a[2] * b08 + a[3] * b07) * d; o[6] = (a[14] * b02 - a[12] * b05 - a[15] * b01) * d; o[7] = (a[8] * b05 - a[10] * b02 + a[11] * b01) * d;
    o[8] = (a[4] * b10 - a[5] * b08 + a[7] * b06) * d; o[9] = (a[1] * b08 - a[0] * b10 - a[3] * b06) * d; o[10] = (a[12] * b04 - a[13] * b02 + a[15] * b00) * d; o[11] = (a[9] * b02 - a[8] * b04 - a[11] * b00) * d;
    o[12] = (a[5] * b07 - a[4] * b09 - a[6] * b06) * d; o[13] = (a[0] * b09 - a[1] * b07 + a[2] * b06) * d; o[14] = (a[13] * b01 - a[12] * b03 - a[14] * b00) * d; o[15] = (a[8] * b03 - a[9] * b01 + a[10] * b00) * d;
    return o;
  }
  const xf = (m, v) => { const r = [0, 0, 0, 0]; for (let i = 0; i < 4; i++) r[i] = m[i] * v[0] + m[4 + i] * v[1] + m[8 + i] * v[2] + m[12 + i] * v[3]; return [r[0] / r[3], r[1] / r[3], r[2] / r[3]]; };
  function hit(clientX, clientY) {
    if (!vp) return 0;
    const r = canvas.getBoundingClientRect(), nx = ((clientX - r.left) / r.width) * 2 - 1, ny = 1 - ((clientY - r.top) / r.height) * 2;
    const im = inv(vp), a = xf(im, [nx, ny, -1, 1]), b = xf(im, [nx, ny, 1, 1]);
    // в координаты сцены: (X + RX/2, Z + RY/2, Y)
    const o = [a[0] + RX / 2, a[2] + RY / 2, a[1]], d = norm([b[0] - a[0], b[2] - a[2], b[1] - a[1]]);
    let best = 0, bt = Infinity;
    for (const p of pick) {
      let t0 = -Infinity, t1 = Infinity;
      for (let k = 0; k < 3; k++) {
        if (Math.abs(d[k]) < 1e-9) { if (o[k] < p.min[k] || o[k] > p.max[k]) { t0 = Infinity; break; } continue; }
        let u = (p.min[k] - o[k]) / d[k], v = (p.max[k] - o[k]) / d[k]; if (u > v) [u, v] = [v, u];
        t0 = Math.max(t0, u); t1 = Math.min(t1, v);
      }
      if (t0 <= t1 && t0 > 0 && t0 < bt) { bt = t0; best = p.id; }
    }
    return best;
  }

  // ---------- Управление ----------
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, moved: false }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) { drag.moved = true; auto = false; }
      cam.yaw -= dx * 0.008; cam.pitch = Math.min(1.35, Math.max(0.15, cam.pitch + dy * 0.006));
      drag.x = e.clientX; drag.y = e.clientY;
    } else { hov = hit(e.clientX, e.clientY); canvas.style.cursor = hov ? 'pointer' : 'grab'; }
  });
  canvas.addEventListener('pointerup', (e) => { if (drag && !drag.moved) { const id = hit(e.clientX, e.clientY); select(id); } drag = null; });
  canvas.addEventListener('pointerleave', () => { hov = 0; });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); auto = false; cam.dist = Math.min(18, Math.max(6, cam.dist * (1 + Math.sign(e.deltaY) * 0.08))); }, { passive: false });

  // ---------- Карточка места ----------
  const info = document.getElementById('room3d-info');
  function select(id) {
    sel = id; auto = false;
    if (!info) return;
    if (!id) { info.innerHTML = info.dataset.empty; return; }
    const p = PLACES[id], st = STATUS[p.status];
    info.innerHTML = `<span class="caps" style="color:var(--fg-secondary)">${p.no} · ${p.tier}</span>
      <h3 style="margin:12px 0 4px">${p.who}</h3><p class="muted" style="margin:0">${p.role}</p>
      <p style="margin:16px 0 0"><span class="st" style="--c:${st.color}">${st.label}</span> <span class="muted" style="margin-left:8px">${p.dates}</span></p>
      <p class="muted" style="margin-top:12px">${p.note}</p>`;
  }
  if (info) info.dataset.empty = info.innerHTML;
  document.querySelectorAll('[data-place]').forEach((b) => b.addEventListener('click', () => select(+b.dataset.place)));
})();
