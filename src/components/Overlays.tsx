import { Crosshair, Play, RotateCcw, Trophy } from 'lucide-react';
import type { HudSnapshot } from '../game/types';

interface OverlaysProps {
  hud: HudSnapshot;
  onStart: () => void;
  onResume: () => void;
  onRestart: () => void;
}

export function Overlays({ hud, onStart, onResume, onRestart }: OverlaysProps) {
  if (hud.phase === 'PLAYING') return null;

  if (hud.phase === 'TITLE') {
    return (
      <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#040706]/78 p-4 backdrop-blur-[3px]">
        <div className="w-full max-w-2xl rounded-lg border border-emerald-500/25 bg-[#0a100e]/95 p-6 shadow-2xl sm:p-8">
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold tracking-wider text-emerald-400">
              Top-Down Militär-Horror-Shooter
            </span>
            <h1 className="font-display text-4xl font-extrabold tracking-wide text-zinc-50 sm:text-5xl text-balance">
              ZOMBIE SURVIVAL ARENA
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-zinc-300">
              Halte im Lichtkegel deiner Taschenlampe die Stellung gegen endlose Zombie-Wellen.
              Sammle Punkte, rüste dich an den Arena-Stationen aus und ziehe verheerende
              Spezialwaffen aus der Mystery Box.
            </p>
          </div>

          {/* Controls & Arena Stations Grid */}
          <div className="mt-6 grid grid-cols-1 gap-6 border-y border-white/10 py-5 sm:grid-cols-2">
            <div>
              <h2 className="text-xs font-semibold tracking-wide text-zinc-400">Steuerung</h2>
              <dl className="mt-3 space-y-2 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-zinc-300">Bewegen</dt>
                  <dd className="font-mono-hud text-xs font-semibold text-emerald-300">WASD / Pfeiltasten</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-zinc-300">Zielen &amp; Dauerfeuer</dt>
                  <dd className="font-mono-hud text-xs font-semibold text-emerald-300">Maus + Linksklick</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-zinc-300">Nachladen</dt>
                  <dd className="font-mono-hud text-xs font-semibold text-amber-300">Taste R</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-zinc-300">Station nutzen / Kaufen</dt>
                  <dd className="font-mono-hud text-xs font-semibold text-cyan-300">Taste E</dd>
                </div>
              </dl>
            </div>

            <div>
              <h2 className="text-xs font-semibold tracking-wide text-zinc-400">Arena-Stationen</h2>
              <ul className="mt-3 space-y-2 text-sm">
                <li className="flex items-center justify-between gap-2">
                  <span className="font-medium text-amber-300">Munitions-Kiste</span>
                  <span className="font-mono-hud text-xs text-zinc-300">150 Pkt. · Voll laden</span>
                </li>
                <li className="flex items-center justify-between gap-2">
                  <span className="font-medium text-emerald-300">Medikit-Station</span>
                  <span className="font-mono-hud text-xs text-zinc-300">300 Pkt. · +50 Leben</span>
                </li>
                <li className="flex items-center justify-between gap-2">
                  <span className="font-medium text-cyan-300">Zombies Mystery Box</span>
                  <span className="font-mono-hud text-xs text-zinc-300">500 Pkt. · Spezialwaffe</span>
                </li>
              </ul>
              <p className="mt-3 text-xs text-zinc-400">
                Gegner: Normale Zombies · Rote Sprinter · Lila Gepanzerte Riesen
              </p>
            </div>
          </div>

          <div className="mt-6 flex flex-col items-stretch justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2.5 text-sm text-zinc-300">
              <Trophy className="h-4 w-4 text-amber-400 shrink-0" />
              <span>Highscore:</span>
              <span className="font-mono-hud font-bold text-amber-300">
                {hud.highScore.toLocaleString('de-DE')} Punkte
              </span>
            </div>

            <button
              type="button"
              onClick={onStart}
              className="flex items-center justify-center gap-2.5 rounded-md bg-emerald-500 px-7 py-3 text-sm font-bold text-zinc-950 shadow-[0_0_24px_rgba(16,185,129,0.4)] transition-all hover:bg-emerald-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Crosshair className="h-4 w-4" />
              <span>Spiel starten</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (hud.phase === 'PAUSED') {
    return (
      <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#040706]/75 p-4 backdrop-blur-sm">
        <div className="w-full max-w-md rounded-lg border border-white/15 bg-[#0a100e]/95 p-6 text-center shadow-2xl sm:p-8">
          <h2 className="font-display text-4xl font-extrabold tracking-wide text-zinc-100">
            Pausiert
          </h2>
          <p className="mt-2 text-sm text-zinc-400">
            Welle {hud.wave} · {hud.score.toLocaleString('de-DE')} Punkte · {hud.weapon.name}
          </p>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={onResume}
              className="flex items-center justify-center gap-2 rounded-md bg-emerald-500 px-6 py-2.5 text-sm font-bold text-zinc-950 transition-colors hover:bg-emerald-400 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="h-4 w-4" />
              <span>Fortsetzen</span>
            </button>
            <button
              type="button"
              onClick={onRestart}
              className="flex items-center justify-center gap-2 rounded-md border border-white/15 bg-zinc-900 px-6 py-2.5 text-sm font-semibold text-zinc-200 transition-colors hover:border-white/30 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Neu starten</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // GAME_OVER
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#090304]/82 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-lg border border-rose-500/35 bg-[#0f090a]/96 p-6 shadow-2xl sm:p-8">
        <div className="flex flex-col items-center text-center">
          <span className="text-xs font-semibold tracking-wider text-rose-400">
            Einsatz beendet
          </span>
          <h2 className="mt-1 font-display text-5xl font-extrabold tracking-wide text-rose-500 neon-text-crimson">
            GAME OVER
          </h2>
          {hud.isNewHighScore ? (
            <p className="mt-2 font-mono-hud text-xs font-bold text-amber-300 neon-text-amber">
              Neuer Highscore aufgestellt!
            </p>
          ) : (
            <p className="mt-2 text-sm text-zinc-400">
              Die Zombie-Horde hat deine Stellung überrannt.
            </p>
          )}
        </div>

        <div className="mt-6 grid grid-cols-2 gap-4 border-y border-white/10 py-5 text-center sm:grid-cols-4">
          <div className="flex flex-col gap-1">
            <span className="text-xs text-zinc-400">Welle</span>
            <span className="font-mono-hud text-2xl font-bold text-rose-400">{hud.wave}</span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs text-zinc-400">Punkte</span>
            <span className="font-mono-hud text-2xl font-bold text-amber-300">
              {hud.score.toLocaleString('de-DE')}
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs text-zinc-400">Eliminiert</span>
            <span className="font-mono-hud text-2xl font-bold text-zinc-100">{hud.totalKills}</span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs text-zinc-400">Highscore</span>
            <span className="font-mono-hud text-2xl font-bold text-emerald-300">
              {hud.highScore.toLocaleString('de-DE')}
            </span>
          </div>
        </div>

        <div className="mt-6 flex justify-center">
          <button
            type="button"
            onClick={onRestart}
            className="flex items-center justify-center gap-2.5 rounded-md bg-rose-500 px-8 py-3 text-sm font-bold text-white shadow-[0_0_24px_rgba(244,63,94,0.45)] transition-all hover:bg-rose-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-300 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Nochmal spielen</span>
          </button>
        </div>
      </div>
    </div>
  );
}
