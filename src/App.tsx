import { useCallback, useEffect, useRef, useState } from 'react';
import { Hud } from './components/Hud';
import { Overlays } from './components/Overlays';
import { ZombieArenaEngine } from './game/engine';
import type { HudSnapshot } from './game/types';
import { WEAPONS } from './game/weapons';

const INITIAL_HUD: HudSnapshot = {
  phase: 'TITLE',
  hp: 100,
  maxHp: 100,
  score: 0,
  highScore: 0,
  isNewHighScore: false,
  wave: 1,
  zombiesRemaining: 0,
  totalKills: 0,
  intermissionSeconds: 0,
  weapon: WEAPONS.assault_rifle,
  magAmmo: WEAPONS.assault_rifle.magSize,
  reserveAmmo: WEAPONS.assault_rifle.maxReserve,
  reloading: false,
  reloadProgress: 0,
  nearbyStation: null,
  mysteryBoxActive: false,
  mysteryBoxWeaponName: null,
  bannerText: null,
  bannerSubtext: null,
  bannerTone: 'wave',
  muted: false,
};

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<ZombieArenaEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new ZombieArenaEngine(canvas, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;

    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  const handleStart = useCallback(() => {
    engineRef.current?.startNewGame();
  }, []);

  const handleTogglePause = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (hud.phase === 'PLAYING') {
      engine.pauseGame();
    } else if (hud.phase === 'PAUSED') {
      engine.resumeGame();
    }
  }, [hud.phase]);

  const handleResume = useCallback(() => {
    engineRef.current?.resumeGame();
  }, []);

  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute();
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#050807]">
      <canvas
        ref={canvasRef}
        className={`block h-full w-full ${hud.phase === 'PLAYING' ? 'cursor-none' : 'cursor-default'}`}
      />

      <Hud hud={hud} onToggleMute={handleToggleMute} onTogglePause={handleTogglePause} />

      <Overlays
        hud={hud}
        onStart={handleStart}
        onResume={handleResume}
        onRestart={handleStart}
      />
    </main>
  );
}
