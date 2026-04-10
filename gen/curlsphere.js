PLOTTER.register('curlsphere', 'curl sphere', `
<div class="panel">
  <div class="section-label">Curl Sphere</div>
  <div class="param-group">
    <div class="param"><label>radius</label><span class="val" id="vcs-radius">1.0</span></div>
    <input type="range" id="cs-radius" min="0.1" max="5" step="0.01" value="1.0">
    <div class="param"><label>min radius</label><span class="val" id="vcs-minr">0.1</span></div>
    <input type="range" id="cs-minr" min="0.01" max="1" step="0.01" value="0.1">
    <div class="param"><label>max path length</label><span class="val" id="vcs-pathlen">50</span></div>
    <input type="range" id="cs-pathlen" min="1" max="100" step="0.1" value="50">
    <div class="param"><label>frequency</label><span class="val" id="vcs-freq">1.5</span></div>
    <input type="range" id="cs-freq" min="0.1" max="10" step="0.01" value="1.5">
    <div class="param"><label>curl strength</label><span class="val" id="vcs-curl">0.05</span></div>
    <input type="range" id="cs-curl" min="0.001" max="1" step="0.001" value="0.05">
    <div class="param"><label>max tries</label><span class="val" id="vcs-tries">75</span></div>
    <input type="range" id="cs-tries" min="10" max="200" step="1" value="75">
    <div class="param"><label>seed</label><span class="val" id="vcs-seed">69</span></div>
    <input type="range" id="cs-seed" min="1" max="100" step="1" value="69">
  </div>
</div>
`, (p) => {
  p.setup = () => {
    const radius        = +document.getElementById('cs-radius').value;
    const minRadius     = +document.getElementById('cs-minr').value;
    const maxPathLength = +document.getElementById('cs-pathlen').value;
    const frequency     = +document.getElementById('cs-freq').value;
    const curlStrength  = +document.getElementById('cs-curl').value;
    const maxTries      = +document.getElementById('cs-tries').value;
    const seed          = +document.getElementById('cs-seed').value;

    p.background(20);
    p.stroke(96, 200, 240, 178);
    p.strokeWeight(0.7);
    p.noFill();

    // ── Math helpers ────────────────────────────────────────────────────────
    const scale3     = (a, b) => [a[0]*b, a[1]*b, a[2]*b];
    const len3       = (a)    => Math.sqrt(dot3(a, a));
    const normalize3 = (a)    => scale3(a, 1 / len3(a));
    const add3       = (a, b) => [a[0]+b[0], a[1]+b[1], a[2]+b[2]];
    const sub3       = (a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
    const dot3       = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];

    function intersect_sphere(ro, rd, center, r) {
      const oc = sub3(ro, center);
      const b  = dot3(oc, rd);
      const c  = dot3(oc, oc) - r * r;
      const h  = b*b - c;
      if (h < 0) return -1;
      return -b - Math.sqrt(h);
    }

    // ── Scene ────────────────────────────────────────────────────────────────
    const canvas_size    = 95;
    const light_position = [-2, 3, -4];
    const ro             = [0, 0, -3.5];
    const sphere_pos     = [-0.2, 0, 0];

    // ── Simplex Noise ────────────────────────────────────────────────────────
    const grad = [
      [1,1,0],[-1,1,0],[1,-1,0],[-1,-1,0],
      [1,0,1],[-1,0,1],[1,0,-1],[-1,0,-1],
      [0,1,1],[0,-1,1],[0,1,-1],[0,-1,-1]
    ];
    const perm = new Uint8Array(512);
    const F2 = (Math.sqrt(3)-1)/2, G2 = (3-Math.sqrt(3))/6;
    const dot2 = (a,b) => a[0]*b[0]+a[1]*b[1];
    const sub2 = (a,b) => [a[0]-b[0],a[1]-b[1]];

    function hashSeed(i) {
      i = 1103515245 * ((i >> 1) ^ i);
      const h32 = 1103515245 * (i ^ (i >> 3));
      return h32 ^ (h32 >> 16);
    }

    let s = seed;
    for (let i = 0; i < 512; i++) perm[i] = i & 255;
    for (let i = 0; i < 255; i++) {
      const r = (s = hashSeed(i + s)) % (256 - i) + i;
      const swp = perm[i];
      perm[i+256] = perm[i] = perm[r];
      perm[r+256] = perm[r] = swp;
    }

    function noise2D(px, py) {
      const pp = [px, py];
      const ss = dot2(pp, [F2, F2]);
      const c  = [Math.floor(px+ss), Math.floor(py+ss)];
      const ii = c[0]&255, jj = c[1]&255;
      const t  = dot2(c, [G2, G2]);
      const p0 = sub2(pp, sub2(c, [t, t]));
      const o  = p0[0] > p0[1] ? [1,0] : [0,1];
      const p1 = sub2(sub2(p0, o), [-G2,-G2]);
      const p2 = sub2(p0, [1-2*G2, 1-2*G2]);
      let n  = Math.max(0, 0.5-dot2(p0,p0))**4 * dot2(grad[perm[ii  +perm[jj      ]]%12], p0);
          n += Math.max(0, 0.5-dot2(p1,p1))**4 * dot2(grad[perm[ii+o[0]+perm[jj+o[1]]]%12], p1);
          n += Math.max(0, 0.5-dot2(p2,p2))**4 * dot2(grad[perm[ii+1  +perm[jj+1   ]]%12], p2);
      return 70 * n;
    }

    // ── fBm + curl ───────────────────────────────────────────────────────────
    function fbm(x, y) {
      x *= frequency / 100;
      y *= frequency / 100;
      let f = 1, v = 0;
      for (let i = 0; i < 3; i++) {
        v += noise2D(x*f, y*f) / f;
        f *= 2; x += 32;
      }
      return v;
    }

    function get_image_intensity(x, y) {
      const nx = x / canvas_size, ny = y / canvas_size;
      const rd = normalize3([nx, -ny, 2]);
      let dist = intersect_sphere(ro, rd, sphere_pos, 1);
      let hit, normal, plane_hit = false;

      if (dist > 0) {
        hit    = add3(ro, scale3(rd, dist));
        normal = normalize3(hit);
      } else {
        dist = 10000;
      }

      if (rd[1] < 0) {
        const pd = -1 / rd[1];
        if (pd < dist) {
          dist       = pd;
          plane_hit  = true;
          hit        = add3(ro, scale3(rd, dist));
          normal     = [0, 1, 0];
        }
      }

      if (dist > 0 && dist < 10000) {
        let vec_to_light = sub3(hit, light_position);
        const ldsq = dot3(vec_to_light, vec_to_light);
        vec_to_light = scale3(vec_to_light, -1 / Math.sqrt(ldsq));
        let light = dot3(normal, vec_to_light);
        if (!plane_hit) light = Math.max(0, 0.3 + 0.7 * light) ** 2;
        light *= 30 / ldsq;
        if (plane_hit && intersect_sphere(hit, vec_to_light, sphere_pos, 1) > 0)
          light *= 0.01;
        return Math.exp(-2 * Math.max(0, light));
      }
      return 1;
    }

    function curlNoiseM(x, y) {
      const eps = 0.01;
      let dx = (fbm(x, y+eps) - fbm(x, y-eps)) / (2*eps) * curlStrength;
      let dy = (fbm(x+eps, y) - fbm(x-eps, y)) / (2*eps) * curlStrength;
      dx += (get_image_intensity(x, y+eps) - get_image_intensity(x, y-eps)) / (2*eps);
      dy += (get_image_intensity(x+eps, y) - get_image_intensity(x-eps, y)) / (2*eps);
      const l = Math.hypot(dx, dy) * 10;
      return [dx/l, -dy/l];
    }

    function getRadius(px, py) {
      const l = get_image_intensity(px, py);
      return (minRadius * l + radius * (1 - l)) / 2;
    }

    // ── Poisson disc grid ────────────────────────────────────────────────────
    const cellSize = 1 / Math.sqrt(2) / radius;
    const cells    = [];
    const queue    = [];

    function getCell(x, y) {
      return ((cells[x] ?? (cells[x] = []))[y] ?? (cells[x][y] = []));
    }

    function pdInsert(pt) {
      const xi = pt[0]*cellSize|0, yi = pt[1]*cellSize|0;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (const q of getCell(xi+dx, yi+dy)) {
            if ((q[0]-pt[0])**2 + (q[1]-pt[1])**2 < (q[2]+pt[2])**2) return false;
          }
        }
      }
      queue.push([pt, xi, yi]);
      if (queue.length > (10*radius+1)|0) {
        const d = queue.shift();
        getCell(d[1], d[2]).push(d[0]);
      }
      return true;
    }

    // ── Walk & draw ──────────────────────────────────────────────────────────
    // Turtle state
    let tx = 0, ty = 0;          // current pen position
    let penDown = false;
    let traveled = 0;
    let direction = 1;

    // seeded random for jumps
    let rs = seed * 1234567;
    function rand() {
      rs ^= rs << 13; rs ^= rs >>> 17; rs ^= rs << 5;
      return (rs >>> 0) / 4294967296;
    }

    // translate from TurtleToy coords (±100) to canvas coords (0..CW, 0..CH)
    const cx0 = p.width  / 2;
    const cy0 = p.height / 2;
    const sc  = Math.min(p.width, p.height) / 220;

    function toCanvas(x, y) {
      return [cx0 + x * sc, cy0 + y * sc];
    }

    let pathStart = null;   // first point of current stroke
    let pathPrev  = null;   // previous point

    function penMoveTo(x, y) {
      // pen up — начало нового штриха
      pathStart = [x, y];
      pathPrev  = [x, y];
    }

    function penLineTo(x, y) {
      // pen down — продолжаем штрих
      if (pathPrev) {
        const [x0, y0] = toCanvas(pathPrev[0], pathPrev[1]);
        const [x1, y1] = toCanvas(x, y);
        p.line(x0, y0, x1, y1);
      }
      pathPrev = [x, y];
    }

    function walk() {
      const curl = curlNoiseM(tx, ty);
      const nx   = tx + curl[0] * direction;
      const ny   = ty + curl[1] * direction;
      const nr   = getRadius(nx, ny);
      const pt   = [nx, ny, nr];

      if (
        traveled < maxPathLength &&
        Math.abs(nx) < 110 &&
        Math.abs(ny) < 110 &&
        pdInsert(pt)
      ) {
        penLineTo(nx, ny);
        traveled += Math.hypot(curl[0], curl[1]);
        tx = nx; ty = ny;
        return true;
      }

      // jump to new random start
      traveled  = 0;
      direction = rand() < 0.5 ? 1 : -1;

      let found = false;
      for (let i = 0; i < maxTries; i++) {
        const rx = rand() * 200 - 100;
        const ry = rand() * 200 - 100;
        const rr = getRadius(rx, ry);
        if (pdInsert([rx, ry, rr])) {
          tx = rx; ty = ry;
          penMoveTo(tx, ty);
          found = true;
          break;
        }
      }
      return found;
    }

    // Начальная точка
    tx = rand() * 200 - 100;
    ty = rand() * 200 - 100;
    penMoveTo(tx, ty);

    // Основной цикл — итерируем до исчерпания пространства
    let running = true;
    while (running) {
      running = walk();
    }

    p.noLoop();
  };
});
