(function () {
  'use strict';

  const V2 = (x, y) => planck.Vec2(x, y);
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

  /**
   * Standing mode reproduces the real Body.FixedUpdate movement:
   *  - the torso is the only simulated body (box 1.6 x 5.0);
   *  - horizontal drive is AddForce(actualMoveForce) with velocity clamped to
   *    actualMaxSpeed while grounded;
   *  - jumps set velocity.y = actualJumpSpeed with a variable height: letting
   *    go of jump while rising switches gravityScale to 2.5 (snappy fall);
   *  - grounded is a down-cast from the torso bottom (like the game's BoxCast
   *    of the collider against the "Ground" layer).
   * Ragdoll mode hands control back to the passive limb chain.
   */
  function createPlayer(world, ragdoll) {
    const P = ragdoll.P;
    const player = {
      ragdoll,
      P,
      mode: null,
      grounded: false,
      airTime: 0,
      moveDir: { x: 0, y: 0 },
      aimAngle: 0,
      legSpeedMult: 1,
      jumpCooldown: 0,
      endedJump: false,
      // contact filter: ignore the player's own bodies and sensors
      isSolid: (fixture) => {
        const b = fixture.getBody();
        const ud = b.getUserData();
        if (ud && (ud.player || ud.hook)) return false;
        return !fixture.isSensor();
      },
    };

    for (const b in P) P[b].setUserData({ player: true });

    // ---------------------------------------------------------- physics utils
    // Closest ray hit in direction (dx,dy) from (x,y); returns {point,normal,fraction}
    function ray(x, y, dx, dy, pred) {
      let best = null;
      world.rayCast(V2(x, y), V2(x + dx, y + dy), (fixture, point, normal, fraction) => {
        if (pred && !pred(fixture)) return -1;
        if (best && fraction > best.fraction) return -1;
        best = { point: { x: point.x, y: point.y }, normal: { x: normal.x, y: normal.y }, fraction };
        return fraction;
      });
      return best;
    }

    // Box-cast down from the torso bottom (mimics Body.col against "Ground").
    function groundHit() {
      const t = P.torso.getPosition();
      let hit = null;
      for (const ox of [-0.7, 0, 0.7]) {
        const r = ray(t.x + ox, t.y - 2.5, 0, -0.35, player.isSolid);
        if (r && (!hit || r.fraction < hit.fraction)) hit = r;
      }
      return hit;
    }

    function wallHit(side) {
      const t = P.torso.getPosition();
      const r = ray(t.x + side * 0.8, t.y, side * 0.25, 0, player.isSolid);
      return r ? true : false;
    }

    // ---------------------------------------------------------------- modes
    player.setMode = function (mode) {
      if (player.mode === mode) return;
      player.mode = mode;
      if (mode === 'standing') {
        ragdoll.setStanding();
      } else {
        ragdoll.setRagdoll();
        // carry the torso's motion into the newly simulated limbs
        const v = P.torso.getLinearVelocity();
        for (const k in P) {
          if (k === 'torso') continue;
          P[k].setLinearVelocity(V2(v.x, v.y));
        }
      }
    };

    player.toggleRagdoll = function () {
      player.setMode(player.mode === 'standing' ? 'ragdoll' : 'standing');
    };

    // ---------------------------------------------------------------- look
    player.updateLook = function (aimAngle) {
      player.aimAngle = aimAngle;
    };

    // ----------------------------------------------------------------- IK
    // Leg chain geometry (from the scene's joint anchors, torso-local, y up):
    //   hip  = (-0.129, -0.043); thigh L1 = 0.976; crus L2 = 0.862;
    //   foot-local ankle anchor = (0.21, 0.51); foot half height = 0.6875.
    const HIP = { x: -0.129, y: -0.043 };
    const L1 = 0.976, L2 = 0.862;
    const FOOT_ANCHOR = { x: 0.21, y: 0.51 };
    const FOOT_HH = 0.6875;

    // 2-bone IK for the leg, picking the knee that points along `facing`.
    function solveLeg(hx, hy, fx, fy, facing) {
      const dx = fx - hx, dy = fy - hy;
      let d = Math.sqrt(dx * dx + dy * dy);
      if (d > L1 + L2 - 0.02) d = L1 + L2 - 0.02;
      if (d < 0.001) d = 0.001;
      const ux = dx / d, uy = dy / d;
      const a = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
      const k1x = hx + (ux * Math.cos(a) - uy * Math.sin(a)) * L1;
      const k1y = hy + (uy * Math.cos(a) + ux * Math.sin(a)) * L1;
      const k2x = hx + (ux * Math.cos(a) + uy * Math.sin(a)) * L1;
      const k2y = hy + (uy * Math.cos(a) - ux * Math.sin(a)) * L1;
      const pick1 = k1x * facing >= k2x * facing;
      return pick1 ? { kx: k1x, ky: k1y } : { kx: k2x, ky: k2y };
    }

    function poseLeg(chain, hip, foot) {
      const facing = player.facing;
      const k = solveLeg(hip.x, hip.y, foot.x, foot.y, facing);
      const tx = (hip.x + k.kx) / 2, ty = (hip.y + k.ky) / 2;
      const tAngle = Math.atan2(hip.y - k.ky, hip.x - k.kx);
      const cx = (k.kx + foot.x) / 2, cy = (k.ky + foot.y) / 2;
      const cAngle = Math.atan2(k.ky - foot.y, k.kx - foot.x);
      P['thigh' + chain].setTransform(V2(tx, ty), tAngle);
      P['crus' + chain].setTransform(V2(cx, cy), cAngle);
      P['foot' + chain].setTransform(V2(foot.x - FOOT_ANCHOR.x, foot.y - FOOT_ANCHOR.y), 0);
    }

    // ------------------------------------------------------------ standing pose
    let walkPhase = 0;
    let accelRot = 0;
    let lastVelX = 0;

    function poseStanding(dt) {
      const t = P.torso.getPosition();
      const a = P.torso.getAngle();
      const ca = Math.cos(a), sa = Math.sin(a);
      const R = (x, y) => V2(t.x + ca * x - sa * y, t.y + sa * x + ca * y);

      const thorax = R(0, 1.25);
      const thoraxA = a;
      P.thorax.setTransform(thorax, thoraxA);
      P.abdomen.setTransform(R(0, 0.25), a);

      // head looks toward the aim (small clamp so it can't fully invert)
      const lookRel = clamp(ragdoll.wrapAngle(player.aimAngle - a), -0.6, 0.6);
      P.head.setTransform(R(0, 2.5), a + lookRel);

      // arms reach toward the aim (two-handed gun grip look)
      const dx = Math.cos(player.aimAngle), dy = Math.sin(player.aimAngle);
      const shx = -0.118, shy = 1.386;
      const shoulder = R(shx, shy);
      for (const s of ['F', 'B']) {
        P['upArm' + s].setTransform(V2(shoulder.x + dx * 0.5, shoulder.y + dy * 0.5), player.aimAngle);
        P['downArm' + s].setTransform(V2(shoulder.x + dx * 1.25, shoulder.y + dy * 1.25), player.aimAngle);
        P['hand' + s].setTransform(V2(shoulder.x + dx * 1.68, shoulder.y + dy * 1.68), player.aimAngle);
      }

      // legs: feet planted / walking
      const vel = P.torso.getLinearVelocity();
      const speedNorm = clamp(Math.abs(vel.x) / 25, 0, 1);
      const moving = player.grounded && Math.abs(player.moveDir.x) > 0 && speedNorm > 0.05;
      if (moving) walkPhase += dt * (2.5 + 6.5 * speedNorm);
      const groundY = t.y - 2.5;
      const ankleY = groundY + FOOT_HH + FOOT_ANCHOR.y;

      for (const side of ['F', 'B']) {
        const hip = R(HIP.x, HIP.y);
        const ph = walkPhase + (side === 'F' ? 0 : Math.PI);
        const swing = Math.sin(ph);
        const lift = Math.max(0, Math.sin(ph - Math.PI / 2));
        const fx = hip.x + swing * 0.55 * speedNorm;
        const fy = ankleY + lift * 0.5;
        poseLeg(side, hip, { x: fx, y: fy });
      }
    }

    // ----------------------------------------------------------------- physics
    function fixedPhysics(dt) {
      const torso = P.torso;
      const vel = torso.getLinearVelocity();
      const mass = torso.getMass();

      // --- grounded / wall slide / coyote ---
      const gh = groundHit();
      player.grounded = !!gh;
      if (player.grounded) player.airTime = 0;
      else player.airTime += dt;

      const slidingRight = player.moveDir.x > 0 && wallHit(1);
      const slidingLeft = player.moveDir.x < 0 && wallHit(-1);
      const forceWalk = Input.down('shift');
      const slippery = false;
      const legSpeedMult = player.legSpeedMult;

      // --- actual speeds (healthy body => all multipliers 1) ---
      const actualMaxSpeed = legSpeedMult * 25 * (forceWalk ? 0.5 : 1);
      const actualMoveForce = 4000 * legSpeedMult * (forceWalk ? 0.5 : 1);
      const actualJumpSpeed = legSpeedMult * 26 * clamp(1.45 - 0, 0, 1);
      const actualWallSlideSlowdown = 0.1;

      // --- variable jump gravity (Body::FixedUpdate IL_000b-IL_008c) ---
      if (player.grounded && vel.y < 1) player.endedJump = false;
      let gScale = 1;
      if (vel.y > 0 && player.endedJump && player.moveDir.y !== 1 && vel.y <= 26) gScale = 2.5;
      if (gScale !== 1) {
        torso.applyForceToCenter(V2(0, -mass * 9.81 * (gScale - 1)), true);
      }

      // --- horizontal drive (IL_0091+) ---
      if (vel.x < actualMaxSpeed && player.moveDir.x > 0) {
        torso.applyForceToCenter(V2(actualMoveForce, 0), true);
      }
      if (vel.x > -actualMaxSpeed && player.moveDir.x < 0) {
        torso.applyForceToCenter(V2(-actualMoveForce, 0), true);
      }
      if (player.grounded) {
        if (vel.x > actualMaxSpeed) torso.setLinearVelocity(V2(actualMaxSpeed, vel.y));
        else if (vel.x < -actualMaxSpeed) torso.setLinearVelocity(V2(-actualMaxSpeed, vel.y));
      }

      // --- slope stick (IL_01b5): push against the ground normal ---
      if (player.grounded && gh && Math.abs(gh.normal.x) > 0.01) {
        let nx = gh.normal.x;
        if (player.moveDir.x < 0 && nx < 0) nx = 0;
        if (player.moveDir.x > 0 && nx > 0) nx = 0;
        torso.applyForceToCenter(V2(-nx * mass * 52.5, Math.abs(nx) * mass * 22.5), true);
      }

      // --- turning slowdown (IL_0282): brake when input opposes velocity ---
      if (!slippery && player.moveDir.x !== 0) {
        const opposing =
          (player.moveDir.x > 0 && vel.x < 0) || (player.moveDir.x < 0 && vel.x > 0);
        if (opposing) {
          const damp = player.grounded
            ? 1 - 0.2 * legSpeedMult
            : 1 - 0.2 * 0.5 * legSpeedMult;
          torso.setLinearVelocity(V2(vel.x * damp, vel.y));
        }
      }

      // --- wall slide (IL_0384) ---
      if ((slidingLeft || slidingRight) && vel.y < 0 && !slippery) {
        torso.setLinearVelocity(V2(vel.x, vel.y * (1 - actualWallSlideSlowdown)));
      }

      // --- jump (Body::Jump) ---
      player.jumpCooldown -= dt;
      if (
        Input.hit(' ') &&
        player.jumpCooldown <= 0 &&
        !forceWalk &&
        (player.grounded || player.airTime <= 0.11)
      ) {
        player.jumpCooldown = 0.25;
        torso.setLinearVelocity(V2(vel.x, actualJumpSpeed));
        player.grounded = false;
      }

      // --- torso stays upright while standing (like the game's frozen RB) ---
      const accelTarget = (lastVelX - vel.x) * 0.0025;
      accelRot += (accelTarget - accelRot) * Math.min(1, dt * 5);
      torso.setTransform(V2(torso.getPosition().x, torso.getPosition().y), accelRot);
      torso.setAngularVelocity(0);
      lastVelX = vel.x;
    }

    player.fixedUpdate = function (dt) {
      if (Input.hit('x')) player.toggleRagdoll();

      // --- input ---
      let ix = 0, iy = 0;
      if (Input.down('a') || Input.down('arrowleft')) ix -= 1;
      if (Input.down('d') || Input.down('arrowright')) ix += 1;
      if (Input.down('w') || Input.down('arrowup')) iy += 1;
      if (Input.down('s') || Input.down('arrowdown')) iy -= 1;
      player.moveDir.x = ix;
      player.moveDir.y = iy;

      // facing follows the mouse like the game's isRight
      player.facing = player.aimAngle > Math.PI / 2 || player.aimAngle < -Math.PI / 2 ? -1 : 1;

      // --- jump release (sets endedJump for the variable-height arc) ---
      const spaceDown = Input.down(' ');
      if (player._spaceWasDown && !spaceDown) player.endedJump = true;
      player._spaceWasDown = spaceDown;

      if (player.mode !== 'standing') {
        return;
      }

      fixedPhysics(dt);
      poseStanding(dt);
    };

    player.reset = function (x, y) {
      player.jumpCooldown = 0;
      player.endedJump = false;
      player.airTime = 0;
      player.grounded = false;
      player._spaceWasDown = false;
      player.setMode('standing');
      ragdoll.setPosition(x, y);
      ragdoll.setLinearVelocities(0, 0);
      ragdoll.setAngularVelocities(0);
      ragdoll.poseAroundTorso();
    };

    return player;
  }

  window.createPlayer = createPlayer;
})();
