(function () {
  'use strict';

  const V2 = (x, y) => planck.Vec2(x, y);

  /**
   * Builds the player ragdoll out of Box2D bodies + revolute joints.
   * Body layout (meters, y-up, torso center at origin when standing):
   *   head / arms (upper+forearm) / torso / thighs / shins / feet
   * Returns references to every body and joint plus helper setters.
   */
  function buildRagdoll(world) {
    const P = {};
    const J = {};

    const mkBody = (type, x, y, angle) =>
      world.createBody({ type: type || 'dynamic', position: V2(x, y), angle: angle || 0 });

    const boxFixture = (body, hw, hh, userData, opts) =>
      body.createFixture(planck.Box(hw, hh), {
        density: (opts && opts.density) || 3,
        friction: (opts && opts.friction) || 0.6,
        restitution: 0.05,
        userData: userData || {},
      });

    const circleFixture = (body, radius, userData, opts) =>
      body.createFixture(planck.Circle(radius), {
        density: (opts && opts.density) || 3,
        friction: (opts && opts.friction) || 0.6,
        restitution: 0.05,
        userData: userData || {},
      });

    const joint = (type, def, a, b, anchor) => {
      const j = world.createJoint(type(def, a, b, anchor));
      j._userData = def.userData || {};
      return j;
    };

    // ---- Bodies -------------------------------------------------------
    P.torso = mkBody('dynamic', 0, 0);
    boxFixture(P.torso, 0.24, 0.30, { fill: 'torso', part: 'torso' }, { density: 5 });

    P.head = mkBody('dynamic', 0, 0.52);
    circleFixture(P.head, 0.16, { fill: 'head', part: 'head' }, { density: 4 });

    P.upperArmL = mkBody('dynamic', -0.30, 0.22);
    boxFixture(P.upperArmL, 0.09, 0.28, { fill: 'shirt', part: 'arm' });
    P.forearmL = mkBody('dynamic', -0.32, -0.30);
    boxFixture(P.forearmL, 0.08, 0.28, { fill: 'skin', part: 'arm' });

    P.upperArmR = mkBody('dynamic', 0.30, 0.22);
    boxFixture(P.upperArmR, 0.09, 0.28, { fill: 'shirt', part: 'arm' });
    P.forearmR = mkBody('dynamic', 0.32, -0.30);
    boxFixture(P.forearmR, 0.08, 0.28, { fill: 'skin', part: 'arm' });

    P.thighL = mkBody('dynamic', -0.12, -0.40);
    boxFixture(P.thighL, 0.11, 0.32, { fill: 'pants', part: 'leg' });
    P.shinL = mkBody('dynamic', -0.14, -0.80);
    boxFixture(P.shinL, 0.10, 0.32, { fill: 'pants', part: 'leg' });

    P.thighR = mkBody('dynamic', 0.12, -0.40);
    boxFixture(P.thighR, 0.11, 0.32, { fill: 'pants', part: 'leg' });
    P.shinR = mkBody('dynamic', 0.14, -0.80);
    boxFixture(P.shinR, 0.10, 0.32, { fill: 'pants', part: 'leg' });

    P.footL = mkBody('dynamic', -0.20, -1.12);
    boxFixture(P.footL, 0.14, 0.07, { fill: 'shoes', part: 'foot', foot: true }, { friction: 0.9 });
    P.footR = mkBody('dynamic', 0.20, -1.12);
    boxFixture(P.footR, 0.14, 0.07, { fill: 'shoes', part: 'foot', foot: true }, { friction: 0.9 });

    // ---- Joints (bodyA = child, bodyB = parent/torso) ------------------
    const rev = (def, a, b, anchor) => planck.RevoluteJoint(def, a, b, anchor);

    J.neck = joint(rev, { enableMotor: true, motorSpeed: 0, maxMotorTorque: 30, userData: { name: 'neck' } }, P.head, P.torso, V2(0, 0.40));

    J.shoulderL = joint(rev, { enableMotor: true, motorSpeed: 0, maxMotorTorque: 60, enableLimit: true, lowerAngle: -2.6, upperAngle: 2.6, userData: { name: 'shoulderL' } }, P.upperArmL, P.torso, V2(-0.28, 0.24));
    J.elbowL = joint(rev, { enableMotor: true, motorSpeed: 0, maxMotorTorque: 40, enableLimit: true, lowerAngle: 0, upperAngle: 2.6, userData: { name: 'elbowL' } }, P.forearmL, P.upperArmL, V2(-0.30, -0.06));

    J.shoulderR = joint(rev, { enableMotor: true, motorSpeed: 0, maxMotorTorque: 60, enableLimit: true, lowerAngle: -2.6, upperAngle: 2.6, userData: { name: 'shoulderR' } }, P.upperArmR, P.torso, V2(0.28, 0.24));
    J.elbowR = joint(rev, { enableMotor: true, motorSpeed: 0, maxMotorTorque: 40, enableLimit: true, lowerAngle: 0, upperAngle: 2.6, userData: { name: 'elbowR' } }, P.forearmR, P.upperArmR, V2(0.30, -0.06));

    J.hipL = joint(rev, { enableMotor: true, motorSpeed: 0, maxMotorTorque: 140, enableLimit: true, lowerAngle: -1.4, upperAngle: 1.4, userData: { name: 'hipL' } }, P.thighL, P.torso, V2(-0.14, -0.28));
    J.kneeL = joint(rev, { enableMotor: true, motorSpeed: 0, maxMotorTorque: 110, enableLimit: true, lowerAngle: -0.05, upperAngle: 2.4, userData: { name: 'kneeL' } }, P.shinL, P.thighL, V2(-0.14, -0.68));

    J.hipR = joint(rev, { enableMotor: true, motorSpeed: 0, maxMotorTorque: 140, enableLimit: true, lowerAngle: -1.4, upperAngle: 1.4, userData: { name: 'hipR' } }, P.thighR, P.torso, V2(0.14, -0.28));
    J.kneeR = joint(rev, { enableMotor: true, motorSpeed: 0, maxMotorTorque: 110, enableLimit: true, lowerAngle: -0.05, upperAngle: 2.4, userData: { name: 'kneeR' } }, P.shinR, P.thighR, V2(0.14, -0.68));

    J.ankleL = joint(rev, { enableMotor: true, motorSpeed: 0, maxMotorTorque: 40, enableLimit: true, lowerAngle: -0.8, upperAngle: 0.8, userData: { name: 'ankleL' } }, P.footL, P.shinL, V2(-0.16, -1.08));
    J.ankleR = joint(rev, { enableMotor: true, motorSpeed: 0, maxMotorTorque: 40, enableLimit: true, lowerAngle: -0.8, upperAngle: 0.8, userData: { name: 'ankleR' } }, P.footR, P.shinR, V2(0.16, -1.08));

    // ---- Helpers -------------------------------------------------------
    const motorJoints = [
      J.neck,
      J.shoulderL, J.elbowL, J.shoulderR, J.elbowR,
      J.hipL, J.kneeL, J.hipR, J.kneeR,
      J.ankleL, J.ankleR,
    ];

    const setMotorsEnabled = (enabled) => {
      for (const j of motorJoints) j.enableMotor(enabled);
    };

    const setMotorSpeed = (name, speed) => {
      motorJoints.forEach((j) => {
        if (j._userData.name === name) j.setMotorSpeed(speed);
      });
    };

    // Set a position-spring target on a joint (drives motor speed toward
    // the angle that holds `target` radians between the two bodies).
    const setJointTarget = (j, target, kp, maxSpeed) => {
      let cur;
      try { cur = j.getJointAngle(); } catch (e) { return; }
      const err = wrapAngle(target - cur);
      const speed = Math.max(-maxSpeed, Math.min(maxSpeed, err * kp));
      j.setMotorSpeed(speed);
    };

    const wrapAngle = (a) => {
      while (a > Math.PI) a -= Math.PI * 2;
      while (a < -Math.PI) a += Math.PI * 2;
      return a;
    };

    return {
      P,
      J,
      setMotorsEnabled,
      setMotorSpeed,
      setJointTarget,
      wrapAngle,
      setLinearVelocities(vx, vy) {
        for (const k in P) {
          P[k].setLinearVelocity(V2(vx, vy));
        }
      },
      setAngularVelocities(w) {
        for (const k in P) {
          P[k].setAngularVelocity(w);
        }
      },
      setPosition(x, y) {
        for (const k in P) {
          P[k].setTransform(V2(x, y), 0);
        }
      },
    };
  }

  window.buildRagdoll = buildRagdoll;
})();
