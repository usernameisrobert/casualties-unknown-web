(function () {
  'use strict';

  const WorldBuilder = {
    build(world) {
      const solid = { kind: 'solid' };

      const addBox = (x, y, hw, hh, angle, extra) => {
        const body = world.createBody({
          type: 'static',
          position: planck.Vec2(x, y),
          angle: angle || 0,
        });
        body.createFixture(planck.Box(hw, hh), {
          density: 0,
          friction: 0.7,
          restitution: 0.05,
          userData: Object.assign({}, solid, extra),
        });
        return body;
      };

      // Main ground strip (top at y = 0)
      addBox(0, -1.5, 60, 1.5);
      // Raised ledge on the left
      addBox(-34, 1.6, 6, 1.6);
      // Raised ledge on the right
      addBox(34, 2.6, 8, 2.6);

      // Interior platforms with gaps to fall through
      addBox(-22, 6, 5, 0.35, 0, { draw: true });
      addBox(-12, 9, 5, 0.35, 0, { draw: true });
      addBox(-2, 6, 5, 0.35, 0, { draw: true });
      addBox(8, 11, 5, 0.35, 0, { draw: true });
      addBox(18, 8, 5, 0.35, 0, { draw: true });
      addBox(28, 12, 6, 0.35, 0, { draw: true });

      // Tall tower on the right for high swings
      addBox(46, 8, 3, 8);
      addBox(46, 16.5, 3.5, 0.5, 0, { draw: true });

      // Side walls
      addBox(-61, 10, 1, 60);
      addBox(61, 10, 1, 60);

      // Decorative HookPoint markers (the hook can latch onto any solid,
      // these just mark good swing spots)
      const hookPoints = [
        [-34, 4.5],
        [-2, 9.5],
        [8, 14.5],
        [28, 15.5],
        [46, 18.5],
        [18, 11.5],
      ];
      hookPoints.forEach(([x, y]) => {
        const body = world.createBody({
          type: 'static',
          position: planck.Vec2(x, y),
          userData: { draw: true },
        });
        body.createFixture(planck.Circle(0.18), {
          density: 0,
          userData: { kind: 'hookpoint' },
        });
      });

      return { spawn: { x: 0, y: 8 } };
    },
  };

  window.WorldBuilder = WorldBuilder;
})();
