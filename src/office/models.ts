import * as THREE from 'three';

export interface WorkerRig {
  id: string;
  name: string;
  role: string;
  root: THREE.Group;
  bodyPivot: THREE.Group;
  torso: THREE.Mesh;
  headGroup: THREE.Group;
  leftArm: THREE.Group;
  leftForearm: THREE.Group;
  rightArm: THREE.Group;
  rightForearm: THREE.Group;
  leftLeg: THREE.Group;
  leftShin: THREE.Group;
  rightLeg: THREE.Group;
  rightShin: THREE.Group;
  coffeeMug: THREE.Group;
  carryBox: THREE.Group;
  hitProxy: THREE.Mesh;
}

export interface ServerRackRig {
  group: THREE.Group;
  leds: THREE.Mesh[];
}

export interface WorkerAppearance {
  id: string;
  name: string;
  role: string;
  shirtColor: number;
  pantsColor: number;
  skinColor: number;
  hairColor: number;
  hairStyle: 'short' | 'bob' | 'spiky' | 'bun';
  hasGlasses?: boolean;
  hasHeadphones?: boolean;
}

export function buildWorkstation(
  monitorMat: THREE.MeshStandardMaterial,
  shadowTex: THREE.CanvasTexture,
): THREE.Group {
  const group = new THREE.Group();

  const oakMat = new THREE.MeshStandardMaterial({ color: 0x9c744f, roughness: 0.65, metalness: 0.05 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x202632, roughness: 0.28, metalness: 0.85 });
  const darkPlasticMat = new THREE.MeshStandardMaterial({ color: 0x171b22, roughness: 0.45, metalness: 0.15 });
  const fabricMat = new THREE.MeshStandardMaterial({ color: 0x2a3342, roughness: 0.85, metalness: 0.02 });
  const ceramicMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.22, metalness: 0.05 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.3, metalness: 0.2, emissive: 0x052e1f, emissiveIntensity: 0.4 });

  // Ground contact shadow
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.3, 1.8),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.42 }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, 0.012, 0.15);
  group.add(shadow);

  // Desk tabletop (beveled feel via layered rim + top)
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.06, 0.85), oakMat);
  top.position.set(0, 0.74, 0);
  top.castShadow = true;
  top.receiveShadow = true;
  group.add(top);

  // 4 Steel legs + crossbeam
  const legGeo = new THREE.BoxGeometry(0.05, 0.71, 0.05);
  const legOffsets: [number, number][] = [
    [-0.8, -0.36],
    [0.8, -0.36],
    [-0.8, 0.36],
    [0.8, 0.36],
  ];
  for (const [lx, lz] of legOffsets) {
    const leg = new THREE.Mesh(legGeo, steelMat);
    leg.position.set(lx, 0.355, lz);
    leg.castShadow = true;
    group.add(leg);
  }
  const cross = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.04, 0.04), steelMat);
  cross.position.set(0, 0.22, -0.36);
  group.add(cross);

  // Dual Monitor Stand & 2 Screens
  const standBase = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.02, 0.18), steelMat);
  standBase.position.set(0, 0.78, -0.24);
  group.add(standBase);

  const standPole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 0.28, 10), steelMat);
  standPole.position.set(0, 0.92, -0.26);
  group.add(standPole);

  [-0.31, 0.31].forEach((mx, i) => {
    const monGroup = new THREE.Group();
    monGroup.position.set(mx, 1.03, -0.22);
    monGroup.rotation.y = i === 0 ? 0.14 : -0.14;

    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.35, 0.025), darkPlasticMat);
    bezel.castShadow = true;
    monGroup.add(bezel);

    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.31), monitorMat);
    screen.position.z = 0.014;
    monGroup.add(screen);

    group.add(monGroup);
  });

  // Desk mat + mechanical keyboard + mouse
  const deskMat = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.008, 0.34), darkPlasticMat);
  deskMat.position.set(0, 0.774, 0.12);
  group.add(deskMat);

  const kb = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.02, 0.14), steelMat);
  kb.position.set(-0.06, 0.788, 0.12);
  group.add(kb);

  const kbGlow = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.005, 0.11), accentMat);
  kbGlow.position.set(-0.06, 0.799, 0.12);
  group.add(kbGlow);

  const mouse = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.022, 0.1), steelMat);
  mouse.position.set(0.24, 0.789, 0.12);
  group.add(mouse);

  // Ceramic Coffee Mug on desk
  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.034, 0.09, 12), ceramicMat);
  mug.position.set(0.62, 0.815, 0.15);
  mug.castShadow = true;
  group.add(mug);

  // Ergonomic Swivel Chair (placed at z = 0.65)
  const chair = new THREE.Group();
  chair.position.set(0, 0, 0.65);

  const starBase = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.28, 0.04, 5), steelMat);
  starBase.position.y = 0.04;
  chair.add(starBase);

  const gasLift = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.38, 10), steelMat);
  gasLift.position.y = 0.24;
  chair.add(gasLift);

  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.07, 0.46), fabricMat);
  seat.position.y = 0.45;
  seat.castShadow = true;
  chair.add(seat);

  const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.5, 0.06), fabricMat);
  backrest.position.set(0, 0.73, 0.21);
  backrest.rotation.x = 0.08;
  backrest.castShadow = true;
  chair.add(backrest);

  [-0.25, 0.25].forEach((ax) => {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.18, 0.26), darkPlasticMat);
    arm.position.set(ax, 0.57, 0.02);
    chair.add(arm);
  });

  group.add(chair);
  return group;
}

export function buildServerRack(shadowTex: THREE.CanvasTexture): ServerRackRig {
  const group = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x161a23, roughness: 0.3, metalness: 0.85 });
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0x262d3d, roughness: 0.42, metalness: 0.7 });

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 1.3),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.48 }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.012;
  group.add(shadow);

  // Main Cabinet Body
  const cabinet = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.05, 0.8), frameMat);
  cabinet.position.y = 1.025;
  cabinet.castShadow = true;
  cabinet.receiveShadow = true;
  group.add(cabinet);

  // Top Ventilation Cap
  const cap = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.06, 0.85), bladeMat);
  cap.position.y = 2.07;
  group.add(cap);

  // 6 Server Blades + 12 Emissive LEDs
  const leds: THREE.Mesh[] = [];
  const ledGeo = new THREE.BoxGeometry(0.05, 0.025, 0.02);
  for (let i = 0; i < 6; i++) {
    const by = 0.34 + i * 0.28;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.2, 0.04), bladeMat);
    blade.position.set(0, by, 0.405);
    group.add(blade);

    for (let j = 0; j < 2; j++) {
      const ledMat = new THREE.MeshStandardMaterial({
        color: j === 0 ? 0x10b981 : 0x38bdf8,
        emissive: j === 0 ? 0x10b981 : 0x38bdf8,
        emissiveIntensity: 0.9,
        roughness: 0.2,
      });
      const led = new THREE.Mesh(ledGeo, ledMat);
      led.position.set(-0.28 + j * 0.1, by + 0.03, 0.43);
      group.add(led);
      leds.push(led);
    }
  }

  return { group, leds };
}

export function buildLoungeZone(shadowTex: THREE.CanvasTexture): THREE.Group {
  const group = new THREE.Group();

  const sofaFabric = new THREE.MeshStandardMaterial({ color: 0x364459, roughness: 0.88, metalness: 0.02 });
  const cushionMat = new THREE.MeshStandardMaterial({ color: 0x4b5c75, roughness: 0.82, metalness: 0.02 });
  const pillowAccent1 = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.85, metalness: 0.02 });
  const pillowAccent2 = new THREE.MeshStandardMaterial({ color: 0x0d9488, roughness: 0.85, metalness: 0.02 });
  const walnutMat = new THREE.MeshStandardMaterial({ color: 0x5c3d28, roughness: 0.52, metalness: 0.08 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x1f242d, roughness: 0.25, metalness: 0.88 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.16, metalness: 0.94 });

  // Sofa Shadow
  const sofaShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.1, 1.5),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.45 }),
  );
  sofaShadow.rotation.x = -Math.PI / 2;
  sofaShadow.position.set(0, 0.014, 0);
  group.add(sofaShadow);

  // Sofa Base + Seat Cushions + Backrest + Armrests + Pillows (9 parts)
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 0.95), walnutMat);
  plinth.position.set(0, 0.1, 0);
  plinth.castShadow = true;
  group.add(plinth);

  const seatCushion = new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.22, 0.85), cushionMat);
  seatCushion.position.set(0, 0.28, 0.04);
  seatCushion.castShadow = true;
  seatCushion.receiveShadow = true;
  group.add(seatCushion);

  const backCushion = new THREE.Mesh(new THREE.BoxGeometry(2.48, 0.48, 0.22), sofaFabric);
  backCushion.position.set(0, 0.56, -0.34);
  backCushion.rotation.x = -0.1;
  backCushion.castShadow = true;
  group.add(backCushion);

  [-1.24, 1.24].forEach((ax) => {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.46, 0.95), sofaFabric);
    arm.position.set(ax, 0.38, 0);
    arm.castShadow = true;
    group.add(arm);
  });

  const pillow1 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.3, 0.12), pillowAccent1);
  pillow1.position.set(-0.88, 0.49, -0.14);
  pillow1.rotation.set(-0.25, 0.2, 0.15);
  group.add(pillow1);

  const pillow2 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.3, 0.12), pillowAccent2);
  pillow2.position.set(0.88, 0.49, -0.14);
  pillow2.rotation.set(-0.25, -0.2, -0.15);
  group.add(pillow2);

  // Coffee Table in front of sofa
  const tableGroup = new THREE.Group();
  tableGroup.position.set(0, 0, 1.15);

  const tableTop = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.05, 0.65), walnutMat);
  tableTop.position.y = 0.36;
  tableTop.castShadow = true;
  tableTop.receiveShadow = true;
  tableGroup.add(tableTop);

  [
    [-0.55, -0.25],
    [0.55, -0.25],
    [-0.55, 0.25],
    [0.55, 0.25],
  ].forEach(([tx, tz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.015, 0.35, 8), steelMat);
    leg.position.set(tx, 0.175, tz);
    tableGroup.add(leg);
  });

  // Magazines & cups on coffee table
  const mag = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.018, 0.21),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.7 }),
  );
  mag.position.set(-0.24, 0.394, 0.04);
  mag.rotation.y = 0.2;
  tableGroup.add(mag);

  const cup = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.03, 0.075, 10),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25 }),
  );
  cup.position.set(0.26, 0.42, -0.05);
  tableGroup.add(cup);

  group.add(tableGroup);

  // Espresso / Coffee Bar Counter to the side of the lounge
  const barGroup = new THREE.Group();
  barGroup.position.set(2.15, 0, -0.1);

  const counter = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.92, 0.62), walnutMat);
  counter.position.y = 0.46;
  counter.castShadow = true;
  counter.receiveShadow = true;
  barGroup.add(counter);

  const counterTop = new THREE.Mesh(
    new THREE.BoxGeometry(1.16, 0.05, 0.66),
    new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.35, metalness: 0.1 }),
  );
  counterTop.position.y = 0.945;
  barGroup.add(counterTop);

  // Espresso machine (chassis + chrome head + hopper)
  const espressoBody = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.32), steelMat);
  espressoBody.position.set(-0.18, 1.15, 0);
  espressoBody.castShadow = true;
  barGroup.add(espressoBody);

  const espressoHead = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.09, 0.12), chromeMat);
  espressoHead.position.set(-0.18, 1.24, 0.18);
  barGroup.add(espressoHead);

  const hopper = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.05, 0.14, 12),
    new THREE.MeshStandardMaterial({ color: 0x3b2618, roughness: 0.4 }),
  );
  hopper.position.set(0.2, 1.04, -0.05);
  barGroup.add(hopper);

  group.add(barGroup);

  // Tall Floor Lamp beside sofa
  const lampGroup = new THREE.Group();
  lampGroup.position.set(-1.65, 0, -0.2);

  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.03, 14), steelMat);
  lampBase.position.y = 0.015;
  lampGroup.add(lampBase);

  const lampPole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.65, 8), steelMat);
  lampPole.position.y = 0.84;
  lampGroup.add(lampPole);

  const shade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.24, 0.28, 14),
    new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xfbbf24,
      emissiveIntensity: 0.55,
      roughness: 0.65,
    }),
  );
  shade.position.y = 1.68;
  lampGroup.add(shade);

  group.add(lampGroup);

  return group;
}

export function buildPlant(shadowTex: THREE.CanvasTexture, scale = 1): THREE.Group {
  const group = new THREE.Group();
  const potMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.55, metalness: 0.05 });
  const soilMat = new THREE.MeshStandardMaterial({ color: 0x2b2016, roughness: 0.95 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.55, metalness: 0.02, side: THREE.DoubleSide });
  const leafLightMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.5, metalness: 0.02, side: THREE.DoubleSide });

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.65, 0.65),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.4 }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.012;
  group.add(shadow);

  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 0.36, 12), potMat);
  pot.position.y = 0.18;
  pot.castShadow = true;
  group.add(pot);

  const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 12), soilMat);
  soil.position.y = 0.35;
  group.add(soil);

  const leafGeo = new THREE.ConeGeometry(0.11, 0.36, 5);
  for (let i = 0; i < 7; i++) {
    const angle = (i / 7) * Math.PI * 2;
    const leaf = new THREE.Mesh(leafGeo, i % 2 === 0 ? leafMat : leafLightMat);
    leaf.position.set(Math.cos(angle) * 0.14, 0.55 + (i % 3) * 0.09, Math.sin(angle) * 0.14);
    leaf.rotation.z = Math.cos(angle) * -0.55;
    leaf.rotation.x = Math.sin(angle) * 0.55;
    leaf.scale.set(1, 1, 0.25);
    leaf.castShadow = true;
    group.add(leaf);
  }

  group.scale.setScalar(scale);
  return group;
}

export function buildWorker(app: WorkerAppearance, shadowTex: THREE.CanvasTexture): WorkerRig {
  const root = new THREE.Group();

  const skinMat = new THREE.MeshStandardMaterial({ color: app.skinColor, roughness: 0.62, metalness: 0.02 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: app.shirtColor, roughness: 0.78, metalness: 0.04 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: app.pantsColor, roughness: 0.82, metalness: 0.03 });
  const hairMat = new THREE.MeshStandardMaterial({ color: app.hairColor, roughness: 0.7, metalness: 0.05 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.4, metalness: 0.15 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2 });

  // Grounded contact shadow disc
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.75, 0.75),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.45 }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  root.add(shadow);

  // Body pivot (so seated height adjustments move upper body cleanly)
  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0.62; // hip height when standing
  root.add(bodyPivot);

  // Pelvis
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.18), pantsMat);
  pelvis.position.y = 0.04;
  pelvis.castShadow = true;
  bodyPivot.add(pelvis);

  // Torso
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.2), shirtMat);
  torso.position.y = 0.3;
  torso.castShadow = true;
  bodyPivot.add(torso);

  // Collar / badge accent
  const collar = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.05, 0.21),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.6 }),
  );
  collar.position.set(0, 0.49, 0.005);
  bodyPivot.add(collar);

  // Head Group
  const headGroup = new THREE.Group();
  headGroup.position.y = 0.56;
  bodyPivot.add(headGroup);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.24), skinMat);
  head.position.y = 0.12;
  head.castShadow = true;
  headGroup.add(head);

  // Eyes
  [-0.05, 0.05].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.035, 0.02), eyeMat);
    eye.position.set(ex, 0.13, 0.122);
    headGroup.add(eye);
  });

  // Hair variations
  const hairTop = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.26), hairMat);
  hairTop.position.set(0, 0.25, -0.01);
  headGroup.add(hairTop);

  if (app.hairStyle === 'bob') {
    const hairBack = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.2, 0.08), hairMat);
    hairBack.position.set(0, 0.13, -0.1);
    headGroup.add(hairBack);
  } else if (app.hairStyle === 'bun') {
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), hairMat);
    bun.position.set(0, 0.28, -0.1);
    headGroup.add(bun);
  } else if (app.hairStyle === 'spiky') {
    const spike = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.18), hairMat);
    spike.position.set(0, 0.29, 0.03);
    spike.rotation.x = -0.25;
    headGroup.add(spike);
  }

  if (app.hasGlasses) {
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.25, metalness: 0.8 });
    [-0.055, 0.055].forEach((gx) => {
      const rim = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.055, 0.02), frameMat);
      rim.position.set(gx, 0.13, 0.128);
      headGroup.add(rim);
    });
  }

  if (app.hasHeadphones) {
    const hpMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.3, metalness: 0.7 });
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 0.05), hpMat);
    band.position.set(0, 0.27, 0);
    headGroup.add(band);
    [-0.14, 0.14].forEach((hx) => {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 10), hpMat);
      cup.rotation.z = Math.PI / 2;
      cup.position.set(hx, 0.14, 0);
      headGroup.add(cup);
    });
  }

  // Arms (left & right articulated shoulder + elbow)
  const makeArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.21, 0.46, 0);

    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.22, 0.09), shirtMat);
    upper.position.y = -0.11;
    upper.castShadow = true;
    shoulder.add(upper);

    const forearm = new THREE.Group();
    forearm.position.y = -0.22;
    shoulder.add(forearm);

    const lower = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.2, 0.08), skinMat);
    lower.position.y = -0.1;
    lower.castShadow = true;
    forearm.add(lower);

    bodyPivot.add(shoulder);
    return { shoulder, forearm };
  };

  const leftA = makeArm(-1);
  const rightA = makeArm(1);

  // Coffee Mug attached to right forearm (shown when lounging)
  const coffeeMug = new THREE.Group();
  coffeeMug.position.set(0, -0.21, 0.06);
  const mugCup = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.032, 0.08, 10),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.2 }),
  );
  coffeeMug.add(mugCup);
  coffeeMug.visible = false;
  rightA.forearm.add(coffeeMug);

  // Package Crate carried in front of torso during pkg/build commands
  const carryBox = new THREE.Group();
  carryBox.position.set(0, 0.22, 0.25);
  const crateMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.18, 0.2),
    new THREE.MeshStandardMaterial({ color: 0x059669, roughness: 0.35, metalness: 0.2, emissive: 0x064e3b, emissiveIntensity: 0.55 }),
  );
  crateMesh.castShadow = true;
  carryBox.add(crateMesh);
  const crateStripe = new THREE.Mesh(
    new THREE.BoxGeometry(0.25, 0.04, 0.21),
    new THREE.MeshStandardMaterial({ color: 0x34d399, emissive: 0x34d399, emissiveIntensity: 0.7 }),
  );
  carryBox.add(crateStripe);
  carryBox.visible = false;
  bodyPivot.add(carryBox);

  // Legs (articulated hip + knee)
  const makeLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.085, 0, 0);

    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.31, 0.12), pantsMat);
    thigh.position.y = -0.155;
    thigh.castShadow = true;
    hip.add(thigh);

    const shinPivot = new THREE.Group();
    shinPivot.position.y = -0.31;
    hip.add(shinPivot);

    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.27, 0.11), pantsMat);
    shin.position.y = -0.135;
    shin.castShadow = true;
    shinPivot.add(shin);

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.06, 0.17), shoeMat);
    shoe.position.set(0, -0.28, 0.03);
    shoe.castShadow = true;
    shinPivot.add(shoe);

    bodyPivot.add(hip);
    return { hip, shin: shinPivot };
  };

  const leftL = makeLeg(-1);
  const rightL = makeLeg(1);

  // Invisible simplified raycast hit proxy on layer 1
  const hitProxy = new THREE.Mesh(
    new THREE.BoxGeometry(0.65, 1.65, 0.65),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  hitProxy.position.y = 0.82;
  hitProxy.layers.set(1);
  hitProxy.userData.workerId = app.id;
  root.add(hitProxy);

  return {
    id: app.id,
    name: app.name,
    role: app.role,
    root,
    bodyPivot,
    torso,
    headGroup,
    leftArm: leftA.shoulder,
    leftForearm: leftA.forearm,
    rightArm: rightA.shoulder,
    rightForearm: rightA.forearm,
    leftLeg: leftL.hip,
    leftShin: leftL.shin,
    rightLeg: rightL.hip,
    rightShin: rightL.shin,
    coffeeMug,
    carryBox,
    hitProxy,
  };
}
