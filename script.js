/**
 * script.js — ядро Plotter Patterns
 *
 * Публичный API (window.PLOTTER):
 *
 *   PLOTTER.register(id, label, panelHTML, sketchFn)
 *     sketchFn(p) — получает p5-инстанс.
 *     Может быть двух видов:
 *
 *     1. Статичный — просто вызывает p5 draw-команды напрямую:
 *        (p) => { p.circle(0,0,50); p.line(...); }
 *
 *     2. Анимированный — объявляет p.setup и p.draw:
 *        (p) => {
 *          p.setup = () => { ... };
 *          p.draw  = () => { p.background(0); p.circle(...); };
 *        }
 *
 *   PLOTTER.rng(seed) → () => [0,1)   детерминированный PRNG
 *
 * Перехватываются и конвертируются в strokes:
 *   p.line, p.circle, p.ellipse, p.rect, p.square, p.triangle, p.quad,
 *   p.point, p.beginShape/vertex/curveVertex/endShape
 *
 * fill() игнорируется (плоттер рисует только контуры).
 * background() сбрасывает strokes текущего кадра.
 */

(() => {
  'use strict';

  // ── Константы ────────────────────────────────────────────────────────────
  const CW = 660, CH = 520;
  const CURVE_DETAIL = 40; // точек на окружность/кривую

  // ── Состояние ────────────────────────────────────────────────────────────
  let currentId      = null;
  let currentStrokes = [];
  let frozen         = false;   // заморожен ли текущий кадр
  let activeP5       = null;    // текущий p5-инстанс
  const registry     = [];

  // ── PRNG ─────────────────────────────────────────────────────────────────
  function rng(seed) {
    let s = (seed ^ 0x9e3779b9) >>> 0;
    return () => {
      s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
      return (s >>> 0) / 4294967296;
    };
  }

  // ── Геометрия ────────────────────────────────────────────────────────────
  function getBbox(strokes) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const s of strokes) for (const [x, y] of s) {
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
  }

  function centerStrokes(strokes) {
    const b = getBbox(strokes);
    if (!isFinite(b.x0)) return strokes;
    const dx = CW / 2 - (b.x0 + b.w / 2);
    const dy = CH / 2 - (b.y0 + b.h / 2);
    return strokes.map(s => s.map(([x, y]) => [x + dx, y + dy]));
  }

  function toPaper(strokes, tW, tH, oX, oY) {
    const b = getBbox(strokes);
    if (b.w < 1 || b.h < 1) return strokes;
    const sc = Math.min(tW / b.w, tH / b.h);
    const dx = oX + (tW - b.w * sc) / 2 - b.x0 * sc;
    const dy = oY + (tH - b.h * sc) / 2 - b.y0 * sc;
    return strokes.map(s => s.map(([x, y]) => [x * sc + dx, y * sc + dy]));
  }

  // ── Перехват p5 draw-команд ───────────────────────────────────────────────
  // Возвращает объект-обёртку над p5-инстансом p.
  // Все команды рисования одновременно пишут в strokes[].

  function makeInterceptor(p, strokesRef) {
    // strokesRef — { value: [] } — мутируемая ссылка на массив кадра

    function push(pts) {
      if (pts && pts.length > 1) strokesRef.value.push(pts);
    }

    function ellipsePts(x, y, w, h, n) {
      n = n || CURVE_DETAIL;
      const pts = [];
      for (let i = 0; i <= n; i++) {
        const a = i / n * Math.PI * 2;
        pts.push([x + Math.cos(a) * w / 2, y + Math.sin(a) * h / 2]);
      }
      return pts;
    }

    function rectPts(x, y, w, h, tl, tr, br, bl) {
      // p5 rect: x,y = top-left corner (default rectMode CORNER)
      const r = tl || 0;
      if (!r) return [[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]];
      // rounded — аппроксимируем углы дугами
      const pts = [];
      function arc(cx, cy, rx, ry, a0, a1) {
        const steps = 8;
        for (let i = 0; i <= steps; i++) {
          const a = a0 + (a1 - a0) * i / steps;
          pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
        }
      }
      arc(x+r,   y+r,   r, r, Math.PI, 1.5*Math.PI);
      arc(x+w-r, y+r,   r, r, 1.5*Math.PI, 2*Math.PI);
      arc(x+w-r, y+h-r, r, r, 0, 0.5*Math.PI);
      arc(x+r,   y+h-r, r, r, 0.5*Math.PI, Math.PI);
      pts.push(pts[0]);
      return pts;
    }

    // Стек для beginShape/endShape
    let shapeVerts  = null;
    let shapeMode   = null;
    let shapeClosed = false;

    // Обёртка — копирует все поля p5-инстанса, перекрывает нужные методы
    const pp = Object.create(p);

    // background() — сигнал сброса strokes текущего кадра
    pp.background = function() {
      strokesRef.value = [];
      p.background(...arguments);
    };

    // fill() — игнорируем для strokes, но пропускаем в p5 для превью
    pp.fill = function() { p.fill(...arguments); };
    pp.noFill = function() { p.noFill(); };

    pp.line = function(x1, y1, x2, y2) {
      push([[x1, y1], [x2, y2]]);
      p.line(x1, y1, x2, y2);
    };

    pp.circle = function(x, y, d) {
      push(ellipsePts(x, y, d, d));
      p.circle(x, y, d);
    };

    pp.ellipse = function(x, y, w, h) {
      push(ellipsePts(x, y, w, h ?? w));
      p.ellipse(x, y, w, h ?? w);
    };

    pp.rect = function(x, y, w, h, tl, tr, br, bl) {
      push(rectPts(x, y, w, h ?? w, tl, tr, br, bl));
      p.rect(x, y, w, h ?? w, tl, tr, br, bl);
    };

    pp.square = function(x, y, s, tl, tr, br, bl) {
      push(rectPts(x, y, s, s, tl, tr, br, bl));
      p.square(x, y, s, tl, tr, br, bl);
    };

    pp.triangle = function(x1, y1, x2, y2, x3, y3) {
      push([[x1,y1],[x2,y2],[x3,y3],[x1,y1]]);
      p.triangle(x1,y1,x2,y2,x3,y3);
    };

    pp.quad = function(x1,y1,x2,y2,x3,y3,x4,y4) {
      push([[x1,y1],[x2,y2],[x3,y3],[x4,y4],[x1,y1]]);
      p.quad(x1,y1,x2,y2,x3,y3,x4,y4);
    };

    pp.point = function(x, y) {
      // точка — крохотный крест, чтобы плоттер её отметил
      const d = 0.5;
      push([[x-d,y],[x+d,y]]);
      p.point(x, y);
    };

    pp.arc = function(x, y, w, h, start, stop, mode) {
      const n = CURVE_DETAIL;
      const pts = [];
      for (let i = 0; i <= n; i++) {
        const a = start + (stop - start) * i / n;
        pts.push([x + Math.cos(a) * w/2, y + Math.sin(a) * h/2]);
      }
      if (mode === p.CHORD || mode === p.PIE) pts.push(pts[0]);
      if (mode === p.PIE) { pts.unshift([x,y]); pts.push([x,y]); }
      push(pts);
      p.arc(x, y, w, h, start, stop, mode);
    };

    // beginShape / vertex / curveVertex / endShape
    pp.beginShape = function(mode) {
      shapeVerts  = [];
      shapeMode   = mode;
      shapeClosed = false;
      p.beginShape(mode);
    };

    pp.vertex = function(x, y) {
      if (shapeVerts) shapeVerts.push([x, y]);
      p.vertex(x, y);
    };

    pp.curveVertex = function(x, y) {
      // Catmull-Rom аппроксимируем как обычный vertex для plotter
      if (shapeVerts) shapeVerts.push([x, y]);
      p.curveVertex(x, y);
    };

    pp.endShape = function(close) {
      if (shapeVerts && shapeVerts.length > 1) {
        if (close === p.CLOSE) shapeVerts.push(shapeVerts[0]);
        push(shapeVerts);
      }
      shapeVerts = null;
      p.endShape(close);
    };

    // Всё остальное (translate, rotate, push, pop, noise, …) — прозрачно
    return new Proxy(pp, {
      get(target, key) {
        if (key in target) return target[key];
        const val = p[key];
        return typeof val === 'function' ? val.bind(p) : val;
      },
      set(target, key, val) {
        p[key] = val;
        return true;
      }
    });
  }

  // ── Запуск генератора ─────────────────────────────────────────────────────

  function launchGenerator(entry) {
    // Останавливаем предыдущий p5-инстанс
    if (activeP5) { activeP5.remove(); activeP5 = null; }
    frozen = false;
    updateFreezeBtn();

    const strokesRef = { value: [] };

    const sketch = (p) => {
      const pp = makeInterceptor(p, strokesRef);

      // Вызываем пользовательскую функцию — она может объявить p.setup/p.draw
      // или просто выполниться синхронно
      entry.fn(pp);

      const hasAnimation = typeof p.draw === 'function';

      p.setup = (function(userSetup) {
        return function() {
          p.createCanvas(CW, CH, document.getElementById('c'));
          p.pixelDensity(1);
          if (userSetup) userSetup();
          if (!hasAnimation) {
            // статичный — один кадр, потом стоп
            // fn уже отработала выше, strokes собраны
            currentStrokes = centerStrokes(strokesRef.value);
            updateInfo();
            p.noLoop();
          }
        };
      })(p.setup);

      if (hasAnimation) {
        const userDraw = p.draw;
        p.draw = function() {
          if (frozen) return;
          strokesRef.value = [];
          userDraw();
          currentStrokes = strokesRef.value;
          updateInfo();
        };
      }

      setAnimControls(hasAnimation);
    };

    activeP5 = new p5(sketch);
  }

  // ── Заморозка ─────────────────────────────────────────────────────────────

  function freeze() {
    if (!activeP5) return;
    frozen = true;
    activeP5.noLoop();
    updateFreezeBtn();
  }

  function unfreeze() {
    if (!activeP5) return;
    frozen = false;
    activeP5.loop();
    updateFreezeBtn();
  }

  function updateFreezeBtn() {
    const btn = document.getElementById('btnFreeze');
    if (!btn) return;
    btn.textContent = frozen ? '▶ играть' : '⏸ заморозить';
    btn.classList.toggle('active', frozen);
  }

  function setAnimControls(hasAnimation) {
    const wrap = document.getElementById('animControls');
    if (!wrap) return;
    wrap.style.display = hasAnimation ? 'flex' : 'none';
  }

  // ── Регистрация ───────────────────────────────────────────────────────────

  function register(id, label, panelHTML, fn) {
    registry.push({ id, label, panelHTML, fn });
  }

  function mountGenerators() {
    const listEl   = document.getElementById('pattern-list');
    const panelsEl = document.getElementById('generator-panels');

    registry.forEach(({ id, label, panelHTML }, idx) => {
      // Карточка
      const card = document.createElement('button');
      card.className = 'pattern-card' + (idx === 0 ? ' active' : '');
      card.dataset.id = id;
      card.innerHTML  = `<span class="card-label">${label}</span>`;
      card.addEventListener('click', () => activateTab(id));
      listEl.appendChild(card);

      // Панель параметров
      const wrap = document.createElement('div');
      wrap.innerHTML = panelHTML.trim();
      const panel = wrap.firstElementChild;
      panel.id = 'panel-' + id;
      if (idx === 0) panel.classList.add('active');
      panelsEl.appendChild(panel);

      panel.querySelectorAll('input[type=range], select').forEach(el =>
        el.addEventListener('input', () => { updateVal(el); relaunch(); })
      );
    });

    if (registry.length > 0) {
      currentId = registry[0].id;
      launchGenerator(registry[0]);
    }
  }

  // ── Переключение вкладки ─────────────────────────────────────────────────

  function activateTab(id) {
    if (id === currentId) return;
    currentId = id;
    document.querySelectorAll('.pattern-card').forEach(c =>
      c.classList.toggle('active', c.dataset.id === id));
    document.querySelectorAll('#generator-panels .panel').forEach(p =>
      p.classList.toggle('active', p.id === 'panel-' + id));
    relaunch();
  }

  function relaunch() {
    const entry = registry.find(e => e.id === currentId);
    if (entry) launchGenerator(entry);
  }

  // ── UI helpers ───────────────────────────────────────────────────────────

  function updateInfo() {
    let segs = 0;
    for (const s of currentStrokes) segs += Math.max(0, s.length - 1);
    const w = +document.getElementById('out-w').value;
    const h = +document.getElementById('out-h').value;
    document.getElementById('iLines').textContent  = currentStrokes.length;
    document.getElementById('iSegs').textContent   = segs.toLocaleString();
    document.getElementById('iSize').textContent   = `${w}×${h}мм`;
    document.getElementById('iStatus').textContent = frozen ? 'заморожено' : 'играет';
  }

  function updateVal(el) {
    const out = document.getElementById('v' + el.id);
    if (!out) return;
    const v = parseFloat(el.value), st = parseFloat(el.step);
    out.textContent = (st >= 1 || Number.isInteger(v)) ? Math.round(v) : v.toFixed(1);
  }

  function updateAllVals() {
    document.querySelectorAll('input[type=range]').forEach(updateVal);
  }

  // ── G-code ───────────────────────────────────────────────────────────────

  function penCmds() {
    const Sd = Math.round(+document.getElementById('pen-dn').value);
    const Su = Math.round(+document.getElementById('pen-up').value);
    return { dn: `M03 S${Sd}`, up: Su > 0 ? `M03 S${Su}` : 'M05' };
  }

  function outputParams() {
    return {
      tW: +document.getElementById('out-w').value,
      tH: +document.getElementById('out-h').value,
      oX: +document.getElementById('out-ox').value,
      oY: +document.getElementById('out-oy').value,
      F:  Math.round(+document.getElementById('pen-feed').value),
    };
  }

  function strokesToGcode(strokes, label) {
    const { tW, tH, oX, oY, F } = outputParams();
    const { dn, up } = penCmds();
    const norm = toPaper(strokes, tW, tH, oX, oY);
    let g = `; ${label} — VG-X4 Writer\n; ${tW}x${tH}мм  X${oX} Y${oY}\nG21\nG90\n`;
    for (const s of norm) {
      if (s.length < 2) continue;
      g += `${up}\nG0 X${s[0][0].toFixed(2)} Y${s[0][1].toFixed(2)}\n${dn}\n`;
      for (let i = 1; i < s.length; i++)
        g += `G1 X${s[i][0].toFixed(2)} Y${s[i][1].toFixed(2)} F${F}\n`;
    }
    g += `${up}\nG0 X0 Y0\n; end\n`;
    return g;
  }

  function bboxGcode() {
    const { tW, tH, oX, oY } = outputParams();
    const { up } = penCmds();
    let g = `; bbox контур\nG21\nG90\n${up}\n`;
    g += `G0 X${oX.toFixed(2)} Y${oY.toFixed(2)}\n`;
    g += `G1 X${(oX+tW).toFixed(2)} Y${oY.toFixed(2)} F3000\n`;
    g += `G1 X${(oX+tW).toFixed(2)} Y${(oY+tH).toFixed(2)} F3000\n`;
    g += `G1 X${oX.toFixed(2)} Y${(oY+tH).toFixed(2)} F3000\n`;
    g += `G1 X${oX.toFixed(2)} Y${oY.toFixed(2)} F3000\n`;
    g += 'G0 X0 Y0\n; end\n';
    return g;
  }

  function penTestGcode() {
    const { dn, up } = penCmds();
    let g = `; тест пера\nG21\nG90\n`;
    for (let i = 0; i < 5; i++) g += `${dn}\nG4 P800\n${up}\nG4 P800\n`;
    return g + 'G0 X0 Y0\n; end\n';
  }

  function dl(content, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type: 'text/plain' }));
    a.download = name;
    a.click();
  }

  // ── DOMContentLoaded ─────────────────────────────────────────────────────

  document.addEventListener('DOMContentLoaded', () => {
    mountGenerators();
    updateAllVals();

    // Общие слайдеры
    document.querySelectorAll(
      '#out-w,#out-h,#out-ox,#out-oy,#pen-dn,#pen-up,#pen-feed'
    ).forEach(el => el.addEventListener('input', () => updateVal(el)));

    // Кнопки
    document.getElementById('btnExport')
      .addEventListener('click', () => {
        if (!frozen && activeP5) freeze();
        dl(strokesToGcode(currentStrokes, currentId), `${currentId}_pattern.nc`);
      });
    document.getElementById('btnBbox')
      .addEventListener('click', () => dl(bboxGcode(), 'bbox_test.nc'));
    document.getElementById('btnPenTest')
      .addEventListener('click', () => dl(penTestGcode(), 'pen_test.nc'));
    document.getElementById('btnRegen')
      .addEventListener('click', relaunch);
    document.getElementById('btnFreeze')
      .addEventListener('click', () => frozen ? unfreeze() : freeze());
  });

  // ── Публичный API ─────────────────────────────────────────────────────────
  window.PLOTTER = { register, rng };

})();