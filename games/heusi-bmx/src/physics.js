/* Six-body BMX simulation. Rapier owns integration, finite tire contact and every body transform. */
(function () {
  'use strict';
  const BMX = window.BMX, DT = 1 / 120;
  const V = (x = 0, y = 0, z = 0) => ({ x, y, z });
  const add = (a, b) => V(a.x + b.x, a.y + b.y, a.z + b.z);
  const sub = (a, b) => V(a.x - b.x, a.y - b.y, a.z - b.z);
  const mul = (a, n) => V(a.x * n, a.y * n, a.z * n);
  const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
  const cross = (a, b) => V(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
  const length = a => Math.sqrt(dot(a, a));
  const unit = a => mul(a, 1 / (length(a) || 1));
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const Q = (x = 0, y = 0, z = 0, w = 1) => ({ x, y, z, w });
  const conj = q => Q(-q.x, -q.y, -q.z, q.w);
  const qm = (a, b) => Q(a.w*b.x+a.x*b.w+a.y*b.z-a.z*b.y, a.w*b.y-a.x*b.z+a.y*b.w+a.z*b.x, a.w*b.z+a.x*b.y-a.y*b.x+a.z*b.w, a.w*b.w-a.x*b.x-a.y*b.y-a.z*b.z);
  const axisQ = (axis, angle) => { const s = Math.sin(angle / 2); return Q(axis.x*s, axis.y*s, axis.z*s, Math.cos(angle / 2)); };
  const rot = (q, a) => { const t = mul(cross(V(q.x, q.y, q.z), a), 2); return add(a, add(mul(t, q.w), cross(V(q.x, q.y, q.z), t))); };
  const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
  const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);
  const HEAD = unit(V(-Math.cos(75.5 * Math.PI / 180), Math.sin(75.5 * Math.PI / 180), 0));
  const GEOMETRY = Object.freeze({ wheelRadius: .254, wheelbase: 1.04, rearAxle: V(-.52, -.18, 0), frontAxle: V(.52, -.18, 0), head: V(.33, .38, 0), pelvis: V(-.08, .55, 0), torso: V(.13, .88, 0), mass: 87.15, bikeMass: 12.15, riderMass: 75 });
  // Explicit game tuning. Every value here is a declared assist or rider bound, documented in docs/PHYSICS.md.
  const TUNING = Object.freeze({
    rollInHeight: .95,      // m, height above the flat of the roll-in start on wall A's transition
    rollInSpeed: .8,        // m/s, roll-in start speed
    sagittalLimit: .8,      // rad, pelvis/frame pitch range
    torsoLimit: .25,        // rad, lateral hip hinge range outside a tabletop
    torsoHold: 160,         // N·m, lateral torso hinge motor limit
    torsoLanding: 300,      // N·m, the same limit during the 0.4 s landing compression, when the torso must not whip sideways
    torsoStiffness: 700,    // N·m per rad of the torso hinge motor
    frameRest: .454,        // m, frame origin above the riding surface at rest
    legStiffness: 15000,    // N/m, leg extension spring; stiff legs keep transition load from pumping the damper
    legDamping: 1500,       // N·s/m, leg extension damping (about 0.7 of critical for the 75 kg rider)
    legForce: 3800,         // N, leg extension force cap while supported
    popForce: 3200,         // N, leg extension force cap during a transition pop
    popPower: 4500,         // W, rider power allowance during a pop stroke
    pumpAccel: 4.0,         // m/s², bounded tangential rider work while supported and pumping
    pumpPower: 2600,        // W, cap of that work (the reduced rider model loses about 550 J on every climb; the servo refills it)
    pumpCeiling: -.15,      // m, approach readiness relative to coping; timing help queues a lip stroke once this is reached
    directCeiling: 1.2,     // m, the reach pumping builds toward without timing help (airs need the rider's own lip timing)
    jumpCeiling: 2.3,       // m, the reach a pending jump request may pump toward before the lip
    jumpBuffer: 1.6,        // s, longest a jump request waits for the lip
    autoLipSpeed: 1.0,      // m/s, predicted lip speed below which a jump request pops immediately instead of waiting
    pumpFade: .5,           // m, band below the ceiling where the pump fades out
    recenterGain: 2.5,      // rad of steer per rad of heading error when no turn is held
    recenterCap: .22,       // rad, cap of that recentering steer (large errors are left to the attitude assist)
    laneAngle: .2,          // rad, crab angle of the target heading while a line key is held
    carveAngle: .45,        // rad, stronger rider-relative heading offset while a ground turn is held
    carveWallMargin: .3,    // m beyond the flat where a carve has fully straightened for the wall
    carveFade: 1.2,         // m, approach distance over which the stronger carve fades out
    steerTurn: .05,         // rad, rider-relative carve preload
    steerPop: .26,          // rad, carve preload during a jump stroke
    lateralGrip: 7,         // 1/s, lateral velocity decay supplied by the grip supplement while supported
    lateralGripForce: 1300, // N, cap of that force
    lateralG: .42,          // fraction of g, lateral acceleration cap that limits steering with speed
    leanGain: 0,           // fraction of the ideal lean the balance motor targets in a carve
    laneMargin: .9,         // m, line steering fades out this far from the deck ends
    riserMargin: 1.1,       // m, line steering fades out this far from an extension riser on wall A
    fakieSteer: .35,        // steering authority kept while rolling backward
    fakieHeadTorque: 320,   // N·m, head motor limit while rolling backward (near-locked steering)
    fakieReach: .55,        // m, wheel height above the flat a backward climb is allowed to reach
    fakieAbsorb: 900,       // N, cap of the absorbing force on backward climbs
    fakieHipShift: .22,     // m, forward hip shift while climbing backward, fading in as the climb slows
    attitudeTorque: 320,    // N·m per axis, external attitude assist while supported
    attitudeTorqueAir: 420, // N·m per axis, the same assist while airborne (levelling)
    attitudeRollTabletop: 300, // N·m, roll hold while a tabletop is laid over
    attitudePitchAir: 150,  // N·m, pitch levelling authority while airborne (the rider's own pitch motor does the rest)
    attitudeYawAir: 900,    // N·m, yaw authority while airborne (the half turn must fit a short air)
    attitudeYawFakie: 650,  // N·m, yaw authority while rolling backward on the transition
    attitudeGain: 520,      // N·m per rad (pitch)
    attitudeRollGain: 1300, // N·m per rad (roll)
    attitudeYawGain: 1400,  // N·m per rad (heading)
    attitudeDamping: 55,    // N·m per rad/s
    descentLean: .5,        // fraction of the frame's world pitch the rider leans toward the downhill wheel on a descent
    descentLeanCap: .38,    // rad, cap of that lean (the grip ropes limit how far the shoulders may leave the bars)
    popLean: -.8,           // rad, rider pitch request during a transition pop (negative leans into the wall)
    lipCrouch: .08,         // s, crouch phase of a transition pop (pumping has already lowered the rider)
    popLead: .22,           // s, timing help starts the crouch this long before the predicted lip crossing
    autoPopLead: .18,       // s, ordinary pump airs extend later for height; the tall-extension line retains the earlier stroke
    returnForce: 1500,      // N, cap of the horizontal return assist while airborne above a wall
    returnGain: 12,         // N per kg per m/s of outward velocity error
    returnInward: 1.2,      // m/s, inward velocity the return assist aims for
    returnHold: 800,        // N, cap of the along-coping line hold while airborne
    yawRate: 13,            // rad/s, airborne rotation assist rate cap
    tabletopReturn: .34,    // s, timing help starts the tabletop return this long before the predicted landing
    lateSpinTime: .28,      // s, airtime a half turn started after a trick catch still needs
    spinTime: .32,          // s, airtime a half turn needs; also reserved before a hop trick may start
  });
  class Physics {
    constructor() { this.R = window.RAPIER; if (!this.R) throw new Error('Rapier is not initialized'); this.events = []; this.reset(); }
    emit(type, details = {}) { this.events.push(Object.assign({ type, tick: this.tick }, details)); }
    drainEvents() { const result = this.events; this.events = []; return result; }
    reset(options = {}) {
      if (this.world) this.world.free();
      const R = this.R;
      this.world = new R.World(V(0, -9.81, 0));
      // Two contact substeps retain the public 120 Hz clock and stabilize the finite tires.
      this.world.timestep = DT/2;
      this.world.integrationParameters.numSolverIterations = 24;
      this.world.integrationParameters.numInternalPgsIterations = 3;
      this.world.integrationParameters.maxCcdSubsteps = 4;
      this.staticNames = new Map();
      for (const mesh of BMX.Ramp.collisionMeshes()) {
        const desc = R.ColliderDesc.trimesh(mesh.vertices, mesh.indices, R.TriMeshFlags.FIX_INTERNAL_EDGES).setFriction(1.15).setRestitution(0).setCollisionGroups(0x00010002);
        const collider = this.world.createCollider(desc); this.staticNames.set(collider.handle, mesh.name);
      }
      for (const obstacle of BMX.Ramp.obstacles()) {
        let desc;
        if (obstacle.type === 'coping') desc = R.ColliderDesc.cylinder(obstacle.halfLength, obstacle.radius).setRotation(axisQ(X, Math.PI / 2));
        else desc = R.ColliderDesc.cuboid(obstacle.halfExtents.x, obstacle.halfExtents.y, obstacle.halfExtents.z);
        if (obstacle.rotation) desc.setRotation(obstacle.rotation);
        const collider = this.world.createCollider(desc.setTranslation(obstacle.center.x, obstacle.center.y, obstacle.center.z).setFriction(.75).setRestitution(0).setCollisionGroups(0x00010002));
        this.staticNames.set(collider.handle, obstacle.name);
      }
      // `start:true` is the game's roll-in on wall A's transition, so the first crossing already carries speed.
      // Test fixtures keep the flat default.
      const z = options.z || 0;
      const rollIn = () => { const edge = BMX.Ramp.lip(-1, z), h = Math.min(TUNING.rollInHeight, edge.height - BMX.Ramp.ground - .3); return -(BMX.Ramp.halfFlat + Math.sqrt(Math.max(0, 2 * edge.radius * h - h * h))); };
      const x = options.x === undefined ? (options.start ? rollIn() : 0) : options.x, surface = BMX.Ramp.surface(x, z);
      const heading = options.heading || 0;
      const pitch = Math.atan2(-surface.normal.x * Math.cos(heading), surface.normal.y);
      const q = options.quaternion || qm(axisQ(Y, heading), axisQ(Z, pitch));
      const origin = V(x, options.y === undefined ? surface.height + .434 + .018 : options.y, z);
      const startSpeed = options.speed === undefined ? (options.start ? TUNING.rollInSpeed : 1.6) : options.speed;
      const forward = rot(q, X), velocity = options.velocity || mul(forward, startSpeed);
      this.bodies = {}; this.colliders = {};
      const create = (name, local, desc, mass) => {
        const pos = add(origin, rot(q, local));
        const body = this.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(pos.x,pos.y,pos.z).setRotation(q).setCanSleep(false).setCcdEnabled(true));
        const collider = this.world.createCollider(desc.setMass(mass).setFriction(1.15).setRestitution(0).setCollisionGroups(0x00020001),body);
        body.setLinvel(velocity,true); this.bodies[name] = body; this.colliders[name] = collider; return body;
      };
      const frame = create('frame', V(), R.ColliderDesc.cuboid(.38,.105,.05).setTranslation(-.045,.05,0), 7.8);
      const fork = create('fork', GEOMETRY.frontAxle, R.ColliderDesc.capsule(.23,.025).setTranslation(-.095,.28,0).setRotation(axisQ(Z,-.33)), 1.25);
      const tire = () => R.ColliderDesc.roundCylinder(.019,.238,.016).setRotation(axisQ(X,Math.PI/2));
      const rear = create('rearWheel',GEOMETRY.rearAxle,tire(),1.55);
      const front = create('frontWheel',GEOMETRY.frontAxle,tire(),1.55);
      const pelvis = create('pelvis',GEOMETRY.pelvis,R.ColliderDesc.cuboid(.13,.115,.14),42);
      const torso = create('torso',GEOMETRY.torso,R.ColliderDesc.capsule(.13,.125),33);
      this.world.createImpulseJoint(R.JointData.revolute(GEOMETRY.rearAxle,V(),Z),frame,rear,true);
      this.world.createImpulseJoint(R.JointData.revolute(V(),V(),Z),fork,front,true);
      this.headJoint = this.world.createImpulseJoint(R.JointData.revolute(GEOMETRY.head,sub(GEOMETRY.head,GEOMETRY.frontAxle),HEAD),frame,fork,true);
      this.headJoint.setLimits(-.65,.65);
      this.torsoJoint=this.world.createImpulseJoint(R.JointData.revolute(V(),sub(GEOMETRY.pelvis,GEOMETRY.torso),X),pelvis,torso,true);
      this.torsoJoint.configureMotorModel(R.MotorModel.ForceBased);this.torsoJoint.setMotorMaxForce(140);this.torsoJoint.configureMotorPosition(0,450,55);
      // The hip hinge only opens for a tabletop; otherwise a landing jolt could flop the torso sideways.
      this.torsoJoint.setLimits(-TUNING.torsoLimit,TUNING.torsoLimit);
      this.connectFeet();
      this.connectHands();
      // All six relative DOFs stay free. Only the bounded roll motor represents the omitted balance controller.
      // Rapier 0.20 exposes generic-axis motors through its pinned raw SDK, not GenericImpulseJoint helpers.
      this.balanceReference=this.world.createRigidBody(R.RigidBodyDesc.fixed());
      this.balanceJoint=this.world.createImpulseJoint(R.JointData.generic(V(),V(),X,0),this.balanceReference,frame,true);
      this.world.impulseJoints.raw.jointConfigureMotorModel(this.balanceJoint.handle,R.JointAxis.AngX,R.MotorModel.ForceBased);
      this.world.impulseJoints.raw.jointSetMotorMaxForce(this.balanceJoint.handle,R.JointAxis.AngX,0);
      const spinVelocity = mul(rot(q,Z),-startSpeed/GEOMETRY.wheelRadius);
      front.setAngvel(spinVelocity,true); rear.setAngvel(spinVelocity,true);
      this.landingUntil=0;this.flatPopUntil = 0; this.tick = 0; this.time = 0; this.events = []; this.contacts = {front:false,rear:false}; this.contactDetails = {front:null,rear:null};
      this.hasSupported = false; this.airborne = options.y !== undefined; this.airTicks = 0; this.supportTicks = 0; this.airStart = 0; this.airPeak = origin.y;
      this.bail = false; this.bailTimer = 0; this.bailReason = ''; this.recoveryCount = 0;
      this.trick = null; this.pendingTricks = []; this.bufferedTrick = null; this.lastHeadAngle = 0; this.headAngle = 0;
      this.popPhase = 0; this.popTimer = 0; this.popCooldown = 0; this.popRequest = null; this.hopTurn = 0; this.work = {pedal:0,rider:0,balance:0,tricks:0,brake:0,spin:0,return:0};
      this.bodyContactTicks=0;this.balanceWorkEstimate=0;this.balanceActive=false;this.motorWorkEstimate=0;this.maxPower = 0; this.lastFeedbackTick = -500; this.hands = true; this.feet = true; this.steeringTarget = 0;
      this.comRest = this.centerOfMass().position.y - surface.height; this.approachForward = true; this.laneOffset = 0; this.spin = null; this.airYaw = 0; this.lastYaw = this.heading(q); this.airPeakHeight = 0; this.schwung = 0; this.takeoff = null; this.spinDirection = 0;
      this._snapshot = null;
    }
    // These anchors and lengths match the rendered shoulders, grips, hips and pedals.
    handReach() { return Math.max(...[-1,1].map(side=>length(sub(this.bodyPoint(this.bodies.torso,V(0,.105,side*.16)),this.bodyPoint(this.bodies.fork,V(-.21,.85,side*.304)))))); }
    footReach() { return Math.max(...[-1,1].map(side=>length(sub(this.bodyPoint(this.bodies.pelvis,V(0,-.025,side*.11)),this.bodyPoint(this.bodies.frame,V(-.13+side*.137,-.079-side*.028,side*.118)))))); }
    connectHands(){this.gripJoints=[-1,1].map(side=>this.world.createImpulseJoint(this.R.JointData.rope(0.6,V(0,.105,side*.16),V(-.21,.85,side*.304)),this.bodies.torso,this.bodies.fork,true));this.hands=true;}
    disconnectHands(){for(const joint of this.gripJoints||[])this.world.removeImpulseJoint(joint,true);this.gripJoints=[];this.hands=false;}
    connectFeet(capture=false) {
      const R = this.R;
      // The pelvis has fore/aft and extension travel plus sagittal rotation. Lock LinZ, AngX and AngY (mask 28).
      this.legJoint = this.world.createImpulseJoint(R.JointData.generic(V(-.08,0,0),V(),X,28),this.bodies.frame,this.bodies.pelvis,true);
      if(capture){
        // Capture the real catch pose. Reusing the reset orientation would inject a positional-correction impulse.
        const frame=this.bodies.frame,pelvis=this.bodies.pelvis,delta=rot(conj(frame.rotation()),sub(pelvis.translation(),frame.translation()));
        this.legJoint.setAnchor1(V(delta.x,0,delta.z));
        this.legJoint.setFrameX2(qm(conj(pelvis.rotation()),qm(frame.rotation(),this.legJoint.frameX1())));
      }
      const raw=this.world.impulseJoints.raw,handle=this.legJoint.handle;
      raw.jointSetLimits(handle,R.JointAxis.LinY,.27,.74);
      raw.jointSetLimits(handle,R.JointAxis.LinX,-.35,.35);
      // ±0.8 rad: a landing jolt may not fold the rider past 46° relative to the frame.
      raw.jointSetLimits(handle,R.JointAxis.AngZ,-TUNING.sagittalLimit,TUNING.sagittalLimit);
      raw.jointConfigureMotorModel(handle,R.JointAxis.AngZ,R.MotorModel.ForceBased);
      this.feet = true;
    }
    disconnectFeet() { if (this.legJoint) this.world.removeImpulseJoint(this.legJoint,true); this.legJoint = null; this.feet = false; }
    bodyPoint(body, point) { return add(body.translation(),rot(body.rotation(),point)); }
    torquePair(a,b,torque,category,powerLimit) {
      const relative = sub(a.angvel(),b.angvel());
      let power = dot(torque,relative);
      if (power > powerLimit) { torque = mul(torque,powerLimit/power); power = powerLimit; }
      a.addTorque(torque,true); b.addTorque(mul(torque,-1),true);
      this.work[category] += Math.max(0,power)*DT; this.maxPower = Math.max(this.maxPower,Math.max(0,power));
    }
    forcePair(a,b,force,point,category,powerLimit) {
      const relative = sub(a.velocityAtPoint(point),b.velocityAtPoint(point));
      let power = dot(force,relative);
      if (power > powerLimit) { force = mul(force,powerLimit/power); power = powerLimit; }
      a.addForceAtPoint(force,point,true); b.addForceAtPoint(mul(force,-1),point,true);
      this.work[category] += Math.max(0,power)*DT; this.maxPower = Math.max(this.maxPower,Math.max(0,power));
    }
    feedback(message) { if(this.tick-this.lastFeedbackTick>75){this.emit('feedback',{message});this.lastFeedbackTick=this.tick;} }
    headRotation() {
      const relative = qm(conj(this.bodies.frame.rotation()),this.bodies.fork.rotation());
      return wrap(2*Math.atan2(dot(V(relative.x,relative.y,relative.z),HEAD),relative.w));
    }
    support() {
      const result = {};
      for(const [key,name] of [['front','frontWheel'],['rear','rearWheel']]) {
        let best=null;
        this.world.contactPairsWith(this.colliders[name],other=> {
          this.world.contactPair(this.colliders[name],other,(manifold,flipped)=> {
            for(let i=0;i<manifold.numContacts();i++) {
              const localPoint=flipped?manifold.localContactPoint2(i):manifold.localContactPoint1(i);
              const point=add(this.colliders[name].translation(),rot(this.colliders[name].rotation(),localPoint));
              const otherLocalPoint=flipped?manifold.localContactPoint1(i):manifold.localContactPoint2(i);
              const otherPoint=add(other.translation(),rot(other.rotation(),otherLocalPoint));
              let normal=manifold.normal();
              if(dot(normal,sub(this.bodies[name].translation(),point))<0)normal=mul(normal,-1);
              const distance=dot(sub(point,otherPoint),normal);
              if(distance<.008 && normal.y>-.2 && (!best||normal.y>best.normal.y)) best={point:V(point.x,point.y,point.z),normal:V(normal.x,normal.y,normal.z),name:this.staticNames.get(other.handle)||'obstacle'};
            }
          });
        });
        result[key]=best;
      }
      this.contactDetails=result; this.contacts={front:!!result.front,rear:!!result.rear};
      return this.contacts.front||this.contacts.rear;
    }
    bodyTouching() {
      let touching=false;
      for(const name of ['frame','pelvis','torso'])this.world.contactPairsWith(this.colliders[name],other=>this.world.contactPair(this.colliders[name],other,(manifold,flipped)=>{
        const first=flipped?other:this.colliders[name],second=flipped?this.colliders[name]:other;
        for(let i=0;i<manifold.numContacts();i++){
          const a=add(first.translation(),rot(first.rotation(),manifold.localContactPoint1(i)));
          const b=add(second.translation(),rot(second.rotation(),manifold.localContactPoint2(i)));
          if(dot(sub(b,a),manifold.normal())<.003)touching=true;
        }
      }));
      return touching;
    }
    remainingAirTime() {
      const velocity=this.centerOfMass().velocity;
      const wheels=['frontWheel','rearWheel'].map(name=>this.bodies[name].translation());
      const clearance=(wheel,t)=>{
        const x=wheel.x+velocity.x*t,z=wheel.z+velocity.z*t,y=wheel.y+velocity.y*t-4.905*t*t;
        const surface=BMX.Ramp.surface(x,z);
        return (y-surface.height)*surface.normal.y-GEOMETRY.wheelRadius;
      };
      const offsets=wheels.map(wheel=>Math.min(0,clearance(wheel,0)));
      let previous=Math.min(...wheels.map((wheel,i)=>clearance(wheel,0)-offsets[i]));
      for(let tick=1;tick<=120;tick++){
        const time=tick/60,gap=Math.min(...wheels.map((wheel,i)=>clearance(wheel,time)-offsets[i]));
        if(gap<=0){const fraction=previous>0?previous/(previous-gap):0;return (tick-1+fraction)/60;}
        previous=gap;
      }
      return 2;
    }
    requestTrick(name,input) {
      if(this.trick||this.bail)return;
      if(this.popPhase||this.popRequest){this.bufferedTrick={name,until:this.tick+(this.popRequest?Math.round(TUNING.jumpBuffer*120)+80:80)};return;}
      if(!this.airborne){this.bufferedTrick={name,until:this.tick+21};return;}
      const airtime=this.remainingAirTime();
      const duration=name==='tailwhip'?.50:name==='barspin'?.37:.3;
      const spinReserve=this.spin&&!this.spin.done&&name!=='tabletop'?TUNING.spinTime:0;
      if(input.assisted!==false && airtime<duration+.035+spinReserve){this.feedback(name==='tailwhip'?'Mehr Höhe für Tailwhip':name==='barspin'?'Mehr Höhe für Barspin':'Mehr Höhe für Tabletop');return;}
      const direction=input.spin<0?-1:1;
      this.trick={name,phase:'active',elapsed:0,angle:0,startAngle:this.headAngle,direction,peak:0,caught:false};
      if(name==='tabletop')this.torsoJoint.setLimits(-1.3,1.3);
      if(name==='barspin')this.disconnectHands();
      if(name==='barspin'||name==='tailwhip')this.headJoint.setLimits(-1000,1000);

      if(name==='tailwhip'){
        this.disconnectHands();this.hands=true;this.disconnectFeet();
        const fork=this.bodies.fork,pelvis=this.bodies.pelvis;
        const anchor=rot(conj(fork.rotation()),sub(pelvis.translation(),fork.translation()));
        const frameQ=qm(conj(fork.rotation()),pelvis.rotation());
        this.handJoint=this.world.createImpulseJoint(this.R.JointData.fixed(anchor,frameQ,V(),Q()),fork,pelvis,true);
      }
      this.emit('trick-start',{name});
    }
    updateTrick(input) {
      const t=this.trick;if(!t)return;
      t.elapsed+=DT;
      const frame=this.bodies.frame,pelvis=this.bodies.pelvis,fork=this.bodies.fork;
      if(t.name==='tabletop') {
        const torso=this.bodies.torso;
        const relative=qm(conj(frame.rotation()),torso.rotation());
        const angle=wrap(2*Math.atan2(relative.x,relative.w));
        const axis=rot(frame.rotation(),X),rate=dot(sub(torso.angvel(),frame.angvel()),axis);
        const holding=input.tabletop&&t.elapsed<.95&&(input.assisted===false||this.remainingAirTime()>TUNING.tabletopReturn);
        const desired=holding?t.direction*1.0:0;
        const torque=clamp((desired-angle)*450-rate*30,-180,180);
        this.motorWorkEstimate+=Math.max(0,torque*rate)*DT;
        this.torsoJoint.setMotorMaxForce(180);this.torsoJoint.configureMotorPosition(desired,450,30);
        t.peak=Math.max(t.peak,Math.abs(angle)); t.angle=angle;
        if(!holding&&t.peak>.48&&Math.abs(angle)<.16&&Math.abs(rate)<1.7)this.catchTrick();
      } else {
        this.headJoint.setMotorMaxForce(0);
        const sign=t.name==='tailwhip'?-t.direction:t.direction;
        const progress=sign*(this.headAngle-t.startAngle);
        const axis=rot(frame.rotation(),HEAD),relative=dot(sub(fork.angvel(),frame.angvel()),axis);
        const desired=sign*2*Math.PI;
        const rate=clamp((desired-(this.headAngle-t.startAngle))*15,-(t.name==='tailwhip'?18:24),(t.name==='tailwhip'?18:24));
        this.torquePair(fork,frame,mul(axis,clamp((rate-relative)*(t.name==='tailwhip'?50:3),-(t.name==='tailwhip'?180:45),(t.name==='tailwhip'?180:45))),'tricks',t.name==='tailwhip'?1600:600);
        t.angle=progress;
        if(progress>Math.PI*1.93&&Math.abs(relative)<1.3&&Math.abs(wrap(this.headAngle-t.startAngle))<.16)this.catchTrick();
      }
      if(this.trick&&this.trick.elapsed>1.6){this.trick.phase='missed';this.feedback('Catch verpasst');}
    }
    catchTrick() {
      const t=this.trick;if(!t)return;
      if(t.name!=='tabletop'&&this.handReach()>.605)return;
      if(t.name==='tailwhip'&&this.footReach()>.87)return;
      if(t.name==='tailwhip') { if(this.handJoint)this.world.removeImpulseJoint(this.handJoint,true);this.handJoint=null;this.connectFeet(true); }
      this.headJoint.setLimits(-.65,.65);
      if(t.name!=='tabletop')this.connectHands();this.hands=true;t.caught=true;this.pendingTricks.push({name:t.name,basePoints:{tabletop:150,barspin:250,tailwhip:400}[t.name],angle:t.angle});
      if(t.name==='tabletop')this.torsoJoint.setLimits(-TUNING.torsoLimit,TUNING.torsoLimit);
      this.emit('catch',{name:t.name});this.trick=null;
    }
    // Heading from the axle direction: it stays defined when the bike pitches past vertical at a lip.
    // A force on the whole rig, split by mass, moves the centre of mass without turning any body.
    pushRig(force) { for(const body of Object.values(this.bodies)) body.addForce(mul(force,body.mass()/GEOMETRY.mass),true); }
    heading(q) { const a = rot(q, Z); return Math.atan2(a.x, a.z); }
    acrossHeading(q) { return Math.abs(wrap(this.heading(q))) < Math.PI / 2 ? 0 : Math.PI; }
    // The line input crabs the target heading by a small angle: up moves toward -Z on either heading.
    targetHeading(q) { const across = this.acrossHeading(q); return across + (across === 0 ? 1 : -1) * (this.laneOffset || 0); }
    // Wheel-level height the rig would reach if all speed became height, compared with the local coping.
    reach() { const com = this.centerOfMass(), v = length(com.velocity); return com.position.y - this.comRest + v * v / 19.62; }
    lipHeight(p, velocity) { const side = velocity && Math.abs(velocity.x) > .3 ? Math.sign(velocity.x) : (p.x < 0 ? -1 : 1); return BMX.Ramp.lip(side, p.z).height; }
    // Seconds until the leading wheel would cross the local lip along the transition arc, or null if speed runs out first.
    leadingWheel(velocity) { const forward = rot(this.bodies.frame.rotation(), X); return this.bodies[dot(velocity, forward) >= 0 ? 'frontWheel' : 'rearWheel'].translation(); }
    timeToLip(frame, velocity) {
      const p = this.leadingWheel(velocity), side = p.x < 0 ? -1 : 1, edge = BMX.Ramp.lip(side, p.z), offset = Math.abs(p.x) - BMX.Ramp.halfFlat;
      if (velocity.x * side <= 0) return null;
      const now = Math.asin(clamp(Math.max(0, offset) / edge.radius, 0, 1)), remaining = edge.radius * (edge.angle - now);
      if (remaining <= 0) return 0;
      const s = length(velocity), atLip = this.lipSpeed(p, velocity);
      if (atLip <= .05) return null;
      return remaining / ((s + atLip) / 2);
    }
    lipSpeed(frame, velocity) {
      const p = this.leadingWheel(velocity), side = p.x < 0 ? -1 : 1, edge = BMX.Ramp.lip(side, p.z), wheel = p.y - GEOMETRY.wheelRadius, v = length(velocity);
      return Math.sqrt(Math.max(0, v * v - 19.62 * (edge.height - wheel)));
    }
    riderController(input,supported) {
      const frame=this.bodies.frame,pelvis=this.bodies.pelvis,q=frame.rotation(),p=frame.translation(),velocity=frame.linvel();
      const forward=rot(q,X),up=rot(q,Y),axle=rot(q,Z),normal=this.contactDetails.front?.normal||this.contactDetails.rear?.normal||BMX.Ramp.surface(p.x,p.z).normal;
      const speed=dot(velocity,forward),speedAbs=Math.abs(speed);
      this.balanceActive=!!supported;
      const rawJoints=this.world.impulseJoints.raw,balanceHandle=this.balanceJoint.handle;
      rawJoints.jointSetMotorMaxForce(balanceHandle,this.R.JointAxis.AngX,0);
      const trickOwnsFrame=this.trick&&this.trick.name!=='tabletop';
      if((supported||this.takeoff)&&!trickOwnsFrame)this.attitudeController(input,supported,q,normal,velocity,speed);else this.balanceActive=false;
      this.popCooldown=Math.max(0,this.popCooldown-DT);
      const climbing=Math.abs(p.x)>BMX.Ramp.halfFlat&&velocity.x*p.x>0;
      if(supported&&Math.abs(speed)>.5&&Math.abs(p.x)<BMX.Ramp.halfFlat+1.2)this.approachForward=speed>0;
      // Timing help holds a jump request made on the way up until the crouch fits the predicted lip crossing.
      // With timing help, a jump requested on the flat or on the way up waits for the lip. While it waits, the pump may
      // build toward the higher jump ceiling, so the rider arrives at the coping with speed to pop against.
      const approaching=Math.abs(p.x)<BMX.Ramp.halfFlat?velocity.x*Math.sign(p.x||1)>0||Math.abs(velocity.x)>1:climbing;
      // Holding pump is the complete assisted riding loop: build speed, prepare the lip, air and return forward.
      // Arm on the flat so the existing bounded pump has the whole approach to build takeoff speed.
      const autoAir=input.assisted!==false&&input.pump&&!input.brake&&!this.airborne&&!this.popPhase&&Math.abs(p.x)<1&&speed>3&&this.schwung>.8;
      if(input.pop&&supported&&this.popCooldown<=0&&!this.popPhase&&input.spin){
        // A deliberate hop-and-turn is available below the coping too. Capture the direction at the press;
        // releasing the arrow during the crouch must not cancel the half turn.
        this.hopTurn=-Math.sign(input.spin);this.popRequest=null;this.startPop(p,velocity);
      } else if(input.pop&&this.popRequest){
        this.popRequest.automatic=false;
      } else if((input.pop||autoAir)&&supported&&this.popCooldown<=0&&!this.popRequest){
        // A climb that cannot reach the coping pops right away (a transition hop); otherwise the request waits for the lip.
        const lipAir=!climbing||this.lipSpeed(p,velocity)>TUNING.autoLipSpeed;
        if(input.assisted!==false&&approaching&&Math.abs(speed)>1&&lipAir)this.popRequest={until:this.time+TUNING.jumpBuffer,automatic:!input.pop};
        else this.startPop(p,velocity);
      } else if(this.popRequest){
        if(this.popRequest.automatic&&(!input.pump||input.brake))this.popRequest=null;
      }
      if(this.popRequest){
        const wait=supported&&climbing?this.timeToLip(p,velocity):null;
        // Once the climb shows it will not reach the coping, the waiting request becomes a transition hop right away.
        const shortOfLip=climbing&&this.lipSpeed(p,velocity)<TUNING.autoLipSpeed;
        const lead=this.popRequest.automatic&&BMX.Ramp.lip(-1,p.z).region!=='large-extension'?TUNING.autoPopLead:TUNING.popLead;
        if(!supported||this.time>this.popRequest.until||shortOfLip||(wait!==null&&wait<=lead)){this.popRequest=null;if(supported)this.startPop(p,velocity);}
      }
      // Pumping supplies bounded work; the same supported crouch/pop stroke serves automatic and deliberate airs.
      const toward=velocity.x*Math.sign(p.x)>0;
      let extension=.55;
      if(input.pump&&supported){
        // Crouching under transition load absorbs hundreds of joules, so the stance stays extended while climbing.
        // A small crouch appears only near the turnaround, where the load is light; the tangential term does the work.
        const slow=clamp(1-speedAbs/1.5,0,1);
        extension=toward?.62-.12*slow:.62;
      }
      if(this.popPhase){this.popTimer+=DT;extension=this.popPhase===1?.32:0.72;if(this.popPhase===1&&this.popTimer>(this.time<this.flatPopUntil?.28:TUNING.lipCrouch)){this.popPhase=2;this.popTimer=0;}if(this.popPhase===2&&this.popTimer>.24){this.popPhase=0;this.popTimer=0;}}
      if(!supported&&!this.popPhase)extension=(input.spin||this.hopTurn||this.takeoff?.hopTurn)?.42:.57;
      // Absorb touchdown before returning to the pumping stance.
      if(supported&&this.time<this.landingUntil&&!this.popPhase)extension=.4;
      if(this.feet){
        // Stiffen posture for a flat hop; a transition pop first leans the rider into the wall.
        // Landing posture reacts through the rider/frame joint, never an external air-leveling force.
        const flatPop=this.time<this.flatPopUntil;
        const flightTime=this.remainingAirTime(),predicted=BMX.Ramp.surface(p.x+velocity.x*flightTime,p.z+velocity.z*flightTime).normal;
        const pitchError=Math.atan2(dot(forward,predicted),dot(up,predicted)),pitchRate=dot(frame.angvel(),axle);
        // Descending a transition the rider leans toward the downhill wheel, as riders do, so the bike cannot endo;
        // rolling backward that is the rear wheel, which keeps the front tire loaded for the next stall.
        const descending=Math.abs(p.x)>BMX.Ramp.halfFlat&&!climbing;
        const pitchRequest=flatPop||flightTime>.85?0:supported?(this.popPhase&&Math.abs(p.x)>2.6?Math.sign(p.x)*TUNING.popLean:descending?clamp(-TUNING.descentLean*Math.atan2(forward.y,up.y)*Math.sign(speed||1),-TUNING.descentLeanCap,TUNING.descentLeanCap):0):clamp(pitchError*1.5+pitchRate*.3,-1.3,1.3);
        // Bound the world-pose goal in every phase, including supported and long-flight phases.
        const worldPitch=Math.atan2(forward.y,up.y);
        const pitchTarget=clamp(pitchRequest,-worldPitch-0.6,-worldPitch+0.6);
        rawJoints.jointConfigureMotorPosition(this.legJoint.handle,this.R.JointAxis.AngZ,pitchTarget,flatPop?6000:supported?1800:600,flatPop?300:supported?160:60);
        rawJoints.jointSetMotorMaxForce(this.legJoint.handle,this.R.JointAxis.AngZ,flatPop?600:200+clamp((Math.acos(clamp(rot(pelvis.rotation(),Y).y,-1,1))-0.6)*1000,0,400));
        // Rolling backward the rider leans over the bars, loading the downhill front tire so a stall does not slide sideways.
        const fakieLean=supported&&speed<-.3&&climbing?TUNING.fakieHipShift*clamp(1-speedAbs/3,0,1):0;
        const desiredHipX=flatPop||supported||flightTime>.85?-.08+fakieLean:-.08+clamp(pitchError*.5,-.35,.35);
        const localDelta=rot(conj(q),sub(pelvis.translation(),frame.translation()));
        const localVelocity=rot(conj(q),sub(pelvis.linvel(),frame.velocityAtPoint(pelvis.translation())));
        const forceLocal=V(clamp((desiredHipX-localDelta.x)*6200-localVelocity.x*(flatPop?1200:780),-4000,4000),clamp((extension-localDelta.y)*(this.popPhase===2?12000:TUNING.legStiffness)-localVelocity.y*(this.popPhase===2?180:TUNING.legDamping)+75*9.81*up.y,-2200,this.popPhase===2?(flatPop?3500:TUNING.popForce):TUNING.legForce),clamp(-localDelta.z*3800-localVelocity.z*520,-1100,1100));
        this.forcePair(pelvis,frame,rot(q,forceLocal),this.bodyPoint(frame,V(-.08,0,0)),'rider',this.popPhase?TUNING.popPower:input.pump?1700:750);
        if(!this.trick||this.trick.name!=='tabletop')this.torsoJoint.configureMotorPosition(0,TUNING.torsoStiffness,60);
      }
      // Lateral grip supplement: Rapier's isotropic Coulomb contact has no tire self-alignment, so a crabbed rig slides
      // along the coping instead of tracking. This bounded force opposes the rig's sideways velocity while supported.
      if(supported){
        const com=this.centerOfMass(),side=dot(com.velocity,axle);
        const grip=clamp(-side*GEOMETRY.mass*TUNING.lateralGrip,-TUNING.lateralGripForce,TUNING.lateralGripForce);
        if(Math.abs(grip)>1)this.pushRig(mul(axle,grip));
      }
      // Bounded tangential rider work: the declared pumping assist. It fades out as the projected reach nears the coping.
      this.schwung=0;this.pumpRoom=0;
      if(supported){
        const v=length(velocity),lipH=this.lipHeight(p,velocity),ceiling=lipH+(this.popRequest?TUNING.jumpCeiling:input.assisted===false?TUNING.directCeiling:TUNING.pumpCeiling),reach=this.reach();
        this.schwung=clamp((reach-BMX.Ramp.ground)/(lipH+TUNING.pumpCeiling-BMX.Ramp.ground),0,1);
        this.pumpRoom=clamp((ceiling-reach)/TUNING.pumpFade,0,1);
        // Backward climbs are absorbed (negative work only) so the stall happens low on the transition. A stall high on
        // the wall with the light downhill wheel slides sideways; riders brake or kick-turn instead of stalling there.
        if(climbing&&speed<-.3&&!this.popPhase&&v>.3){
          const excess=reach-(BMX.Ramp.ground+TUNING.fakieReach);
          if(excess>0){const drag=clamp(excess*GEOMETRY.mass*14,0,TUNING.fakieAbsorb);this.pushRig(mul(velocity,-drag/v));}
        }
        if(input.pump&&!this.popPhase&&v>.3&&speed>-.3){
          const room=this.pumpRoom;
          let force=GEOMETRY.mass*TUNING.pumpAccel*room;
          if(force*v>TUNING.pumpPower)force=TUNING.pumpPower/v;
          if(force>0){this.pushRig(mul(velocity,force/v));this.work.rider+=force*v*DT;this.maxPower=Math.max(this.maxPower,force*v);}
        }
      }
      if(!this.trick||this.trick.name==='tabletop') {
        let steer=0;
        if(supported){
          const lane=clamp(input.lane||0,-1,1),turn=clamp(input.spin||0,-1,1),headingSign=this.acrossHeading(q)?-1:1;
          // Up/Down adjusts the world-fixed line gently; Left/Right carves more strongly relative to the rider.
          // Both steer the wheels and the balance target, so the attitude assist follows the requested ground turn.
          // Straighten before climbing the wall, and let the landing compression settle before a fresh carve.
          const carveRoom=this.time<this.landingUntil?0:clamp((BMX.Ramp.halfFlat+TUNING.carveWallMargin-Math.abs(p.x))/TUNING.carveFade,0,1);
          const offset=clamp(lane*TUNING.laneAngle-(this.popPhase?0:turn*headingSign*TUNING.carveAngle*carveRoom),-TUNING.carveAngle,TUNING.carveAngle);
          let outward=-offset*Math.sign(p.z)>0?clamp((BMX.Ramp.halfWidth-TUNING.laneMargin-Math.abs(p.z))/.8,0,1):1;
          // On wall A the extension risers are vertical faces; both inputs fade out before steering into one.
          if(p.x<-BMX.Ramp.halfFlat-.3)for(const zone of BMX.Ramp.zones)for(const edge of [zone.start,zone.end]){
            if(Math.abs(edge)>=BMX.Ramp.halfWidth)continue;
            const toward=-offset*Math.sign(edge-p.z)>0,gap=Math.abs(edge-p.z);
            if(toward&&gap<TUNING.riserMargin)outward=Math.min(outward,gap/TUNING.riserMargin);
          }
          // A carve is rider-relative: right is a clockwise turn seen from above, so a negative yaw.
          // A trailing front wheel is unstable, so backward travel keeps only a fraction of the steering authority.
          const fakie=speed<-.3?TUNING.fakieSteer:1,slope=clamp(normal.y,0,1)*clamp(normal.y,0,1)*fakie;
          this.laneOffset=offset*outward*slope;
          steer=-turn*(this.popPhase?TUNING.steerPop:TUNING.steerTurn*carveRoom)*slope*outward;
          const cap=clamp(Math.atan(TUNING.lateralG*9.81*GEOMETRY.wheelbase/Math.max(1,speedAbs*speedAbs)),.07,.3);
          if(turn&&!this.popPhase)steer+=clamp(wrap(this.targetHeading(q)-this.heading(q))*TUNING.recenterGain*Math.sign(speed||1),-TUNING.recenterCap*fakie,TUNING.recenterCap*fakie);
          steer=clamp(steer,-cap,cap);this.carveSteer=steer*slope;
          if(!turn)steer+=clamp(wrap(this.targetHeading(q)-this.heading(q))*TUNING.recenterGain*Math.sign(speed||1),-TUNING.recenterCap*fakie,TUNING.recenterCap*fakie);
        }
        if(!supported){this.carveSteer=0;this.laneOffset=0;}this.steeringTarget=steer;
        // Rolling backward the head is held stiff: a trailing front wheel that can castor flips the bike within a second.
        const fakieHold=supported&&speed<-.3;
        const spinning=!supported&&this.spin&&!this.spin.done;
        this.headJoint.configureMotorModel(this.R.MotorModel.ForceBased);this.headJoint.setMotorMaxForce(fakieHold?TUNING.fakieHeadTorque:supported?100:spinning?160:22);this.headJoint.configureMotorPosition(steer,fakieHold?3000:supported?400:spinning?600:45,fakieHold?60:supported?10:spinning?20:5);
      }
      if(supported){
        const rear=this.bodies.rearWheel;
        const wheelRate=dot(sub(rear.angvel(),frame.angvel()),axle);
        if(input.pump&&Math.abs(p.x)<2.15&&speed>-.2&&speed<7.2){const torque=-36*this.pumpRoom;this.torquePair(rear,frame,mul(axle,torque),'pedal',550);}
        const resistance=input.brake?clamp(-wheelRate*4.5,-65,65):clamp(-wheelRate*.045,-.9,.9);
        this.torquePair(rear,frame,mul(axle,resistance),'brake',0);
      }
      this.spinController(input,supported,p,velocity,q,forward);
    }
    // Rig attitude assist: one explicit, bounded external PD torque on the frame keeps heading, roll and pitch near an
    // ideal riding attitude. Supported, that is the nearest across-ramp heading aligned with the surface; airborne, it is
    // the spin goal with the bike levelled toward the predicted landing surface. It replaces the earlier roll-only motor.
    attitudeController(input,supported,q,normal,velocity,speed) {
      const frame=this.bodies.frame,p=frame.translation();
      let heading,upTarget,limit;
      if(supported){
        heading=this.targetHeading(q);
        // Carving leans the reference into the turn so the tires, not the assist, carry the lateral load.
        const lean=TUNING.leanGain*Math.atan(speed*speed*Math.tan(this.carveSteer||0)/(9.81*GEOMETRY.wheelbase))*Math.sign(speed||1);
        const fwd=V(Math.cos(heading),0,-Math.sin(heading));
        upTarget=rot(axisQ(fwd,lean),normal);
        limit=TUNING.attitudeTorque;
      } else {
        const spinning=this.spin&&!this.spin.done&&!(this.trick&&this.trick.name!=='tabletop');
        heading=spinning?this.spin.goal:this.acrossHeading(q)===0?Math.round(this.airYaw/(2*Math.PI))*2*Math.PI:this.airYaw;
        if(spinning)heading=this.spin.goal;else heading=this.airYaw;
        const flight=this.remainingAirTime(),predicted=BMX.Ramp.surface(p.x+velocity.x*flight,p.z+velocity.z*flight).normal;
        const blend=clamp(1-flight/.6,0,1);
        upTarget=unit(add(mul(Y,1-blend),mul(V(predicted.x,predicted.y,predicted.z),blend)));
        limit=TUNING.attitudeTorqueAir;
      }
      // Build the target basis: forward along the heading, projected onto the plane of the target up vector.
      let fwd=V(Math.cos(heading),0,-Math.sin(heading));
      fwd=unit(sub(fwd,mul(upTarget,dot(fwd,upTarget))));
      const axleT=cross(fwd,upTarget);
      const target=this.basisQuaternion(fwd,upTarget,axleT);
      const err=qm(target,conj(q));
      let angle=2*Math.acos(clamp(err.w,-1,1));const sn=Math.sqrt(Math.max(0,1-err.w*err.w));
      let axis=sn>1e-6?V(err.x/sn,err.y/sn,err.z/sn):V(0,1,0);
      if(angle>Math.PI){angle-=2*Math.PI;}
      const omega=frame.angvel(),raw=sub(mul(axis,angle*TUNING.attitudeGain),mul(omega,TUNING.attitudeDamping));
      // Roll needs a gain above the rig's gravity stiffness (about 850 N·m/rad) or a stationary bike settles into a lean.
      const fxq=rot(q,X),rollExtra=mul(fxq,(TUNING.attitudeRollGain-TUNING.attitudeGain)*angle*dot(axis,fxq));
      // Heading gets a stiffer gain: a few degrees of crab at riding speed drift the line by half a metre per crossing.
      const fyq=rot(q,Y),yawExtra=mul(fyq,(TUNING.attitudeYawGain-TUNING.attitudeGain)*angle*dot(axis,fyq));
      // Bound the torque per body axis: roll about local X, yaw about local Y, pitch about the axle (local Z).
      // Supported, pitch follows the surface through the tires and gets no assist; fakie travel gets more yaw authority.
      const fx=rot(q,X),fy=rot(q,Y),fz=rot(q,Z);const rawYaw=add(raw,yawExtra),rawRoll=add(raw,rollExtra);
      const yawLimit=supported?((speed<-.3||Math.abs(speed)<1.5)?TUNING.attitudeYawFakie:limit):TUNING.attitudeYawAir;
      // A tabletop lays the bike over through the hip hinge; the roll assist only keeps a light hold so the bike comes back up.
      const rollLimit=this.trick&&this.trick.name==='tabletop'?TUNING.attitudeRollTabletop:limit;
      const torque=add(add(mul(fx,clamp(dot(rawRoll,fx),-rollLimit,rollLimit)),mul(fy,clamp(dot(rawYaw,fy),-yawLimit,yawLimit))),mul(fz,supported?0:clamp(dot(raw,fz),-TUNING.attitudePitchAir,TUNING.attitudePitchAir)));
      frame.addTorque(torque,true);
      this.balanceActive=true;
      this.balanceWorkEstimate+=Math.max(0,dot(torque,omega))*DT;
    }
    basisQuaternion(f,u,a) {
      // Columns: local X -> f, local Y -> u, local Z -> a.
      const m00=f.x,m01=u.x,m02=a.x,m10=f.y,m11=u.y,m12=a.y,m20=f.z,m21=u.z,m22=a.z,tr=m00+m11+m22;
      let x,y,z,w;
      if(tr>0){const S=Math.sqrt(tr+1)*2;w=.25*S;x=(m21-m12)/S;y=(m02-m20)/S;z=(m10-m01)/S;}
      else if(m00>m11&&m00>m22){const S=Math.sqrt(1+m00-m11-m22)*2;w=(m21-m12)/S;x=.25*S;y=(m01+m10)/S;z=(m02+m20)/S;}
      else if(m11>m22){const S=Math.sqrt(1+m11-m00-m22)*2;w=(m02-m20)/S;x=(m01+m10)/S;y=.25*S;z=(m12+m21)/S;}
      else{const S=Math.sqrt(1+m22-m00-m11)*2;w=(m10-m01)/S;x=(m02+m20)/S;y=(m12+m21)/S;z=.25*S;}
      return Q(x,y,z,w);
    }
    startPop(p,velocity) {
      if(Math.abs(p.x)<2.6||velocity.x*p.x<0)this.flatPopUntil=this.time+1.3;
      this.popPhase=1;this.popTimer=0;this.popCooldown=.85;
    }
    // Airborne rotation assist: an explicit external yaw torque that turns a wall air into a 180 (or a held 360).
    // It is torque only, so the centre of mass stays ballistic. It pauses while a barspin or tailwhip owns the frame.
    spinController(input,supported,p,velocity,q,forward) {
      const frame=this.bodies.frame;
      if(supported||!this.airborne||!this.takeoff){return;}
      // A wall air is established once the rig has been clear for 0.1 s and its wheels are near or above the coping;
      // brief lip scrambles must not trigger the return or rotation assists.
      const wallAir=Math.abs(this.takeoff.position.x)>BMX.Ramp.halfFlat+.9&&this.takeoff.velocity.y>1.2&&this.airTicks>=6&&Math.min(this.bodies.frontWheel.translation().y,this.bodies.rearWheel.translation().y)-GEOMETRY.wheelRadius>this.lipHeight(p)-.5;
      if(wallAir){
        // Return assist: the measured lips are 61° to 64°, so an honest takeoff drifts over the deck. A bounded horizontal
        // force pulls the centre of mass back toward the ramp. It has no vertical component and cannot add height.
        const side=this.takeoff.position.x<0?-1:1,com=this.centerOfMass(),outward=com.velocity.x*side;
        const pull=clamp((outward+TUNING.returnInward)*GEOMETRY.mass*TUNING.returnGain,0,TUNING.returnForce);
        // The same assist holds the line along the coping, so a spinning rig does not drift toward the deck ends.
        const hold=clamp(-com.velocity.z*GEOMETRY.mass*TUNING.returnGain,-TUNING.returnHold,TUNING.returnHold);
        this.pushRig(V(-side*pull,0,hold));if(pull>0)this.work.return+=pull*Math.abs(com.velocity.x)*DT;
      }
      const hopAir=!!this.takeoff.hopTurn;
      if(!this.spin&&(wallAir||hopAir)){
        // A forward approach needs a half turn to land rolling forward; a fakie approach needs none. Without enough
        // estimated airtime for the half turn the rider lands fakie instead of half-rotated.
        const direction=this.takeoff.hopTurn||(input.spin?-Math.sign(input.spin):(this.acrossHeading(q)?1:-1));
        // A hop trick needs the whole air; with one queued or running the rider lands fakie instead of turning.
        const trickPending=!!(this.trick||this.bufferedTrick);
        const turns=(hopAir||this.takeoff.forward)&&!trickPending&&this.remainingAirTime()>=TUNING.spinTime?1:0;
        this.spinDirection=direction;
        this.spin={target:this.airYaw+direction*Math.PI*turns,goal:this.airYaw,direction,turns,done:turns===0,extended:false};
      }
      if(!this.spin)return;
      const remaining=this.remainingAirTime();
      // The half turn may still start later: once the rig is clearly rising, or after a trick catch with airtime to spare.
      if(this.spin.turns===0&&!this.spin.extended&&(hopAir||this.takeoff.forward)&&!this.trick&&!this.bufferedTrick&&remaining>=TUNING.lateSpinTime){this.spin.target+=this.spin.direction*Math.PI;this.spin.turns=1;this.spin.done=false;}
      // Holding a direction adds one more half turn when the estimated airtime allows it.
      if(!hopAir&&!this.spin.extended&&input.spin&&-Math.sign(input.spin)===this.spin.direction&&remaining>.75&&Math.abs(this.spin.target-this.airYaw)<.8){this.spin.target+=this.spin.direction*Math.PI;this.spin.turns++;this.spin.done=false;this.spin.extended=true;}
      if(this.spin.turns===0)return;
      if(this.trick&&this.trick.name!=='tabletop')return;
      // The heading goal advances toward the spin target at the assist rate; the attitude controller follows it.
      const error=this.spin.target-this.spin.goal;
      this.spin.goal+=clamp(error,-TUNING.yawRate*DT,TUNING.yawRate*DT);
      const actual=this.spin.target-this.airYaw;
      if(Math.abs(error)<.05&&Math.abs(actual)<.12&&Math.abs(dot(frame.angvel(),rot(q,Y)))<1.5)this.spin.done=true;
    }
    centerOfMass() {
      let position=V(),velocity=V(),mass=0;
      for(const body of Object.values(this.bodies)){const m=body.mass();mass+=m;position=add(position,mul(body.worldCom(),m));velocity=add(velocity,mul(body.linvel(),m));}
      return {position:mul(position,1/mass),velocity:mul(velocity,1/mass),mass};
    }
    angularMomentum() {
      const center=this.centerOfMass();let momentum=V();
      for(const body of Object.values(this.bodies)){
        const w=body.angvel(),I=body.effectiveAngularInertia();
        const spin=V(I.m11*w.x+I.m12*w.y+I.m13*w.z,I.m12*w.x+I.m22*w.y+I.m23*w.z,I.m13*w.x+I.m23*w.y+I.m33*w.z);
        const orbital=cross(sub(body.worldCom(),center.position),mul(sub(body.linvel(),center.velocity),body.mass()));
        momentum=add(momentum,add(spin,orbital));
      }
      return momentum;
    }
    energy() {
      let kinetic=0,potential=0;
      for(const body of Object.values(this.bodies)){
        const v=body.linvel(),w=body.angvel(),I=body.effectiveAngularInertia();
        kinetic+=.5*body.mass()*dot(v,v)+.5*(w.x*(I.m11*w.x+I.m12*w.y+I.m13*w.z)+w.y*(I.m12*w.x+I.m22*w.y+I.m23*w.z)+w.z*(I.m13*w.x+I.m23*w.y+I.m33*w.z));
        potential+=body.mass()*9.81*body.worldCom().y;
      }
      return {kinetic,potential,total:kinetic+potential};
    }
    startBail(reason) { if(this.bail)return;this.bail=true;this.bailReason=reason;this.bailTimer=0;this.pendingTricks=[];this.bufferedTrick=null;this.emit('bail',{reason}); }
    step(input = {}, dt = DT) {
      if(Math.abs(dt-DT)>1e-8)throw new Error('BMX physics requires fixed 1/120 second steps');
      this.tick++;this.time+=DT;this._snapshot=null;
      const before=this.centerOfMass();
      for(const body of Object.values(this.bodies)){body.resetForces(true);body.resetTorques(true);}
      const supported=this.contacts.front||this.contacts.rear;
      if(this.bail||input.passive){this.headJoint.setMotorMaxForce(0);this.torsoJoint.setMotorMaxForce(0);this.world.impulseJoints.raw.jointSetMotorMaxForce(this.balanceJoint.handle,this.R.JointAxis.AngX,0);this.balanceActive=false;if(this.legJoint)this.world.impulseJoints.raw.jointSetMotorMaxForce(this.legJoint.handle,this.R.JointAxis.AngZ,0);}
      else this.torsoJoint.setMotorMaxForce(this.time<this.landingUntil?TUNING.torsoLanding:TUNING.torsoHold);
      if(!this.bail&&!input.passive){
        this.riderController(input,supported);
        if(input.barspin)this.requestTrick('barspin',input);
        if(input.tailwhip)this.requestTrick('tailwhip',input);
        if(input.tabletop&&!this.trick&&!this.pendingTricks.some(t=>t.name==='tabletop'))this.requestTrick('tabletop',input);
        if(this.bufferedTrick&&this.airborne&&!this.popPhase&&!this.popRequest){const buffered=this.bufferedTrick;this.bufferedTrick=null;if(this.tick<=buffered.until)this.requestTrick(buffered.name,input);}
        if(this.bufferedTrick&&this.tick>this.bufferedTrick.until)this.bufferedTrick=null;
        this.updateTrick(input);
      }
      for(let substep=0;substep<2;substep++)this.world.step();
      const currentAngle=this.headRotation();this.headAngle+=wrap(currentAngle-this.lastHeadAngle);this.lastHeadAngle=currentAngle;
      const nowSupported=this.support();
      const position=this.bodies.frame.translation(),q=this.bodies.frame.rotation(),up=rot(q,Y);
      const yawNow=this.heading(q);this.airYaw+=wrap(yawNow-this.lastYaw);this.lastYaw=yawNow;
      if(nowSupported){this.hasSupported=true;this.supportTicks++;this.airTicks=0;}else{this.supportTicks=0;this.airTicks++;}
      if(!this.airborne&&this.hasSupported&&this.airTicks>=6){
        this.airborne=true;this.airStart=this.time;this.airPeak=position.y;this.airPeakHeight=0;this.spin=null;
        // A brief bounce while crouching is not the requested hop. Keep its turn for the extension's real takeoff.
        const hopTurn=this.popPhase!==1?this.hopTurn:0;
        this.takeoff={position:V(position.x,position.y,position.z),velocity:before.velocity,forward:this.approachForward!==false,hopTurn};
        if(hopTurn)this.hopTurn=0;
        this.emit('takeoff',this.takeoff);
      }
      if(this.airborne){this.airPeak=Math.max(this.airPeak,position.y);this.airPeakHeight=Math.max(this.airPeakHeight,this.airHeight());}
      if(this.airborne&&nowSupported&&this.supportTicks>=2){
        const normal=this.contactDetails.front?.normal||this.contactDetails.rear.normal;
        const impact=-dot(before.velocity,normal),axle=rot(q,Z),travel=before.velocity,lateral=Math.abs(dot(travel,axle));
        const scramble=this.time-this.airStart<.2;
        if(!this.bail&&(impact>8.5||(!scramble&&dot(up,normal)<.25)||lateral>5.5||!this.hands||!this.feet||this.trick&&this.trick.phase==='missed'))this.startBail(!this.hands||!this.feet?'Catch verpasst':'Landung verpasst');
        if(!this.bail){
          const tricks=this.pendingTricks.splice(0);const airTime=this.time-this.airStart;
          const spin=this.spin&&this.spin.done?this.spin.turns*180:0,halfCab=!!(this.spin&&this.spin.done&&this.spin.turns===1&&!this.takeoff.forward);
          this.landingUntil=this.time+0.4;this.emit('land',{tricks,airTime,impact,position:V(position.x,position.y,position.z),clean:impact<5.5,height:this.airPeakHeight,region:BMX.Ramp.lip(position.x<0?-1:1,position.z).region,spin,halfCab,forward:this.takeoff?this.takeoff.forward:true});
          for(const trick of tricks)this.emit('trick',Object.assign({landed:true},trick));
        }
        this.airborne=false;this.trick=null;this.spin=null;this.takeoff=null;this.torsoJoint.setLimits(-TUNING.torsoLimit,TUNING.torsoLimit);
      }
      this.bodyContactTicks=this.bodyTouching()?this.bodyContactTicks+1:0;
      this.deckTicks=nowSupported&&BMX.Ramp.surface(position.x,position.z).region==='deck'?(this.deckTicks||0)+1:0;
      if(!this.bail&&this.tick>40){
        if(![position.x,position.y,position.z,q.x,q.y,q.z,q.w].every(Number.isFinite))this.startBail('Instabilität');
        else if(position.y<-.6||Math.abs(position.x)>8.5||Math.abs(position.z)>BMX.Ramp.halfWidth+.65)this.startBail('Rampe verlassen');
        else if(this.bodyContactTicks>8)this.startBail('Rahmenkontakt');
        else if(nowSupported&&up.y<-.15)this.startBail('Gleichgewicht verloren');
        else if(this.deckTicks>70)this.startBail('Auf dem Deck gelandet');
        else if(length(sub(this.bodies.pelvis.translation(),position))>1.6)this.startBail('Halt verloren');
      }
      if(this.bail){this.bailTimer+=DT;if(this.bailTimer>1.45&&!input.noRecovery){const count=this.recoveryCount+1;this.reset({start:true,z:clamp(position.z,-5.8,5.8)});this.recoveryCount=count;this.emit('recover');}}
      return this.snapshot();
    }
    airHeight() {
      const position=this.bodies.frame.translation(),wheels=[this.bodies.frontWheel.translation().y,this.bodies.rearWheel.translation().y];
      return Math.max(0,Math.min(...wheels)-GEOMETRY.wheelRadius-BMX.Ramp.lip(position.x<0?-1:1,position.z).height);
    }
    snapshot() {
      if(this._snapshot)return this._snapshot;
      const frame=this.bodies.frame,position=frame.translation(),q=frame.rotation(),velocity=frame.linvel(),com=this.centerOfMass();
      const transforms={};for(const [name,body] of Object.entries(this.bodies)){const p=body.translation(),r=body.rotation();transforms[name]={position:V(p.x,p.y,p.z),quaternion:Q(r.x,r.y,r.z,r.w)};}
      const speed=dot(velocity,rot(q,X));
      let mode=this.bail?'bail':this.airborne?'air':this.contacts.front&&this.contacts.rear?(speed<-.3?'fakie':'rolling'):this.contacts.front?'front-wheel':this.contacts.rear?'rear-wheel':'settling';
      if(!this.bail&&!this.airborne&&Object.values(this.contactDetails).some(c=>c&&c.name.includes('coping')))mode='coping';
      const airHeight=this.airborne?this.airHeight():0;
      this._snapshot={airHeight,balanceActive:this.balanceActive,balanceWorkEstimate:this.balanceWorkEstimate,motorWorkEstimate:this.motorWorkEstimate,tick:this.tick,time:this.time,position:V(position.x,position.y,position.z),quaternion:Q(q.x,q.y,q.z,q.w),velocity:V(velocity.x,velocity.y,velocity.z),speed,contacts:Object.assign({},this.contacts),contactDetails:this.contactDetails,airborne:this.airborne,mode,bail:this.bail,bailReason:this.bailReason,trick:this.trick?Object.assign({},this.trick):null,pendingTricks:this.pendingTricks.map(t=>Object.assign({},t)),bodies:transforms,support:{hands:this.hands,feet:this.feet},centerOfMass:com,angularMomentum:this.angularMomentum(),energy:this.energy(),work:Object.assign({},this.work),maxActuatorPower:this.maxPower,steering:this.steeringTarget,popPhase:this.popPhase,popPending:!!this.popRequest,recoveries:this.recoveryCount,schwung:this.schwung,airPeakHeight:this.airPeakHeight,spin:this.spin?{target:this.spin.target,direction:this.spin.direction,turns:this.spin.turns,done:this.spin.done,progress:this.airYaw}:null};
      return this._snapshot;
    }
    dispose(){if(this.world){this.world.free();this.world=null;}}
  }
  BMX.Physics=Physics;BMX.BikeGeometry=GEOMETRY;
}());
