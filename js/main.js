(function () {
  'use strict';

  const V2 = (x, y) => planck.Vec2(x, y);

  const canvas = document.getElementById('game');
  Render.init(canvas);
  Input.init(canvas);

  const world = new planck.World(V2(0, -10));
  const level = WorldBuilder.build(world);
  const ragdoll = buildRagdoll(world);
  const player = createPlayer(world, ragdoll);
  const grapple = createGrapple(world);

  const DT = 1 / 60;
  const cam = { x: 0, y: 0, scale: 45 };

  // ---------------------------------------------------------------- utils
  function screenToWorld(sx, sy) {
    return {
      x: (sx - Render.w / 2) / cam.scale + cam.x,
      y: (Render.h / 2 - sy) / cam.scale + cam.y,
    };
  }

  function playerCenter() {
    const t = player.P.torso.getPosition();
    const h = player.P.head.getPosition();
    const f1 = player.P.footF.getPosition();
    const f2 = player.P.footB.getPosition();
    return {
      x: (t.x + h.x + f1.x + f2.x) / 4,
      y: (t.y + h.y + f1.y + f2.y) / 4,
    };
  }

  function gunPos() {
    const t = player.P.torso.getPosition();
    const dir = V2(Math.cos(player.aimAngle), Math.sin(player.aimAngle));
    return V2(t.x + dir.x * 0.55, t.y + dir.y * 0.55);
  }

  function updateCamera() {
    const c = playerCenter();
    const k = 1 - Math.pow(0.002, DT);
    cam.x += (c.x - cam.x) * k;
    cam.y += (c.y - cam.y) * k;
  }

  function resetPlayer() {
    player.reset(level.spawn.x, level.spawn.y);
    if (grapple.release) grapple.release();
  }

  resetPlayer();

  // ------------------------------------------------------------- fixed step
  function fixedStep() {
    // Reset / respawn
    if (Input.hit('r')) resetPlayer();
    const tPos = player.P.torso.getPosition();
    if (tPos.y < -25) resetPlayer();

    // Look at mouse
    const mouseWorld = screenToWorld(Input.mouse.x, Input.mouse.y);
    const aimAngle = Math.atan2(
      mouseWorld.y - tPos.y,
      mouseWorld.x - tPos.x
    );
    player.aimAngle = aimAngle;
    player.updateLook(aimAngle);

    // Click to swing: fire hook, or yank + release if already latched
    if (Input.mouse.clicked) {
      if (grapple.state === 'latched') {
        grapple.yank();
      } else {
        grapple.fire(player, aimAngle);
      }
    }

    player.fixedUpdate(DT);
    grapple.update(DT);

    world.step(DT, 8, 3);
  }

  // ----------------------------------------------------------------- frame
  let last = performance.now();
  let acc = 0;

  function frame(now) {
    requestAnimationFrame(frame);

    const raw = Math.min(now - last, 100) / 1000;
    last = now;
    acc += raw;
    let steps = 0;
    while (acc >= DT && steps < 5) {
      fixedStep();
      acc -= DT;
      steps++;
    }

    updateCamera();

    // Crosshair follows the pointer
    const ch = document.getElementById('crosshair');
    ch.style.left = Input.mouse.x + 'px';
    ch.style.top = Input.mouse.y + 'px';
    ch.style.display = Input.mouse.down ? 'none' : 'block';

    // State HUD
    document.getElementById('state').textContent =
      'mode: ' + player.mode +
      ' | grounded: ' + (player.grounded ? 'yes' : 'no') +
      ' | hook: ' + grapple.state;

    // Render
    Render.draw(world, cam, {
      ropePoints: grapple.ropePoints(),
      gun: gunPos(),
      aimAngle: player.aimAngle,
    });

    Input.endFrame();
  }

  requestAnimationFrame(frame);
})();
