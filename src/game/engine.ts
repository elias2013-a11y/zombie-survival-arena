import { soundEngine } from './sound';
import type {
  ExplosionEffect,
  FloatingText,
  GamePhase,
  HudSnapshot,
  LaserBeamEffect,
  MysteryBoxState,
  ParticleEntity,
  PlayerState,
  ProjectileEntity,
  StationEntity,
  WeaponId,
  ZombieEntity,
  ZombieType,
} from './types';
import { MYSTERY_BOX_POOL, rollMysteryWeapon, WEAPONS } from './weapons';

const WORLD_WIDTH = 1680;
const WORLD_HEIGHT = 1120;
const WALL_MARGIN = 52;
const HIGHSCORE_STORAGE_KEY = 'zombie_survival_arena_highscore_v1';

interface SpawnEntry {
  type: ZombieType;
}

export class ZombieArenaEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private floorCanvas: HTMLCanvasElement;
  private decalCanvas: HTMLCanvasElement;
  private decalCtx: CanvasRenderingContext2D;
  private lightCanvas: HTMLCanvasElement;
  private lightCtx: CanvasRenderingContext2D;

  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private lastHudPush = 0;
  private elapsedTime = 0;

  private width = 1280;
  private height = 720;
  private dpr = 1;

  private phase: GamePhase = 'TITLE';
  private score = 0;
  private highScore = 0;
  private isNewHighScore = false;
  private wave = 1;
  private totalKills = 0;

  private waveActive = false;
  private intermissionRemaining = 0;
  private spawnQueue: SpawnEntry[] = [];
  private spawnTimer = 0;
  private spawnInterval = 0.85;

  private cameraX = WORLD_WIDTH / 2;
  private cameraY = WORLD_HEIGHT / 2;
  private shakeIntensity = 0;

  private keys = new Set<string>();
  private mouseScreenX = 640;
  private mouseScreenY = 360;
  private mouseWorldX = WORLD_WIDTH / 2 + 120;
  private mouseWorldY = WORLD_HEIGHT / 2;
  private mouseDown = false;
  private lastDryFireTime = 0;

  private nextEntityId = 1;
  private player: PlayerState;
  private zombies: ZombieEntity[] = [];
  private projectiles: ProjectileEntity[] = [];
  private lasers: LaserBeamEffect[] = [];
  private explosions: ExplosionEffect[] = [];
  private particles: ParticleEntity[] = [];
  private floatingTexts: FloatingText[] = [];
  private stations: StationEntity[] = [];
  private mysteryBox: MysteryBoxState;

  private bannerText: string | null = null;
  private bannerSubtext: string | null = null;
  private bannerTone: 'wave' | 'intermission' | 'weapon' | 'alert' = 'wave';
  private bannerUntil = 0;

  constructor(canvas: HTMLCanvasElement, onHudUpdate: (snapshot: HudSnapshot) => void) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('2D Canvas context unavailable');
    }
    this.ctx = ctx;
    this.onHudUpdate = onHudUpdate;

    this.floorCanvas = document.createElement('canvas');
    this.floorCanvas.width = WORLD_WIDTH;
    this.floorCanvas.height = WORLD_HEIGHT;

    this.decalCanvas = document.createElement('canvas');
    this.decalCanvas.width = WORLD_WIDTH;
    this.decalCanvas.height = WORLD_HEIGHT;
    const decalCtx = this.decalCanvas.getContext('2d');
    if (!decalCtx) {
      throw new Error('Decal Canvas context unavailable');
    }
    this.decalCtx = decalCtx;

    this.lightCanvas = document.createElement('canvas');
    const lightCtx = this.lightCanvas.getContext('2d');
    if (!lightCtx) {
      throw new Error('Light Canvas context unavailable');
    }
    this.lightCtx = lightCtx;

    this.highScore = this.loadHighScore();
    this.player = this.createInitialPlayer();
    this.stations = this.createStations();
    this.mysteryBox = this.createInitialMysteryBox();

    this.buildStaticArenaFloor();
    this.handleResize();
    this.bindEvents();
    this.pushHudSnapshot(true);
    this.startLoop();
  }

  private loadHighScore(): number {
    try {
      const saved = localStorage.getItem(HIGHSCORE_STORAGE_KEY);
      const parsed = saved ? Number.parseInt(saved, 10) : 0;
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    } catch {
      return 0;
    }
  }

  private saveHighScore(value: number): void {
    try {
      localStorage.setItem(HIGHSCORE_STORAGE_KEY, String(value));
    } catch {
      // Ignore storage failures in restricted contexts
    }
  }

  private createInitialPlayer(): PlayerState {
    const startWeapon = WEAPONS.assault_rifle;
    return {
      x: WORLD_WIDTH / 2,
      y: WORLD_HEIGHT / 2,
      vx: 0,
      vy: 0,
      angle: 0,
      radius: 17,
      hp: 100,
      maxHp: 100,
      speed: 255,
      weaponId: startWeapon.id,
      magAmmo: startWeapon.magSize,
      reserveAmmo: startWeapon.maxReserve,
      reloading: false,
      reloadStartTime: 0,
      reloadEndTime: 0,
      lastShotTime: 0,
      recoilOffset: 0,
      walkCycle: 0,
      invulnerableUntil: 0,
      damageFlash: 0,
      muzzleFlashTimer: 0,
    };
  }

  private createInitialMysteryBox(): MysteryBoxState {
    return {
      active: false,
      startTime: 0,
      durationMs: 2200,
      resultWeaponId: null,
      displayedWeaponId: 'shotgun',
      lastCycleIndex: -1,
      revealUntil: 0,
    };
  }

  private createStations(): StationEntity[] {
    return [
      {
        id: 'ammo',
        label: 'Munitions-Kiste',
        shortLabel: 'MUNITION',
        description: 'Füllt sofort alle Munition auf',
        cost: 150,
        x: WORLD_WIDTH / 2 - 295,
        y: WORLD_HEIGHT / 2 - 155,
        width: 74,
        height: 48,
        interactRadius: 105,
        color: '#fbbf24',
        glowRgba: 'rgba(251, 191, 36, 0.42)',
        pulsePhase: 0,
      },
      {
        id: 'medikit',
        label: 'Medikit-Station',
        shortLabel: 'MEDIKIT',
        description: 'Heilt +50 Lebenspunkte',
        cost: 300,
        x: WORLD_WIDTH / 2 + 295,
        y: WORLD_HEIGHT / 2 - 155,
        width: 74,
        height: 48,
        interactRadius: 105,
        color: '#34d399',
        glowRgba: 'rgba(52, 211, 153, 0.42)',
        pulsePhase: 2.1,
      },
      {
        id: 'mystery_box',
        label: 'Zombies Mystery Box',
        shortLabel: 'MYSTERY BOX',
        description: 'Zufällige Spezialwaffe',
        cost: 500,
        x: WORLD_WIDTH / 2,
        y: WORLD_HEIGHT / 2 + 230,
        width: 96,
        height: 50,
        interactRadius: 115,
        color: '#22d3ee',
        glowRgba: 'rgba(34, 211, 238, 0.45)',
        pulsePhase: 4.2,
      },
    ];
  }

  private buildStaticArenaFloor(): void {
    const fctx = this.floorCanvas.getContext('2d');
    if (!fctx) return;

    // Base dark military concrete
    fctx.fillStyle = '#141918';
    fctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    // Concrete slab grid
    const tileSize = 96;
    for (let x = 0; x < WORLD_WIDTH; x += tileSize) {
      for (let y = 0; y < WORLD_HEIGHT; y += tileSize) {
        const shade = ((x * 13 + y * 29) % 11) - 5;
        fctx.fillStyle = `rgb(${21 + shade}, ${26 + shade}, ${25 + shade})`;
        fctx.fillRect(x + 1, y + 1, tileSize - 2, tileSize - 2);
      }
    }

    // Fine asphalt grit speckles
    let seed = 481516;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    for (let i = 0; i < 4200; i++) {
      const gx = rand() * WORLD_WIDTH;
      const gy = rand() * WORLD_HEIGHT;
      const alpha = rand() * 0.08;
      fctx.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha * 2})`;
      fctx.fillRect(gx, gy, 2, 2);
    }

    // Subtle dark oil stains & weathering patches
    for (let i = 0; i < 28; i++) {
      const ox = WALL_MARGIN + rand() * (WORLD_WIDTH - WALL_MARGIN * 2);
      const oy = WALL_MARGIN + rand() * (WORLD_HEIGHT - WALL_MARGIN * 2);
      const or = 28 + rand() * 68;
      const grad = fctx.createRadialGradient(ox, oy, 4, ox, oy, or);
      grad.addColorStop(0, 'rgba(6, 9, 8, 0.36)');
      grad.addColorStop(1, 'rgba(6, 9, 8, 0)');
      fctx.fillStyle = grad;
      fctx.beginPath();
      fctx.arc(ox, oy, or, 0, Math.PI * 2);
      fctx.fill();
    }

    // Subtle concrete cracks
    fctx.strokeStyle = 'rgba(7, 10, 9, 0.55)';
    fctx.lineWidth = 1.4;
    for (let i = 0; i < 26; i++) {
      let cx = WALL_MARGIN + rand() * (WORLD_WIDTH - WALL_MARGIN * 2);
      let cy = WALL_MARGIN + rand() * (WORLD_HEIGHT - WALL_MARGIN * 2);
      fctx.beginPath();
      fctx.moveTo(cx, cy);
      const segs = 3 + Math.floor(rand() * 4);
      for (let s = 0; s < segs; s++) {
        cx += (rand() - 0.5) * 44;
        cy += (rand() - 0.5) * 44;
        fctx.lineTo(cx, cy);
      }
      fctx.stroke();
    }

    // Central tactical helipad ring
    const cx = WORLD_WIDTH / 2;
    const cy = WORLD_HEIGHT / 2;
    fctx.save();
    fctx.strokeStyle = 'rgba(217, 179, 86, 0.16)';
    fctx.lineWidth = 6;
    fctx.setLineDash([28, 16]);
    fctx.beginPath();
    fctx.arc(cx, cy, 172, 0, Math.PI * 2);
    fctx.stroke();

    fctx.setLineDash([]);
    fctx.lineWidth = 2.5;
    fctx.strokeStyle = 'rgba(217, 179, 86, 0.11)';
    fctx.beginPath();
    fctx.arc(cx, cy, 148, 0, Math.PI * 2);
    fctx.stroke();

    // Faded military H stencil
    fctx.fillStyle = 'rgba(217, 179, 86, 0.11)';
    fctx.fillRect(cx - 46, cy - 58, 16, 116);
    fctx.fillRect(cx + 30, cy - 58, 16, 116);
    fctx.fillRect(cx - 46, cy - 8, 92, 16);

    // Subtle directional floor markings toward stations
    fctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    fctx.lineWidth = 2;
    fctx.strokeRect(WALL_MARGIN + 22, WALL_MARGIN + 22, WORLD_WIDTH - (WALL_MARGIN + 22) * 2, WORLD_HEIGHT - (WALL_MARGIN + 22) * 2);
    fctx.restore();

    // Perimeter fortified border & hazard stripes
    fctx.fillStyle = '#0c100f';
    fctx.fillRect(0, 0, WORLD_WIDTH, WALL_MARGIN);
    fctx.fillRect(0, WORLD_HEIGHT - WALL_MARGIN, WORLD_WIDTH, WALL_MARGIN);
    fctx.fillRect(0, 0, WALL_MARGIN, WORLD_HEIGHT);
    fctx.fillRect(WORLD_WIDTH - WALL_MARGIN, 0, WALL_MARGIN, WORLD_HEIGHT);

    // Hazard stripe inner perimeter frame
    fctx.save();
    fctx.strokeStyle = 'rgba(245, 158, 11, 0.25)';
    fctx.lineWidth = 5;
    fctx.setLineDash([18, 18]);
    fctx.strokeRect(
      WALL_MARGIN - 2,
      WALL_MARGIN - 2,
      WORLD_WIDTH - WALL_MARGIN * 2 + 4,
      WORLD_HEIGHT - WALL_MARGIN * 2 + 4,
    );
    fctx.restore();

    // Concrete wall bevel lines
    fctx.strokeStyle = '#27312e';
    fctx.lineWidth = 3;
    fctx.strokeRect(
      WALL_MARGIN,
      WALL_MARGIN,
      WORLD_WIDTH - WALL_MARGIN * 2,
      WORLD_HEIGHT - WALL_MARGIN * 2,
    );

    // Zombie entry breach markers on all 4 walls
    const drawBreach = (bx: number, by: number, horizontal: boolean) => {
      fctx.save();
      fctx.fillStyle = 'rgba(127, 29, 29, 0.24)';
      if (horizontal) {
        fctx.fillRect(bx - 56, by - 12, 112, 24);
      } else {
        fctx.fillRect(bx - 12, by - 56, 24, 112);
      }
      fctx.restore();
    };
    drawBreach(WORLD_WIDTH / 2, WALL_MARGIN, true);
    drawBreach(WORLD_WIDTH / 2, WORLD_HEIGHT - WALL_MARGIN, true);
    drawBreach(WALL_MARGIN, WORLD_HEIGHT / 2, false);
    drawBreach(WORLD_WIDTH - WALL_MARGIN, WORLD_HEIGHT / 2, false);
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    this.canvas.addEventListener('mousemove', this.handleMouseMove);
    this.canvas.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    this.canvas.addEventListener('contextmenu', this.handleContextMenu);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    this.canvas.removeEventListener('mousemove', this.handleMouseMove);
    this.canvas.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
  }

  private handleResize = (): void => {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    this.width = Math.max(320, Math.floor(rect?.width ?? window.innerWidth));
    this.height = Math.max(320, Math.floor(rect?.height ?? window.innerHeight));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;

    this.lightCanvas.width = this.width;
    this.lightCanvas.height = this.height;
  };

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private handleWindowBlur = (): void => {
    this.keys.clear();
    this.mouseDown = false;
  };

  private handleMouseMove = (e: MouseEvent): void => {
    const rect = this.canvas.getBoundingClientRect();
    this.mouseScreenX = e.clientX - rect.left;
    this.mouseScreenY = e.clientY - rect.top;
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (e.button !== 0) return;
    if (this.phase !== 'PLAYING') return;
    this.mouseDown = true;
  };

  private handleMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.mouseDown = false;
    }
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    if (code === 'Escape' || code === 'KeyP') {
      if (this.phase === 'PLAYING') {
        this.pauseGame();
        return;
      } else if (this.phase === 'PAUSED') {
        this.resumeGame();
        return;
      }
    }

    this.keys.add(code);

    if (this.phase !== 'PLAYING') return;

    if (code === 'KeyR' && !e.repeat) {
      this.startReload();
    } else if (code === 'KeyE' && !e.repeat) {
      this.tryInteractStation();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  public startNewGame(): void {
    this.score = 0;
    this.isNewHighScore = false;
    this.wave = 1;
    this.totalKills = 0;
    this.waveActive = false;
    this.intermissionRemaining = 0;
    this.spawnQueue = [];
    this.zombies = [];
    this.projectiles = [];
    this.lasers = [];
    this.explosions = [];
    this.particles = [];
    this.floatingTexts = [];
    this.mysteryBox = this.createInitialMysteryBox();
    this.player = this.createInitialPlayer();
    this.decalCtx.clearRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    this.cameraX = this.player.x;
    this.cameraY = this.player.y;
    this.shakeIntensity = 0;
    this.keys.clear();
    this.mouseDown = false;

    this.phase = 'PLAYING';
    this.beginWave(1);
    this.pushHudSnapshot(true);
  }

  public pauseGame(): void {
    if (this.phase !== 'PLAYING') return;
    this.phase = 'PAUSED';
    this.mouseDown = false;
    this.keys.clear();
    this.pushHudSnapshot(true);
  }

  public resumeGame(): void {
    if (this.phase !== 'PAUSED') return;
    this.phase = 'PLAYING';
    this.lastTimestamp = performance.now();
    this.pushHudSnapshot(true);
  }

  public toggleMute(): boolean {
    const muted = soundEngine.toggleMute();
    this.pushHudSnapshot(true);
    return muted;
  }

  private showBanner(
    text: string,
    subtext: string | null,
    tone: 'wave' | 'intermission' | 'weapon' | 'alert',
    durationMs: number,
  ): void {
    this.bannerText = text;
    this.bannerSubtext = subtext;
    this.bannerTone = tone;
    this.bannerUntil = performance.now() + durationMs;
  }

  private beginWave(waveNum: number): void {
    this.wave = waveNum;
    this.waveActive = true;
    this.intermissionRemaining = 0;

    const normalCount = 7 + waveNum * 3;
    const sprinterCount = waveNum === 1 ? 2 : 2 + Math.floor(waveNum * 1.7);
    const bruteCount = waveNum >= 2 ? Math.floor((waveNum - 1) * 0.85) + 1 : 0;

    const queue: SpawnEntry[] = [];
    for (let i = 0; i < normalCount; i++) queue.push({ type: 'normal' });
    for (let i = 0; i < sprinterCount; i++) queue.push({ type: 'sprinter' });
    for (let i = 0; i < bruteCount; i++) queue.push({ type: 'brute' });

    // Shuffle so types mix naturally, keeping brutes mostly in the second half
    for (let i = queue.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = queue[i];
      queue[i] = queue[j];
      queue[j] = tmp;
    }

    this.spawnQueue = queue;
    this.spawnInterval = Math.max(0.24, 0.92 - waveNum * 0.065);
    this.spawnTimer = 0.25;

    soundEngine.playWaveStart();
    const total = queue.length;
    const subtitle =
      bruteCount > 0
        ? `${total} Zombies · Warnung: ${bruteCount} Gepanzerter Riese`
        : `${total} Zombies greifen von allen Seiten an`;
    this.showBanner(`WELLE ${waveNum}`, subtitle, 'wave', 2800);
  }

  private spawnZombie(type: ZombieType): void {
    const side = Math.floor(Math.random() * 4);
    let x = 0;
    let y = 0;
    const pad = 28;

    if (side === 0) {
      x = WALL_MARGIN + Math.random() * (WORLD_WIDTH - WALL_MARGIN * 2);
      y = WALL_MARGIN - pad;
    } else if (side === 1) {
      x = WORLD_WIDTH - WALL_MARGIN + pad;
      y = WALL_MARGIN + Math.random() * (WORLD_HEIGHT - WALL_MARGIN * 2);
    } else if (side === 2) {
      x = WALL_MARGIN + Math.random() * (WORLD_WIDTH - WALL_MARGIN * 2);
      y = WORLD_HEIGHT - WALL_MARGIN + pad;
    } else {
      x = WALL_MARGIN - pad;
      y = WALL_MARGIN + Math.random() * (WORLD_HEIGHT - WALL_MARGIN * 2);
    }

    const hpScale = 1 + (this.wave - 1) * 0.14;
    const speedScale = 1 + Math.min(0.4, (this.wave - 1) * 0.035);

    let radius = 16;
    let hp = Math.round(58 * hpScale);
    let speed = 94 * speedScale;
    let damage = 12;
    let scoreValue = 45;

    if (type === 'sprinter') {
      radius = 14;
      hp = Math.round(42 * hpScale);
      speed = 172 * speedScale;
      damage = 14;
      scoreValue = 70;
    } else if (type === 'brute') {
      radius = 29;
      hp = Math.round(280 * hpScale);
      speed = 66 * (1 + Math.min(0.25, (this.wave - 2) * 0.025));
      damage = 26;
      scoreValue = 180;
    }

    this.zombies.push({
      id: this.nextEntityId++,
      type,
      x,
      y,
      vx: 0,
      vy: 0,
      angle: Math.atan2(this.player.y - y, this.player.x - x),
      radius,
      hp,
      maxHp: hp,
      speed,
      damage,
      scoreValue,
      hitFlash: 0,
      attackCooldown: 0,
      wobbleOffset: Math.random() * Math.PI * 2,
      stridePhase: Math.random() * Math.PI * 2,
    });
  }

  private startReload(): void {
    const weapon = WEAPONS[this.player.weaponId];
    if (this.player.reloading) return;
    if (this.player.magAmmo >= weapon.magSize) return;
    if (this.player.reserveAmmo <= 0) {
      soundEngine.playError();
      this.spawnFloatingText(this.player.x, this.player.y - 28, 'Keine Munition!', '#f43f5e', 1.0);
      return;
    }

    const now = performance.now();
    this.player.reloading = true;
    this.player.reloadStartTime = now;
    this.player.reloadEndTime = now + weapon.reloadTimeMs;
    soundEngine.playReloadStart();
  }

  private finishReload(): void {
    const weapon = WEAPONS[this.player.weaponId];
    const needed = weapon.magSize - this.player.magAmmo;
    const loaded = Math.min(needed, this.player.reserveAmmo);
    this.player.magAmmo += loaded;
    this.player.reserveAmmo -= loaded;
    this.player.reloading = false;
    soundEngine.playReloadComplete();
  }

  private equipWeapon(weaponId: WeaponId): void {
    const def = WEAPONS[weaponId];
    this.player.weaponId = weaponId;
    this.player.magAmmo = def.magSize;
    this.player.reserveAmmo = def.maxReserve;
    this.player.reloading = false;
    this.player.lastShotTime = 0;
  }

  private getNearestStation(): StationEntity | null {
    let best: StationEntity | null = null;
    let bestDist = Infinity;
    for (const st of this.stations) {
      const dist = Math.hypot(this.player.x - st.x, this.player.y - st.y);
      if (dist <= st.interactRadius && dist < bestDist) {
        best = st;
        bestDist = dist;
      }
    }
    return best;
  }

  private getStationDisabledReason(station: StationEntity): string | null {
    const weapon = WEAPONS[this.player.weaponId];
    if (station.id === 'ammo') {
      if (this.player.magAmmo >= weapon.magSize && this.player.reserveAmmo >= weapon.maxReserve) {
        return 'Munition bereits voll';
      }
    } else if (station.id === 'medikit') {
      if (this.player.hp >= this.player.maxHp) {
        return 'Leben bereits voll';
      }
    } else if (station.id === 'mystery_box') {
      if (this.mysteryBox.active) {
        return 'Ziehung läuft...';
      }
    }
    if (this.score < station.cost) {
      return `Noch ${station.cost - this.score} Punkte nötig`;
    }
    return null;
  }

  private tryInteractStation(): void {
    const station = this.getNearestStation();
    if (!station) return;

    const disabledReason = this.getStationDisabledReason(station);
    if (disabledReason) {
      soundEngine.playError();
      this.spawnFloatingText(station.x, station.y - 36, disabledReason, '#f43f5e', 0.95);
      return;
    }

    this.score -= station.cost;

    if (station.id === 'ammo') {
      const weapon = WEAPONS[this.player.weaponId];
      this.player.magAmmo = weapon.magSize;
      this.player.reserveAmmo = weapon.maxReserve;
      this.player.reloading = false;
      soundEngine.playPurchaseAmmo();
      this.spawnFloatingText(station.x, station.y - 38, 'MUNITION VOLL!', '#fbbf24', 1.15);
      this.spawnStationBurst(station.x, station.y, '#fbbf24', 18);
    } else if (station.id === 'medikit') {
      const healed = Math.min(50, this.player.maxHp - this.player.hp);
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 50);
      soundEngine.playPurchaseMedikit();
      this.spawnFloatingText(station.x, station.y - 38, `+${healed} LP GEHEILT`, '#34d399', 1.15);
      this.spawnStationBurst(station.x, station.y, '#34d399', 20);
    } else if (station.id === 'mystery_box') {
      const now = performance.now();
      this.mysteryBox = {
        active: true,
        startTime: now,
        durationMs: 2200,
        resultWeaponId: rollMysteryWeapon(this.player.weaponId),
        displayedWeaponId: MYSTERY_BOX_POOL[0],
        lastCycleIndex: 0,
        revealUntil: 0,
      };
      soundEngine.playMysteryStart();
      this.spawnFloatingText(station.x, station.y - 44, 'MYSTERY BOX AKTIVIERT...', '#22d3ee', 1.1);
      this.spawnStationBurst(station.x, station.y, '#22d3ee', 28);
    }

    this.pushHudSnapshot(true);
  }

  private spawnStationBurst(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.25;
      const spd = 70 + Math.random() * 140;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 2.5 + Math.random() * 3.5,
        color,
        alpha: 1,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8,
        drag: 0.92,
        kind: 'spark',
      });
    }
  }

  private spawnFloatingText(x: number, y: number, text: string, color: string, scale = 1): void {
    this.floatingTexts.push({
      id: this.nextEntityId++,
      x,
      y,
      text,
      color,
      life: 1.05,
      maxLife: 1.05,
      scale,
    });
  }

  private tryShoot(now: number): void {
    const weapon = WEAPONS[this.player.weaponId];
    if (this.player.reloading) return;
    if (now - this.player.lastShotTime < weapon.fireRateMs) return;

    if (this.player.magAmmo <= 0) {
      if (this.player.reserveAmmo > 0) {
        this.startReload();
      } else if (now - this.lastDryFireTime > 380) {
        this.lastDryFireTime = now;
        soundEngine.playDryFire();
        this.spawnFloatingText(this.player.x, this.player.y - 30, 'LEER! [E] Munition kaufen', '#fbbf24', 0.95);
      }
      return;
    }

    this.player.lastShotTime = now;
    this.player.magAmmo -= 1;
    this.player.recoilOffset = Math.min(11, weapon.recoilKick);
    this.player.muzzleFlashTimer = 0.065;
    this.shakeIntensity = Math.max(this.shakeIntensity, weapon.isRocket ? 8 : weapon.id === 'shotgun' ? 5.5 : 2.2);

    soundEngine.playShoot(weapon.id);

    const muzzleX = this.player.x + Math.cos(this.player.angle) * (weapon.barrelLength + 4);
    const muzzleY = this.player.y + Math.sin(this.player.angle) * (weapon.barrelLength + 4);

    if (weapon.isLaser) {
      this.fireLaserBeam(muzzleX, muzzleY, this.player.angle, weapon.damage, weapon.projectileColor, weapon.knockback);
    } else {
      for (let p = 0; p < weapon.pellets; p++) {
        const spread = (Math.random() - 0.5) * weapon.spreadRad;
        const shotAngle = this.player.angle + spread;
        this.projectiles.push({
          id: this.nextEntityId++,
          x: muzzleX,
          y: muzzleY,
          prevX: muzzleX,
          prevY: muzzleY,
          vx: Math.cos(shotAngle) * weapon.projectileSpeed,
          vy: Math.sin(shotAngle) * weapon.projectileSpeed,
          angle: shotAngle,
          damage: weapon.damage,
          color: weapon.projectileColor,
          radius: weapon.isRocket ? 6 : 3,
          life: weapon.isRocket ? 1.8 : 0.95,
          maxLife: weapon.isRocket ? 1.8 : 0.95,
          piercing: weapon.piercing,
          isRocket: weapon.isRocket,
          explosionRadius: weapon.explosionRadius,
          knockback: weapon.knockback,
          hitIds: new Set<number>(),
        });
      }

      // Eject shell casing for ballistic firearms
      if (!weapon.isRocket) {
        const ejectAng = this.player.angle + Math.PI / 2 + (Math.random() - 0.5) * 0.5;
        const ejectSpd = 65 + Math.random() * 55;
        this.particles.push({
          x: this.player.x + Math.cos(this.player.angle) * 8,
          y: this.player.y + Math.sin(this.player.angle) * 8,
          vx: Math.cos(ejectAng) * ejectSpd,
          vy: Math.sin(ejectAng) * ejectSpd,
          size: weapon.id === 'shotgun' ? 4.2 : 2.8,
          color: weapon.id === 'shotgun' ? '#dc2626' : '#eab308',
          alpha: 0.95,
          life: 0.55,
          maxLife: 0.55,
          drag: 0.88,
          kind: 'shell',
          rotation: Math.random() * Math.PI * 2,
          rotSpeed: (Math.random() - 0.5) * 18,
        });
      }
    }

    // Muzzle sparks
    for (let i = 0; i < (weapon.id === 'shotgun' ? 8 : 4); i++) {
      const a = this.player.angle + (Math.random() - 0.5) * 0.65;
      const spd = 120 + Math.random() * 190;
      this.particles.push({
        x: muzzleX,
        y: muzzleY,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 2 + Math.random() * 2.4,
        color: weapon.muzzleColor,
        alpha: 1,
        life: 0.14 + Math.random() * 0.08,
        maxLife: 0.22,
        drag: 0.85,
        kind: 'spark',
      });
    }

    // Auto-reload if clip just emptied and reserve exists
    if (this.player.magAmmo === 0 && this.player.reserveAmmo > 0) {
      this.startReload();
    }
  }

  private fireLaserBeam(
    startX: number,
    startY: number,
    angle: number,
    damage: number,
    color: string,
    knockback: number,
  ): void {
    const dirX = Math.cos(angle);
    const dirY = Math.sin(angle);
    const maxDist = 920;

    // Raycast against arena walls
    let endDist = maxDist;
    if (dirX > 0.0001) {
      endDist = Math.min(endDist, (WORLD_WIDTH - WALL_MARGIN - startX) / dirX);
    } else if (dirX < -0.0001) {
      endDist = Math.min(endDist, (WALL_MARGIN - startX) / dirX);
    }
    if (dirY > 0.0001) {
      endDist = Math.min(endDist, (WORLD_HEIGHT - WALL_MARGIN - startY) / dirY);
    } else if (dirY < -0.0001) {
      endDist = Math.min(endDist, (WALL_MARGIN - startY) / dirY);
    }

    const endX = startX + dirX * Math.max(20, endDist);
    const endY = startY + dirY * Math.max(20, endDist);

    this.lasers.push({
      x1: startX,
      y1: startY,
      x2: endX,
      y2: endY,
      color,
      alpha: 1,
      width: 6,
    });

    // Hit all zombies intersected by the beam
    const hitList: ZombieEntity[] = [];
    for (const z of this.zombies) {
      const distToSeg = this.pointToSegmentDistance(z.x, z.y, startX, startY, endX, endY);
      if (distToSeg <= z.radius + 7) {
        hitList.push(z);
      }
    }

    for (const z of hitList) {
      this.damageZombie(z, damage, dirX, dirY, knockback, true);
      for (let i = 0; i < 6; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 80 + Math.random() * 140;
        this.particles.push({
          x: z.x,
          y: z.y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          size: 2.2 + Math.random() * 2.2,
          color: '#67e8f9',
          alpha: 1,
          life: 0.25,
          maxLife: 0.25,
          drag: 0.9,
          kind: 'spark',
        });
      }
    }

    // Wall impact sparks
    for (let i = 0; i < 6; i++) {
      const a = angle + Math.PI + (Math.random() - 0.5) * 1.4;
      const spd = 70 + Math.random() * 120;
      this.particles.push({
        x: endX,
        y: endY,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 2 + Math.random() * 2,
        color: '#22d3ee',
        alpha: 1,
        life: 0.22,
        maxLife: 0.22,
        drag: 0.9,
        kind: 'spark',
      });
    }
  }

  private triggerExplosion(x: number, y: number, radius: number, damage: number, knockback: number): void {
    soundEngine.playExplosion();
    this.shakeIntensity = Math.max(this.shakeIntensity, 14);
    this.explosions.push({
      x,
      y,
      radius: 14,
      maxRadius: radius,
      alpha: 1,
    });

    // Stamp permanent blast scorch decal
    this.decalCtx.save();
    const grad = this.decalCtx.createRadialGradient(x, y, 8, x, y, radius * 0.65);
    grad.addColorStop(0, 'rgba(8, 8, 8, 0.72)');
    grad.addColorStop(0.6, 'rgba(18, 12, 10, 0.35)');
    grad.addColorStop(1, 'rgba(10, 10, 10, 0)');
    this.decalCtx.fillStyle = grad;
    this.decalCtx.beginPath();
    this.decalCtx.arc(x, y, radius * 0.65, 0, Math.PI * 2);
    this.decalCtx.fill();
    this.decalCtx.restore();

    // Fire & smoke particles
    for (let i = 0; i < 34; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 60 + Math.random() * 260;
      const isFire = i < 20;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: isFire ? 5 + Math.random() * 7 : 8 + Math.random() * 12,
        color: isFire ? (Math.random() > 0.4 ? '#f97316' : '#fef08a') : '#3f3f46',
        alpha: isFire ? 0.95 : 0.65,
        life: isFire ? 0.35 + Math.random() * 0.25 : 0.65 + Math.random() * 0.45,
        maxLife: isFire ? 0.6 : 1.1,
        drag: isFire ? 0.9 : 0.94,
        kind: isFire ? 'fire' : 'smoke',
      });
    }

    // Damage zombies in blast radius
    const copy = [...this.zombies];
    for (const z of copy) {
      const dx = z.x - x;
      const dy = z.y - y;
      const dist = Math.hypot(dx, dy);
      if (dist <= radius + z.radius) {
        const falloff = Math.max(0.4, 1 - dist / (radius + z.radius));
        const nx = dist > 0.01 ? dx / dist : 1;
        const ny = dist > 0.01 ? dy / dist : 0;
        this.damageZombie(z, Math.round(damage * falloff), nx, ny, knockback * falloff, false);
      }
    }
  }

  private damageZombie(
    z: ZombieEntity,
    damage: number,
    dirX: number,
    dirY: number,
    knockback: number,
    silentHit = false,
  ): void {
    if (z.hp <= 0) return;

    z.hp -= damage;
    z.hitFlash = 0.12;
    const kbResist = z.type === 'brute' ? 0.22 : z.type === 'sprinter' ? 0.75 : 1;
    z.vx += dirX * knockback * kbResist;
    z.vy += dirY * knockback * kbResist;

    if (!silentHit) {
      soundEngine.playZombieHit(z.type === 'brute');
    }

    // Directional blood splatter particles
    const bloodColor = z.type === 'brute' ? '#7e22ce' : z.type === 'sprinter' ? '#dc2626' : '#991b1b';
    const sprayCount = z.hp <= 0 ? 18 : 7;
    for (let i = 0; i < sprayCount; i++) {
      const spread = (Math.random() - 0.5) * 1.1;
      const baseAngle = Math.atan2(dirY, dirX) + spread;
      const spd = 75 + Math.random() * 210;
      this.particles.push({
        x: z.x + dirX * (z.radius * 0.4),
        y: z.y + dirY * (z.radius * 0.4),
        vx: Math.cos(baseAngle) * spd,
        vy: Math.sin(baseAngle) * spd,
        size: 2.2 + Math.random() * 4.2,
        color: i % 3 === 0 ? '#ef4444' : bloodColor,
        alpha: 0.92,
        life: 0.28 + Math.random() * 0.32,
        maxLife: 0.6,
        drag: 0.89,
        kind: 'blood',
      });
    }

    // Armor metallic sparks for purple brute
    if (z.type === 'brute') {
      for (let i = 0; i < 4; i++) {
        const a = Math.atan2(-dirY, -dirX) + (Math.random() - 0.5) * 1.4;
        const spd = 90 + Math.random() * 140;
        this.particles.push({
          x: z.x - dirX * z.radius * 0.6,
          y: z.y - dirY * z.radius * 0.6,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          size: 2 + Math.random() * 2,
          color: '#e9d5ff',
          alpha: 1,
          life: 0.2,
          maxLife: 0.2,
          drag: 0.88,
          kind: 'spark',
        });
      }
    }

    // Stamp blood decal on floor
    this.stampBloodDecal(z.x + dirX * 14, z.y + dirY * 14, z.hp <= 0 ? (z.type === 'brute' ? 30 : 20) : 10, z.type);

    if (z.hp <= 0) {
      soundEngine.playZombieDeath(z.type === 'brute');
      this.totalKills += 1;
      this.addScore(z.scoreValue);
      this.spawnFloatingText(
        z.x,
        z.y - z.radius - 6,
        `+${z.scoreValue}`,
        z.type === 'brute' ? '#c084fc' : z.type === 'sprinter' ? '#fb7185' : '#fde68a',
        z.type === 'brute' ? 1.25 : 0.95,
      );
      if (z.type === 'brute') {
        this.shakeIntensity = Math.max(this.shakeIntensity, 7);
      }
      this.zombies = this.zombies.filter((item) => item.id !== z.id);
    }
  }

  private stampBloodDecal(x: number, y: number, baseRadius: number, type: ZombieType): void {
    this.decalCtx.save();
    const fill =
      type === 'brute'
        ? 'rgba(88, 28, 135, 0.48)'
        : type === 'sprinter'
          ? 'rgba(153, 27, 27, 0.56)'
          : 'rgba(115, 18, 22, 0.52)';
    this.decalCtx.fillStyle = fill;

    const blobs = 3 + Math.floor(Math.random() * 4);
    for (let i = 0; i < blobs; i++) {
      const ox = (Math.random() - 0.5) * baseRadius * 1.4;
      const oy = (Math.random() - 0.5) * baseRadius * 1.4;
      const r = baseRadius * (0.28 + Math.random() * 0.55);
      this.decalCtx.beginPath();
      this.decalCtx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
      this.decalCtx.fill();
    }
    this.decalCtx.restore();
  }

  private addScore(points: number): void {
    this.score += points;
    if (this.score > this.highScore) {
      this.highScore = this.score;
      this.isNewHighScore = true;
      this.saveHighScore(this.highScore);
    }
  }

  private pointToSegmentDistance(
    px: number,
    py: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
  ): number {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(px - x1, py - y1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  private startLoop(): void {
    this.lastTimestamp = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTimestamp) / 1000));
      this.lastTimestamp = now;
      this.elapsedTime += dt;

      if (this.phase === 'PLAYING') {
        this.update(dt, now);
      } else {
        // Subtle ambient pulse on title / game over
        for (const st of this.stations) {
          st.pulsePhase += dt * 2.2;
        }
      }

      this.render(now);

      if (now - this.lastHudPush >= 65) {
        this.pushHudSnapshot(false);
        this.lastHudPush = now;
      }

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private update(dt: number, now: number): void {
    // 1. Player movement (WASD + Arrow Keys)
    let moveX = 0;
    let moveY = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveY -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveY += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;

    if (moveX !== 0 || moveY !== 0) {
      const len = Math.hypot(moveX, moveY);
      moveX /= len;
      moveY /= len;
      this.player.walkCycle += dt * 11;
    }

    this.player.vx = moveX * this.player.speed;
    this.player.vy = moveY * this.player.speed;
    this.player.x = Math.max(
      WALL_MARGIN + this.player.radius,
      Math.min(WORLD_WIDTH - WALL_MARGIN - this.player.radius, this.player.x + this.player.vx * dt),
    );
    this.player.y = Math.max(
      WALL_MARGIN + this.player.radius,
      Math.min(WORLD_HEIGHT - WALL_MARGIN - this.player.radius, this.player.y + this.player.vy * dt),
    );

    // Smooth camera tracking with slight mouse look-ahead
    const targetCamX = this.player.x + (this.mouseScreenX - this.width / 2) * 0.14;
    const targetCamY = this.player.y + (this.mouseScreenY - this.height / 2) * 0.14;
    const camLerp = 1 - Math.exp(-8.5 * dt);
    this.cameraX += (targetCamX - this.cameraX) * camLerp;
    this.cameraY += (targetCamY - this.cameraY) * camLerp;

    // Clamp camera neatly to arena bounds
    const halfW = this.width / 2;
    const halfH = this.height / 2;
    if (WORLD_WIDTH > this.width) {
      this.cameraX = Math.max(halfW, Math.min(WORLD_WIDTH - halfW, this.cameraX));
    } else {
      this.cameraX = WORLD_WIDTH / 2;
    }
    if (WORLD_HEIGHT > this.height) {
      this.cameraY = Math.max(halfH, Math.min(WORLD_HEIGHT - halfH, this.cameraY));
    } else {
      this.cameraY = WORLD_HEIGHT / 2;
    }

    // Update mouse world position & aim angle
    this.mouseWorldX = this.cameraX - this.width / 2 + this.mouseScreenX;
    this.mouseWorldY = this.cameraY - this.height / 2 + this.mouseScreenY;
    this.player.angle = Math.atan2(this.mouseWorldY - this.player.y, this.mouseWorldX - this.player.x);

    // Recoil, muzzle flash, damage flash decay
    this.player.recoilOffset = Math.max(0, this.player.recoilOffset - dt * 36);
    this.player.muzzleFlashTimer = Math.max(0, this.player.muzzleFlashTimer - dt);
    this.player.damageFlash = Math.max(0, this.player.damageFlash - dt * 2.8);
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 28);

    // Reload completion
    if (this.player.reloading && now >= this.player.reloadEndTime) {
      this.finishReload();
    }

    // Continuous fire while left mouse held
    if (this.mouseDown) {
      this.tryShoot(now);
    }

    // Station ambient pulse
    for (const st of this.stations) {
      st.pulsePhase += dt * 2.8;
    }

    // Mystery Box rolling animation
    if (this.mysteryBox.active) {
      const elapsed = now - this.mysteryBox.startTime;
      const progress = Math.min(1, elapsed / this.mysteryBox.durationMs);
      // Ease-out cycling frequency
      const cycleStep = Math.floor(Math.pow(progress, 0.58) * 18);
      if (cycleStep !== this.mysteryBox.lastCycleIndex) {
        this.mysteryBox.lastCycleIndex = cycleStep;
        this.mysteryBox.displayedWeaponId = MYSTERY_BOX_POOL[cycleStep % MYSTERY_BOX_POOL.length];
        soundEngine.playMysteryTick(cycleStep);
      }

      if (elapsed >= this.mysteryBox.durationMs && this.mysteryBox.resultWeaponId) {
        const wonId = this.mysteryBox.resultWeaponId;
        const wonDef = WEAPONS[wonId];
        this.mysteryBox.active = false;
        this.mysteryBox.displayedWeaponId = wonId;
        this.mysteryBox.revealUntil = now + 2200;
        this.equipWeapon(wonId);
        soundEngine.playMysteryReveal();

        const boxStation = this.stations.find((s) => s.id === 'mystery_box');
        if (boxStation) {
          this.spawnStationBurst(boxStation.x, boxStation.y, wonDef.accentHex, 34);
          this.spawnFloatingText(boxStation.x, boxStation.y - 46, wonDef.name, wonDef.accentHex, 1.2);
        }
        this.showBanner(`NEUE WAFFE: ${wonDef.shortName.toUpperCase()}`, wonDef.category, 'weapon', 2800);
        this.pushHudSnapshot(true);
      }
    }

    // Wave spawning & 5-second intermission logic
    if (this.waveActive) {
      if (this.spawnQueue.length > 0) {
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0) {
          const entry = this.spawnQueue.shift();
          if (entry) {
            this.spawnZombie(entry.type);
          }
          this.spawnTimer = this.spawnInterval * (0.75 + Math.random() * 0.5);
        }
      } else if (this.zombies.length === 0) {
        this.waveActive = false;
        this.intermissionRemaining = 5.0;
        const clearBonus = 100 + this.wave * 25;
        this.addScore(clearBonus);
        this.spawnFloatingText(this.player.x, this.player.y - 34, `Wellen-Bonus +${clearBonus}`, '#34d399', 1.15);
        this.showBanner(
          `WELLE ${this.wave} ÜBERLEBT`,
          `5 Sekunden Verschnaufpause · Nutze Shop & Mystery Box`,
          'intermission',
          4800,
        );
        this.pushHudSnapshot(true);
      }
    } else if (this.intermissionRemaining > 0) {
      this.intermissionRemaining = Math.max(0, this.intermissionRemaining - dt);
      if (this.intermissionRemaining <= 0) {
        this.beginWave(this.wave + 1);
      }
    }

    // Update projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.prevX = p.x;
      p.prevY = p.y;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;

      if (p.isRocket) {
        this.particles.push({
          x: p.x - Math.cos(p.angle) * 8,
          y: p.y - Math.sin(p.angle) * 8,
          vx: (Math.random() - 0.5) * 35,
          vy: (Math.random() - 0.5) * 35,
          size: 4 + Math.random() * 4,
          color: Math.random() > 0.35 ? '#71717a' : '#f97316',
          alpha: 0.72,
          life: 0.32,
          maxLife: 0.32,
          drag: 0.94,
          kind: 'smoke',
        });
      }

      // Check perimeter collision
      const hitWall =
        p.x <= WALL_MARGIN ||
        p.x >= WORLD_WIDTH - WALL_MARGIN ||
        p.y <= WALL_MARGIN ||
        p.y >= WORLD_HEIGHT - WALL_MARGIN;

      if (hitWall) {
        if (p.isRocket) {
          this.triggerExplosion(p.x, p.y, p.explosionRadius, p.damage, p.knockback);
        } else {
          for (let s = 0; s < 3; s++) {
            const a = p.angle + Math.PI + (Math.random() - 0.5) * 1.4;
            this.particles.push({
              x: p.x,
              y: p.y,
              vx: Math.cos(a) * (60 + Math.random() * 90),
              vy: Math.sin(a) * (60 + Math.random() * 90),
              size: 1.8,
              color: '#fde68a',
              alpha: 0.9,
              life: 0.14,
              maxLife: 0.14,
              drag: 0.9,
              kind: 'spark',
            });
          }
        }
        this.projectiles.splice(i, 1);
        continue;
      }

      if (p.life <= 0) {
        this.projectiles.splice(i, 1);
        continue;
      }

      // Check zombie hits
      let consumed = false;
      for (const z of [...this.zombies]) {
        if (p.hitIds.has(z.id)) continue;
        const dist = this.pointToSegmentDistance(z.x, z.y, p.prevX, p.prevY, p.x, p.y);
        if (dist <= z.radius + p.radius) {
          p.hitIds.add(z.id);
          if (p.isRocket) {
            this.triggerExplosion(p.x, p.y, p.explosionRadius, p.damage, p.knockback);
            consumed = true;
            break;
          } else {
            const spd = Math.hypot(p.vx, p.vy) || 1;
            this.damageZombie(z, p.damage, p.vx / spd, p.vy / spd, p.knockback);
            if (!p.piercing) {
              consumed = true;
              break;
            }
          }
        }
      }

      if (consumed) {
        this.projectiles.splice(i, 1);
      }
    }

    // Update zombies
    for (let i = 0; i < this.zombies.length; i++) {
      const z = this.zombies[i];
      z.hitFlash = Math.max(0, z.hitFlash - dt);
      z.attackCooldown = Math.max(0, z.attackCooldown - dt);

      const dx = this.player.x - z.x;
      const dy = this.player.y - z.y;
      const dist = Math.hypot(dx, dy) || 1;
      const targetAngle = Math.atan2(dy, dx);
      z.angle = targetAngle;

      const wobble = Math.sin(this.elapsedTime * (z.type === 'sprinter' ? 9 : 4.2) + z.wobbleOffset) * 0.16;
      const desiredVx = Math.cos(targetAngle + wobble) * z.speed;
      const desiredVy = Math.sin(targetAngle + wobble) * z.speed;

      // Blend knockback velocity smoothly back toward chase velocity
      const blend = 1 - Math.exp(-7 * dt);
      z.vx += (desiredVx - z.vx) * blend;
      z.vy += (desiredVy - z.vy) * blend;

      z.x += z.vx * dt;
      z.y += z.vy * dt;
      z.stridePhase += dt * (z.type === 'sprinter' ? 14 : z.type === 'brute' ? 5.5 : 8);

      // Soft separation between zombies so hordes spread out naturally
      for (let j = i + 1; j < this.zombies.length; j++) {
        const o = this.zombies[j];
        const sx = z.x - o.x;
        const sy = z.y - o.y;
        const sd = Math.hypot(sx, sy);
        const minDist = z.radius + o.radius + 2;
        if (sd > 0.01 && sd < minDist) {
          const push = (minDist - sd) * 0.5;
          const nx = sx / sd;
          const ny = sy / sd;
          z.x += nx * push;
          z.y += ny * push;
          o.x -= nx * push;
          o.y -= ny * push;
        }
      }

      // Attack player on contact
      const pDist = Math.hypot(this.player.x - z.x, this.player.y - z.y);
      if (pDist < this.player.radius + z.radius + 3 && z.attackCooldown <= 0) {
        z.attackCooldown = z.type === 'sprinter' ? 0.65 : z.type === 'brute' ? 1.15 : 0.85;
        if (now >= this.player.invulnerableUntil) {
          this.player.hp = Math.max(0, this.player.hp - z.damage);
          this.player.invulnerableUntil = now + 380;
          this.player.damageFlash = 1;
          this.shakeIntensity = Math.max(this.shakeIntensity, z.type === 'brute' ? 11 : 6.5);
          soundEngine.playPlayerHurt();
          this.spawnFloatingText(this.player.x, this.player.y - 26, `-${z.damage} LP`, '#f43f5e', 1.05);

          // Blood spray on player hit
          for (let k = 0; k < 8; k++) {
            const a = Math.random() * Math.PI * 2;
            const spd = 60 + Math.random() * 110;
            this.particles.push({
              x: this.player.x,
              y: this.player.y,
              vx: Math.cos(a) * spd,
              vy: Math.sin(a) * spd,
              size: 2.5 + Math.random() * 3,
              color: '#dc2626',
              alpha: 0.9,
              life: 0.35,
              maxLife: 0.35,
              drag: 0.9,
              kind: 'blood',
            });
          }

          if (this.player.hp <= 0) {
            this.phase = 'GAME_OVER';
            this.mouseDown = false;
            this.keys.clear();
            soundEngine.playGameOver();
            this.pushHudSnapshot(true);
            return;
          }
        }
      }
    }

    // Update lasers
    for (let i = this.lasers.length - 1; i >= 0; i--) {
      this.lasers[i].alpha -= dt * 6.5;
      if (this.lasers[i].alpha <= 0) {
        this.lasers.splice(i, 1);
      }
    }

    // Update explosions
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const ex = this.explosions[i];
      ex.radius += (ex.maxRadius - ex.radius) * Math.min(1, dt * 14);
      ex.alpha -= dt * 2.8;
      if (ex.alpha <= 0) {
        this.explosions.splice(i, 1);
      }
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      const dragPow = Math.pow(pt.drag, dt * 60);
      pt.vx *= dragPow;
      pt.vy *= dragPow;
      if (pt.rotation !== undefined && pt.rotSpeed !== undefined) {
        pt.rotation += pt.rotSpeed * dt;
      }
      pt.life -= dt;
      pt.alpha = Math.max(0, pt.life / pt.maxLife);
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
      }
    }

    // Update floating texts
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.y -= dt * 36;
      ft.life -= dt;
      if (ft.life <= 0) {
        this.floatingTexts.splice(i, 1);
      }
    }
  }

  private render(now: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Clear viewport background
    ctx.fillStyle = '#050807';
    ctx.fillRect(0, 0, this.width, this.height);

    // Camera shake offset
    const shakeX = this.shakeIntensity > 0 ? (Math.random() - 0.5) * this.shakeIntensity * 2 : 0;
    const shakeY = this.shakeIntensity > 0 ? (Math.random() - 0.5) * this.shakeIntensity * 2 : 0;
    const viewLeft = Math.round(this.cameraX - this.width / 2 + shakeX);
    const viewTop = Math.round(this.cameraY - this.height / 2 + shakeY);

    ctx.save();
    ctx.translate(-viewLeft, -viewTop);

    // 1. Static military concrete floor + persistent blood & scorch decals
    ctx.drawImage(this.floorCanvas, 0, 0);
    ctx.drawImage(this.decalCanvas, 0, 0);

    // 2. Render 3 interactive glowing stations
    for (const st of this.stations) {
      this.drawStation(ctx, st, now);
    }

    // 3. Render ground particles (blood, shell casings)
    for (const pt of this.particles) {
      if (pt.kind === 'blood' || pt.kind === 'shell') {
        this.drawParticle(ctx, pt);
      }
    }

    // 4. Render zombies
    for (const z of this.zombies) {
      this.drawZombie(ctx, z);
    }

    // 5. Render soldier
    this.drawPlayer(ctx);

    // 6. Render projectiles, lasers, explosions, fire/smoke/sparks
    for (const p of this.projectiles) {
      this.drawProjectile(ctx, p);
    }
    for (const lb of this.lasers) {
      this.drawLaserBeam(ctx, lb);
    }
    for (const ex of this.explosions) {
      this.drawExplosion(ctx, ex);
    }
    for (const pt of this.particles) {
      if (pt.kind !== 'blood' && pt.kind !== 'shell') {
        this.drawParticle(ctx, pt);
      }
    }

    ctx.restore();

    // 7. Dynamic Darkness & Taschenlampen-Lichtkegel (Flashlight Cone)
    this.renderLightingOverlay(ctx, viewLeft, viewTop);

    // 8. Post-darkness emissive pass (zombie glowing eyes, brute HP bars, station labels, mystery box slot animation, floating text)
    ctx.save();
    ctx.translate(-viewLeft, -viewTop);

    this.drawPostDarknessEffects(ctx, now);

    ctx.restore();

    // 9. Off-screen station compass indicators (for smaller screens)
    if (this.phase === 'PLAYING') {
      this.drawOffscreenStationPointers(ctx, viewLeft, viewTop);
    }

    // 10. Red damage vignette when hit or low HP
    const lowHpPulse = this.player.hp <= 30 && this.phase === 'PLAYING'
      ? (0.14 + Math.sin(this.elapsedTime * 6) * 0.08)
      : 0;
    const redAlpha = Math.min(0.65, this.player.damageFlash * 0.45 + lowHpPulse);
    if (redAlpha > 0.01) {
      const vig = ctx.createRadialGradient(
        this.width / 2,
        this.height / 2,
        Math.min(this.width, this.height) * 0.28,
        this.width / 2,
        this.height / 2,
        Math.max(this.width, this.height) * 0.72,
      );
      vig.addColorStop(0, 'rgba(185, 28, 28, 0)');
      vig.addColorStop(1, `rgba(185, 28, 28, ${redAlpha})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    // 11. Custom tactical crosshair during active play
    if (this.phase === 'PLAYING') {
      this.drawCrosshair(ctx, now);
    }

    ctx.restore();
  }

  private drawStation(ctx: CanvasRenderingContext2D, st: StationEntity, now: number): void {
    const pulse = 0.5 + 0.5 * Math.sin(st.pulsePhase);
    const isNear =
      this.phase === 'PLAYING' &&
      Math.hypot(this.player.x - st.x, this.player.y - st.y) <= st.interactRadius;

    ctx.save();
    ctx.translate(st.x, st.y);

    // Glowing tactical zone circle on ground
    ctx.strokeStyle = st.color;
    ctx.globalAlpha = isNear ? 0.65 : 0.22 + pulse * 0.14;
    ctx.lineWidth = isNear ? 2.5 : 1.5;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.arc(0, 0, st.interactRadius * 0.72, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;

    // Ground glow pad
    const padGrad = ctx.createRadialGradient(0, 0, 8, 0, 0, st.interactRadius * 0.85);
    padGrad.addColorStop(0, st.glowRgba);
    padGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = padGrad;
    ctx.beginPath();
    ctx.arc(0, 0, st.interactRadius * 0.85, 0, Math.PI * 2);
    ctx.fill();

    // Crate shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
    ctx.fillRect(-st.width / 2 + 5, -st.height / 2 + 6, st.width, st.height);

    // Crate chassis
    if (st.id === 'ammo') {
      ctx.fillStyle = '#2b3322';
      ctx.strokeStyle = '#fbbf24';
    } else if (st.id === 'medikit') {
      ctx.fillStyle = '#1d2d2a';
      ctx.strokeStyle = '#34d399';
    } else {
      ctx.fillStyle = '#182032';
      ctx.strokeStyle = '#22d3ee';
    }
    ctx.lineWidth = 2.2;
    ctx.fillRect(-st.width / 2, -st.height / 2, st.width, st.height);
    ctx.strokeRect(-st.width / 2, -st.height / 2, st.width, st.height);

    // Corner reinforcement plates
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    const hw = st.width / 2;
    const hh = st.height / 2;
    ctx.fillRect(-hw, -hh, 10, 10);
    ctx.fillRect(hw - 10, -hh, 10, 10);
    ctx.fillRect(-hw, hh - 10, 10, 10);
    ctx.fillRect(hw - 10, hh - 10, 10, 10);

    // Station insignia
    if (st.id === 'ammo') {
      // Three glowing brass cartridges
      ctx.fillStyle = '#fbbf24';
      for (let i = -1; i <= 1; i++) {
        ctx.fillRect(i * 12 - 3, -9, 6, 18);
        ctx.fillStyle = '#fef3c7';
        ctx.fillRect(i * 12 - 2, -13, 4, 5);
        ctx.fillStyle = '#fbbf24';
      }
    } else if (st.id === 'medikit') {
      // Medical cross
      ctx.fillStyle = '#34d399';
      ctx.fillRect(-4.5, -13, 9, 26);
      ctx.fillRect(-13, -4.5, 26, 9);
    } else {
      // Mystery Box glowing ??? emblem (or radiant glow when active)
      if (this.mysteryBox.active) {
        const beamAlpha = 0.45 + 0.35 * Math.sin(now * 0.025);
        ctx.fillStyle = `rgba(34, 211, 238, ${beamAlpha})`;
        ctx.fillRect(-hw + 4, -hh + 4, st.width - 8, st.height - 8);
      }
      ctx.fillStyle = '#67e8f9';
      ctx.font = '800 22px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('? ? ?', 0, 1);
    }

    ctx.restore();
  }

  private drawPlayer(ctx: CanvasRenderingContext2D): void {
    const p = this.player;
    const weapon = WEAPONS[p.weaponId];

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);

    // Contact shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
    ctx.beginPath();
    ctx.ellipse(-2, 4, 18, 15, 0, 0, Math.PI * 2);
    ctx.fill();

    // Walking boots
    const stride = Math.sin(p.walkCycle) * 5;
    ctx.fillStyle = '#18181b';
    ctx.fillRect(-8 + stride, -11, 9, 5);
    ctx.fillRect(-8 - stride, 6, 9, 5);

    // Tactical vest & shoulders
    ctx.fillStyle = '#334136';
    ctx.strokeStyle = '#141a15';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-12, -14, 21, 28, 7);
    ctx.fill();
    ctx.stroke();

    // Shoulder armor pads
    ctx.fillStyle = '#47594b';
    ctx.fillRect(-7, -15, 11, 6);
    ctx.fillRect(-7, 9, 11, 6);

    // Weapon barrel & receiver (with recoil kickback)
    const kick = -p.recoilOffset;
    ctx.save();
    ctx.translate(kick, 0);

    // Right arm gripping weapon
    ctx.fillStyle = '#3f4f42';
    ctx.fillRect(2, 4, 15, 6);
    ctx.fillRect(4, -7, 12, 5);

    if (weapon.isRocket) {
      // Shoulder-mounted RPG tube
      ctx.fillStyle = '#3f4d3b';
      ctx.fillRect(-10, 4, 40, 8);
      ctx.fillStyle = '#f43f5e';
      ctx.fillRect(28, 3, 7, 10);
    } else if (weapon.isLaser) {
      // Sci-fi X-99 laser cannon
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(4, -2, 26, 9);
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(10, 0.5, 19, 3.5);
    } else if (weapon.id === 'shotgun') {
      // Combat shotgun
      ctx.fillStyle = '#27272a';
      ctx.fillRect(4, 1, 25, 6);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(12, 0.5, 9, 7);
    } else if (weapon.id === 'heavy_mg') {
      // Heavy MG + ammo box
      ctx.fillStyle = '#27272a';
      ctx.fillRect(2, 0, 30, 8);
      ctx.fillStyle = '#3f6212';
      ctx.fillRect(8, 7, 10, 7);
    } else if (weapon.id === 'smg') {
      // Compact SMG
      ctx.fillStyle = '#27272a';
      ctx.fillRect(6, 1, 18, 5.5);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(12, 2.5, 5, 2.5);
    } else {
      // M4A1 Assault Rifle
      ctx.fillStyle = '#1f2421';
      ctx.fillRect(4, 1, 24, 5.5);
      ctx.fillStyle = '#52525b';
      ctx.fillRect(10, 2, 8, 3.5);
    }

    // Flashlight emitter on barrel
    ctx.fillStyle = '#fef9c3';
    ctx.fillRect(weapon.barrelLength - 4, -2.5, 4, 2.5);

    // Muzzle flash burst
    if (p.muzzleFlashTimer > 0) {
      const fx = weapon.barrelLength + 6;
      ctx.fillStyle = weapon.muzzleColor;
      ctx.beginPath();
      ctx.moveTo(fx, 3);
      ctx.lineTo(fx + 14, -6);
      ctx.lineTo(fx + 10, 2);
      ctx.lineTo(fx + 22, 3);
      ctx.lineTo(fx + 10, 5);
      ctx.lineTo(fx + 14, 12);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();

    // Combat Helmet
    ctx.fillStyle = '#263228';
    ctx.strokeStyle = '#0f1610';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(-1, 0, 10.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Tactical visor / NVG glint
    ctx.fillStyle = '#34d399';
    ctx.fillRect(5, -4.5, 4.5, 9);

    ctx.restore();
  }

  private drawZombie(ctx: CanvasRenderingContext2D, z: ZombieEntity): void {
    ctx.save();
    ctx.translate(z.x, z.y);
    ctx.rotate(z.angle);

    // Contact shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.beginPath();
    ctx.ellipse(-2, 4, z.radius * 1.05, z.radius * 0.88, 0, 0, Math.PI * 2);
    ctx.fill();

    const armReach = Math.sin(z.stridePhase) * 3.5;

    let bodyColor = '#4a6144';
    let headColor = '#5d7a55';
    let accentColor = '#2e3d2b';

    if (z.type === 'sprinter') {
      bodyColor = '#991b1b';
      headColor = '#dc2626';
      accentColor = '#450a0a';
    } else if (z.type === 'brute') {
      bodyColor = '#581c87';
      headColor = '#7e22ce';
      accentColor = '#2e1065';
    }

    if (z.hitFlash > 0) {
      bodyColor = '#f8fafc';
      headColor = '#ffffff';
    }

    // Outstretched arms
    ctx.fillStyle = bodyColor;
    ctx.strokeStyle = '#090d0a';
    ctx.lineWidth = 1.6;
    const armLen = z.radius * 1.15;
    const armWidth = z.type === 'brute' ? 10 : 5.5;
    ctx.fillRect(2, -z.radius * 0.85, armLen + armReach, armWidth);
    ctx.strokeRect(2, -z.radius * 0.85, armLen + armReach, armWidth);
    ctx.fillRect(2, z.radius * 0.85 - armWidth, armLen - armReach, armWidth);
    ctx.strokeRect(2, z.radius * 0.85 - armWidth, armLen - armReach, armWidth);

    // Torso
    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.ellipse(-2, 0, z.radius * 0.85, z.radius * 0.96, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Heavy armor pauldrons for purple Brute
    if (z.type === 'brute') {
      ctx.fillStyle = z.hitFlash > 0 ? '#f3e8ff' : '#3b0764';
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-14, -z.radius - 2, 22, 12, 4);
      ctx.roundRect(-14, z.radius - 10, 22, 12, 4);
      ctx.fill();
      ctx.stroke();
    }

    // Head
    ctx.fillStyle = headColor;
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(3, 0, z.radius * 0.56, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  private drawProjectile(ctx: CanvasRenderingContext2D, p: ProjectileEntity): void {
    ctx.save();
    if (p.isRocket) {
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.fillStyle = '#e4e4e7';
      ctx.fillRect(-8, -3, 14, 6);
      ctx.fillStyle = '#f43f5e';
      ctx.beginPath();
      ctx.moveTo(6, -3.5);
      ctx.lineTo(13, 0);
      ctx.lineTo(6, 3.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.arc(-9, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p.prevX, p.prevY);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawLaserBeam(ctx: CanvasRenderingContext2D, lb: LaserBeamEffect): void {
    ctx.save();
    ctx.globalAlpha = Math.max(0, lb.alpha);
    ctx.strokeStyle = lb.color;
    ctx.lineWidth = lb.width * 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(lb.x1, lb.y1);
    ctx.lineTo(lb.x2, lb.y2);
    ctx.stroke();

    ctx.strokeStyle = '#ecfeff';
    ctx.lineWidth = lb.width * 0.65;
    ctx.beginPath();
    ctx.moveTo(lb.x1, lb.y1);
    ctx.lineTo(lb.x2, lb.y2);
    ctx.stroke();
    ctx.restore();
  }

  private drawExplosion(ctx: CanvasRenderingContext2D, ex: ExplosionEffect): void {
    ctx.save();
    ctx.globalAlpha = Math.max(0, ex.alpha);
    const grad = ctx.createRadialGradient(ex.x, ex.y, ex.radius * 0.1, ex.x, ex.y, ex.radius);
    grad.addColorStop(0, 'rgba(254, 240, 138, 0.95)');
    grad.addColorStop(0.45, 'rgba(249, 115, 22, 0.72)');
    grad.addColorStop(0.8, 'rgba(220, 38, 38, 0.3)');
    grad.addColorStop(1, 'rgba(220, 38, 38, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(ex.x, ex.y, ex.radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `rgba(254, 215, 170, ${ex.alpha * 0.8})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(ex.x, ex.y, ex.radius * 0.92, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawParticle(ctx: CanvasRenderingContext2D, pt: ParticleEntity): void {
    ctx.save();
    ctx.globalAlpha = Math.max(0, pt.alpha);
    ctx.fillStyle = pt.color;
    if (pt.kind === 'shell') {
      ctx.translate(pt.x, pt.y);
      ctx.rotate(pt.rotation ?? 0);
      ctx.fillRect(-pt.size, -pt.size * 0.45, pt.size * 2, pt.size * 0.9);
    } else {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private renderLightingOverlay(ctx: CanvasRenderingContext2D, viewLeft: number, viewTop: number): void {
    const lctx = this.lightCtx;
    lctx.clearRect(0, 0, this.width, this.height);

    // 1. Deep dark horror ambient veil
    lctx.globalCompositeOperation = 'source-over';
    lctx.fillStyle = 'rgba(3, 6, 8, 0.87)';
    lctx.fillRect(0, 0, this.width, this.height);

    // 2. Cut out light sources cleanly with destination-out
    lctx.globalCompositeOperation = 'destination-out';

    const px = this.player.x - viewLeft;
    const py = this.player.y - viewTop;

    // Close personal aura around the soldier
    const personalRadius = 150;
    const aura = lctx.createRadialGradient(px, py, 20, px, py, personalRadius);
    aura.addColorStop(0, 'rgba(0,0,0,0.96)');
    aura.addColorStop(0.6, 'rgba(0,0,0,0.58)');
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    lctx.fillStyle = aura;
    lctx.beginPath();
    lctx.arc(px, py, personalRadius, 0, Math.PI * 2);
    lctx.fill();

    // Flashlight cone (Taschenlampen-Lichtkegel)
    const coneLength = 540;
    const coneHalfAngle = 0.44;
    const flashAngle =
      this.phase === 'TITLE' ? Math.sin(this.elapsedTime * 0.6) * 0.9 - Math.PI / 2 : this.player.angle;

    lctx.save();
    lctx.beginPath();
    lctx.moveTo(px, py);
    lctx.arc(px, py, coneLength, flashAngle - coneHalfAngle, flashAngle + coneHalfAngle);
    lctx.closePath();
    const coneGrad = lctx.createRadialGradient(px, py, 16, px, py, coneLength);
    coneGrad.addColorStop(0, 'rgba(0,0,0,1)');
    coneGrad.addColorStop(0.55, 'rgba(0,0,0,0.92)');
    coneGrad.addColorStop(0.84, 'rgba(0,0,0,0.48)');
    coneGrad.addColorStop(1, 'rgba(0,0,0,0)');
    lctx.fillStyle = coneGrad;
    lctx.fill();
    lctx.restore();

    // Glowing light pools around the 3 map stations
    for (const st of this.stations) {
      const sx = st.x - viewLeft;
      const sy = st.y - viewTop;
      const r = st.id === 'mystery_box' && this.mysteryBox.active ? 240 : 165;
      const g = lctx.createRadialGradient(sx, sy, 14, sx, sy, r);
      g.addColorStop(0, 'rgba(0,0,0,0.92)');
      g.addColorStop(0.6, 'rgba(0,0,0,0.45)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      lctx.fillStyle = g;
      lctx.beginPath();
      lctx.arc(sx, sy, r, 0, Math.PI * 2);
      lctx.fill();
    }

    // Muzzle flash illumination burst
    if (this.player.muzzleFlashTimer > 0) {
      const mx = px + Math.cos(this.player.angle) * 32;
      const my = py + Math.sin(this.player.angle) * 32;
      const mg = lctx.createRadialGradient(mx, my, 8, mx, my, 220);
      mg.addColorStop(0, 'rgba(0,0,0,0.92)');
      mg.addColorStop(1, 'rgba(0,0,0,0)');
      lctx.fillStyle = mg;
      lctx.beginPath();
      lctx.arc(mx, my, 220, 0, Math.PI * 2);
      lctx.fill();
    }

    // Explosions & rockets illumination
    for (const ex of this.explosions) {
      const exX = ex.x - viewLeft;
      const exY = ex.y - viewTop;
      const rad = ex.maxRadius * 1.9;
      const eg = lctx.createRadialGradient(exX, exY, 10, exX, exY, rad);
      eg.addColorStop(0, `rgba(0,0,0,${Math.min(1, ex.alpha * 1.2)})`);
      eg.addColorStop(1, 'rgba(0,0,0,0)');
      lctx.fillStyle = eg;
      lctx.beginPath();
      lctx.arc(exX, exY, rad, 0, Math.PI * 2);
      lctx.fill();
    }

    for (const p of this.projectiles) {
      if (!p.isRocket) continue;
      const rx = p.x - viewLeft;
      const ry = p.y - viewTop;
      const rg = lctx.createRadialGradient(rx, ry, 4, rx, ry, 95);
      rg.addColorStop(0, 'rgba(0,0,0,0.85)');
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      lctx.fillStyle = rg;
      lctx.beginPath();
      lctx.arc(rx, ry, 95, 0, Math.PI * 2);
      lctx.fill();
    }

    // Composite darkness layer onto main canvas
    ctx.drawImage(this.lightCanvas, 0, 0);

    // Subtle volumetric flashlight haze beam on top
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.arc(px, py, coneLength * 0.92, flashAngle - coneHalfAngle * 0.78, flashAngle + coneHalfAngle * 0.78);
    ctx.closePath();
    const beamGrad = ctx.createRadialGradient(px, py, 14, px, py, coneLength * 0.92);
    beamGrad.addColorStop(0, 'rgba(232, 250, 238, 0.14)');
    beamGrad.addColorStop(0.55, 'rgba(210, 240, 224, 0.05)');
    beamGrad.addColorStop(1, 'rgba(210, 240, 224, 0)');
    ctx.fillStyle = beamGrad;
    ctx.fill();
    ctx.restore();
  }

  private drawPostDarknessEffects(ctx: CanvasRenderingContext2D, now: number): void {
    // 1. Eerie glowing zombie eyes + Armored Brute dedicated HP bar
    for (const z of this.zombies) {
      const eyeColor =
        z.type === 'sprinter' ? '#ff2d55' : z.type === 'brute' ? '#d8b4fe' : '#fde047';
      const eyeOffsetForward = z.radius * 0.42;
      const eyeSpread = z.radius * 0.25;
      const cosA = Math.cos(z.angle);
      const sinA = Math.sin(z.angle);
      const perpX = -sinA;
      const perpY = cosA;

      const e1x = z.x + cosA * eyeOffsetForward + perpX * eyeSpread;
      const e1y = z.y + sinA * eyeOffsetForward + perpY * eyeSpread;
      const e2x = z.x + cosA * eyeOffsetForward - perpX * eyeSpread;
      const e2y = z.y + sinA * eyeOffsetForward - perpY * eyeSpread;

      ctx.fillStyle = eyeColor;
      ctx.beginPath();
      ctx.arc(e1x, e1y, z.type === 'brute' ? 3.2 : 2.1, 0, Math.PI * 2);
      ctx.arc(e2x, e2y, z.type === 'brute' ? 3.2 : 2.1, 0, Math.PI * 2);
      ctx.fill();

      // Dedicated health bar for Purple Armored Brute (always readable!)
      if (z.type === 'brute') {
        const barW = 64;
        const barH = 7;
        const bx = z.x - barW / 2;
        const by = z.y - z.radius - 18;
        const ratio = Math.max(0, z.hp / z.maxHp);

        ctx.fillStyle = 'rgba(9, 9, 11, 0.85)';
        ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
        ctx.fillStyle = '#a855f7';
        ctx.fillRect(bx, by, barW * ratio, barH);
        ctx.strokeStyle = 'rgba(216, 180, 254, 0.65)';
        ctx.lineWidth = 1;
        ctx.strokeRect(bx - 1, by - 1, barW + 2, barH + 2);
      }
    }

    // 2. Crisp floating station tags & Mystery Box spinning roulette
    for (const st of this.stations) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      ctx.font = '700 13px "Barlow Condensed", sans-serif';
      ctx.fillStyle = st.color;
      ctx.fillText(st.shortLabel, st.x, st.y - st.height / 2 - 22);

      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.fillStyle = 'rgba(244, 244, 245, 0.86)';
      ctx.fillText(`${st.cost} PKT`, st.x, st.y - st.height / 2 - 9);

      // Mystery Box live slot-machine weapon card above crate
      if (st.id === 'mystery_box' && (this.mysteryBox.active || now < this.mysteryBox.revealUntil)) {
        const shownDef = WEAPONS[this.mysteryBox.displayedWeaponId];
        const cardY = st.y - 68 - (this.mysteryBox.active ? Math.sin(now * 0.02) * 4 : 6);
        const cardW = 178;
        const cardH = 38;

        ctx.fillStyle = 'rgba(9, 14, 22, 0.92)';
        ctx.strokeStyle = this.mysteryBox.active ? '#22d3ee' : shownDef.accentHex;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(st.x - cardW / 2, cardY - cardH / 2, cardW, cardH, 6);
        ctx.fill();
        ctx.stroke();

        ctx.font = '700 14px "Barlow Condensed", sans-serif';
        ctx.fillStyle = this.mysteryBox.active ? '#67e8f9' : shownDef.accentHex;
        ctx.fillText(
          this.mysteryBox.active ? `▸ ${shownDef.shortName.toUpperCase()} ◂` : `★ ${shownDef.shortName.toUpperCase()} ★`,
          st.x,
          cardY - 4,
        );

        ctx.font = '500 10px "Plus Jakarta Sans", sans-serif';
        ctx.fillStyle = '#d4d4d8';
        ctx.fillText(
          this.mysteryBox.active ? 'Waffe wird gezogen...' : 'Ausgerüstet & voll geladen',
          st.x,
          cardY + 11,
        );
      }

      ctx.restore();
    }

    // 3. Reload arc right around player when reloading
    if (this.player.reloading) {
      const total = Math.max(1, this.player.reloadEndTime - this.player.reloadStartTime);
      const prog = Math.max(0, Math.min(1, (now - this.player.reloadStartTime) / total));
      ctx.save();
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.25)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(this.player.x, this.player.y, 26, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(this.player.x, this.player.y, 26, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog);
      ctx.stroke();
      ctx.restore();
    }

    // 4. Floating feedback & score popups
    for (const ft of this.floatingTexts) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, ft.life / ft.maxLife));
      ctx.font = `700 ${Math.round(14 * ft.scale)}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
  }

  private drawOffscreenStationPointers(ctx: CanvasRenderingContext2D, viewLeft: number, viewTop: number): void {
    const pad = 34;
    const topSafe = 96;
    for (const st of this.stations) {
      const sx = st.x - viewLeft;
      const sy = st.y - viewTop;
      if (sx > 24 && sx < this.width - 24 && sy > topSafe && sy < this.height - 24) {
        continue;
      }

      const angle = Math.atan2(sy - this.height / 2, sx - this.width / 2);
      const px = Math.max(pad, Math.min(this.width - pad, sx));
      const py = Math.max(topSafe, Math.min(this.height - pad, sy));

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(angle);
      ctx.fillStyle = st.color;
      ctx.globalAlpha = 0.82;
      ctx.beginPath();
      ctx.moveTo(9, 0);
      ctx.lineTo(-6, -6);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-6, 6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  private drawCrosshair(ctx: CanvasRenderingContext2D, now: number): void {
    const x = this.mouseScreenX;
    const y = this.mouseScreenY;
    const weapon = WEAPONS[this.player.weaponId];
    const spreadGap = 6 + this.player.recoilOffset * 1.1;

    ctx.save();
    ctx.translate(x, y);

    if (this.player.reloading) {
      const total = Math.max(1, this.player.reloadEndTime - this.player.reloadStartTime);
      const prog = Math.max(0, Math.min(1, (now - this.player.reloadStartTime) / total));
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(0, 0, 14, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog);
      ctx.stroke();
    } else {
      ctx.strokeStyle = weapon.accentHex;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-spreadGap - 7, 0);
      ctx.lineTo(-spreadGap, 0);
      ctx.moveTo(spreadGap, 0);
      ctx.lineTo(spreadGap + 7, 0);
      ctx.moveTo(0, -spreadGap - 7);
      ctx.lineTo(0, -spreadGap);
      ctx.moveTo(0, spreadGap);
      ctx.lineTo(0, spreadGap + 7);
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private pushHudSnapshot(force: boolean): void {
    const now = performance.now();
    const weapon = WEAPONS[this.player.weaponId];
    const nearStation = this.phase === 'PLAYING' ? this.getNearestStation() : null;
    const reloadProgress = this.player.reloading
      ? Math.max(
          0,
          Math.min(
            1,
            (now - this.player.reloadStartTime) /
              Math.max(1, this.player.reloadEndTime - this.player.reloadStartTime),
          ),
        )
      : 0;

    const showBannerNow = now < this.bannerUntil && this.bannerText !== null;

    if (!force && this.phase === 'TITLE') {
      return;
    }

    this.onHudUpdate({
      phase: this.phase,
      hp: Math.ceil(this.player.hp),
      maxHp: this.player.maxHp,
      score: this.score,
      highScore: this.highScore,
      isNewHighScore: this.isNewHighScore,
      wave: this.wave,
      zombiesRemaining: this.zombies.length + this.spawnQueue.length,
      totalKills: this.totalKills,
      intermissionSeconds: this.intermissionRemaining > 0 ? Math.ceil(this.intermissionRemaining) : 0,
      weapon,
      magAmmo: this.player.magAmmo,
      reserveAmmo: this.player.reserveAmmo,
      reloading: this.player.reloading,
      reloadProgress,
      nearbyStation: nearStation
        ? {
            id: nearStation.id,
            label: nearStation.label,
            cost: nearStation.cost,
            canAfford: this.getStationDisabledReason(nearStation) === null,
            disabledReason: this.getStationDisabledReason(nearStation),
            color: nearStation.color,
          }
        : null,
      mysteryBoxActive: this.mysteryBox.active,
      mysteryBoxWeaponName: this.mysteryBox.active ? WEAPONS[this.mysteryBox.displayedWeaponId].name : null,
      bannerText: showBannerNow ? this.bannerText : null,
      bannerSubtext: showBannerNow ? this.bannerSubtext : null,
      bannerTone: this.bannerTone,
      muted: soundEngine.isMuted(),
    });
  }
}
