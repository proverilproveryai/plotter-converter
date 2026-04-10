PLOTTER.register('prim', 'примитивы', `
<div class="panel">
  <div class="section-label">Примитивы</div>
  <div class="param-group">
    <select id="pr-shape">
      <option value="mixed">mix (все формы)</option>
      <option value="circles">только круги</option>
      <option value="rects">только прямоугольники</option>
      <option value="tris">только треугольники</option>
      <option value="nested">вложенные (concentric)</option>
    </select>
    <div class="param"><label>кол-во</label><span class="val" id="vpr-n">60</span></div>
    <input type="range" id="pr-n" min="5" max="300" step="5" value="60">
    <div class="param"><label>мин. размер</label><span class="val" id="vpr-min">10</span></div>
    <input type="range" id="pr-min" min="2" max="100" step="2" value="10">
    <div class="param"><label>макс. размер</label><span class="val" id="vpr-max">80</span></div>
    <input type="range" id="pr-max" min="10" max="300" step="5" value="80">
    <div class="param"><label>поворот °</label><span class="val" id="vpr-rot">360</span></div>
    <input type="range" id="pr-rot" min="0" max="360" step="5" value="360">
    <div class="param"><label>seed</label><span class="val" id="vpr-seed">1</span></div>
    <input type="range" id="pr-seed" min="1" max="999" step="1" value="1">
  </div>
</div>
`, (p) => {
  p.setup = () => {
    const shape  = document.getElementById('pr-shape').value;
    const N      = +document.getElementById('pr-n').value;
    const minS   = +document.getElementById('pr-min').value;
    const maxS   = +document.getElementById('pr-max').value;
    const rotMax = +document.getElementById('pr-rot').value * Math.PI / 180;
    const r      = PLOTTER.rng(+document.getElementById('pr-seed').value);
    const spread = Math.max(maxS * 2, 200);

    p.background(20);
    p.noFill();
    p.stroke(96, 200, 240);
    p.strokeWeight(0.7);
    p.translate(p.width / 2, p.height / 2);

    for (let i = 0; i < N; i++) {
      const cx  = (r() - 0.5) * spread * 2;
      const cy  = (r() - 0.5) * spread * 1.6;
      const sz  = minS + r() * (maxS - minS);
      const ang = r() * rotMax;

      let type = shape;
      if (type === 'mixed') type = ['circles', 'rects', 'tris'][Math.floor(r() * 3)];

      p.push();
      p.translate(cx, cy);
      p.rotate(ang);

      if (type === 'nested') {
        const which  = Math.floor(r() * 3);
        const layers = Math.floor(r() * 5) + 2;
        for (let l = 0; l < layers; l++) {
          const s2 = sz * (1 - l / (layers + 1));
          if (which === 0)      p.circle(0, 0, s2 * 2);
          else if (which === 1) p.rect(-s2 * 0.7, -s2 / 2, s2 * 1.4, s2);
          else                  p.triangle(0, -s2, s2 * 0.87, s2 * 0.5, -s2 * 0.87, s2 * 0.5);
        }
      } else if (type === 'circles') {
        p.circle(0, 0, sz * 2);
      } else if (type === 'rects') {
        const w = sz * (0.4 + r() * 1.2);
        p.rect(-w / 2, -sz / 2, w, sz);
      } else if (type === 'tris') {
        p.triangle(0, -sz, sz * 0.87, sz * 0.5, -sz * 0.87, sz * 0.5);
      }

      p.pop();
    }

    p.noLoop();
  };
});