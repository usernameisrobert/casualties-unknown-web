(function () {
  'use strict';

  const V2 = (x, y) => planck.Vec2(x, y);

  /**
   * Click-to-swing grappling hook.
   *
   * Click  -> fire a hook toward the mouse (flies fast, slight gravity).
   * Impact -> hook sticks (becomes static), a rope joint ties the player's
   *           torso to the anchor so they can swing like a pendulum.
   * Click  -> yank (impulse toward the anchor) + release the rope.
   */
  function createGrapple(world) {
    const g = {
      state: 'idle', // idle | fired | latched
      hookBody: null,
      ropeJoint: null,
      anchor: null, // world point where the hook stuck
      aimAngle: 0,
      firedTime: 0,
      maxRange: 26,
      retractAfter: 3.5,
      gunPos: V2(0, 0),
    };

    const fireSpeed = 100;
    const hookGravityScale = 0.15;

    const hookIsPlayer = (body) => {
      const ud = body.getUserData();
      return !!(ud && (ud.player || ud.hook));
    };

    // Contact listener: mark a latch when the flying hook hits any solid.
    // The actual joint is created in update() because contacts fire while the
    // world is stepping and createJoint is not allowed in that window.
    world.on('begin-contact', (contact) => {
      if (g.state !== 'fired') return;
      const bA = contact.getFixtureA().getBody();
      const bB = contact.getFixtureB().getBody();
      let hookB = null;
      let otherB = null;
      if (bA === g.hookBody && bB !== g.hookBody) { hookB = bA; otherB = bB; }
      else if (bB === g.hookBody && bA !== g.hookBody) { hookB = bB; otherB = bA; }
      if (!hookB || !otherB) return;
      if (hookIsPlayer(otherB)) return;
      g.pending = { hookB, otherB };
    });

    function latch(hookB, otherB) {
      g.state = 'latched';
      const pos = hookB.getPosition();
      g.anchor = V2(pos.x, pos.y);

      // Stick the hook in place, stop it colliding with anything.
      hookB.setType('static');
      const fixtures = [];
      for (let f = hookB.getFixtureList(); f; f = f.getNext()) fixtures.push(f);
      fixtures.forEach((f) => f.setSensor(true));

      // Tie a rope from the hook anchor to the player torso.
      const player = g.player;
      const dist = planck.Vec2.distance(pos, player.P.torso.getPosition());
      g.ropeJoint = world.createJoint(
        planck.RopeJoint({
          maxLength: Math.max(dist * 0.9, 0.5),
          localAnchorA: hookB.getLocalPoint(pos),
          localAnchorB: player.P.torso.getLocalPoint(pos),
        }, hookB, player.P.torso)
      );
    }

    g.player = null;

    g.fire = function (player, aimAngle) {
      if (g.state !== 'idle') return;
      g.player = player;
      g.aimAngle = aimAngle;
      const dir = V2(Math.cos(aimAngle), Math.sin(aimAngle));
      const torsoPos = player.P.torso.getPosition();
      g.gunPos = V2(torsoPos.x + dir.x * 0.55, torsoPos.y + dir.y * 0.55);

      const hook = world.createBody({
        type: 'dynamic',
        position: g.gunPos,
        bullet: true,
        gravityScale: hookGravityScale,
        userData: { hook: true },
      });
      hook.createFixture(planck.Circle(0.07), {
        density: 0.4,
        friction: 0.2,
        restitution: 0,
        userData: { kind: 'hook' },
      });
      hook.setLinearVelocity(V2(dir.x * fireSpeed, dir.y * fireSpeed));
      g.hookBody = hook;
      g.state = 'fired';
      g.firedTime = 0;
    };

    // Second click while latched: yank the player toward the anchor and drop the rope.
    g.yank = function () {
      if (g.state !== 'latched' || !g.player) return;
      const torso = g.player.P.torso;
      const tPos = torso.getPosition();
      const dir = V2(g.anchor.x - tPos.x, g.anchor.y - tPos.y);
      const len = Math.sqrt(dir.x * dir.x + dir.y * dir.y) || 1;
      dir.x /= len; dir.y /= len;
      const impulse = 26; // ~matches the original's 50 u/s velocity kick
      torso.applyLinearImpulse(V2(dir.x * impulse, dir.y * impulse), tPos, true);
      release();
    };

    function release() {
      if (g.ropeJoint) {
        world.destroyJoint(g.ropeJoint);
        g.ropeJoint = null;
      }
      if (g.hookBody) {
        world.destroyBody(g.hookBody);
        g.hookBody = null;
      }
      g.anchor = null;
      g.state = 'idle';
    }

    g.release = release;

    g.update = function (dt) {
      if (g.pending) {
        const p = g.pending;
        g.pending = null;
        if (g.state === 'fired') latch(p.hookB, p.otherB);
      }
      if (g.state === 'fired' && g.hookBody) {
        g.firedTime += dt;
        const hookPos = g.hookBody.getPosition();
        const dist = planck.Vec2.distance(hookPos, g.gunPos);
        if (g.firedTime > g.retractAfter || dist > g.maxRange) {
          release();
        }
      }
      // Latch at the closest solid fixture if the physics sweep missed it
      // (fast hook can tunnel before begin-contact fires).
      if (g.state === 'fired' && g.hookBody) {
        const hp = g.hookBody.getPosition();
        const aabb = planck.AABB(
          V2(hp.x - 0.3, hp.y - 0.3),
          V2(hp.x + 0.3, hp.y + 0.3)
        );
        let found = null;
        world.queryAABB(aabb, (fixture) => {
          const b = fixture.getBody();
          if (b === g.hookBody || hookIsPlayer(b)) return true;
          const p = fixture.testPoint(hp);
          if (p) { found = b; return false; }
          return true;
        });
        if (found) {
          // re-anchor hook exactly on the contact point
          g.hookBody.setTransform(hp, 0);
          g.hookBody.setLinearVelocity(V2(0, 0));
          latch(g.hookBody, found);
        }
      }
    };

    g.ropePoints = function () {
      if (g.state === 'fired' && g.hookBody) {
        return [g.gunPos, g.hookBody.getPosition()];
      }
      if (g.state === 'latched' && g.hookBody && g.player) {
        return [g.anchor, g.player.P.torso.getPosition()];
      }
      return null;
    };

    g.isBusy = function () { return g.state !== 'idle'; };

    return g;
  }

  window.createGrapple = createGrapple;
})();
