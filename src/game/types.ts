export type GamePhase = 'TITLE' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export type WeaponId =
  | 'assault_rifle'
  | 'shotgun'
  | 'smg'
  | 'laser_cannon'
  | 'rocket_launcher'
  | 'heavy_mg';

export type ZombieType = 'normal' | 'sprinter' | 'brute';

export type StationType = 'ammo' | 'medikit' | 'mystery_box';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  shortName: string;
  category: string;
  damage: number;
  fireRateMs: number;
  magSize: number;
  maxReserve: number;
  reloadTimeMs: number;
  pellets: number;
  spreadRad: number;
  projectileSpeed: number;
  projectileColor: string;
  muzzleColor: string;
  accentHex: string;
  piercing: boolean;
  isLaser: boolean;
  isRocket: boolean;
  explosionRadius: number;
  knockback: number;
  recoilKick: number;
  barrelLength: number;
  mysteryBoxWeight: number;
}

export interface PlayerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  hp: number;
  maxHp: number;
  speed: number;
  weaponId: WeaponId;
  magAmmo: number;
  reserveAmmo: number;
  reloading: boolean;
  reloadStartTime: number;
  reloadEndTime: number;
  lastShotTime: number;
  recoilOffset: number;
  walkCycle: number;
  invulnerableUntil: number;
  damageFlash: number;
  muzzleFlashTimer: number;
}

export interface ZombieEntity {
  id: number;
  type: ZombieType;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  scoreValue: number;
  hitFlash: number;
  attackCooldown: number;
  wobbleOffset: number;
  stridePhase: number;
}

export interface ProjectileEntity {
  id: number;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  angle: number;
  damage: number;
  color: string;
  radius: number;
  life: number;
  maxLife: number;
  piercing: boolean;
  isRocket: boolean;
  explosionRadius: number;
  knockback: number;
  hitIds: Set<number>;
}

export interface LaserBeamEffect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  alpha: number;
  width: number;
}

export interface ExplosionEffect {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
}

export interface ParticleEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  drag: number;
  kind: 'blood' | 'spark' | 'smoke' | 'fire' | 'shell' | 'ring';
  rotation?: number;
  rotSpeed?: number;
}

export interface FloatingText {
  id: number;
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export interface StationEntity {
  id: StationType;
  label: string;
  shortLabel: string;
  description: string;
  cost: number;
  x: number;
  y: number;
  width: number;
  height: number;
  interactRadius: number;
  color: string;
  glowRgba: string;
  pulsePhase: number;
}

export interface MysteryBoxState {
  active: boolean;
  startTime: number;
  durationMs: number;
  resultWeaponId: WeaponId | null;
  displayedWeaponId: WeaponId;
  lastCycleIndex: number;
  revealUntil: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  hp: number;
  maxHp: number;
  score: number;
  highScore: number;
  isNewHighScore: boolean;
  wave: number;
  zombiesRemaining: number;
  totalKills: number;
  intermissionSeconds: number;
  weapon: WeaponDef;
  magAmmo: number;
  reserveAmmo: number;
  reloading: boolean;
  reloadProgress: number;
  nearbyStation: {
    id: StationType;
    label: string;
    cost: number;
    canAfford: boolean;
    disabledReason: string | null;
    color: string;
  } | null;
  mysteryBoxActive: boolean;
  mysteryBoxWeaponName: string | null;
  bannerText: string | null;
  bannerSubtext: string | null;
  bannerTone: 'wave' | 'intermission' | 'weapon' | 'alert';
  muted: boolean;
}
