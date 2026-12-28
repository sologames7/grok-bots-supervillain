import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { SceneNode, StationPosition, BotAgent } from '@/types';
import { CAMERA_PRESETS, generateDynamicPosition } from '@/types';
import { parseSceneNodes, findStationPositions, getToggleableObjects } from '@/utils/sceneParser';

const STATUS_COLORS: Record<string, number> = {
  active: 0x22c55e,
  idle: 0x3b82f6,
  blocked: 0xef4444,
  offline: 0x6b7280,
};

export class SceneManager {
  private container: HTMLElement;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private controls: OrbitControls;
  private loader: GLTFLoader;
  private raycaster: THREE.Raycaster;
  private mouse: THREE.Vector2;
  private clock: THREE.Clock;

  private sceneNodes: SceneNode[] = [];
  private stationPositions: Map<string, StationPosition> = new Map();
  private beacons: Map<string, THREE.Mesh> = new Map();
  private labels: Map<string, THREE.Sprite> = new Map();
  private beaconGroup: THREE.Group;
  private labelGroup: THREE.Group;
  private loadedModel: THREE.Group | null = null;

  private onNodeClick: ((id: string) => void) | null = null;
  private animationId: number = 0;

  constructor(container: HTMLElement) {
    this.container = container;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x2a2d38);

    this.camera = new THREE.PerspectiveCamera(
      50,
      container.clientWidth / container.clientHeight,
      0.1,
      1000
    );
    this.camera.position.set(13, 13, 15);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.82;
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.05;
    this.controls.minDistance = 2;
    this.controls.maxDistance = 50;
    this.controls.maxPolarAngle = Math.PI / 2.1;
    this.controls.target.set(0, 0.5, 0);

    this.loader = new GLTFLoader();
    this.raycaster = new THREE.Raycaster();
    this.mouse = new THREE.Vector2();
    this.clock = new THREE.Clock();

    this.beaconGroup = new THREE.Group();
    this.beaconGroup.name = 'BeaconGroup';
    this.scene.add(this.beaconGroup);

    this.labelGroup = new THREE.Group();
    this.labelGroup.name = 'LabelGroup';
    this.scene.add(this.labelGroup);

    this.setupEnvironment();
    this.setupLighting();
    this.setupEventListeners();
    this.animate();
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
    const hemiLight = new THREE.HemisphereLight(0xf5f0e8, 0x2a2d38, 0.45);
    hemiLight.position.set(0, 20, 0);
    this.scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4e4, 0.95);
    keyLight.position.set(-8, 12, -6);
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

    const fillLight = new THREE.DirectionalLight(0xc8dcff, 0.3);
    fillLight.position.set(10, 8, 8);
    this.scene.add(fillLight);
  }

  private setupEventListeners(): void {
    window.addEventListener('resize', this.handleResize);
    this.renderer.domElement.addEventListener('click', this.handleClick);
  }

  private handleResize = (): void => {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private handleClick = (event: MouseEvent): void => {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.mouse, this.camera);

    const beaconArray = Array.from(this.beacons.values());
    const intersects = this.raycaster.intersectObjects(beaconArray, false);

    if (intersects.length > 0 && this.onNodeClick) {
      const beaconId = intersects[0].object.userData.agentId;
      if (beaconId) {
        this.onNodeClick(beaconId);
      }
    }
  };

  private animate = (): void => {
    this.animationId = requestAnimationFrame(this.animate);
    this.controls.update();

    const time = this.clock.getElapsedTime();
    this.beacons.forEach((beacon) => {
      beacon.scale.setScalar(0.8 + Math.sin(time * 3 + beacon.position.x) * 0.1);
    });

    this.labels.forEach((label) => {
      label.lookAt(this.camera.position);
    });

    this.renderer.render(this.scene, this.camera);
  };

  private createLabelSprite(label: string, status: string): THREE.Sprite {
    const canvas = document.createElement('canvas');
    const size = 256;
    canvas.width = size;
    canvas.height = size / 2;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = 'rgba(30, 32, 42, 0.85)';
    ctx.beginPath();
    ctx.roundRect(0, 0, canvas.width, canvas.height, 16);
    ctx.fill();

    const statusColor = {
      active: '#22c55e',
      idle: '#3b82f6',
      blocked: '#ef4444',
      offline: '#6b7280',
    }[status] || '#6b7280';

    ctx.fillStyle = statusColor;
    ctx.beginPath();
    ctx.arc(32, canvas.height / 2, 12, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowColor = statusColor;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(32, canvas.height / 2, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.fillStyle = '#e8e8f0';
    ctx.font = 'bold 36px Inter, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 56, canvas.height / 2);

    const texture = new THREE.CanvasTexture(canvas);
    texture.needsUpdate = true;

    const material = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
    });

    const sprite = new THREE.Sprite(material);
    sprite.scale.set(2.0, 1.0, 1);

    return sprite;
  }

  async loadGLB(url: string): Promise<void> {
    return new Promise((resolve, reject) => {
      this.loader.load(
        url,
        (gltf) => {
          if (this.loadedModel) {
            this.scene.remove(this.loadedModel);
          }

          this.loadedModel = gltf.scene;
          this.loadedModel.traverse((child) => {
            if (child instanceof THREE.Mesh) {
              child.castShadow = true;
              child.receiveShadow = true;
            }
          });

          this.scene.add(this.loadedModel);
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

  updateBeacons(agents: BotAgent[]): void {
    if (this.loadedModel) {
      this.stationPositions = findStationPositions(this.loadedModel, agents);
    }

    this.beacons.forEach((beacon) => {
      this.beaconGroup.remove(beacon);
      beacon.geometry.dispose();
      (beacon.material as THREE.Material).dispose();
    });
    this.beacons.clear();

    this.labels.forEach((label) => {
      this.labelGroup.remove(label);
      (label.material as THREE.SpriteMaterial).map?.dispose();
      label.material.dispose();
    });
    this.labels.clear();

    agents.forEach((agent) => {
      let stationPos = this.stationPositions.get(agent.id);
      if (!stationPos) {
        const pos = generateDynamicPosition(agent.zone, 0);
        stationPos = { id: agent.id, position: new THREE.Vector3(...pos), found: false };
        this.stationPositions.set(agent.id, stationPos);
      }

      const geometry = new THREE.SphereGeometry(0.2, 16, 16);
      const material = new THREE.MeshStandardMaterial({
        color: STATUS_COLORS[agent.status] || STATUS_COLORS.offline,
        emissive: STATUS_COLORS[agent.status] || STATUS_COLORS.offline,
        emissiveIntensity: 0.6,
        transparent: true,
        opacity: 0.95,
      });

      const beacon = new THREE.Mesh(geometry, material);
      beacon.position.copy(stationPos.position);
      beacon.userData.agentId = agent.id;
      beacon.name = `Beacon_${agent.id}`;

      this.beaconGroup.add(beacon);
      this.beacons.set(agent.id, beacon);

      const labelSprite = this.createLabelSprite(agent.label, agent.status);
      labelSprite.position.copy(stationPos.position);
      labelSprite.position.y += 0.6;
      labelSprite.userData.agentId = agent.id;

      this.labelGroup.add(labelSprite);
      this.labels.set(agent.id, labelSprite);
    });
  }

  focusOnStation(agentId: string, animate: boolean = true): void {
    const position = this.stationPositions.get(agentId);
    if (!position) return;

    const targetPos = position.position.clone();
    const cameraOffset = new THREE.Vector3(3, 2, 3);
    const newCameraPos = targetPos.clone().add(cameraOffset);

    if (animate) {
      this.animateCameraTo(newCameraPos, targetPos);
    } else {
      this.camera.position.copy(newCameraPos);
      this.controls.target.copy(targetPos);
    }
  }

  applyPreset(presetName: string): void {
    const preset = CAMERA_PRESETS.find((p) => p.name === presetName);
    if (!preset) return;

    const newPos = new THREE.Vector3(...preset.position);
    const newTarget = new THREE.Vector3(...preset.target);
    this.animateCameraTo(newPos, newTarget);
  }

  private animateCameraTo(position: THREE.Vector3, target: THREE.Vector3): void {
    const startPos = this.camera.position.clone();
    const startTarget = this.controls.target.clone();
    const duration = 1000;
    const startTime = performance.now();

    const animate = () => {
      const elapsed = performance.now() - startTime;
      const t = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - t, 3);

      this.camera.position.lerpVectors(startPos, position, eased);
      this.controls.target.lerpVectors(startTarget, target, eased);
      this.controls.update();

      if (t < 1) {
        requestAnimationFrame(animate);
      }
    };

    animate();
  }

  setClickHandler(handler: (id: string) => void): void {
    this.onNodeClick = handler;
  }

  dispose(): void {
    cancelAnimationFrame(this.animationId);
    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener('click', this.handleClick);

    this.controls.dispose();
    this.renderer.dispose();

    if (this.loadedModel) {
      this.scene.remove(this.loadedModel);
    }

    this.container.removeChild(this.renderer.domElement);
  }
}
