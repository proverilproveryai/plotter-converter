PLOTTER.register('hatch', 'штрихи', `
<div class="panel">
  <div class="section-label">Штрихи</div>
  <div class="param-group">
    <select id="ht-mode">
      <option value="random">случайные углы</option>
      <option value="radial">радиальные</option>
      <option value="cluster">кластеры</option>
      <option value="wave">волновые</option>
    </select>
    <div class="param"><label>кол-во</label><span class="val" id="vht-n">200</span></div>
    <input type="range" id="ht-n" min="20" max="800" step="20" value="200">
    <div class="param"><label>мин. длина</label><span class="val" id="vht-min">5</span></div>
    <input type="range" id="ht-min" min="2" max="60" step="1" value="5">
    <div class="param"><label>макс. длина</label><span class="val" id="vht-max">40</span></div>
    <input type="range" id="ht-max" min="5" max="200" step="5" value="40">
    <div class="param"><label>seed</label><span class="val" id="vht-seed">1</span></div>
    <input type="range" id="ht-seed" min="1" max="999" step="1" value="1">
  </div>
</div>
`, (p) => {
  p.setup = () => {
    const mode = document.getElementById('ht-mode').value;
    const N    = +document.getElementById('ht-n').value;
    const minL = +document.getElementById('ht-min').value;
    const maxL = +document.getElementById('ht-max').value;
    const r    = PLOTTER.rng(+document.getElementById('ht-seed').value);
    const W    = p.width  * 0.85;
    const H    = p.height * 0.85;

    p.background(20);
    p.noFill();
    p.stroke(96, 200, 240);
    p.strokeWeight(0.7);
    p.translate(p.width / 2, p.height / 2);

    function hline(cx, cy, len, ang) {
      p.line(
        cx - p.cos(ang) * len / 2, cy - p.sin(ang) * len / 2,
        cx + p.cos(ang) * len / 2, cy + p.sin(ang) * len / 2
      );
    }

    if (mode === 'random') {
      for (let i = 0; i < N; i++) {
        const cx  = (r() - 0.5) * W;
        const cy  = (r() - 0.5) * H;
        const len = minL + r() * (maxL - minL);
        hline(cx, cy, len, r() * p.PI);
      }

    } else if (mode === 'radial') {
      for (let i = 0; i < N; i++) {
        const ang = r() * p.TWO_PI;
        const d   = r() * W * 0.45;
        const len = minL + r() * (maxL - minL);
        hline(p.cos(ang) * d, p.sin(ang) * d, len, ang);
      }

    } else if (mode === 'cluster') {
      const nc   = 6 + Math.floor(r() * 8);
      const ctrs = [];
      for (let c = 0; c < nc; c++)
        ctrs.push([(r() - 0.5) * W * 0.7, (r() - 0.5) * H * 0.7]);
      for (let i = 0; i < N; i++) {
        const [cx, cy] = ctrs[Math.floor(r() * nc)];
        const px  = cx + (r() - 0.5) * 80;
        const py  = cy + (r() - 0.5) * 80;
        const len = minL + r() * (maxL - minL);
        hline(px, py, len, r() * p.PI);
      }

    } else if (mode === 'wave') {
      for (let i = 0; i < N; i++) {
        const cx  = (r() - 0.5) * W;
        const cy  = (r() - 0.5) * H;
        const len = minL + r() * (maxL - minL);
        const ang = p.sin(cx / 80 + cy / 60) * p.PI * 0.6 + (r() - 0.5) * 0.5;
        hline(cx, cy, len, ang);
      }
    }

    p.noLoop();
  };
});