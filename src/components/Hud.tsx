import { Pause, Play, Volume2, VolumeX } from 'lucide-react';
import type { HudSnapshot } from '../game/types';

interface HudProps {
  hud: HudSnapshot;
  onToggleMute: () => void;
  onTogglePause: () => void;
}

export function Hud({ hud, onToggleMute, onTogglePause }: HudProps) {
  const hpPercent = Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100));
  const hpStateLabel = hud.hp <= 30 ? 'Kritisch' : hud.hp <= 60 ? 'Verwundet' : 'Stabil';
  const hpBarColor =
    hud.hp <= 30
      ? 'bg-rose-500 shadow-[0_0_12px_rgba(244,63,94,0.75)]'
      : hud.hp <= 60
        ? 'bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.65)]'
        : 'bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.65)]';

  const hpTextColor =
    hud.hp <= 30 ? 'text-rose-400 neon-text-crimson' : hud.hp <= 60 ? 'text-amber-300' : 'text-emerald-300';

  const isAmmoLow = hud.magAmmo <= Math.ceil(hud.weapon.magSize * 0.25) && !hud.reloading;
  const isOutOfAmmo = hud.magAmmo === 0 && hud.reserveAmmo === 0;

  return (
    <>
      {/* Top Neon Tactical HUD Bar */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-center justify-between gap-4 border-b border-emerald-500/20 bg-[#070c0a]/88 px-4 py-2.5 backdrop-blur-md md:px-6">
        {/* Left: Health Meter */}
        <div className="flex min-w-[190px] flex-col gap-1 sm:min-w-[230px]">
          <div className="flex items-baseline justify-between text-xs">
            <span className="font-medium text-zinc-400">
              Leben · <span className={hpTextColor}>{hpStateLabel}</span>
            </span>
            <span className={`font-mono-hud text-sm font-bold ${hpTextColor}`}>
              {hud.hp} / {hud.maxHp}
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-sm bg-zinc-900 ring-1 ring-white/10">
            <div
              className={`h-full transition-all duration-150 ${hpBarColor}`}
              style={{ width: `${hpPercent}%` }}
            />
          </div>
        </div>

        {/* Center-Left: Wave & Enemy / Intermission Status */}
        <div className="flex items-center gap-5 border-x border-white/10 px-4 md:gap-7 md:px-6">
          <div className="flex flex-col">
            <span className="text-[11px] font-medium text-zinc-400">Welle</span>
            <div className="flex items-baseline gap-2.5">
              <span className="font-display text-2xl font-extrabold leading-none tracking-wide text-rose-400 neon-text-crimson">
                {hud.wave}
              </span>
              {hud.intermissionSeconds > 0 ? (
                <span className="font-mono-hud text-xs font-semibold text-cyan-300 whitespace-nowrap">
                  Pause: {hud.intermissionSeconds}s
                </span>
              ) : (
                <span className="font-mono-hud text-xs text-zinc-300 whitespace-nowrap">
                  Gegner: {hud.zombiesRemaining}
                </span>
              )}
            </div>
          </div>

          <div className="hidden h-7 w-px bg-white/10 sm:block" />

          {/* Score & Highscore */}
          <div className="flex flex-col">
            <span className="text-[11px] font-medium text-zinc-400">Punkte</span>
            <div className="flex items-baseline gap-2.5">
              <span className="font-mono-hud text-xl font-bold leading-none text-amber-300 neon-text-amber">
                {hud.score.toLocaleString('de-DE')}
              </span>
              <span className="hidden font-mono-hud text-[11px] text-zinc-500 md:inline whitespace-nowrap">
                Rekord: {hud.highScore.toLocaleString('de-DE')}
              </span>
            </div>
          </div>
        </div>

        {/* Center-Right: Equipped Weapon & Ammo */}
        <div className="flex min-w-[180px] flex-col items-end gap-1 sm:min-w-[225px]">
          <div className="flex w-full items-baseline justify-between gap-3">
            <span
              className="truncate text-xs font-semibold tracking-wide"
              style={{ color: hud.weapon.accentHex }}
            >
              {hud.weapon.name}
            </span>
            <span
              className={`font-mono-hud text-base font-bold leading-none whitespace-nowrap ${
                isOutOfAmmo
                  ? 'text-rose-400'
                  : isAmmoLow
                    ? 'text-amber-300'
                    : 'text-zinc-100'
              }`}
            >
              {hud.magAmmo}{' '}
              <span className="text-xs font-medium text-zinc-400">/ {hud.reserveAmmo}</span>
            </span>
          </div>

          {hud.reloading ? (
            <div className="flex w-full items-center gap-2">
              <div className="h-1.5 flex-1 overflow-hidden rounded-sm bg-zinc-900">
                <div
                  className="h-full bg-amber-400"
                  style={{ width: `${Math.round(hud.reloadProgress * 100)}%` }}
                />
              </div>
              <span className="font-mono-hud text-[11px] font-semibold text-amber-300 whitespace-nowrap">
                Lädt nach...
              </span>
            </div>
          ) : (
            <div className="flex w-full items-center justify-between text-[11px] text-zinc-400">
              <span className="truncate">{hud.weapon.category}</span>
              <span className="font-mono-hud text-zinc-300 whitespace-nowrap">
                {isOutOfAmmo ? '[E] Munition' : '[R] Nachladen'}
              </span>
            </div>
          )}
        </div>

        {/* Right: Functional Controls (Pause & Mute) */}
        <div className="pointer-events-auto flex items-center gap-2 shrink-0">
          {hud.phase === 'PLAYING' || hud.phase === 'PAUSED' ? (
            <button
              type="button"
              onClick={onTogglePause}
              title={hud.phase === 'PAUSED' ? 'Fortsetzen (ESC)' : 'Pausieren (ESC)'}
              aria-label={hud.phase === 'PAUSED' ? 'Spiel fortsetzen' : 'Spiel pausieren'}
              className="flex h-10 items-center gap-1.5 rounded-md border border-white/15 bg-zinc-900/90 px-3 text-xs font-semibold text-zinc-200 transition-colors hover:border-emerald-400/50 hover:text-white focus-visible:outline-2 focus-visible:outline-emerald-400 whitespace-nowrap shrink-0"
            >
              {hud.phase === 'PAUSED' ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
              <span className="hidden lg:inline">{hud.phase === 'PAUSED' ? 'Weiter' : 'Pause'}</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={onToggleMute}
            title={hud.muted ? 'Ton einschalten' : 'Ton stummschalten'}
            aria-label={hud.muted ? 'Ton einschalten' : 'Ton stummschalten'}
            className={`flex h-10 items-center gap-1.5 rounded-md border px-3 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-emerald-400 whitespace-nowrap shrink-0 ${
              hud.muted
                ? 'border-rose-500/40 bg-rose-950/60 text-rose-300 hover:bg-rose-950/90'
                : 'border-emerald-500/35 bg-zinc-900/90 text-emerald-300 hover:border-emerald-400/60 hover:text-emerald-200'
            }`}
          >
            {hud.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            <span className="hidden sm:inline">{hud.muted ? 'Stumm' : 'Ton an'}</span>
          </button>
        </div>
      </header>

      {/* Transient Wave / Intermission / Weapon Reveal Banner */}
      {hud.phase === 'PLAYING' && hud.bannerText ? (
        <div className="pointer-events-none fixed inset-x-0 top-20 z-20 flex justify-center px-4">
          <div
            className={`flex flex-col items-center rounded-md border px-6 py-2.5 text-center backdrop-blur-md ${
              hud.bannerTone === 'weapon'
                ? 'border-cyan-400/50 bg-[#07151c]/90'
                : hud.bannerTone === 'intermission'
                  ? 'border-emerald-400/45 bg-[#081712]/90'
                  : 'border-rose-500/45 bg-[#18090c]/90'
            }`}
          >
            <span
              className={`font-display text-2xl font-extrabold tracking-wider sm:text-3xl ${
                hud.bannerTone === 'weapon'
                  ? 'text-cyan-300 neon-text-cyan'
                  : hud.bannerTone === 'intermission'
                    ? 'text-emerald-300 neon-text-emerald'
                    : 'text-rose-400 neon-text-crimson'
              }`}
            >
              {hud.bannerText}
            </span>
            {hud.bannerSubtext ? (
              <span className="mt-0.5 text-xs font-medium text-zinc-300">{hud.bannerSubtext}</span>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Intermission Persistent Countdown Strip */}
      {hud.phase === 'PLAYING' && hud.intermissionSeconds > 0 && !hud.bannerText ? (
        <div className="pointer-events-none fixed inset-x-0 top-20 z-20 flex justify-center px-4">
          <div className="rounded-md border border-emerald-400/40 bg-[#07130f]/88 px-5 py-2 text-center backdrop-blur-md">
            <span className="font-mono-hud text-sm font-bold text-emerald-300">
              Verschnaufpause · Welle {hud.wave + 1} startet in {hud.intermissionSeconds}s
            </span>
          </div>
        </div>
      ) : null}

      {/* Bottom Contextual Station Interaction Prompt */}
      {hud.phase === 'PLAYING' && hud.nearbyStation ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-6 z-20 flex justify-center px-4">
          <div
            className="flex items-center gap-3.5 rounded-md border bg-[#090f0d]/92 px-5 py-3 shadow-2xl backdrop-blur-md"
            style={{ borderColor: hud.nearbyStation.canAfford ? hud.nearbyStation.color : 'rgba(244,63,94,0.5)' }}
          >
            <span
              className="flex h-8 w-8 items-center justify-center rounded border font-mono-hud text-sm font-bold"
              style={{
                borderColor: hud.nearbyStation.color,
                color: hud.nearbyStation.color,
                backgroundColor: 'rgba(255,255,255,0.04)',
              }}
            >
              E
            </span>
            <div className="flex flex-col">
              <span className="text-sm font-semibold text-zinc-100">
                {hud.nearbyStation.label}{' '}
                <span className="font-mono-hud text-amber-300">({hud.nearbyStation.cost} Punkte)</span>
              </span>
              <span
                className={`text-xs ${
                  hud.nearbyStation.canAfford ? 'text-emerald-300' : 'text-rose-400'
                }`}
              >
                {hud.nearbyStation.disabledReason ?? 'Taste E drücken zum Kaufen'}
              </span>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
