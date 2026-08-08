(function () {
  'use strict';

  const V2 = (x, y) => planck.Vec2(x, y);

  function createPlayer(world, ragdoll) {
    const P = ragdoll.P;
    const J = ragdoll.J;
    const player = {
      ragdoll,
      P,
      mode: 'standing',
      grounded: false,
      airTime: 0,
      moveDir: { x: 0, y: 0 },
      aimAngle: 0,

      // Tuning (loosely mirrors Body.moveForce / maxSpeed / jumpSpeed)
      maxSpeed: 8,
      moveForceK: 9,
      airControl: 0.55,
      jumpSpeed: 13,
      jumpCooldown: 0,

      // Contact tracking for grounded detection
      _footContacts: new Set(),
    };

    // ---- grounded via foot contacts --------------------------------
    const isFoot = (f) => {
      const ud = f.getUserData();
      return !!(ud && ud.foot);
    };
    const isPlayerBody = (b) => {
      const ud = b.getUserData();
      return !!(ud && ud.player);
    };
    for (const b in P) {
      P[b].setUserData({ player: true });
    }

    world.on('begin-contact', (contact) => {
      const fA = contact.getFixtureA();
      const fB = contact.getFixtureB();
      const bA = fA.getBody();
      const bB = fB.getBody();
      if (isFoot(fA) && !isPlayerBody(bB)) player._footContacts.add(contact);
      if (isFoot(fB) && !isPlayerBody(bA)) player._footContacts.add(contact);
    });
    world.on('end-contact', (contact) => {
      player._footContacts.delete(contact);
    });

    player.setMode = function (mode) {
      if (player.mode === mode) return;
      player.mode = mode;
      if (mode === 'standing') {
        ragdoll.setMotorsEnabled(true);
        P.torso.setLinearDamping(0.6);
        P.torso.setAngularDamping(1.2);
      } else {
        ragdoll.setMotorsEnabled(false);
        P.torso.setLinearDamping(0.1);
        P.torso.setAngularDamping(0.05);
      }
    };

    player.toggleRagdoll = function () {
      player.setMode(player.mode === 'standing' ? 'ragdoll' : 'standing');
    };

    // Aim the head + both arms at the mouse.
    player.updateLook = function (aimAngle) {
      player.aimAngle = aimAngle;
      if (player.mode !== 'standing') return;
      const torsoAngle = P.torso.getAngle();
      let rel = ragdoll.wrapAngle(aimAngle - torsoAngle);

      // Head follows the mouse (clamped so it can't fully invert).
      ragdoll.setJointTarget(J.neck, Math.max(-1.3, Math.min(1.3, rel)), 8, 8);

      // Both arms reach toward the mouse.
      const armTarget = Math.max(-2.4, Math.min(2.4, rel));
      ragdoll.setJointTarget(J.shoulderL, armTarget, 6, 10);
      ragdoll.setJointTarget(J.shoulderR, armTarget, 6, 10);
      ragdoll.setJointTarget(J.elbowL, 0.5, 4, 8);
      ragdoll.setJointTarget(J.elbowR, 0.5, 4, 8);
    };

    player.fixedUpdate = function (dt) {
      player.jumpCooldown -= dt;

      // --- grounded / air time ---
      const wasGrounded = player.grounded;
      player.grounded = player._footContacts.size > 0;
      if (player.grounded) player.airTime = 0;
      else player.airTime += dt;

      // --- ragdoll toggle (works in both modes) ---
      if (Input.hit('x')) player.toggleRagdoll();

      if (player.mode !== 'standing') {
        // Passive ragdoll: keep zeroing no forces. Just let physics run.
        return;
      }

      // --- input ---
      let ix = 0, iy = 0;
      if (Input.down('a') || Input.down('arrowleft')) ix -= 1;
      if (Input.down('d') || Input.down('arrowright')) ix += 1;
      if (Input.down('w') || Input.down('arrowup')) iy += 1;
      if (Input.down('s') || Input.down('arrowdown')) iy -= 1;
      player.moveDir.x = ix;
      player.moveDir.y = iy;

      // --- walking / drift ---
      const torso = P.torso;
      const vel = torso.getLinearVelocity();
      const mass = torso.getMass();

      const mx = ix, my = iy;
      const len = Math.sqrt(mx * mx + my * my);
      let tx = 0, ty = 0;
      if (len > 0) {
        tx = (mx / len) * player.maxSpeed;
        ty = (my / len) * player.maxSpeed * 0.35; // vertical input is weak like the source
      }
      const control = player.grounded ? 1 : player.airControl;
      // Vertical air control is kept tiny so gravity still pulls the player down.
      const vControl = player.grounded ? 1 : iy !== 0 ? 0.35 : 0.05;
      const fx = (tx - vel.x) * mass * player.moveForceK * control;
      const fy = (ty - vel.y) * mass * player.moveForceK * vControl;
      const fMax = mass * 120;
      torso.applyForceToCenter(V2(
        Math.max(-fMax, Math.min(fMax, fx)),
        Math.max(-fMax, Math.min(fMax, fy))
      ), true);

      // --- legs: drive with a walk cycle ---
      const moving = len > 0 && player.grounded;
      const now = performance.now() / 1000;

      if (moving) {
        const phase = now * 9;
        const hipAmp = 0.9;
        const kneeAmp = 1.5;

        const hipTargetL = Math.sin(phase) * hipAmp;
        const hipTargetR = Math.sin(phase + Math.PI) * hipAmp;
        const kneeTargetL = Math.max(0, -Math.sin(phase + Math.PI * 0.5)) * kneeAmp;
        const kneeTargetR = Math.max(0, Math.sin(phase + Math.PI * 0.5)) * kneeAmp;

        ragdoll.setJointTarget(J.hipL, hipTargetL, 7, 9);
        ragdoll.setJointTarget(J.hipR, hipTargetR, 7, 9);
        ragdoll.setJointTarget(J.kneeL, kneeTargetL, 9, 12);
        ragdoll.setJointTarget(J.kneeR, kneeTargetR, 9, 12);
      } else {
        // Stand: legs straight-ish, slight bend, feet flat.
        ragdoll.setJointTarget(J.hipL, 0, 8, 6);
        ragdoll.setJointTarget(J.hipR, 0, 8, 6);
        ragdoll.setJointTarget(J.kneeL, 0.12, 8, 8);
        ragdoll.setJointTarget(J.kneeR, 0.12, 8, 8);
      }
      ragdoll.setJointTarget(J.ankleL, 0, 8, 6);
      ragdoll.setJointTarget(J.ankleR, 0, 8, 6);

      // Keep the torso roughly upright while standing (soft proportional torque).
      const ta = ragdoll.wrapAngle(torso.getAngle());
      torso.applyTorque(
        Math.max(-10, Math.min(10, ragdoll.wrapAngle(-ta) * 22)),
        true
      );

      // --- jump ---
      if (Input.hit(' ') && player.grounded && player.jumpCooldown <= 0 && len > 0 && iy >= 0) {
        const upImpulse = player.jumpSpeed * mass;
        torso.applyLinearImpulse(V2(0, upImpulse), torso.getWorldCenter(), true);
        // kick the legs out a touch for the "leap" feel
        P.thighL.applyLinearImpulse(V2(-0.4, -0.6), P.thighL.getWorldCenter(), true);
        P.thighR.applyLinearImpulse(V2(0.4, -0.6), P.thighR.getWorldCenter(), true);
        player.jumpCooldown = 0.25;
      }

      void wasGrounded;
    };

    player.reset = function (x, y) {
      player._footContacts.clear();
      player.setMode('standing');
      ragdoll.setPosition(x, y);
      ragdoll.setLinearVelocities(0, 0);
      ragdoll.setAngularVelocities(0);
    };

    return player;
  }

  window.createPlayer = createPlayer;
})();
