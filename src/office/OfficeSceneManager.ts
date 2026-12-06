import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { CameraPreset, OfficeActivityState, WorkerSnapshot } from '../types/terminal';
import {
  buildLoungeZone,
  buildPlant,
  buildServerRack,
  buildWorker,
  buildWorkstation,
  type ServerRackRig,
  type WorkerAppearance,
  type WorkerRig,
} from './models';
import {
  createContactShadowTexture,
  createRugTexture,
  createWoodFloorTexture,
  DynamicScreenTexture,
  DynamicWhiteboardTexture,
} from './textures';

// Pre-allocated math helpers outside render loop (zero GC)
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _mouse = new THREE.Vector2();

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * (1 - Math.exp(-lambda * dt));
}

interface WorkerAgent {
  rig: WorkerRig;
  deskPos: THREE.Vector3;
  deskRotY: number;
  loungePos: THREE.Vector3;
  loungeRotY: number;
  loungeMode: 'sofa' | 'coffee' | 'stretch' | 'window' | 'plant';
  serverPos?: THREE.Vector3;
  serverRotY?: number;
  isCourier?: boolean;
  pos: THREE.Vector3;
  rotY: number;
  sitBlend: number;
  walkPhase: number;
  courierLeg: 'to_desk' | 'to_rack';
  activityText: string;
}

const CAMERA_PRESETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  overview: { pos: [8.8, 6.4, 9.2], target: [0.2, 0.85, 0.3] },
  desks: { pos: [-1.4, 3.6, 5.2], target: [-2.4, 0.9, -0.8] },
  lounge: { pos: [4.2, 3.2, 5.4], target: [3.3, 0.7, -0.5] },
  server: { pos: [0.6, 2.8, 3.2], target: [-0.1, 1.1, -3.5] },
};

export class OfficeSceneManager {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private isSoftwareGl: boolean;

  private clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;

  private screenTex: DynamicScreenTexture;
  private boardTex: DynamicWhiteboardTexture;
  private disposables: Array<{ dispose: () => void }> = [];

  private serverRig: ServerRackRig;
  private agents: WorkerAgent[] = [];
  private hitProxies: THREE.Object3D[] = [];
  private raycaster = new THREE.Raycaster();

  private activity: OfficeActivityState = {
    state: 'idle',
    command: '',
    category: 'idle',
    intensity: 0,
    childCount: 0,
  };

  private lastScreenDraw = 0;
  private lastBoardState = '';
  private cameraTransitioning = false;
  private targetCamPos = new THREE.Vector3(...CAMERA_PRESETS.overview.pos);
  private targetControlsCenter = new THREE.Vector3(...CAMERA_PRESETS.overview.target);

  private selectedWorkerId: string | null = null;
  private onSelectWorker?: (snapshot: WorkerSnapshot | null) => void;
  private onContextLost?: () => void;

  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    options: {
      onSelectWorker?: (snapshot: WorkerSnapshot | null) => void;
      onContextLost?: () => void;
    } = {},
  ) {
    this.container = container;
    this.onSelectWorker = options.onSelectWorker;
    this.onContextLost = options.onContextLost;
    this.isSoftwareGl = detectSoftwareGl();

    // Renderer setup
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.renderer.setSize(width, height);
    container.appendChild(this.renderer.domElement);

    // Scene & Studio Environment
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x111722);
    this.scene.fog = new THREE.FogExp2(0x111722, 0.024);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = envRT.texture;
    this.disposables.push(envRT);
    pmrem.dispose();

    // Camera & OrbitControls
    this.camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 80);
    this.camera.position.set(...CAMERA_PRESETS.overview.pos);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(...CAMERA_PRESETS.overview.target);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 4.2;
    this.controls.maxDistance = 17;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.05;
    this.controls.minPolarAngle = 0.25;
    this.controls.addEventListener('start', () => {
      this.cameraTransitioning = false;
    });

    // Lighting Rig (1 shadow caster + cool/warm contrast)
    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x261f1a, 0.72);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.85);
    keyLight.position.set(6, 10, 7);
    keyLight.castShadow = !this.isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -9;
    keyLight.shadow.camera.right = 9;
    keyLight.shadow.camera.top = 9;
    keyLight.shadow.camera.bottom = -9;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 28;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.55);
    rimLight.position.set(-7, 5, -6);
    this.scene.add(rimLight);

    const loungeLampLight = new THREE.PointLight(0xfbbf24, 1.3, 6.5, 2);
    loungeLampLight.position.set(1.7, 1.8, -1.35);
    this.scene.add(loungeLampLight);

    // Textures
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const floorTex = createWoodFloorTexture(maxAniso);
    const rugTex = createRugTexture(maxAniso);
    const shadowTex = createContactShadowTexture();
    this.screenTex = new DynamicScreenTexture(maxAniso);
    this.boardTex = new DynamicWhiteboardTexture(maxAniso);
    this.disposables.push(floorTex, rugTex, shadowTex, this.screenTex, this.boardTex);

    // Build Architectural Office Shell
    this.buildOfficeEnvironment(floorTex, rugTex);

    // Monitor shared material
    const monitorMat = new THREE.MeshStandardMaterial({
      map: this.screenTex.texture,
      emissive: 0xffffff,
      emissiveMap: this.screenTex.texture,
      emissiveIntensity: 0.75,
      roughness: 0.2,
      metalness: 0.1,
    });

    // 4 Workstations on left/center-left zone
    const deskConfigs: Array<{ pos: [number, number, number]; rotY: number }> = [
      { pos: [-3.4, 0, -1.9], rotY: 0 },
      { pos: [-1.3, 0, -1.9], rotY: 0 },
      { pos: [-3.4, 0, 0.9], rotY: 0 },
      { pos: [-1.3, 0, 0.9], rotY: 0 },
    ];
    deskConfigs.forEach((cfg) => {
      const desk = buildWorkstation(monitorMat, shadowTex);
      desk.position.set(...cfg.pos);
      desk.rotation.y = cfg.rotY;
      this.scene.add(desk);
    });

    // Server Rack in back-center-right
    this.serverRig = buildServerRack(shadowTex);
    this.serverRig.group.position.set(0.35, 0, -3.55);
    this.scene.add(this.serverRig.group);

    // Lounge Zone on right side
    const lounge = buildLoungeZone(shadowTex);
    lounge.position.set(3.35, 0, -1.15);
    this.scene.add(lounge);

    // Office Plants
    const plantPositions: Array<[number, number, number, number]> = [
      [-5.1, 0, -3.5, 1.2],
      [1.3, 0, -3.6, 0.95],
      [5.4, 0, 1.4, 1.15],
    ];
    plantPositions.forEach(([px, py, pz, s]) => {
      const plant = buildPlant(shadowTex, s);
      plant.position.set(px, py, pz);
      this.scene.add(plant);
    });

    // Spawn 5 Workers
    this.spawnWorkers(shadowTex);

    // Pre-warm shaders when GPU present
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Events
    this.raycaster.layers.set(1);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.tick();
  }

  private buildOfficeEnvironment(floorTex: THREE.CanvasTexture, rugTex: THREE.CanvasTexture): void {
    // Floor
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 10),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.72, metalness: 0.04 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Lounge Area Rug (Y offset >= 0.02 to prevent Z-fighting)
    const rug = new THREE.Mesh(
      new THREE.BoxGeometry(4.8, 0.02, 3.8),
      new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.92, metalness: 0.01 }),
    );
    rug.position.set(3.6, 0.01, -0.6);
    rug.receiveShadow = true;
    this.scene.add(rug);

    // Walls
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x1e2634, roughness: 0.85, metalness: 0.05 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x141923, roughness: 0.4, metalness: 0.6 });

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(14, 3.6, 0.2), wallMat);
    backWall.position.set(0, 1.8, -4.3);
    backWall.receiveShadow = true;
    this.scene.add(backWall);

    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3.6, 10), wallMat);
    leftWall.position.set(-5.8, 1.8, 0.6);
    leftWall.receiveShadow = true;
    this.scene.add(leftWall);

    // Baseboard trim
    const backTrim = new THREE.Mesh(new THREE.BoxGeometry(14, 0.14, 0.24), trimMat);
    backTrim.position.set(0, 0.07, -4.28);
    this.scene.add(backTrim);

    // Panoramic Window Frame on Left Wall
    const winBackdrop = new THREE.Mesh(
      new THREE.PlaneGeometry(5.6, 2.1),
      new THREE.MeshBasicMaterial({ color: 0x1a2c4e }),
    );
    winBackdrop.rotation.y = Math.PI / 2;
    winBackdrop.position.set(-5.68, 1.95, -0.6);
    this.scene.add(winBackdrop);

    const winGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(5.5, 2.0),
      new THREE.MeshPhysicalMaterial({
        color: 0x93c5fd,
        roughness: 0.08,
        metalness: 0.05,
        transmission: this.isSoftwareGl ? 0 : 0.7,
        transparent: true,
        opacity: this.isSoftwareGl ? 0.28 : 0.85,
        depthWrite: false,
      }),
    );
    winGlass.rotation.y = Math.PI / 2;
    winGlass.position.set(-5.64, 1.95, -0.6);
    this.scene.add(winGlass);

    // Mullions
    [-2.4, -0.6, 1.2].forEach((mz) => {
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.1, 0.06), trimMat);
      mullion.position.set(-5.63, 1.95, mz);
      this.scene.add(mullion);
    });

    // Whiteboard on back wall
    const boardFrame = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.55, 0.06), trimMat);
    boardFrame.position.set(-2.35, 1.95, -4.18);
    this.scene.add(boardFrame);

    const boardFace = new THREE.Mesh(
      new THREE.PlaneGeometry(3.04, 1.4),
      new THREE.MeshStandardMaterial({
        map: this.boardTex.texture,
        roughness: 0.35,
        metalness: 0.02,
      }),
    );
    boardFace.position.set(-2.35, 1.95, -4.145);
    this.scene.add(boardFace);
  }

  private spawnWorkers(shadowTex: THREE.CanvasTexture): void {
    const specs: Array<{
      appearance: WorkerAppearance;
      deskPos: [number, number, number];
      deskRotY: number;
      loungePos: [number, number, number];
      loungeRotY: number;
      loungeMode: WorkerAgent['loungeMode'];
      serverPos?: [number, number, number];
      serverRotY?: number;
      isCourier?: boolean;
    }> = [
      {
        appearance: {
          id: 'w1',
          name: 'Ardy',
          role: 'Lead Engineer',
          shirtColor: 0x0ea5e9,
          pantsColor: 0x1e293b,
          skinColor: 0xd9a074,
          hairColor: 0x18181b,
          hairStyle: 'short',
          hasGlasses: true,
        },
        deskPos: [-3.4, 0, -1.25],
        deskRotY: Math.PI,
        loungePos: [2.85, 0, -1.1],
        loungeRotY: 0.25,
        loungeMode: 'sofa',
      },
      {
        appearance: {
          id: 'w2',
          name: 'Nadia',
          role: 'DevOps & Build',
          shirtColor: 0x10b981,
          pantsColor: 0x27272a,
          skinColor: 0xe6b89c,
          hairColor: 0x3b2314,
          hairStyle: 'bun',
        },
        deskPos: [-1.3, 0, -1.25],
        deskRotY: Math.PI,
        loungePos: [3.85, 0, -1.1],
        loungeRotY: -0.28,
        loungeMode: 'sofa',
      },
      {
        appearance: {
          id: 'w3',
          name: 'Raka',
          role: 'SysAdmin / Pkg',
          shirtColor: 0xf59e0b,
          pantsColor: 0x1e293b,
          skinColor: 0xc68b59,
          hairColor: 0x0f172a,
          hairStyle: 'spiky',
          hasHeadphones: true,
        },
        deskPos: [-3.4, 0, 1.55],
        deskRotY: Math.PI,
        loungePos: [4.65, 0, -1.05],
        loungeRotY: 0.9,
        loungeMode: 'coffee',
        serverPos: [0.35, 0, -2.55],
        serverRotY: Math.PI,
      },
      {
        appearance: {
          id: 'w4',
          name: 'Sinta',
          role: 'QA & Runtime',
          shirtColor: 0x8b5cf6,
          pantsColor: 0x334155,
          skinColor: 0xf0c7a8,
          hairColor: 0x271911,
          hairStyle: 'bob',
          hasGlasses: true,
        },
        deskPos: [-1.3, 0, 1.55],
        deskRotY: Math.PI,
        loungePos: [2.1, 0, 1.15],
        loungeRotY: -1.1,
        loungeMode: 'stretch',
      },
      {
        appearance: {
          id: 'w5',
          name: 'Bima',
          role: 'Package Runner',
          shirtColor: 0xef4444,
          pantsColor: 0x1f2937,
          skinColor: 0xbf8052,
          hairColor: 0x111827,
          hairStyle: 'short',
        },
        deskPos: [-2.35, 0, -0.4],
        deskRotY: Math.PI,
        loungePos: [4.8, 0, 0.9],
        loungeRotY: -2.2,
        loungeMode: 'plant',
        serverPos: [0.35, 0, -2.55],
        isCourier: true,
      },
    ];

    for (const s of specs) {
      const rig = buildWorker(s.appearance, shadowTex);
      const startPos = new THREE.Vector3(...s.loungePos);
      rig.root.position.copy(startPos);
      rig.root.rotation.y = s.loungeRotY;
      this.scene.add(rig.root);
      this.hitProxies.push(rig.hitProxy);

      this.agents.push({
        rig,
        deskPos: new THREE.Vector3(...s.deskPos),
        deskRotY: s.deskRotY,
        loungePos: new THREE.Vector3(...s.loungePos),
        loungeRotY: s.loungeRotY,
        loungeMode: s.loungeMode,
        serverPos: s.serverPos ? new THREE.Vector3(...s.serverPos) : undefined,
        serverRotY: s.serverRotY,
        isCourier: s.isCourier,
        pos: startPos.clone(),
        rotY: s.loungeRotY,
        sitBlend: s.loungeMode === 'sofa' ? 1 : 0,
        walkPhase: Math.random() * Math.PI * 2,
        courierLeg: 'to_rack',
        activityText: 'Bersantai di lounge',
      });
    }
  }

  public setActivity(next: OfficeActivityState): void {
    this.activity = next;
  }

  public setCameraPreset(preset: CameraPreset): void {
    const cfg = CAMERA_PRESETS[preset];
    this.targetCamPos.set(...cfg.pos);
    this.targetControlsCenter.set(...cfg.target);
    this.cameraTransitioning = true;
  }

  public getWorkerSnapshots(): WorkerSnapshot[] {
    return this.agents.map((a) => ({
      id: a.rig.id,
      name: a.rig.name,
      role: a.rig.role,
      activityText: a.activityText,
      isWorking: this.activity.state === 'working',
    }));
  }

  private handlePointerDown = (e: PointerEvent): void => {
    const rect = this.renderer.domElement.getBoundingClientRect();
    _mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    _mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(_mouse, this.camera);
    const hits = this.raycaster.intersectObjects(this.hitProxies, false);
    if (hits.length > 0) {
      const workerId = hits[0].object.userData.workerId as string | undefined;
      if (workerId) {
        this.selectedWorkerId = workerId;
        const found = this.agents.find((a) => a.rig.id === workerId);
        if (found && this.onSelectWorker) {
          this.onSelectWorker({
            id: found.rig.id,
            name: found.rig.name,
            role: found.rig.role,
            activityText: found.activityText,
            isWorking: this.activity.state === 'working',
          });
        }
        return;
      }
    }
    if (this.selectedWorkerId !== null) {
      this.selectedWorkerId = null;
      this.onSelectWorker?.(null);
    }
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.onContextLost?.();
  };

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = typeof gl.fenceSync === 'function' ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    gl.flush();
    if (!sync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const poll = () => {
      if (this.disposed) return;
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;

    const dt = Math.min(this.clock.getDelta(), 0.1);
    const elapsed = this.clock.getElapsedTime();
    const isWorking = this.activity.state === 'working';

    // Smooth camera preset transition
    if (this.cameraTransitioning) {
      const k = 1 - Math.exp(-5.5 * dt);
      this.camera.position.lerp(this.targetCamPos, k);
      this.controls.target.lerp(this.targetControlsCenter, k);
      if (this.camera.position.distanceTo(this.targetCamPos) < 0.04) {
        this.cameraTransitioning = false;
      }
    }
    this.controls.update();

    // Update dynamic monitors (~4 Hz) and whiteboard on state change
    if (elapsed - this.lastScreenDraw > 0.25) {
      this.lastScreenDraw = elapsed;
      this.screenTex.draw(isWorking, this.activity.command, this.activity.category);
    }
    const boardKey = `${isWorking ? 'W' : 'I'}:${this.activity.command}`;
    if (boardKey !== this.lastBoardState) {
      this.lastBoardState = boardKey;
      this.boardTex.draw(isWorking, this.activity.command);
    }

    // Update server rack LEDs
    const ledSpeed = isWorking ? 14 : 2.2;
    this.serverRig.leds.forEach((led, idx) => {
      const mat = led.material as THREE.MeshStandardMaterial;
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * ledSpeed + idx * 1.3);
      mat.emissiveIntensity = isWorking ? 0.5 + pulse * 1.8 : 0.25 + pulse * 0.45;
    });

    // Update all 5 office worker agents
    this.updateWorkers(dt, elapsed, isWorking);

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private updateWorkers(dt: number, elapsed: number, isWorking: boolean): void {
    const cmdLabel = this.activity.command ? this.activity.command.split(/\s+/)[0] : 'task';

    for (let i = 0; i < this.agents.length; i++) {
      const agent = this.agents[i];
      const { rig } = agent;
      let targetSit = 0;
      let targetRotY = agent.rotY;

      if (isWorking) {
        // Courier worker runs packages between Server Rack and Lead Desk
        if (agent.isCourier && agent.serverPos) {
          const dest = agent.courierLeg === 'to_rack' ? agent.serverPos : agent.deskPos;
          _vecA.copy(dest);
          const dist = agent.pos.distanceTo(_vecA);
          if (dist < 0.2) {
            agent.courierLeg = agent.courierLeg === 'to_rack' ? 'to_desk' : 'to_rack';
          }
          rig.carryBox.visible = agent.courierLeg === 'to_desk';
          rig.coffeeMug.visible = false;
          targetSit = 0;
          agent.activityText =
            this.activity.category === 'package'
              ? `Mengantar paket (${cmdLabel})`
              : `Sinkronisasi data (${cmdLabel})`;
        } else if (
          agent.serverPos &&
          (this.activity.category === 'package' || this.activity.category === 'network')
        ) {
          _vecA.copy(agent.serverPos);
          targetRotY = agent.serverRotY ?? Math.PI;
          rig.carryBox.visible = false;
          rig.coffeeMug.visible = false;
          targetSit = 0;
          agent.activityText = `Operasi server (${cmdLabel})`;
        } else {
          _vecA.copy(agent.deskPos);
          targetRotY = agent.deskRotY;
          rig.carryBox.visible = false;
          rig.coffeeMug.visible = false;
          targetSit = 1;
          agent.activityText = `Mengerjakan ${cmdLabel}`;
        }
      } else {
        // Idle / Santai state
        _vecA.copy(agent.loungePos);
        targetRotY = agent.loungeRotY;
        rig.carryBox.visible = false;
        targetSit = agent.loungeMode === 'sofa' ? 1 : 0;
        agent.activityText =
          agent.loungeMode === 'sofa'
            ? 'Santai di sofa'
            : agent.loungeMode === 'coffee'
              ? 'Ngopi santai'
              : agent.loungeMode === 'plant'
                ? 'Merawat tanaman'
                : 'Peregangan santai';
      }

      // Locomotion toward _vecA
      _vecB.subVectors(_vecA, agent.pos);
      _vecB.y = 0;
      const dist = _vecB.length();
      const isMoving = dist > 0.08;

      if (isMoving) {
        // Stand up before walking
        agent.sitBlend = THREE.MathUtils.damp(agent.sitBlend, 0, 10, dt);
        if (agent.sitBlend < 0.25) {
          const speed = isWorking ? 2.45 : 1.35;
          const step = Math.min(dist, speed * dt);
          _vecB.normalize();
          agent.pos.addScaledVector(_vecB, step);
          const moveYaw = Math.atan2(_vecB.x, _vecB.z);
          agent.rotY = dampAngle(agent.rotY, moveYaw, 10, dt);
          agent.walkPhase += dt * (isWorking ? 11.5 : 7.0);
        }
      } else {
        agent.pos.x = THREE.MathUtils.damp(agent.pos.x, _vecA.x, 8, dt);
        agent.pos.z = THREE.MathUtils.damp(agent.pos.z, _vecA.z, 8, dt);
        agent.rotY = dampAngle(agent.rotY, targetRotY, 8, dt);
        agent.sitBlend = THREE.MathUtils.damp(agent.sitBlend, targetSit, 7, dt);
      }

      rig.root.position.copy(agent.pos);
      rig.root.rotation.y = agent.rotY;

      // Show coffee mug only when standing at coffee bar and idle
      rig.coffeeMug.visible = !isWorking && !isMoving && agent.loungeMode === 'coffee';

      // Pose Kinematics
      const sb = agent.sitBlend;
      const stride = isMoving ? Math.sin(agent.walkPhase) : 0;
      const bounce = isMoving ? Math.abs(Math.cos(agent.walkPhase)) * 0.035 : 0;

      // Hip Y drops smoothly when seated
      rig.bodyPivot.position.y = THREE.MathUtils.lerp(0.62 + bounce, 0.45, sb);

      // Legs: walk swing when moving, bent 90 deg when seated
      rig.leftLeg.rotation.x = THREE.MathUtils.lerp(stride * 0.65, -1.45, sb);
      rig.rightLeg.rotation.x = THREE.MathUtils.lerp(-stride * 0.65, -1.45, sb);
      rig.leftShin.rotation.x = THREE.MathUtils.lerp(isMoving ? Math.max(0, -stride * 0.5) : 0, 1.45, sb);
      rig.rightShin.rotation.x = THREE.MathUtils.lerp(isMoving ? Math.max(0, stride * 0.5) : 0, 1.45, sb);

      if (isMoving) {
        const carryOffset = rig.carryBox.visible ? -0.9 : 0;
        rig.torso.rotation.x = 0.06;
        rig.headGroup.rotation.set(0, 0, 0);
        rig.leftArm.rotation.x = rig.carryBox.visible ? carryOffset : -stride * 0.6;
        rig.rightArm.rotation.x = rig.carryBox.visible ? carryOffset : stride * 0.6;
        rig.leftForearm.rotation.x = rig.carryBox.visible ? -0.4 : -0.25;
        rig.rightForearm.rotation.x = rig.carryBox.visible ? -0.4 : -0.25;
      } else if (isWorking) {
        if (sb > 0.5) {
          // Typing rapidly at desk
          const typeSpeed = 14 + this.activity.intensity * 8;
          const tL = Math.sin(elapsed * typeSpeed + i);
          const tR = Math.cos(elapsed * typeSpeed + i * 1.7);
          rig.torso.rotation.x = 0.14;
          rig.leftArm.rotation.x = -0.75 + tL * 0.14;
          rig.rightArm.rotation.x = -0.75 + tR * 0.14;
          rig.leftForearm.rotation.x = -0.75 + tL * 0.22;
          rig.rightForearm.rotation.x = -0.75 + tR * 0.22;
          rig.headGroup.rotation.y = Math.sin(elapsed * 2.1 + i) * 0.22;
          rig.headGroup.rotation.x = 0.08;
        } else {
          // Operating server rack
          rig.torso.rotation.x = 0.08;
          rig.leftArm.rotation.x = -0.85 + Math.sin(elapsed * 8) * 0.18;
          rig.rightArm.rotation.x = -0.95 + Math.cos(elapsed * 9) * 0.2;
          rig.leftForearm.rotation.x = -0.6;
          rig.rightForearm.rotation.x = -0.6;
          rig.headGroup.rotation.y = Math.sin(elapsed * 2.6) * 0.18;
          rig.headGroup.rotation.x = -0.05;
        }
      } else {
        // Idle / Santai poses
        if (agent.loungeMode === 'sofa') {
          rig.torso.rotation.x = -0.16;
          rig.leftArm.rotation.x = -0.45;
          rig.rightArm.rotation.x = -0.45;
          rig.leftForearm.rotation.x = -0.5;
          rig.rightForearm.rotation.x = -0.5;
          rig.headGroup.rotation.y = Math.sin(elapsed * 0.9 + i * 2.1) * 0.28;
          rig.headGroup.rotation.x = Math.sin(elapsed * 1.4 + i) * 0.05;
        } else if (agent.loungeMode === 'coffee') {
          const sip = Math.max(0, Math.sin(elapsed * 0.9)) > 0.72 ? 1 : 0;
          rig.torso.rotation.x = -0.02;
          rig.leftArm.rotation.x = 0.05;
          rig.leftForearm.rotation.x = -0.2;
          rig.rightArm.rotation.x = THREE.MathUtils.lerp(-0.55, -1.25, sip);
          rig.rightForearm.rotation.x = THREE.MathUtils.lerp(-0.65, -0.95, sip);
          rig.headGroup.rotation.y = Math.sin(elapsed * 0.7) * 0.2;
          rig.headGroup.rotation.x = sip * -0.12;
        } else if (agent.loungeMode === 'stretch') {
          const stretchWave = 0.5 + 0.5 * Math.sin(elapsed * 1.1);
          rig.torso.rotation.x = -0.06 * stretchWave;
          rig.leftArm.rotation.x = THREE.MathUtils.lerp(-0.1, -2.5, stretchWave);
          rig.rightArm.rotation.x = THREE.MathUtils.lerp(-0.1, -2.5, stretchWave);
          rig.leftForearm.rotation.x = -0.2;
          rig.rightForearm.rotation.x = -0.2;
          rig.headGroup.rotation.y = Math.sin(elapsed * 0.6) * 0.15;
          rig.headGroup.rotation.x = -0.1 * stretchWave;
        } else {
          // Gentle plant/ambient sway
          rig.torso.rotation.x = 0.05;
          rig.leftArm.rotation.x = -0.25 + Math.sin(elapsed * 1.2) * 0.08;
          rig.rightArm.rotation.x = -0.35 + Math.cos(elapsed * 1.2) * 0.12;
          rig.leftForearm.rotation.x = -0.3;
          rig.rightForearm.rotation.x = -0.45;
          rig.headGroup.rotation.y = Math.sin(elapsed * 0.8 + i) * 0.22;
          rig.headGroup.rotation.x = 0.05;
        }
      }
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.controls.dispose();

    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });

    for (const d of this.disposables) {
      d.dispose();
    }
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
