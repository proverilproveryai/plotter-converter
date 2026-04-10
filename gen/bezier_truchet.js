PLOTTER.register('truchet', 'bezier truchet', `
<div class="panel">
  <div class="section-label">Bezier Truchet</div>
  <div class="param-group">
    <select id="bt-type">
      <option value="0">quad</option>
      <option value="1" selected>double quad</option>
      <option value="2">double quad / brick</option>
      <option value="3">double triangle</option>
      <option value="4">hexagon</option>
    </select>
    <div class="param"><label>scale</label><span class="val" id="vbt-scale">12</span></div>
    <input type="range" id="bt-scale" min="4" max="30" step="1" value="12">
    <div class="param"><label>line width</label><span class="val" id="vbt-lw">0.40</span></div>
    <input type="range" id="bt-lw" min="0.1" max="0.4" step="0.01" value="0.4">
    <div class="param"><label>curviness</label><span class="val" id="vbt-curv">0.95</span></div>
    <input type="range" id="bt-curv" min="0" max="1" step="0.01" value="0.95">
    <div class="param"><label>inner lines</label><span class="val" id="vbt-inner">2</span></div>
    <input type="range" id="bt-inner" min="0" max="9" step="1" value="2">
    <div class="param"><label>line gradient</label><span class="val" id="vbt-grad">0.0</span></div>
    <input type="range" id="bt-grad" min="-1" max="1" step="0.01" value="0">
  </div>
</div>
`, (p) => {
  p.setup = () => {
    const type         = +document.getElementById('bt-type').value;
    const scale        = +document.getElementById('bt-scale').value;
    const lineWidth    = +document.getElementById('bt-lw').value;
    const curviness    = +document.getElementById('bt-curv').value;
    const innerLines   = +document.getElementById('bt-inner').value;
    const lineWGradient= +document.getElementById('bt-grad').value;

    p.background(20);
    p.stroke(96, 200, 240);
    p.strokeWeight(0.7);
    p.noFill();

    // ── Координатное преобразование ──────────────────────────────────────
    // TurtleToy: canvas ±100, центр в 0,0
    // наш canvas: CW×CH, центр в CW/2, CH/2
    const cx0 = p.width  / 2;
    const cy0 = p.height / 2;
    const sc  = Math.min(p.width, p.height) / 220;

    function toCanvas(x, y) {
      return [cx0 + x * sc, cy0 + y * sc];
    }

    // ── Turtle-совместимый объект ────────────────────────────────────────
    // jump = перо вверх (запомнить позицию)
    // goto = перо вниз (нарисовать линию)
    let _jx = 0, _jy = 0;
    const turtle = {
      jump(pt) { _jx = pt[0]; _jy = pt[1]; },
      goto(pt) {
        const [x0, y0] = toCanvas(_jx, _jy);
        const [x1, y1] = toCanvas(pt[0], pt[1]);
        p.line(x0, y0, x1, y1);
        _jx = pt[0]; _jy = pt[1];
      }
    };

    // ── Polygons (polygon clipping) ──────────────────────────────────────
    function Polygons() {
      const polygonList = [];
      const Polygon = class {
        constructor() { this.cp = []; this.dp = []; this.aabb = []; }
        addPoints(...points) {
          let xmin=1e5, xmax=-1e5, ymin=1e5, ymax=-1e5;
          (this.cp = [...this.cp, ...points]).forEach(p => {
            xmin=Math.min(xmin,p[0]); xmax=Math.max(xmax,p[0]);
            ymin=Math.min(ymin,p[1]); ymax=Math.max(ymax,p[1]);
          });
          this.aabb = [(xmin+xmax)/2,(ymin+ymax)/2,(xmax-xmin)/2,(ymax-ymin)/2];
        }
        addSegments(...points) { points.forEach(p => this.dp.push(p)); }
        addOutline() {
          for (let i=0,l=this.cp.length; i<l; i++)
            this.dp.push(this.cp[i], this.cp[(i+1)%l]);
        }
        draw(t) {
          for (let i=0,l=this.dp.length; i<l; i+=2)
            t.jump(this.dp[i]), t.goto(this.dp[i+1]);
        }
        addHatching(a, d) {
          const tp = new Polygon();
          tp.cp.push([-1e5,-1e5],[1e5,-1e5],[1e5,1e5],[-1e5,1e5]);
          const dx=Math.sin(a)*d, dy=Math.cos(a)*d;
          const cx=Math.sin(a)*200, cy=Math.cos(a)*200;
          for (let i=0.5; i<150/d; i++) {
            tp.dp.push([dx*i+cy,dy*i-cx],[dx*i-cy,dy*i+cx]);
            tp.dp.push([-dx*i+cy,-dy*i-cx],[-dx*i-cy,-dy*i+cx]);
          }
          tp.boolean(this, false);
          this.dp = [...this.dp, ...tp.dp];
        }
        inside(pt) {
          let int=0;
          for (let i=0,l=this.cp.length; i<l; i++)
            if (this.segment_intersect(pt,[0.1,-1000],this.cp[i],this.cp[(i+1)%l])) int++;
          return int&1;
        }
        boolean(p, diff=true) {
          if (Math.abs(this.aabb[0]-p.aabb[0])-(p.aabb[2]+this.aabb[2])>=0 &&
              Math.abs(this.aabb[1]-p.aabb[1])-(p.aabb[3]+this.aabb[3])>=0)
            return this.dp.length>0;
          const ndp=[];
          for (let i=0,l=this.dp.length; i<l; i+=2) {
            const ls0=this.dp[i], ls1=this.dp[i+1];
            const int=[];
            for (let j=0,cl=p.cp.length; j<cl; j++) {
              const pint=this.segment_intersect(ls0,ls1,p.cp[j],p.cp[(j+1)%cl]);
              if (pint!==false) int.push(pint);
            }
            if (int.length===0) {
              if (diff===!p.inside(ls0)) ndp.push(ls0,ls1);
            } else {
              int.push(ls0,ls1);
              const cmpx=ls1[0]-ls0[0], cmpy=ls1[1]-ls0[1];
              int.sort((a,b)=>(a[0]-ls0[0])*cmpx+(a[1]-ls0[1])*cmpy-
                               (b[0]-ls0[0])*cmpx-(b[1]-ls0[1])*cmpy);
              for (let j=0; j<int.length-1; j++) {
                if ((int[j][0]-int[j+1][0])**2+(int[j][1]-int[j+1][1])**2>=0.001) {
                  if (diff===!p.inside([(int[j][0]+int[j+1][0])/2,(int[j][1]+int[j+1][1])/2]))
                    ndp.push(int[j],int[j+1]);
                }
              }
            }
          }
          return (this.dp=ndp).length>0;
        }
        segment_intersect(l1p1,l1p2,l2p1,l2p2) {
          const d=(l2p2[1]-l2p1[1])*(l1p2[0]-l1p1[0])-(l2p2[0]-l2p1[0])*(l1p2[1]-l1p1[1]);
          if (d===0) return false;
          const n_a=(l2p2[0]-l2p1[0])*(l1p1[1]-l2p1[1])-(l2p2[1]-l2p1[1])*(l1p1[0]-l2p1[0]);
          const n_b=(l1p2[0]-l1p1[0])*(l1p1[1]-l2p1[1])-(l1p2[1]-l1p1[1])*(l1p1[0]-l2p1[0]);
          const ua=n_a/d, ub=n_b/d;
          if (ua>=0&&ua<=1&&ub>=0&&ub<=1)
            return [l1p1[0]+ua*(l1p2[0]-l1p1[0]),l1p1[1]+ua*(l1p2[1]-l1p1[1])];
          return false;
        }
      };
      return {
        list: () => polygonList,
        create: () => new Polygon(),
        draw: (turtle, poly, addToVisList=true) => {
          for (let j=0; j<polygonList.length && poly.boolean(polygonList[j]); j++);
          poly.draw(turtle);
          if (addToVisList) polygonList.push(poly);
        }
      };
    }

    // ── Tile geometry ────────────────────────────────────────────────────
    function generateTileFactory(t) {
      switch(t) {
        case 0: return (x,y) => ({
          center:[x,y], lineWidth:1,
          points:[[[0,.5],[0,-1]],[[0,-.5],[0,1]],[[.5,0],[-1,0]],[[ -.5,0],[1,0]]]
        });
        case 1: return (x,y) => ({
          center:[x,y], lineWidth:.5,
          points:[[[.25,.5],[0,-1]],[[.25,-.5],[0,1]],[[.5,.25],[-1,0]],[[ -.5,.25],[1,0]],
                  [[-.25,.5],[0,-1]],[[-.25,-.5],[0,1]],[[.5,-.25],[-1,0]],[[ -.5,-.25],[1,0]]]
        });
        case 2: return (x,y) => ({
          center:[x+(y%2===0?.5:0),y], lineWidth:.5,
          points:[[[.25,.5],[0,-1]],[[.25,-.5],[0,1]],[[.5,.25],[-1,0]],[[ -.5,.25],[1,0]],
                  [[-.25,.5],[0,-1]],[[-.25,-.5],[0,1]],[[.5,-.25],[-1,0]],[[ -.5,-.25],[1,0]]]
        });
        case 3: return (x,y) => {
          const h=Math.sqrt(3)/4;
          let pts=[[[-.25,-h],[0,1]],[[.25,-h],[0,1]],
                   [[-1/3,-h/3],[2*h,-.5]],[[-1/6,h/3],[2*h,-.5]],
                   [[1/3,-h/3],[-2*h,-.5]],[[1/6,h/3],[-2*h,-.5]]];
          if (x%2!==0) pts=pts.map(p=>[[p[0][0],-p[0][1]],[p[1][0],-p[1][1]]]);
          return { center:[x*.5+(y%2===0?.5:0),y*h*2], lineWidth:.35, points:pts };
        };
        case 4: return (x,y) => {
          const h=Math.sqrt(3)/4;
          return {
            center:[x*.75, y*2*h+(x%2!==0?0:h)], lineWidth:.6,
            points:[[[0,-h],[0,1]],[[0,h],[0,-1]],
                    [[-3/8,-h/2],[2*h,.5]],[[-3/8,h/2],[2*h,-.5]],
                    [[3/8,-h/2],[-2*h,.5]],[[3/8,h/2],[-2*h,-.5]]]
          };
        };
      }
    }

    const generateTile = generateTileFactory(type);

    // ── Draw tile ────────────────────────────────────────────────────────
    function drawTile(t, tile) {
      if (Math.abs(scale*tile.center[0])>100+scale ||
          Math.abs(scale*tile.center[1])>100+scale) return;

      const polys = new Polygons();
      const lw    = lineWidth * tile.lineWidth;

      const ts  = pt => [scale*(pt[0]+tile.center[0]), scale*(pt[1]+tile.center[1])];
      const add = (a,b) => [a[0]+b[0],a[1]+b[1]];
      const sub = (a,b) => [a[0]-b[0],a[1]-b[1]];
      const scl = (a,b) => [a[0]*b,a[1]*b];
      const dst = (a,b) => Math.sqrt((a[0]-b[0])**2+(a[1]-b[1])**2);
      const bez = (p0,p1,p2,p3,t) => {
        const k=1-t;
        return [k*k*k*p0[0]+3*k*k*t*p1[0]+3*k*t*t*p2[0]+t*t*t*p3[0],
                k*k*k*p0[1]+3*k*k*t*p1[1]+3*k*t*t*p2[1]+t*t*t*p3[1]];
      };

      const addBezier = (poly, p0, d0, p1, d1, dist, asEdge, asLine) => {
        const dist0 = dist*(ts(p0)[0]/200*-lineWGradient+1-.5*Math.abs(lineWGradient));
        const dist1 = dist*(ts(p1)[0]/200*-lineWGradient+1-.5*Math.abs(lineWGradient));
        const sp  = sub(p0, scl([d0[1],-d0[0]], dist0));
        const ep  = add(p1, scl([d1[1],-d1[0]], dist1));
        const crv = curviness*(dst(sp,ep)**(2/3))*tile.lineWidth;
        const sc2 = add(sp, scl(d0, crv));
        const ec  = add(ep, scl(d1, crv));
        const points=[];
        for (let i=0,steps=10; i<=steps; i++) points.push(ts(bez(sp,sc2,ec,ep,i/steps)));
        if (asEdge) poly.addPoints(...points);
        if (asLine) for (let i=0,steps=10; i<steps; i++) poly.addSegments(points[i],points[i+1]);
      };

      const pts = tile.points.sort(()=>Math.random()-.5);
      for (let i=0; i<pts.length; i+=2) {
        const s=pts[i], e=pts[i+1], l=polys.create();
        addBezier(l,s[0],s[1],e[0],e[1],lw,true,true);
        addBezier(l,e[0],e[1],s[0],s[1],lw,true,true);
        for (let j=0; j<innerLines; j++)
          addBezier(l,e[0],e[1],s[0],s[1],2*lw*(j+1)/(innerLines+1)-lw,false,true);
        polys.draw(t, l);
      }
    }

    // ── Main loop ────────────────────────────────────────────────────────
    const s = (200/scale|0)+2;
    for (let i=0; i<s*s*4; i++) {
      const y = Math.floor(i/(s*2))-s;
      const x = (i%(s*2))-s;
      drawTile(turtle, generateTile(x, y));
    }

    p.noLoop();
  };
});
