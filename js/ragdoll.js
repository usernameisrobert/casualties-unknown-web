(function () {
  'use strict';

  const V2 = (x, y) => planck.Vec2(x, y);
  const deg = (d) => (d * Math.PI) / 180;

  /**
   * Rebuilds the player ragdoll from the *actual* extracted rig of
   * Casualties Unknown (level1 scene + Body/Limb MonoBehaviours).
   *
   * Rig facts used (all confirmed from the binary):
   *  - 15 limbs: head, thorax, abdomen + F/B (front/back) arm & leg chains.
   *    Masses are baseMass from the Limb MBs: head 4.1, thorax 10, abdomen 13,
   *    upper arms 1.6, forearms 0.9, hands 0.3, thighs 5.1, crura 2.4, feet 0.7.
   *  - Hinge joints are PASSIVE (useMotor=false, breakForce=inf) with the
   *    exact limits/anchors from the scene's Body-layer joints:
   *      abdomen->torso free, thorax [-45,45], head [-60,60],
   *      thigh [-110,70], crus [0,140], foot [-110,0],
   *      upperArm free, forearm [-140,0], hand [-75,75].
   *  - Colliders are the scene's exact BoxCollider2D/CircleCollider2D sizes.
   *
   * Two gameplay modes, mirroring Body.Stand/Body.Ragdoll:
   *  - standing: only the Body RB is simulated (box 1.6x5.0, mass=baseMass);
   *    the limb bodies are kinematic + sensor so they can be posed by IK.
   *  - ragdoll: the Body RB becomes a near-zero-mass follower, the full limb
   *    chain is simulated and flops around under the passive joints.
   */
  function buildRagdoll(world) {
    const P = {};
    const J = {};
    const L = {}; // limb metadata: collider + local pose offset (from torso)

    const mkBody = (type, x, y) =>
      world.createBody({ type: type || 'dynamic', position: V2(x, y), angle: 0 });

    const boxFixture = (body, hw, hh, cx, cy, density, fill) =>
      body.createFixture(planck.Box(hw, hh, V2(cx, cy)), {
        density,
        friction: fill === 'shoe' ? 0.9 : 0.6,
        restitution: 0.05,
        userData: { fill: fill || '#888' },
      });

    const circleFixture = (body, radius, cx, cy, density, fill) =>
      body.createFixture(planck.Circle(radius, V2(cx, cy)), {
        density,
        friction: 0.6,
        restitution: 0.05,
        userData: { fill: fill || '#888' },
      });

    // body, half extents (or radius), center offset, mass -> fixture density
    const addBox = (name, body, hw, hh, cx, cy, mass, fill) => {
      const area = hw * 2 * (hh * 2);
      const f = boxFixture(body, hw, hh, cx, cy, mass / area, fill);
      L[name] = { fixture: f };
    };
    const addCircle = (name, body, radius, cx, cy, mass, fill) => {
      const area = Math.PI * radius * radius;
      const f = circleFixture(body, radius, cx, cy, mass / area, fill);
      L[name] = { fixture: f };
    };

    // Local standing-pose offsets of every limb measured from the torso center
    // (derived by chaining the scene's joint anchors so anchors coincide).
    const localOff = {
      abdomen: [0, 0.25],
      thorax: [0, 1.25],
      head: [0, 2.5],
      thighF: [-0.119, -0.563],
      thighB: [-0.119, -0.563],
      crusF: [-0.005, -1.501],
      crusB: [-0.005, -1.501],
      footF: [-0.126, -2.378],
      footB: [-0.126, -2.378],
      upArmF: [-0.118, 0.876],
      upArmB: [-0.118, 0.876],
      downArmF: [-0.118, -0.373],
      downArmB: [-0.118, -0.373],
      handF: [-0.118, -1.24],
      handB: [-0.118, -1.24],
    };

    // ---------------- bodies (standing pose, torso at origin) ---------------
    P.torso = mkBody('dynamic', 0, 0);
    addBox('torso', P.torso, 0.8, 2.5, 0, 0, 50, 'torso');

    P.abdomen = mkBody('dynamic', 0, 0.25);
    addBox('abdomen', P.abdomen, 0.4435, 0.625, -0.0563, 0, 13, 'shirt');

    P.thorax = mkBody('dynamic', 0, 1.25);
    addBox('thorax', P.thorax, 0.4375, 0.625, -0.0625, 0, 10, 'shirt');

    P.head = mkBody('dynamic', 0, 2.5);
    addCircle('head', P.head, 0.7, 0, -0.09, 4.1, 'head');

    P.thighF = mkBody('dynamic', -0.119, -0.563); addBox('thighF', P.thighF, 0.435, 0.625, -0.06, 0, 5.1, 'pants');
    P.thighB = mkBody('dynamic', -0.119, -0.563); addBox('thighB', P.thighB, 0.435, 0.625, -0.06, 0, 5.1, 'pants');
    P.crusF = mkBody('dynamic', -0.005, -1.501); addBox('crusF', P.crusF, 0.25, 0.5, 0, 0, 2.4, 'pants');
    P.crusB = mkBody('dynamic', -0.005, -1.501); addBox('crusB', P.crusB, 0.25, 0.5, 0, 0, 2.4, 'pants');
    P.footF = mkBody('dynamic', -0.126, -2.378); addBox('footF', P.footF, 0.255, 0.6875, 0, 0, 0.7, 'shoe');
    P.footB = mkBody('dynamic', -0.126, -2.378); addBox('footB', P.footB, 0.255, 0.6875, 0, 0, 0.7, 'shoe');

    P.upArmF = mkBody('dynamic', -0.118, 0.876); addBox('upArmF', P.upArmF, 0.25, 0.63, 0, 0, 1.6, 'shirt');
    P.upArmB = mkBody('dynamic', -0.118, 0.876); addBox('upArmB', P.upArmB, 0.25, 0.63, 0, 0, 1.6, 'shirt');
    P.downArmF = mkBody('dynamic', -0.118, -0.373); addBox('downArmF', P.downArmF, 0.25, 0.755, 0, 0, 0.9, 'skin');
    P.downArmB = mkBody('dynamic', -0.118, -0.373); addBox('downArmB', P.downArmB, 0.25, 0.755, 0, 0, 0.9, 'skin');
    P.handF = mkBody('dynamic', -0.118, -1.24); addBox('handF', P.handF, 0.255, 0.25, 0, 0, 0.3, 'skin');
    P.handB = mkBody('dynamic', -0.118, -1.24); addBox('handB', P.handB, 0.255, 0.25, 0, 0, 0.3, 'skin');

    // ---------------- passive joints (child = A, parent = B) ----------------
    // Joints are destroyed in standing mode (limbs are kinematic, like Unity's
    // rb.simulated=false) and recreated in ragdoll mode, so they never fight
    // the torso's own physics while standing.
    const jointDefs = [
      ['torsoAbdomen', { localAnchorA: V2(0, 0), localAnchorB: V2(0, 0.25) }, 'abdomen', 'torso'],
      ['abdomenThorax', { localAnchorA: V2(-0.0584, -0.503), localAnchorB: V2(-0.0584, 0.497), enableLimit: true, lowerAngle: deg(-45), upperAngle: deg(45) }, 'thorax', 'abdomen'],
      ['thoraxHead', { localAnchorA: V2(-0.0384, -0.756), localAnchorB: V2(-0.0384, 0.494), enableLimit: true, lowerAngle: deg(-60), upperAngle: deg(60) }, 'head', 'thorax'],
      ['hipF', { localAnchorA: V2(-0.01, 0.52), localAnchorB: V2(-0.129, -0.293), enableLimit: true, lowerAngle: deg(-110), upperAngle: deg(70) }, 'thighF', 'abdomen'],
      ['hipB', { localAnchorA: V2(-0.01, 0.52), localAnchorB: V2(-0.129, -0.293), enableLimit: true, lowerAngle: deg(-110), upperAngle: deg(70) }, 'thighB', 'abdomen'],
      ['kneeF', { localAnchorA: V2(0, 0.49), localAnchorB: V2(0.114, -0.448), enableLimit: true, lowerAngle: deg(0), upperAngle: deg(140) }, 'crusF', 'thighF'],
      ['kneeB', { localAnchorA: V2(0, 0.49), localAnchorB: V2(0.114, -0.448), enableLimit: true, lowerAngle: deg(0), upperAngle: deg(140) }, 'crusB', 'thighB'],
      ['ankleF', { localAnchorA: V2(0.21, 0.51), localAnchorB: V2(0.0889, -0.367), enableLimit: true, lowerAngle: deg(-110), upperAngle: deg(0) }, 'footF', 'crusF'],
      ['ankleB', { localAnchorA: V2(0.21, 0.51), localAnchorB: V2(0.0889, -0.367), enableLimit: true, lowerAngle: deg(-110), upperAngle: deg(0) }, 'footB', 'crusB'],
      ['shoulderF', { localAnchorA: V2(0, 0.51), localAnchorB: V2(-0.118, 0.136) }, 'upArmF', 'thorax'],
      ['shoulderB', { localAnchorA: V2(0, 0.51), localAnchorB: V2(-0.118, 0.136) }, 'upArmB', 'thorax'],
      ['elbowF', { localAnchorA: V2(0, 0.75), localAnchorB: V2(0, -0.499), enableLimit: true, lowerAngle: deg(-140), upperAngle: deg(0) }, 'downArmF', 'upArmF'],
      ['elbowB', { localAnchorA: V2(0, 0.75), localAnchorB: V2(0, -0.499), enableLimit: true, lowerAngle: deg(-140), upperAngle: deg(0) }, 'downArmB', 'upArmB'],
      ['wristF', { localAnchorA: V2(0, 0.18), localAnchorB: V2(0, -0.687), enableLimit: true, lowerAngle: deg(-75), upperAngle: deg(75) }, 'handF', 'downArmF'],
      ['wristB', { localAnchorA: V2(0, 0.18), localAnchorB: V2(0, -0.687), enableLimit: true, lowerAngle: deg(-75), upperAngle: deg(75) }, 'handB', 'downArmB'],
    ];

    const createJoints = () => {
      for (const [name, def, a, b] of jointDefs) {
        def.enableMotor = false;
        const j = world.createJoint(planck.RevoluteJoint(def, P[a], P[b]));
        j._userData = { name };
        J[name] = j;
      }
    };
    const destroyJoints = () => {
      for (const k in J) {
        world.destroyJoint(J[k]);
        delete J[k];
      }
    };
    createJoints();

    // ---------------- standing / ragdoll mode switching -------------------
    const torsoFixture = () =>
      boxFixture(P.torso, 0.8, 2.5, 0, 0, 50 / (1.6 * 5.0), 'torso');

    // Standing: only the torso is simulated; limbs become kinematic sensors so
    // the walk IK can pose them freely (no collision, no joint fighting).
    const setStanding = () => {
      destroyJoints();
      P.torso.setDynamic();
      let has = false;
      for (let f = P.torso.getFixtureList(); f; f = f.getNext()) has = true;
      if (!has) torsoFixture();
      for (const k in P) {
        if (k === 'torso') continue;
        P[k].setKinematic();
        for (let f = P[k].getFixtureList(); f; f = f.getNext()) f.setSensor(true);
      }
    };

    // Ragdoll: full limb chain simulated; torso is a negligible-mass follower
    // with no collider (mirrors rb.mass=0.01 + col.enabled=false).
    const setRagdoll = () => {
      P.torso.setDynamic();
      for (let f = P.torso.getFixtureList(); f; f = f.getNext()) P.torso.destroyFixture(f);
      const md = { mass: 0, center: V2(0, 0), I: 0 };
      P.torso.getMassData(md);
      P.torso.setMassData({ mass: 0.01, center: md.center, I: 0.001 });
      for (const k in P) {
        if (k === 'torso') continue;
        P[k].setDynamic();
        for (let f = P[k].getFixtureList(); f; f = f.getNext()) f.setSensor(false);
      }
      createJoints();
    };

    // Compatibility no-ops (the old prototype used joint motors).
    const setMotorsEnabled = () => {};
    const setMotorSpeed = () => {};
    const setJointTarget = () => {};
    const wrapAngle = (a) => {
      while (a > Math.PI) a -= Math.PI * 2;
      while (a < -Math.PI) a += Math.PI * 2;
      return a;
    };

    // Place every limb at its standing local offset around the torso.
    const poseAroundTorso = () => {
      const t = P.torso.getPosition();
      const a = P.torso.getAngle();
      const ca = Math.cos(a), sa = Math.sin(a);
      for (const k in P) {
        if (k === 'torso') continue;
        const off = localOff[k] || [0, 0];
        P[k].setTransform(V2(t.x + ca * off[0] - sa * off[1], t.y + sa * off[0] + ca * off[1]), a);
      }
    };

    return {
      P,
      J,
      L,
      setMotorsEnabled,
      setMotorSpeed,
      setJointTarget,
      wrapAngle,
      setStanding,
      setRagdoll,
      poseAroundTorso,
      localOff,
      setLinearVelocities(vx, vy) {
        for (const k in P) P[k].setLinearVelocity(V2(vx, vy));
      },
      setAngularVelocities(w) {
        for (const k in P) P[k].setAngularVelocity(w);
      },
      setPosition(x, y) {
        for (const k in P) P[k].setTransform(V2(x, y), 0);
      },
    };
  }

  window.buildRagdoll = buildRagdoll;
})();
