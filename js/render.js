(function () {
  'use strict';

  const Render = {
    palette: {
      skin: '#e0b08c',
      shirt: '#5a7fbf',
      pants: '#4c5563',
      shoes: '#2b2f38',
      head: '#e0b08c',
      torso: '#d8b48f',
      solid: '#3a4a5a',
      solidTop: '#8fb3c9',
      hookpoint: '#ffd24a',
      hook: '#ffd24a',
      rope: '#d9d9d9',
    },

    init(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.resize();
      window.addEventListener('resize', () => this.resize());
    },

    resize() {
      const dpr = window.devicePixelRatio || 1;
      this.canvas.width = this.canvas.clientWidth * dpr;
      this.canvas.height = this.canvas.clientHeight * dpr;
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.w = this.canvas.clientWidth;
      this.h = this.canvas.clientHeight;
    },

    worldToScreen(wx, wy, cam) {
      return {
        x: (wx - cam.x) * cam.scale + this.w / 2,
        y: this.h / 2 - (wy - cam.y) * cam.scale,
      };
    },

    drawFixture(ctx, body, fixture, cam) {
      const shape = fixture.getShape();
      const ud = fixture.getUserData() || {};
      let fill = this.palette[ud.fill] || ud.color || '#888';
      const stroke = ud.stroke || 'rgba(0,0,0,0.4)';
      const bodyPos = body.getPosition();
      const bodyAngle = body.getAngle();

      if (shape.getType() === 'circle') {
        const c = body.getWorldPoint(shape.m_p);
        const p = this.worldToScreen(c.x, c.y, cam);
        const r = shape.m_radius * cam.scale;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(r, 1), 0, Math.PI * 2);
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = stroke;
        ctx.stroke();
        if (ud.kind === 'hookpoint') {
          ctx.strokeStyle = this.palette.hookpoint;
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      } else if (shape.getType() === 'polygon' || shape.getType() === 'chain' || shape.getType() === 'edge') {
        let pts;
        if (shape.getType() === 'polygon') {
          pts = shape.m_vertices.map((v) => {
            const wp = body.getWorldPoint(v);
            const p = this.worldToScreen(wp.x, wp.y, cam);
            return p;
          });
        } else if (shape.getType() === 'edge') {
          pts = [shape.m_vertex1, shape.m_vertex2].map((v) => {
            const wp = body.getWorldPoint(v);
            return this.worldToScreen(wp.x, wp.y, cam);
          });
        } else {
          pts = shape.m_vertices.map((v) => {
            const wp = body.getWorldPoint(v);
            const p = this.worldToScreen(wp.x, wp.y, cam);
            return p;
          });
        }
        if (pts.length < 2) return;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.closePath();
        if (shape.getType() === 'polygon') {
          ctx.fillStyle = fill;
          ctx.fill();
          ctx.lineWidth = 1;
          ctx.strokeStyle = stroke;
          ctx.stroke();
        } else {
          ctx.lineWidth = 3;
          ctx.strokeStyle = fill;
          ctx.stroke();
        }
      }
      void bodyAngle;
      void bodyPos;
    },

    draw(world, cam, extra) {
      const ctx = this.ctx;
      ctx.clearRect(0, 0, this.w, this.h);

      // Background sky gradient
      const g = ctx.createLinearGradient(0, 0, 0, this.h);
      g.addColorStop(0, '#10131a');
      g.addColorStop(1, '#1a2030');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, this.w, this.h);

      // Rope (grapple line)
      if (extra.ropePoints && extra.ropePoints.length === 2) {
        const a = this.worldToScreen(extra.ropePoints[0].x, extra.ropePoints[0].y, cam);
        const b = this.worldToScreen(extra.ropePoints[1].x, extra.ropePoints[1].y, cam);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = this.palette.rope;
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Aim line from gun
      if (extra.gun) {
        const gun = this.worldToScreen(extra.gun.x, extra.gun.y, cam);
        const aim = this.worldToScreen(extra.gun.x + Math.cos(extra.aimAngle) * 0.4, extra.gun.y + Math.sin(extra.aimAngle) * 0.4, cam);
        ctx.beginPath();
        ctx.moveTo(gun.x, gun.y);
        ctx.lineTo(aim.x, aim.y);
        ctx.strokeStyle = '#7a8899';
        ctx.lineWidth = 5;
        ctx.stroke();
      }

      // Bodies
      for (let b = world.getBodyList(); b; b = b.getNext()) {
        for (let f = b.getFixtureList(); f; f = f.getNext()) {
          const fud = f.getUserData() || {};
          // Skip undecorated static geometry (ground, tower sides, walls).
          if (b.isStatic() && !fud.draw) continue;
          this.drawFixture(ctx, b, f, cam);
        }
      }
    },
  };

  window.Render = Render;
})();
