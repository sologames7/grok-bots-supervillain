import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { SceneNode, StationPosition, BotAgent, CrewMember } from '@/types';
import { CAMERA_PRESETS, generateDynamicPosition, isFreshBot } from '@/types';
import { parseSceneNodes, findStationPositions, getToggleableObjects } from '@/utils/sceneParser';
import { MiiAvatar } from './MiiAvatar';
import { HumanFigure } from './HumanFigure';
import { FreeFlyControls } from './FreeFlyControls';
import { ShipDeck } from './ShipDeck';
import { GamepadInput } from './GamepadInput';
import { WalkControls } from './WalkControls';
import { COMMAND_DECK_ROTATION_Y, commandDeckPosition } from '@/command/placement';
import { DISPLAY_SURFACES, SurfaceRegistry, mergeStaticMeshes, simplifyDeckMaterials } from '@/command/surfaces';
import {
  COMMAND_SPOT_NAMES,
  LOT1_ROOT_NAMES,
  LOT1_SPOT_NAMES,
  arrivalWorldPosition,
  captainBobOffset,
  crossedDoor,
  filterHugeLights,
  keepExportedSpots,
  liftLot1Root,
  lot1Enabled,
  orientScreenTexture,
  pulseDoorShimmer,
  setDoorMoveMode,
} from '@/command/lot1';
import { demoGareBoard, demoGareSnapshot, paintGareBoard, type GareTextureBoard } from '@/command/gareTexture';
import type { FleetSnapshot } from '../../stream/schema';
import { OfficeRooms } from './OfficeRooms';
import { DeckProjects } from './DeckProjects';
import { WalkXR } from './WalkXR';
import { finishedSince } from '@/flotte/etat';
import { officeColliders, orderBotsForDesks, roomById, nextRoomId, walkableFloors, roomForPole } from '@/walk/rooms';
import { WALK_EYE_HEIGHT } from '@/walk/motion';
import type { FlotteEtat, FlotteStatus } from '@/flotte/etat';
import { viewSize } from '@/boot/fallback';

function posture(status: FlotteStatus): 'active' | 'idle' | 'blocked' {
  if (status === 'working') return 'active';
  if (status === 'blocked' || status === 'waiting_owner') return 'blocked';
  return 'idle';
}

export type CameraMode = 'orbit' | 'freefly' | 'walk';
export type SceneView = 'ship' | 'hq';

export class SceneManager {
  private container: HTMLElement;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private controls: OrbitControls;
  private freeFly: FreeFlyControls;
  private walk: WalkControls;
  private cameraMode: CameraMode = 'orbit';
  private cinematic = false;
  private deckViewHold = false;
  private cinematicAngle = 0.4;
  private loader: GLTFLoader;
  private raycaster: THREE.Raycaster;
  private mouse: THREE.Vector2;
  private clock: THREE.Clock;

  private sceneNodes: SceneNode[] = [];
  private stationPositions: Map<string, StationPosition> = new Map();
  private miis: Map<string, MiiAvatar> = new Map();
  private humans: Map<string, HumanFigure> = new Map();
  private miiGroup: THREE.Group;
  private crewGroup: THREE.Group;
  private loadedModel: THREE.Group | null = null;
  private ship: ShipDeck;
  private surfaces = new SurfaceRegistry();
  private gareCanvas: HTMLCanvasElement | null = null;
  private gareTexture: THREE.CanvasTexture | null = null;
  private gareDemo = false;
  private gareSignature = '';
  private commandRoot: THREE.Object3D | null = null;
  private lot1On = lot1Enabled(typeof window === 'undefined' ? '' : window.location.search);
  private lot1Door: THREE.Object3D | null = null;
  private lot1Captain: THREE.Object3D | null = null;
  private lot1CaptainBaseY = 0;
  private lot1Arrival: THREE.Object3D | null = null;
  private lot1Owner = false;
  private lot1MoveMode = false;
  private lot1Dragging = false;
  private lot1Prev = { x: 0, z: 0 };
  private lot1HasPrev = false;
  private lot1Cooldown = 0;
  private lot1Demo = false;
  private lot1DemoTime = 0;
  private lot1DemoCrossed = false;
  private office = new OfficeRooms();
  private projects = new DeckProjects();
  private walkXr: WalkXR | null = null;
  private xrActive = false;
  private walkLights = new THREE.Group();
  private flotte: FlotteEtat | null = null;
  private walkRoom = 'command';
  private roomMenuOpen = false;
  private view: SceneView = 'ship';
  private lastAgents: BotAgent[] = [];
  private lastCrew: CrewMember[] = [];
  private userMovedCamera = false;
  private floorPlane: THREE.Plane;
  private gamepad = new GamepadInput();
  private highlightedId: string | null = null;
  private gamepadConnected = false;

  private onGamepadSelect: ((id: string) => void) | null = null;
  private onGamepadBack: (() => void) | null = null;
  private onGamepadCycle: ((direction: number) => void) | null = null;
  private onGamepadToggleMode: (() => void) | null = null;
  private onGamepadConnection: ((connected: boolean) => void) | null = null;

  private frameListeners = new Set<(time: number, dt: number) => void>();
  private onNodeClick: ((id: string) => void) | null = null;
  private onNodeDoubleClick: ((id: string) => void) | null = null;
  private onAgentMove: ((id: string, position: [number, number, number]) => void) | null = null;
  private animationId: number = 0;
  private resizeObserver: ResizeObserver | null = null;
  private sizedWidth = 0;
  private sizedHeight = 0;
  private cameraAnimId: number = 0;
  private spawns = new Map<string, { started: number; from: THREE.Vector3; to: THREE.Vector3 }>();
  private settledSpawns = new Set<string>();

  private isDragging: boolean = false;
  private draggedMii: MiiAvatar | null = null;
  private pressedId: string | null = null;
  private dragStartPos: THREE.Vector2 = new THREE.Vector2();
  private dragThreshold: number = 5;
  private clickDelayId: number = 0;
  private pendingClickId: string | null = null;

  constructor(container: HTMLElement) {
    this.container = container;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070b12);
    this.scene.fog = new THREE.Fog(0x070b12, 42, 96);
    this.floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    const startSize = viewSize(container.clientWidth, container.clientHeight, window.innerWidth, window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(
      50,
      startSize.width / startSize.height,
      0.1,
      1000
    );
    this.camera.position.set(9.5, 7.2, 13.5);

    const coarse = Math.min(window.innerWidth, window.innerHeight) < 500;
    this.renderer = new THREE.WebGLRenderer({ antialias: !coarse, preserveDrawingBuffer: true });
    this.renderer.setSize(startSize.width, startSize.height);
    this.sizedWidth = startSize.width;
    this.sizedHeight = startSize.height;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.05;
    this.controls.minDistance = 2;
    this.controls.maxDistance = 80;
    this.controls.maxPolarAngle = Math.PI / 2.1;
    this.controls.screenSpacePanning = false;
    this.controls.target.set(0, 0.9, 0);
    this.controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    this.controls.addEventListener('start', this.cancelCameraAnimation);
    this.controls.addEventListener('start', () => {
      this.userMovedCamera = true;
    });

    this.freeFly = new FreeFlyControls(this.camera, this.renderer.domElement);
    this.freeFly.onUserInput = this.cancelCameraAnimation;
    const uiRoot = document.getElementById('ui') ?? container;
    this.walk = new WalkControls(this.camera, this.renderer.domElement, uiRoot);
    this.walk.onUserInput = this.cancelCameraAnimation;

    this.loader = new GLTFLoader();
    this.raycaster = new THREE.Raycaster();
    this.mouse = new THREE.Vector2();
    this.clock = new THREE.Clock();

    this.miiGroup = new THREE.Group();
    this.miiGroup.name = 'MiiGroup';
    this.scene.add(this.miiGroup);

    this.crewGroup = new THREE.Group();
    this.crewGroup.name = 'CrewGroup';
    this.scene.add(this.crewGroup);

    this.ship = new ShipDeck();
    this.scene.add(this.ship.group);
    this.scene.add(this.office.group);
    this.scene.add(this.projects.group);
    this.scene.add(this.camera);
    this.renderer.xr.enabled = true;
    this.walkXr = new WalkXR(this.renderer, this.scene, this.camera, this.walk);
    this.walkXr.onInteract = () => this.interactNearby();
    this.walkXr.onSession = (active) => this.setXrActive(active);
    void this.loadCommandDeck();
    this.walk.setColliders([...this.ship.walkColliders(), ...officeColliders()]);
    this.walk.setFloors(walkableFloors(this.lot1On));
    if (this.lot1On) void this.readLot1Owner();
    this.walk.onInteract = () => this.interactNearby();

    const mobile = Math.min(window.innerWidth, window.innerHeight) < 500;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, mobile ? 1.5 : 1.75));
    if (mobile) {
      this.renderer.shadowMap.enabled = false;
    }

    this.setupEnvironment();
    this.setupLighting();
    this.setupEventListeners();
    this.frameDefaultCamera();
    this.handleResize();
    requestAnimationFrame(() => this.handleResize());
    window.setTimeout(() => this.handleResize(), 300);
    this.renderer.setAnimationLoop(this.animate);
  }

  private frameDefaultCamera(): void {
    const portrait = this.container.clientWidth < this.container.clientHeight;
    if (this.view === 'ship') {
      if (portrait) {
        this.camera.position.set(0.2, 24, 30);
        this.controls.target.set(0, 0.5, 1.5);
      } else {
        this.camera.position.set(16, 12, 22);
        this.controls.target.set(0, 0.7, 1.2);
      }
    } else if (portrait) {
      this.camera.position.set(10, 14, 16);
      this.controls.target.set(0, 0.5, 0);
    } else {
      this.camera.position.set(13, 13, 15);
      this.controls.target.set(0, 0.5, 0);
    }
    this.camera.lookAt(this.controls.target);
    this.controls.update();
  }

  private setupEnvironment(): void {
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    pmremGenerator.compileEquirectangularShader();

    const roomEnv = new RoomEnvironment();
    const envMap = pmremGenerator.fromScene(roomEnv).texture;

    this.scene.environment = envMap;
    this.scene.environmentIntensity = 0.35;

    roomEnv.dispose();
    pmremGenerator.dispose();
  }

  private setupLighting(): void {
    const hemiLight = new THREE.HemisphereLight(0xf6f2ea, 0x3a3d4a, 0.65);
    hemiLight.position.set(0, 20, 0);
    this.scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4e4, 1.15);
    keyLight.position.set(10, 18, 12);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 50;
    keyLight.shadow.camera.left = -20;
    keyLight.shadow.camera.right = 20;
    keyLight.shadow.camera.top = 20;
    keyLight.shadow.camera.bottom = -20;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xc8dcff, 0.4);
    fillLight.position.set(-10, 10, -8);
    this.scene.add(fillLight);

    this.walkLights.name = 'WalkLights';
    this.walkLights.visible = false;
    const spots: Array<[number, number, number]> = [
      [1.8, 3.1, 6.2],
      [0.4, 3.1, -2.4],
      [0, 3.0, -8.6],
      [0, 3.0, -12.2],
    ];
    for (const [x, y, z] of spots) {
      const lamp = new THREE.PointLight(0xffe6c4, 3.4, 16, 1.2);
      lamp.position.set(x, y, z);
      this.walkLights.add(lamp);
    }
    this.scene.add(this.walkLights);
  }

  private setupEventListeners(): void {
    window.addEventListener('resize', this.handleResize);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.container);
    }
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.addEventListener('dblclick', this.handleDoubleClick);
  }

  private handleResize = (): void => {
    const size = viewSize(this.container.clientWidth, this.container.clientHeight, window.innerWidth, window.innerHeight);
    if (size.width === this.sizedWidth && size.height === this.sizedHeight) return;
    this.sizedWidth = size.width;
    this.sizedHeight = size.height;
    this.camera.aspect = size.width / size.height;
    this.syncWalkFov();
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(size.width, size.height);
    if (this.cinematic) this.advanceCinematic(0);
    else if (!this.userMovedCamera && this.cameraMode !== 'walk') this.frameDefaultCamera();
  };

  private handlePointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return;

    this.dragStartPos.set(event.clientX, event.clientY);
    this.updateMouse(event);

    this.raycaster.setFromCamera(this.mouse, this.camera);
    if (this.lot1On && this.lot1MoveMode && this.lot1Owner && this.hitLot1Door()) {
      this.lot1Dragging = true;
      this.controls.enabled = false;
      return;
    }
    const hit = this.pickFigure();
    if (hit?.kind === 'bot') {
      this.draggedMii = hit.figure;
    } else if (hit) {
      this.pressedId = hit.id;
    }
  };

  private pickFigure(): { kind: 'bot'; id: string; figure: MiiAvatar } | { kind: 'human'; id: string; figure: HumanFigure } | null {
    const targets = [...this.miis.values(), ...this.humans.values()];
    const intersects = this.raycaster.intersectObjects(targets, true);
    if (intersects.length === 0) return null;
    let obj: THREE.Object3D | null = intersects[0].object;
    while (obj && !(obj instanceof MiiAvatar) && !(obj instanceof HumanFigure)) {
      obj = obj.parent;
    }
    if (obj instanceof MiiAvatar) {
      return { kind: 'bot', id: obj.userData.agentId, figure: obj };
    }
    if (obj instanceof HumanFigure) {
      return { kind: 'human', id: obj.userData.agentId, figure: obj };
    }
    return null;
  }

  private handlePointerMove = (event: PointerEvent): void => {
    if (this.lot1Dragging && this.lot1Door) {
      this.updateMouse(event);
      this.raycaster.setFromCamera(this.mouse, this.camera);
      const point = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(this.floorPlane, point)) {
        const parent = this.lot1Door.parent;
        if (parent) {
          const local = parent.worldToLocal(point.clone());
          this.lot1Door.position.x = local.x;
          this.lot1Door.position.z = local.z;
        }
      }
      return;
    }
    if (!this.draggedMii) return;

    const dx = event.clientX - this.dragStartPos.x;
    const dy = event.clientY - this.dragStartPos.y;
    const distance = Math.sqrt(dx * dx + dy * dy);

    if (!this.isDragging && distance > this.dragThreshold) {
      this.isDragging = true;
      this.controls.enabled = false;
      this.draggedMii.startGrab();
    }

    if (this.isDragging) {
      this.updateMouse(event);
      this.raycaster.setFromCamera(this.mouse, this.camera);

      const intersectPoint = new THREE.Vector3();
      this.raycaster.ray.intersectPlane(this.floorPlane, intersectPoint);

      if (intersectPoint) {
        this.draggedMii.position.x = intersectPoint.x;
        this.draggedMii.position.z = intersectPoint.z;
        this.draggedMii.position.y = 1.2;
      }
    }
  };

  private handlePointerUp = (event: PointerEvent): void => {
    if (this.lot1Dragging) {
      this.lot1Dragging = false;
      this.controls.enabled = this.cameraMode === 'orbit' && !this.lot1Demo;
      return;
    }
    if (this.lot1On && !this.draggedMii && !this.pressedId) {
      const dx = event.clientX - this.dragStartPos.x;
      const dy = event.clientY - this.dragStartPos.y;
      if (Math.hypot(dx, dy) <= this.dragThreshold) {
        this.updateMouse(event);
        this.raycaster.setFromCamera(this.mouse, this.camera);
        if (this.hitLot1Door()) this.activateLot1Door();
      }
    }
    if (this.draggedMii) {
      if (this.isDragging) {
        this.draggedMii.position.y = 0;
        this.draggedMii.drop();

        const agentId = this.draggedMii.userData.agentId;
        const newPos: [number, number, number] = [
          this.draggedMii.position.x,
          0,
          this.draggedMii.position.z,
        ];

        if (this.onAgentMove) {
          this.onAgentMove(agentId, newPos);
        }

        this.controls.enabled = this.cameraMode === 'orbit';
      } else {
        const agentId = this.draggedMii.userData.agentId;
        this.scheduleNodeClick(agentId);
      }
    }

    if (!this.draggedMii && this.pressedId && this.onNodeClick) {
      this.scheduleNodeClick(this.pressedId);
    }

    this.isDragging = false;
    this.draggedMii = null;
    this.pressedId = null;
  };

  private clearPendingClick(): void {
    if (this.clickDelayId) {
      window.clearTimeout(this.clickDelayId);
      this.clickDelayId = 0;
    }
    this.pendingClickId = null;
  }

  private scheduleNodeClick(agentId: string): void {
    this.clearPendingClick();
    this.pendingClickId = agentId;
    this.clickDelayId = window.setTimeout(() => {
      this.clickDelayId = 0;
      const id = this.pendingClickId;
      this.pendingClickId = null;
      if (id && this.onNodeClick) {
        this.onNodeClick(id);
      }
    }, 280);
  }

  private handleDoubleClick = (event: MouseEvent): void => {
    this.clearPendingClick();
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.mouse, this.camera);
    const hit = this.pickFigure();
    if (hit && this.onNodeDoubleClick) {
      this.onNodeDoubleClick(hit.id);
    }
  };

  private updateMouse(event: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private animate = (): void => {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const time = this.clock.elapsedTime;

    this.pollGamepad(dt);

    if (this.lot1Demo) {
      this.controls.enabled = false;
    } else if (this.cinematic && !this.deckViewHold && this.cameraMode === 'orbit') {
      this.advanceCinematic(dt);
    } else if (this.cameraMode === 'orbit') {
      this.controls.update();
    } else if (this.cameraMode === 'walk') {
      this.walk.update(dt);
    } else {
      this.freeFly.update(dt);
    }

    if (this.gamepadConnected) {
      this.setHighlight(this.findNearestToCenter());
    }

    this.miis.forEach((mii) => {
      mii.animate(time, dt);
    });
    if (this.cameraMode === 'walk') this.placeWalkPosts();
    else this.advanceSpawns();
    if (this.view === 'ship') this.ship.animate(time);
    const eye = this.xrActive ? this.walkXrEye() : this.camera.getWorldPosition(new THREE.Vector3());
    this.office.update(time, eye, this.xrActive ? 12 : 28);
    this.projects.update(eye);
    this.walkXr?.update();
    this.updateTaskPlates();
    this.updateDeckCulling();
    this.updateLot1(time, dt);
    this.frameListeners.forEach((listener) => listener(time, dt));

    this.renderer.render(this.scene, this.camera);
    window.__bureauMarkRendered?.();
  };

  async loadGLB(url: string): Promise<void> {
    return new Promise((resolve, reject) => {
      this.loader.load(
        url,
        (gltf) => {
          if (this.loadedModel) {
            this.scene.remove(this.loadedModel);
          }

          this.loadedModel = gltf.scene;
          const embeddedLights: THREE.Object3D[] = [];
          this.loadedModel.traverse((child) => {
            if (child instanceof THREE.Light) {
              child.intensity = 0;
              child.visible = false;
              embeddedLights.push(child);
            } else if (child instanceof THREE.Mesh) {
              child.castShadow = true;
              child.receiveShadow = true;
            }
          });
          embeddedLights.forEach((light) => light.parent?.remove(light));

          this.scene.add(this.loadedModel);
          this.loadedModel.visible = this.view === 'hq';
          this.sceneNodes = parseSceneNodes(this.loadedModel);
          this.stationPositions = findStationPositions(this.loadedModel);

          resolve();
        },
        undefined,
        (error) => {
          console.error('GLB load error:', error);
          reject(error);
        }
      );
    });
  }

  loadGLBFromFile(file: File): Promise<void> {
    const url = URL.createObjectURL(file);
    return this.loadGLB(url).finally(() => URL.revokeObjectURL(url));
  }

  getToggleableNodes(): SceneNode[] {
    return getToggleableObjects(this.sceneNodes);
  }

  setNodeVisibility(name: string, visible: boolean): void {
    const node = this.sceneNodes.find((n) => n.name === name);
    if (node) {
      node.object.visible = visible;
      node.visible = visible;
    }
  }

  updateMiis(agents: BotAgent[]): void {
    this.lastAgents = agents;
    if (this.loadedModel) {
      this.stationPositions = findStationPositions(this.loadedModel, agents);
    }

    const existingIds = new Set(this.miis.keys());
    let overflowIndex = 0;
    let archivedIndex = 0;
    const roomIndex: Record<string, number> = { vision: 0, bureau: 0, pont: 0 };
    if (this.view === 'ship') this.ship.syncFleet(agents);

    agents.forEach((agent) => {
      existingIds.delete(agent.id);

      let mii = this.miis.get(agent.id);
      if (!mii) {
        mii = new MiiAvatar(agent);
        this.miiGroup.add(mii);
        this.miis.set(agent.id, mii);
      } else {
        mii.updateAgent(agent);
      }

      if (this.view === 'ship') {
        const room = this.ship.roomOf(agent);
        const index = room === 'archived' ? archivedIndex++ : roomIndex[room]++;
        const pos = this.ship.agentPosition(agent, index);
        this.placeShipMii(mii, agent, pos);
        mii.setLabelScale(0.72);
        return;
      }

      mii.setLabelScale(1);

      if (agent.status === 'archived') {
        mii.position.set(-7.4, 0, -3.2 + archivedIndex * 1.3);
        archivedIndex++;
        return;
      }

      if (agent.position) {
        mii.position.set(agent.position[0], agent.position[1], agent.position[2]);
      } else {
        const stationPos = this.stationPositions.get(agent.id);
        if (stationPos) {
          mii.position.set(stationPos.position.x, 0, stationPos.position.z);
        } else {
          const pos = generateDynamicPosition(agent.zone, overflowIndex);
          overflowIndex++;
          mii.position.set(pos[0], 0, pos[2]);
        }
      }
    });

    if (this.view === 'ship') this.ship.updateCards(agents);
    if (this.cameraMode === 'walk' && this.view === 'ship') this.placeWalkPosts();

    existingIds.forEach((id) => {
      const mii = this.miis.get(id);
      if (mii) {
        mii.dispose();
        this.miiGroup.remove(mii);
        this.miis.delete(id);
      }
      this.spawns.delete(id);
      this.settledSpawns.delete(id);
    });
  }

  private placeShipMii(mii: MiiAvatar, agent: BotAgent, pos: [number, number, number]): void {
    const target = new THREE.Vector3(pos[0], pos[1], pos[2]);
    if (agent.status !== 'archived' && isFreshBot(agent) && !this.settledSpawns.has(agent.id)) {
      const existing = this.spawns.get(agent.id);
      if (!existing) {
        const cradle = this.ship.cradlePosition();
        this.spawns.set(agent.id, {
          started: performance.now(),
          from: new THREE.Vector3(cradle[0], cradle[1], cradle[2]),
          to: target,
        });
        this.ship.pulseCradle();
        mii.position.set(cradle[0], cradle[1], cradle[2]);
        return;
      }
      existing.to.copy(target);
      return;
    }
    this.spawns.delete(agent.id);
    mii.position.copy(target);
  }

  private advanceSpawns(): void {
    if (this.spawns.size === 0) return;
    const now = performance.now();
    for (const [id, spawn] of this.spawns) {
      const mii = this.miis.get(id);
      if (!mii) {
        this.spawns.delete(id);
        continue;
      }
      const t = Math.min(1, (now - spawn.started) / 1600);
      if (t < 0.28) {
        mii.position.copy(spawn.from);
        mii.position.y = spawn.from.y + Math.sin((t / 0.28) * Math.PI) * 0.35;
        continue;
      }
      const travel = (t - 0.28) / 0.72;
      const eased = 1 - Math.pow(1 - travel, 3);
      mii.position.lerpVectors(spawn.from, spawn.to, eased);
      mii.position.y += Math.sin(travel * Math.PI) * 0.28;
      if (t >= 1) {
        mii.position.copy(spawn.to);
        this.spawns.delete(id);
        this.settledSpawns.add(id);
      }
    }
  }

  updateCrew(crew: CrewMember[]): void {
    this.lastCrew = crew;
    const existingIds = new Set(this.humans.keys());
    crew.forEach((member, index) => {
      existingIds.delete(member.id);
      let figure = this.humans.get(member.id);
      if (!figure) {
        figure = new HumanFigure(member);
        this.crewGroup.add(figure);
        this.humans.set(member.id, figure);
      } else {
        figure.updateMember(member);
      }
      if (this.view === 'ship') {
        const pos = this.ship.crewPosition(member, index);
        figure.position.set(pos[0], pos[1], pos[2]);
        figure.setLabelScale(0.78);
      } else if (member.position) {
        figure.setLabelScale(1);
        figure.position.set(member.position[0], member.position[1], member.position[2]);
      } else {
        figure.setLabelScale(1);
        figure.position.set(2.4 + index * 1.1, 0, 5.6);
      }
    });
    existingIds.forEach((id) => {
      const figure = this.humans.get(id);
      if (figure) {
        figure.dispose();
        this.crewGroup.remove(figure);
        this.humans.delete(id);
      }
    });
  }

  focusOnStation(agentId: string, animate: boolean = true): void {
    const figure = this.miis.get(agentId) ?? this.humans.get(agentId);
    if (!figure) return;

    const targetPos = figure.position.clone();
    targetPos.y = 0.8;
    const cameraOffset = new THREE.Vector3(3, 2, 3);
    const newCameraPos = targetPos.clone().add(cameraOffset);

    if (animate) {
      this.animateCameraTo(newCameraPos, targetPos);
    } else {
      this.camera.position.copy(newCameraPos);
      this.controls.target.copy(targetPos);
      this.camera.lookAt(targetPos);
      if (this.cameraMode === 'freefly') {
        this.freeFly.syncFromCamera();
      }
    }
  }

  focusCommandDeck(): void {
    if (this.view !== 'ship') this.setView('ship');
    if (this.cameraMode !== 'orbit') this.setCameraMode('orbit');
    this.userMovedCamera = true;
    this.deckViewHold = true;
    this.controls.enabled = this.cameraMode === 'orbit';
    const [, deckY, deckZ] = commandDeckPosition();
    const portrait = this.container.clientWidth < this.container.clientHeight;
    this.animateCameraTo(
      new THREE.Vector3(portrait ? 12.5 : 9.5, deckY + (portrait ? 11.5 : 8.4), deckZ + (portrait ? 14.5 : 11.2)),
      new THREE.Vector3(0, deckY + 1.1, deckZ - 0.4)
    );
  }

  focusRenderRoom(): void {
    if (this.view !== 'ship') this.setView('ship');
    if (this.cameraMode !== 'orbit') this.setCameraMode('orbit');
    this.userMovedCamera = true;
    this.deckViewHold = true;
    this.controls.enabled = this.cameraMode === 'orbit';
    const [, deckY, deckZ] = commandDeckPosition();
    const portrait = this.container.clientWidth < this.container.clientHeight;
    this.animateCameraTo(
      new THREE.Vector3(-3.3, deckY + 1.7, deckZ - (portrait ? 5.6 : 1.6)),
      new THREE.Vector3(-3.3, deckY + 1.45, deckZ + 3.2)
    );
  }

  setSurfaceTexture(name: string, texture: THREE.Texture): boolean {
    return this.surfaces.setSurfaceTexture(name, texture);
  }

  setGareDemo(enabled: boolean): void {
    this.gareDemo = enabled;
    void this.refreshGareScreen();
  }

  private async loadCommandDeck(): Promise<void> {
    try {
      const gltf = await this.loader.loadAsync('/models/command_deck.glb');
      const root = gltf.scene.getObjectByName('Command_Deck') ?? gltf.scene;
      const [x, y, z] = commandDeckPosition();
      root.position.set(x, y, z);
      root.rotation.set(0, COMMAND_DECK_ROTATION_Y, 0);
      keepExportedSpots(root, COMMAND_SPOT_NAMES);
      filterHugeLights(root);
      simplifyDeckMaterials(root);
      root.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.castShadow = false;
          child.receiveShadow = false;
        }
      });
      const deckLayer = 1;
      this.camera.layers.enable(deckLayer);
      this.surfaces.registerFrom(root);
      if (Math.min(window.innerWidth, window.innerHeight) < 500) {
        const surfaces = new Set(DISPLAY_SURFACES.map((surface) => surface.name));
        const lambert = new Map<string, THREE.MeshLambertMaterial>();
        root.traverse((child) => {
          if (!(child instanceof THREE.Mesh) || Array.isArray(child.material) || surfaces.has(child.name)) return;
          const source = child.material as THREE.MeshStandardMaterial;
          if (source.transparent || source.opacity < 1) return;
          const key = source.name || source.uuid;
          let material = lambert.get(key);
          if (!material) {
            material = new THREE.MeshLambertMaterial({
              name: source.name,
              color: source.color,
              map: source.map,
              emissive: source.emissive,
              emissiveMap: source.emissiveMap,
              emissiveIntensity: source.emissiveIntensity,
            });
            lambert.set(key, material);
          }
          child.material = material;
        });
      }
      mergeStaticMeshes(root);
      root.traverse((child) => {
        child.layers.enable(deckLayer);
        child.matrixAutoUpdate = false;
        child.updateMatrix();
      });
      root.updateMatrixWorld(true);
      this.ship.group.add(root);
      this.commandRoot = root;
      this.startGareScreen();
      if (this.lot1On) await this.loadLot1(deckLayer);
      const deck = new URLSearchParams(window.location.search).get('deck');
      if (deck === 'screen') this.focusRenderRoom();
      else if (deck === '1') this.focusCommandDeck();
    } catch (error) {
      console.warn('Command deck unavailable', error);
    }
  }

  private async readLot1Owner(): Promise<void> {
    try {
      const response = await fetch('/api/owner', { cache: 'no-store' });
      if (!response.ok) return;
      const body = await response.json() as { owner?: boolean };
      this.lot1Owner = body.owner === true;
    } catch {
      this.lot1Owner = false;
    }
    this.syncLot1MoveButton();
  }

  private syncLot1MoveButton(): void {
    const button = document.getElementById('lot1-move');
    if (!button) return;
    button.hidden = !this.lot1On || !this.lot1Owner;
    button.textContent = this.lot1MoveMode ? 'Porte : repos' : 'Déplacer la porte';
  }

  setLot1MoveMode(moving: boolean): void {
    if (!this.lot1Owner || !this.lot1Door) return;
    this.lot1MoveMode = moving;
    setDoorMoveMode(this.lot1Door, moving);
    this.syncLot1MoveButton();
  }

  toggleLot1MoveMode(): void {
    this.setLot1MoveMode(!this.lot1MoveMode);
  }

  activateLot1Door(): void {
    this.teleportToArrival();
  }

  startLot1Demo(): void {
    if (!this.lot1On) return;
    this.lot1Demo = true;
    this.lot1DemoTime = 0;
    this.lot1DemoCrossed = false;
    this.userMovedCamera = true;
    this.deckViewHold = true;
    this.controls.enabled = false;
    this.cameraMode = 'orbit';
    this.ship.setWalkLabels(false);
    const portrait = this.container.clientHeight > this.container.clientWidth;
    this.camera.fov = portrait ? 78 : 58;
    this.camera.updateProjectionMatrix();
  }

  private async loadLot1(deckLayer: number): Promise<void> {
    try {
      const gltf = await this.loader.loadAsync('/models/lot1_entree_conseil.glb');
      const root = gltf.scene;
      for (const name of LOT1_ROOT_NAMES) {
        const node = root.getObjectByName(name);
        if (!node) continue;
        const lifted = liftLot1Root(node.position);
        node.position.set(lifted.x, lifted.y, lifted.z);
      }
      keepExportedSpots(root, LOT1_SPOT_NAMES);
      filterHugeLights(root);
      simplifyDeckMaterials(root);
      root.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.castShadow = false;
          child.receiveShadow = false;
        }
        child.layers.enable(deckLayer);
      });
      const door = root.getObjectByName('Door_Invisible') ?? null;
      if (door) {
        setDoorMoveMode(door, false);
        door.traverse((child) => {
          child.matrixAutoUpdate = true;
        });
      }
      const captain = root.getObjectByName('Avatar_Captain_Floating') ?? null;
      if (captain) {
        captain.traverse((child) => {
          child.matrixAutoUpdate = true;
        });
        this.lot1CaptainBaseY = captain.position.y;
      }
      this.surfaces.registerFrom(root, { clear: false });
      mergeStaticMeshes(root);
      root.updateMatrixWorld(true);
      this.ship.group.add(root);
      this.lot1Door = door;
      this.lot1Captain = captain;
      this.lot1Arrival = root.getObjectByName('Anchor_Command_Arrival') ?? null;
      this.paintCouncilScreen();
      const params = new URLSearchParams(window.location.search);
      if (params.get('demo') === '1') this.startLot1Demo();
      this.syncLot1MoveButton();
    } catch (error) {
      console.warn('Lot 1 council unavailable', error);
    }
  }

  private paintCouncilScreen(): void {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 360;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#102033';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#f4f1ea';
    ctx.font = '600 42px sans-serif';
    ctx.fillText('CONSEIL', 36, 80);
    ctx.font = '400 28px sans-serif';
    ctx.fillText('Table du conseil', 36, 140);
    const texture = orientScreenTexture(new THREE.CanvasTexture(canvas));
    this.surfaces.setSurfaceTexture('Render_Screen_Council_01', texture);
  }

  private doorWorld(): { x: number; z: number } | null {
    if (!this.lot1Door) return null;
    const world = new THREE.Vector3();
    this.lot1Door.getWorldPosition(world);
    return { x: world.x, z: world.z };
  }

  private teleportToArrival(): void {
    if (!this.lot1Arrival || this.lot1Cooldown > 0) return;
    const arrival = arrivalWorldPosition(this.lot1Arrival);
    this.lot1Cooldown = 1.2;
    this.lot1HasPrev = false;
    if (this.cameraMode === 'walk') {
      this.walk.enter(arrival.x, arrival.z, Math.PI);
      return;
    }
    this.camera.position.set(arrival.x, arrival.y + WALK_EYE_HEIGHT, arrival.z);
    this.controls.target.set(arrival.x, arrival.y + 1.2, arrival.z + 3.2);
    this.camera.lookAt(this.controls.target);
    this.controls.update();
  }

  private hitLot1Door(): boolean {
    if (!this.lot1Door) return false;
    const hits = this.raycaster.intersectObject(this.lot1Door, true);
    return hits.length > 0;
  }

  private updateLot1(time: number, dt: number): void {
    if (!this.lot1On) return;
    if (this.lot1Cooldown > 0) this.lot1Cooldown = Math.max(0, this.lot1Cooldown - dt);
    if (this.lot1Captain) {
      this.lot1Captain.position.y = this.lot1CaptainBaseY + captainBobOffset(time);
    }
    if (this.lot1Door) pulseDoorShimmer(this.lot1Door, time);
    if (this.lot1Demo) {
      this.advanceLot1Demo(dt);
      return;
    }
    const door = this.doorWorld();
    if (!door) return;
    const here = this.cameraMode === 'walk'
      ? this.walk.pose()
      : { x: this.camera.position.x, z: this.camera.position.z };
    if (this.lot1HasPrev && this.lot1Cooldown <= 0 && crossedDoor(this.lot1Prev, here, door)) {
      this.teleportToArrival();
    }
    this.lot1Prev = { x: here.x, z: here.z };
    this.lot1HasPrev = true;
  }

  private advanceLot1Demo(dt: number): void {
    this.miiGroup.visible = false;
    this.crewGroup.visible = false;
    const stream = this.scene.getObjectByName('FleetStreamRoot');
    if (stream) stream.visible = false;
    const cards = this.ship.group.getObjectByName('BureauCards');
    if (cards) cards.visible = false;
    this.lot1DemoTime += dt;
    const t = this.lot1DemoTime;
    const door = this.doorWorld() ?? { x: -4.6, z: 20.35 };
    if (!this.lot1DemoCrossed) {
      const hold = 2.4;
      const travel = 2.2;
      const u = t <= hold ? 0 : Math.min(1, (t - hold) / travel);
      const z = door.z + 2.7 - u * 3.05;
      this.camera.position.set(door.x, 1.95, z);
      this.camera.lookAt(door.x, 1.75, door.z);
      if (this.lot1Door) setDoorMoveMode(this.lot1Door, false);
      if (z < door.z + 0.55) {
        this.lot1DemoCrossed = true;
        this.lot1DemoTime = 0;
        this.teleportToArrival();
      }
      return;
    }
    const arrival = this.lot1Arrival ? arrivalWorldPosition(this.lot1Arrival) : new THREE.Vector3(3.4, 0.54, 11.3);
    if (t < 2.2) {
      this.camera.position.set(arrival.x - 0.2, arrival.y + 1.7, arrival.z - 1.6);
      this.camera.lookAt(0.4, arrival.y + 1.2, 8);
      return;
    }
    const screen = this.ship.group.getObjectByName('Render_Screen_Council_01');
    const target = new THREE.Vector3(4.24, 2.16, 8);
    if (screen) screen.getWorldPosition(target);
    const u = Math.min(1, (t - 2.2) / 2.4);
    this.camera.position.set(
      THREE.MathUtils.lerp(arrival.x - 0.2, target.x - 3.35, u),
      THREE.MathUtils.lerp(arrival.y + 1.7, target.y - 0.02, u),
      THREE.MathUtils.lerp(arrival.z - 1.6, target.z + 1.35, u)
    );
    this.camera.lookAt(target.x - 1.15, target.y - 0.72, target.z);
  }

  private startGareScreen(): void {
    this.gareCanvas = document.createElement('canvas');
    this.gareCanvas.width = 1280;
    this.gareCanvas.height = 720;
    this.gareTexture = orientScreenTexture(new THREE.CanvasTexture(this.gareCanvas)) as THREE.CanvasTexture;
    this.setSurfaceTexture('Render_Screen_Video', this.gareTexture);
    void this.refreshGareScreen();
  }

  refreshGareBoard(): void {
    void this.refreshGareScreen();
  }

  private updateDeckCulling(): void {
    const root = this.commandRoot;
    if (!root) return;
    const [, deckY, deckZ] = commandDeckPosition();
    const camera = this.camera.getWorldPosition(new THREE.Vector3());
    const inside = Math.abs(camera.x) < 7.4 && camera.z > 9.2 && camera.z < 19.8 && camera.y < deckY + 3.4;
    const far = camera.distanceTo(new THREE.Vector3(0, deckY + 1.2, deckZ)) > 40;
    root.traverse((child) => {
      if (child.userData.deckInterior) child.visible = !far;
    });
    const showBoat = !inside;
    this.ship.setBoatInteriorVisible(showBoat);
    this.miiGroup.visible = showBoat && !this.lot1Demo;
    this.crewGroup.visible = showBoat && this.cameraMode !== 'walk' && !this.lot1Demo;
    const cards = this.ship.group.getObjectByName('BureauCards');
    if (cards && this.lot1Demo) cards.visible = false;
  }

  private async refreshGareScreen(): Promise<void> {
    if (!this.gareCanvas || !this.gareTexture) return;
    const demo = this.gareDemo || new URLSearchParams(window.location.search).get('demo') === '1';
    let snapshot = demo ? demoGareSnapshot() : null;
    let board: GareTextureBoard = demo
      ? demoGareBoard()
      : { moteur1_eur: null, usage_cost: null, consignes: [], pending_decisions: 0 };
    if (!demo) {
      try {
        const response = await fetch('/api/fleet/snapshot', { cache: 'no-store' });
        if (response.ok) snapshot = await response.json() as FleetSnapshot;
      } catch {
        snapshot = null;
      }
      try {
        const response = await fetch('/api/gare/board', { cache: 'no-store' });
        if (response.ok) board = await response.json() as GareTextureBoard;
      } catch {
        // Empty figures stay as a dash.
      }
    }
    const resolved = snapshot ?? { version: 1, ts: '', bots: [], dispatches: [] };
    const signature = JSON.stringify({
      demo,
      board,
      bots: resolved.bots.map((bot) => [bot.id, bot.label, bot.status, bot.pole, bot.task]),
    });
    if (signature === this.gareSignature) return;
    this.gareSignature = signature;
    paintGareBoard(this.gareCanvas, resolved, board, demo);
    this.gareTexture.needsUpdate = true;
  }

  applyPreset(presetName: string): void {
    if (presetName === 'Commandement') {
      this.focusCommandDeck();
      return;
    }
    if (this.view === 'ship' && (presetName === 'Overview' || presetName === 'Reset')) {
      this.userMovedCamera = false;
      this.frameDefaultCamera();
      return;
    }
    if (this.view === 'ship' && presetName === "God's-Eye") {
      this.animateCameraTo(new THREE.Vector3(0, 32, 0.2), new THREE.Vector3(0, 0.4, 1.2));
      return;
    }
    const preset = CAMERA_PRESETS.find((p) => p.name === presetName);
    if (!preset) return;

    const newPos = new THREE.Vector3(...preset.position);
    const newTarget = new THREE.Vector3(...preset.target);
    this.animateCameraTo(newPos, newTarget);
  }

  private cancelCameraAnimation = (): void => {
    if (this.cameraAnimId) {
      cancelAnimationFrame(this.cameraAnimId);
      this.cameraAnimId = 0;
    }
  };

  private animateCameraTo(position: THREE.Vector3, target: THREE.Vector3): void {
    this.cancelCameraAnimation();

    const startPos = this.camera.position.clone();
    const startTarget =
      this.cameraMode === 'orbit'
        ? this.controls.target.clone()
        : this.camera.position.clone().add(this.camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(6));
    this.controls.target.copy(startTarget);
    const duration = 1000;
    const startTime = performance.now();

    const animate = () => {
      const elapsed = performance.now() - startTime;
      const t = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - t, 3);

      this.camera.position.lerpVectors(startPos, position, eased);
      this.controls.target.lerpVectors(startTarget, target, eased);

      if (this.cameraMode === 'orbit') {
        this.controls.update();
      } else {
        this.camera.lookAt(this.controls.target);
        this.freeFly.syncFromCamera();
      }

      if (t < 1) {
        this.cameraAnimId = requestAnimationFrame(animate);
      } else {
        this.cameraAnimId = 0;
        if (this.cameraMode === 'freefly') {
          this.freeFly.syncFromCamera();
        }
      }
    };

    this.cameraAnimId = requestAnimationFrame(animate);
  }

  setCameraMode(mode: CameraMode): void {
    if (mode === this.cameraMode) return;

    this.cancelCameraAnimation();

    const leavingWalk = this.cameraMode === 'walk';
    if (leavingWalk) {
      this.walk.leave();
      this.walkXr?.setWalkVisible(false);
      this.ship.setWalkLabels(true);
      this.walkLights.visible = false;
      this.setBowVisible(true);
      this.crewGroup.visible = this.view === 'ship';
      this.miis.forEach((mii) => {
        mii.visible = true;
      });
    }

    if (mode === 'freefly') {
      this.controls.enabled = false;
      this.walk.enabled = false;
      this.freeFly.enabled = true;
      this.freeFly.syncFromCamera();
    } else if (mode === 'walk') {
      this.controls.enabled = false;
      this.freeFly.enabled = false;
      this.walk.enabled = true;
      this.walk.setColliders([...this.ship.walkColliders(), ...officeColliders()]);
      this.walk.setFloors(walkableFloors(this.lot1On));
      this.ship.setWalkLabels(false);
      this.crewGroup.visible = false;
      this.walkLights.visible = true;
      this.setBowVisible(false);
      this.walk.enter(2.3, 8.1, 0);
      this.walkXr?.setWalkVisible(true);
      this.placeWalkPosts();
    } else {
      this.freeFly.enabled = false;
      this.walk.enabled = false;
      const forward = new THREE.Vector3();
      this.camera.getWorldDirection(forward);
      this.controls.target.copy(this.camera.position).addScaledVector(forward, 6);
      this.controls.enabled = true;
      this.controls.update();
    }

    this.cameraMode = mode;
    this.syncWalkFov();
    if (leavingWalk && mode !== 'walk') this.updateMiis(this.lastAgents);
  }

  private syncWalkFov(): void {
    const portrait = this.container.clientHeight > this.container.clientWidth;
    const next = this.lot1Demo ? (portrait ? 78 : 58) : this.cameraMode === 'walk' ? (portrait ? 72 : 62) : 50;
    if (this.camera.fov === next) return;
    this.camera.fov = next;
    this.camera.updateProjectionMatrix();
  }

  getCameraMode(): CameraMode {
    return this.cameraMode;
  }

  setCinematic(enabled: boolean): void {
    this.cinematic = enabled;
    if (!enabled) this.deckViewHold = false;
    this.ship.setPoleLabelsVisible(!enabled);
    if (enabled) {
      if (this.cameraMode === 'orbit') {
        this.controls.enabled = false;
        this.advanceCinematic(0);
      }
      return;
    }
    this.controls.enabled = this.cameraMode === 'orbit';
    if (this.cameraMode === 'orbit') this.frameDefaultCamera();
  }

  private advanceCinematic(dt: number): void {
    this.cinematicAngle += dt * 0.11;
    const portrait = this.container.clientWidth < this.container.clientHeight;
    const radius = portrait ? 36 : 18;
    const height = portrait ? 18 : 10;
    this.camera.position.set(
      Math.sin(this.cinematicAngle) * radius,
      height,
      Math.cos(this.cinematicAngle) * radius + 1.2
    );
    this.camera.lookAt(0, 0.9, 1.1);
  }

  setView(view: SceneView): void {
    if (view === this.view) return;
    this.view = view;
    this.ship.group.visible = view === 'ship';
    if (this.loadedModel) this.loadedModel.visible = view === 'hq';
    if (view === 'ship') {
      this.scene.background = new THREE.Color(0x070b12);
      this.scene.fog = new THREE.Fog(0x070b12, 42, 96);
    } else {
      this.scene.background = new THREE.Color(0x1a1d28);
      this.scene.fog = null;
    }
    this.userMovedCamera = false;
    if (this.cameraMode === 'walk') {
      this.ship.setWalkLabels(view !== 'ship');
      this.walk.enter(2.3, 8.1, 0);
    } else {
      this.frameDefaultCamera();
    }
    this.updateMiis(this.lastAgents);
    this.updateCrew(this.lastCrew);
  }

  getView(): SceneView {
    return this.view;
  }

  setGamepadHandlers(handlers: {
    onSelect: (id: string) => void;
    onBack: () => void;
    onCycle: (direction: number) => void;
    onToggleMode: () => void;
    onConnection: (connected: boolean) => void;
  }): void {
    this.onGamepadSelect = handlers.onSelect;
    this.onGamepadBack = handlers.onBack;
    this.onGamepadCycle = handlers.onCycle;
    this.onGamepadToggleMode = handlers.onToggleMode;
    this.onGamepadConnection = handlers.onConnection;
    this.gamepad.setConnectionHandler((connected) => {
      this.gamepadConnected = connected;
      if (!connected) this.setHighlight(null);
      this.onGamepadConnection?.(connected);
    });
    const pad = this.gamepad.poll(0);
    this.gamepadConnected = pad.connected;
    this.onGamepadConnection?.(pad.connected);
  }

  findNearestToCenter(): string | null {
    let bestId: string | null = null;
    let bestDist = Infinity;
    const projected = new THREE.Vector3();

    const consider = (id: string, object: THREE.Object3D) => {
      projected.copy(object.position);
      projected.y += 0.8;
      projected.project(this.camera);
      if (projected.z < -1 || projected.z > 1) return;
      const dist = projected.x * projected.x + projected.y * projected.y;
      if (dist < bestDist) {
        bestDist = dist;
        bestId = id;
      }
    };

    this.miis.forEach((mii, id) => consider(id, mii));
    this.humans.forEach((figure, id) => consider(id, figure));
    return bestId;
  }

  private setHighlight(id: string | null): void {
    if (this.highlightedId === id) return;
    if (this.highlightedId) {
      this.miis.get(this.highlightedId)?.setHighlighted(false);
      this.humans.get(this.highlightedId)?.setHighlighted(false);
    }
    this.highlightedId = id;
    if (!id) return;
    this.miis.get(id)?.setHighlighted(true);
    this.humans.get(id)?.setHighlighted(true);
  }

  private pollGamepad(dt: number): void {
    const pad = this.gamepad.poll(dt);
    if (!pad.connected) return;

    const moving =
      pad.moveX !== 0 || pad.moveY !== 0 || pad.lookX !== 0 || pad.lookY !== 0 || pad.lift !== 0;
    if (moving) {
      this.userMovedCamera = true;
      this.cancelCameraAnimation();
    }

    if (this.cameraMode === 'walk') {
      this.walk.applyGamepad(pad.moveX, pad.moveY, pad.lookX, pad.lookY, dt);
      if (pad.lbEdge) this.cycleWalkRoom(-1);
      if (pad.rbEdge) this.cycleWalkRoom(1);
    } else if (this.cameraMode === 'freefly') {
      this.freeFly.applyMove(-pad.moveY, pad.moveX, pad.lift, dt);
      this.freeFly.applyLook(pad.lookX * 1.8 * dt, pad.lookY * 1.4 * dt);
      if (this.view === 'ship' && this.camera.position.y < 1.55) {
        this.camera.position.y = 1.55;
      }
    } else {
      this.applyOrbitGamepad(pad.moveX, pad.moveY, pad.lookX, pad.lookY, pad.lift, dt);
    }

    if (pad.selectEdge) {
      if (this.lot1On && this.nearLot1Door()) this.activateLot1Door();
      else if (this.cameraMode === 'walk') this.interactNearby();
      else {
        const id = this.findNearestToCenter();
        if (id) this.onGamepadSelect?.(id);
      }
    }
    if (pad.backEdge) {
      if (this.roomMenuOpen) this.setRoomMenu(false);
      else this.onGamepadBack?.();
    }
    if (pad.cycleEdge && this.cameraMode !== 'walk') this.onGamepadCycle?.(pad.cycleEdge);
    if (pad.toggleEdge) {
      if (this.cameraMode === 'walk') this.setRoomMenu(!this.roomMenuOpen);
      else this.onGamepadToggleMode?.();
    }
    if (pad.deckEdge) {
      if (this.cameraMode === 'walk') this.travelToRoom('command');
      else this.focusCommandDeck();
    }
  }

  private applyOrbitGamepad(
    moveX: number,
    moveY: number,
    lookX: number,
    lookY: number,
    lift: number,
    dt: number
  ): void {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const spherical = new THREE.Spherical().setFromVector3(offset);
    spherical.theta -= lookX * 1.6 * dt;
    spherical.phi = THREE.MathUtils.clamp(
      spherical.phi + lookY * 1.2 * dt,
      0.12,
      this.controls.maxPolarAngle
    );
    spherical.radius = THREE.MathUtils.clamp(
      spherical.radius * (1 - lift * 1.4 * dt),
      this.controls.minDistance,
      this.controls.maxDistance
    );
    offset.setFromSpherical(spherical);

    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    forward.y = 0;
    if (forward.lengthSq() < 1e-6) forward.set(0, 0, -1);
    else forward.normalize();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const pan = 10 * dt;
    const shift = new THREE.Vector3()
      .addScaledVector(right, moveX * pan)
      .addScaledVector(forward, -moveY * pan);

    this.controls.target.add(shift);
    this.camera.position.copy(this.controls.target).add(offset).add(shift);
    this.camera.lookAt(this.controls.target);
  }

  setClickHandler(handler: (id: string) => void): void {
    this.onNodeClick = handler;
  }

  setDoubleClickHandler(handler: (id: string) => void): void {
    this.onNodeDoubleClick = handler;
  }

  setMoveHandler(handler: (id: string, position: [number, number, number]) => void): void {
    this.onAgentMove = handler;
  }

  getMii(agentId: string): MiiAvatar | undefined {
    return this.miis.get(agentId);
  }

  getScene(): THREE.Scene {
    return this.scene;
  }

  enterWalkAtCommand(): void {
    if (this.view !== 'ship') this.setView('ship');
    this.deckViewHold = false;
    this.setCameraMode('walk');
    const room = roomById('command');
    if (!room) return;
    this.walkRoom = 'command';
    this.walk.enter(room.spawn.x, room.spawn.z, room.spawn.yaw);
    this.placeWalkPosts();
  }

  travelToRoom(id: string): void {
    const room = roomById(id);
    if (!room) return;
    if (this.cameraMode !== 'walk') this.setCameraMode('walk');
    this.walkRoom = room.id;
    this.walk.enter(room.spawn.x, room.spawn.z, room.spawn.yaw);
    this.placeWalkPosts();
    this.setRoomMenu(false);
  }

  cycleWalkRoom(direction: number): void {
    this.travelToRoom(nextRoomId(this.walkRoom, direction));
  }

  setRoomMenu(open: boolean): void {
    this.roomMenuOpen = open;
    const menu = document.getElementById('room-menu');
    menu?.classList.toggle('hidden', !open);
  }

  applyFlotte(etat: FlotteEtat): void {
    const risen = finishedSince(this.flotte, etat);
    this.flotte = etat;
    this.office.applyFleet(etat.bots);
    this.projects.apply(etat.projets_en_cours, etat.projets_termines, risen);
    if (this.cameraMode === 'walk') this.placeWalkPosts();
  }

  private setXrActive(active: boolean): void {
    this.xrActive = active;
    this.walk.setXrPresenting(active);
    const mobile = Math.min(window.innerWidth, window.innerHeight) < 500;
    this.renderer.setPixelRatio(active ? 1 : Math.min(window.devicePixelRatio, mobile ? 1.5 : 1.75));
    if (active) this.renderer.xr.setFramebufferScaleFactor(0.72);
    if (!active) {
      this.walkXr?.resetRig();
      const pose = this.walk.pose();
      this.camera.position.set(pose.x, 2.08, pose.z);
    }
  }

  private walkXrEye(): THREE.Vector3 {
    const pose = this.walk.pose();
    return new THREE.Vector3(pose.x, 2.08, pose.z);
  }

  private placeWalkPosts(): void {
    const bots = orderBotsForDesks(this.flotte?.bots ?? []);
    const used = new Map<string, number>();
    for (const bot of bots) {
      const mii = this.miis.get(bot.id);
      if (!mii) continue;
      const roomId = roomForPole(bot.pole);
      const index = used.get(roomId) ?? 0;
      used.set(roomId, index + 1);
      const post = this.office.postOf(bot, index);
      if (!post) {
        mii.visible = false;
        continue;
      }
      mii.visible = true;
      const outward = post.x < 0 ? -0.55 : 0.55;
      mii.position.set(post.x + outward, 0.54, post.z);
      // Face the door: local +Z is the face, and the visitor stands on the door side.
      mii.rotation.y = post.x < 0 ? Math.PI / 2 : -Math.PI / 2;
      mii.setAnimationState(posture(bot.status));
    }
    this.miis.forEach((mii, id) => {
      if (!bots.some((bot) => bot.id === id)) mii.visible = false;
    });
  }

  private updateTaskPlates(): void {
    if (this.cameraMode !== 'walk') return;
    this.miis.forEach((mii) => {
      mii.setLabelScale(0.01);
    });
  }

  private nearLot1Door(): boolean {
    const door = this.doorWorld();
    if (!door) return false;
    const here = this.cameraMode === 'walk' ? this.walk.pose() : { x: this.camera.position.x, z: this.camera.position.z };
    return Math.hypot(here.x - door.x, here.z - door.z) < 2.4;
  }

  private interactNearby(): void {
    if (this.lot1On && this.nearLot1Door()) {
      this.activateLot1Door();
      return;
    }
    const pose = this.walk.pose();
    let best: string | null = null;
    let bestDist = 3.2;
    this.miis.forEach((mii, id) => {
      const dist = Math.hypot(mii.position.x - pose.x, mii.position.z - pose.z);
      if (dist < bestDist) {
        bestDist = dist;
        best = id;
      }
    });
    if (best) this.onGamepadSelect?.(best);
  }

  getWalkPose(): { x: number; z: number; yaw: number } {
    return this.walk.pose();
  }

  private setBowVisible(visible: boolean): void {
    const bow = this.ship.group.getObjectByName('BowCone');
    if (bow) bow.visible = visible;
  }

  getCamera(): THREE.Camera {
    return this.camera;
  }

  getCanvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  addFrameListener(listener: (time: number, dt: number) => void): void {
    this.frameListeners.add(listener);
  }

  dispose(): void {
    this.renderer.setAnimationLoop(null);
    cancelAnimationFrame(this.animationId);
    this.cancelCameraAnimation();
    this.clearPendingClick();
    window.removeEventListener('resize', this.handleResize);
    this.resizeObserver?.disconnect();
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('dblclick', this.handleDoubleClick);
    this.controls.removeEventListener('start', this.cancelCameraAnimation);

    this.gamepad.dispose();
    this.freeFly.dispose();
    this.controls.dispose();
    this.renderer.dispose();

    this.miis.forEach((mii) => mii.dispose());
    this.humans.forEach((figure) => figure.dispose());
    this.ship.dispose();
    this.scene.remove(this.ship.group);

    if (this.loadedModel) {
      this.scene.remove(this.loadedModel);
    }

    this.container.removeChild(this.renderer.domElement);
  }
}
