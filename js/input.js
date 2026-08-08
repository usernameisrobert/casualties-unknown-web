(function () {
  'use strict';

  const Input = {
    keys: new Set(),
    pressed: new Set(),
    released: new Set(),
    mouse: { x: 0, y: 0, down: false, clicked: false, released: false },

    init(canvas) {
      window.addEventListener('keydown', (e) => {
        if (e.repeat) return;
        const k = e.key.toLowerCase();
        this.keys.add(k);
        this.pressed.add(k);
        if (['space', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
      });
      window.addEventListener('keyup', (e) => {
        const k = e.key.toLowerCase();
        this.keys.delete(k);
        this.released.add(k);
      });
      window.addEventListener('blur', () => {
        this.keys.clear();
        this.pressed.clear();
        this.released.clear();
        this.mouse.down = false;
      });

      const toLocal = (clientX, clientY) => {
        const rect = canvas.getBoundingClientRect();
        return { x: clientX - rect.left, y: clientY - rect.top };
      };
      window.addEventListener('mousemove', (e) => {
        const p = toLocal(e.clientX, e.clientY);
        this.mouse.x = p.x;
        this.mouse.y = p.y;
      });
      window.addEventListener('mousedown', (e) => {
        const p = toLocal(e.clientX, e.clientY);
        this.mouse.x = p.x;
        this.mouse.y = p.y;
        if (e.button === 0) {
          this.mouse.down = true;
          this.mouse.clicked = true;
        }
      });
      window.addEventListener('mouseup', (e) => {
        if (e.button === 0) {
          this.mouse.down = false;
          this.mouse.released = true;
        }
      });

      // Touch: drag = mouse move, tap = click
      canvas.addEventListener('touchstart', (e) => {
        const t = e.changedTouches[0];
        const p = toLocal(t.clientX, t.clientY);
        this.mouse.x = p.x;
        this.mouse.y = p.y;
        this.mouse.down = true;
        this.mouse.clicked = true;
        e.preventDefault();
      }, { passive: false });
      canvas.addEventListener('touchmove', (e) => {
        const t = e.changedTouches[0];
        const p = toLocal(t.clientX, t.clientY);
        this.mouse.x = p.x;
        this.mouse.y = p.y;
        e.preventDefault();
      }, { passive: false });
      canvas.addEventListener('touchend', () => {
        this.mouse.down = false;
        this.mouse.released = true;
      }, { passive: false });
    },

    down(k) { return this.keys.has(k); },
    hit(k) { return this.pressed.has(k); },
    up(k) { return this.released.has(k); },

    endFrame() {
      this.pressed.clear();
      this.released.clear();
      this.mouse.clicked = false;
      this.mouse.released = false;
    },
  };

  window.Input = Input;
})();
