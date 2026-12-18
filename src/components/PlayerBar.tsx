import { useState } from 'react';
import {
  BookmarkPlus,
  ListTree,
  Moon,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SkipForward,
} from 'lucide-react';
import {
  computeRemainingSec,
  formatTime,
  getActiveChapter,
  SLEEP_TIMER_OPTIONS,
} from '@/core/podcasts';
import type { PodcastEpisode, PodcastSubscription, SleepTimerMode } from '@/core/types';
import { PodcastArtwork } from './AntennaPodMark';

interface PlayerBarProps {
  readonly episode: PodcastEpisode | null;
  readonly podcast: PodcastSubscription | null;
  readonly isPlaying: boolean;
  readonly playbackSpeed: number;
  readonly sleepTimerMode: SleepTimerMode;
  readonly sleepRemainingSec: number | null;
  readonly hasNextInQueue: boolean;
  readonly onTogglePlay: () => void;
  readonly onSkip: (deltaSec: number) => void;
  readonly onSeek: (targetSec: number) => void;
  readonly onNextInQueue: () => void;
  readonly onCycleSpeed: () => void;
  readonly onSelectSleepTimer: (mode: SleepTimerMode) => void;
  readonly onQuickBookmark: () => void;
  readonly onInspectEpisode: (episodeId: string) => void;
}

export function PlayerBar({
  episode,
  podcast,
  isPlaying,
  playbackSpeed,
  sleepTimerMode,
  sleepRemainingSec,
  hasNextInQueue,
  onTogglePlay,
  onSkip,
  onSeek,
  onNextInQueue,
  onCycleSpeed,
  onSelectSleepTimer,
  onQuickBookmark,
  onInspectEpisode,
}: PlayerBarProps) {
  const [showChapters, setShowChapters] = useState(false);
  const [showSleepMenu, setShowSleepMenu] = useState(false);

  if (!episode || !podcast) {
    return (
      <footer className="ap-player-bar px-4 py-3 text-xs text-[var(--ap-text-muted)]">
        Queue is empty — select any episode or drop a local .mp3 / .m4a / .ogg file to listen.
      </footer>
    );
  }

  const activeChapter = getActiveChapter(episode, episode.positionSec);
  const remainingSec = computeRemainingSec(episode, playbackSpeed);
  const duration = Math.max(1, episode.durationSec);

  return (
    <footer className="ap-player-bar relative z-20 px-4 py-2.5">
      {/* Chapter popover */}
      {showChapters && episode.chapters.length > 0 && (
        <div className="ap-card absolute right-4 bottom-full mb-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wide text-[var(--ap-text-secondary)] uppercase">
              Chapters ({episode.chapters.length})
            </span>
            <button
              type="button"
              onClick={() => setShowChapters(false)}
              className="rounded px-1.5 py-0.5 text-xs text-[var(--ap-text-muted)] hover:bg-[var(--ap-surface-subtle)]"
            >
              Close
            </button>
          </div>
          <div className="max-h-56 space-y-1 overflow-y-auto pr-1">
            {episode.chapters.map((chapter) => {
              const isCurrent = activeChapter?.id === chapter.id;
              return (
                <button
                  key={chapter.id}
                  type="button"
                  onClick={() => {
                    onSeek(chapter.startSec);
                    setShowChapters(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                    isCurrent
                      ? 'bg-[var(--ap-accent-soft)] font-semibold text-[var(--ap-accent-strong)]'
                      : 'text-[var(--ap-text-secondary)] hover:bg-[var(--ap-surface-subtle)]'
                  }`}
                >
                  <span className="truncate">{chapter.title}</span>
                  <span className="ap-tabular shrink-0 text-[11px] text-[var(--ap-text-muted)]">
                    {formatTime(chapter.startSec)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Sleep timer popover */}
      {showSleepMenu && (
        <div className="ap-card absolute right-16 bottom-full mb-2 w-52 rounded-xl p-2">
          <div className="px-2 py-1 text-[11px] font-semibold tracking-wide text-[var(--ap-text-muted)] uppercase">
            Sleep Timer
          </div>
          {SLEEP_TIMER_OPTIONS.map((opt) => (
            <button
              key={opt.mode}
              type="button"
              onClick={() => {
                onSelectSleepTimer(opt.mode);
                setShowSleepMenu(false);
              }}
              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition ${
                sleepTimerMode === opt.mode
                  ? 'bg-[var(--ap-accent-soft)] font-semibold text-[var(--ap-accent-strong)]'
                  : 'text-[var(--ap-text-secondary)] hover:bg-[var(--ap-surface-subtle)]'
              }`}
            >
              <span>{opt.label}</span>
              {sleepTimerMode === opt.mode && <span className="text-[10px]">Active</span>}
            </button>
          ))}
        </div>
      )}

      <div className="mx-auto flex max-w-7xl flex-col gap-2">
        {/* Interactive chapter timeline scrubber */}
        <div className="flex items-center gap-2.5">
          <span className="ap-tabular w-12 text-right text-[11px] font-medium text-[var(--ap-text-muted)]">
            {formatTime(episode.positionSec)}
          </span>
          <div className="relative flex flex-1 items-center">
            <input
              type="range"
              aria-label="Episode playback scrubber"
              min={0}
              max={duration}
              value={Math.min(duration, Math.round(episode.positionSec))}
              onChange={(e) => onSeek(Number(e.target.value))}
              className="ap-scrubber h-1.5 w-full cursor-pointer"
            />
            {/* Chapter boundary tick marks */}
            {episode.chapters.length > 1 && (
              <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2">
                {episode.chapters.slice(1).map((ch) => {
                  const leftPct = Math.max(0, Math.min(100, (ch.startSec / duration) * 100));
                  return (
                    <span
                      key={ch.id}
                      title={`${ch.title} (${formatTime(ch.startSec)})`}
                      style={{ left: `${leftPct}%` }}
                      className="absolute -top-1.5 h-3 w-0.5 rounded-full bg-[var(--ap-text-muted)] opacity-55"
                    />
                  );
                })}
              </div>
            )}
          </div>
          <span className="ap-tabular w-16 text-[11px] font-medium text-[var(--ap-text-muted)]">
            -{formatTime(remainingSec)}
          </span>
        </div>

        {/* Main deck controls */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Episode info */}
          <button
            type="button"
            onClick={() => onInspectEpisode(episode.id)}
            className="flex min-w-0 flex-1 items-center gap-3 rounded-lg p-1 text-left transition hover:bg-[var(--ap-surface-subtle)]"
          >
            <PodcastArtwork
              title={podcast.title}
              color={podcast.artworkColor}
              accent={podcast.artworkAccent}
              glyph={podcast.artworkGlyph}
              size={44}
            />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold text-[var(--ap-text)]">
                {episode.title}
              </div>
              <div className="flex items-center gap-2 truncate text-xs text-[var(--ap-text-muted)]">
                <span className="truncate font-medium text-[var(--ap-text-secondary)]">
                  {podcast.title}
                </span>
                {activeChapter && (
                  <>
                    <span>·</span>
                    <span className="truncate text-[var(--ap-accent-strong)]">
                      {activeChapter.title}
                    </span>
                  </>
                )}
              </div>
            </div>
          </button>

          {/* Transport buttons */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onSkip(-15)}
              title="Back 15 seconds"
              aria-label="Skip back 15 seconds"
              className="flex items-center gap-0.5 rounded-lg px-2 py-1.5 text-xs font-medium text-[var(--ap-text-secondary)] transition hover:bg-[var(--ap-surface-subtle)]"
            >
              <RotateCcw className="h-4 w-4" />
              <span>15</span>
            </button>

            <button
              type="button"
              data-testid="ap-play-btn"
              aria-label={isPlaying ? 'Pause episode' : 'Play episode'}
              aria-pressed={isPlaying}
              onClick={onTogglePlay}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--ap-accent)] text-white shadow-sm transition hover:bg-[var(--ap-accent-strong)]"
            >
              {isPlaying ? <Pause className="h-5 w-5" /> : <Play className="ml-0.5 h-5 w-5" />}
            </button>

            <button
              type="button"
              onClick={() => onSkip(30)}
              title="Forward 30 seconds"
              aria-label="Skip forward 30 seconds"
              className="flex items-center gap-0.5 rounded-lg px-2 py-1.5 text-xs font-medium text-[var(--ap-text-secondary)] transition hover:bg-[var(--ap-surface-subtle)]"
            >
              <span>30</span>
              <RotateCw className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={onNextInQueue}
              disabled={!hasNextInQueue}
              title="Next queued episode"
              aria-label="Next in queue"
              className="rounded-lg p-2 text-[var(--ap-text-secondary)] transition hover:bg-[var(--ap-surface-subtle)] disabled:opacity-35"
            >
              <SkipForward className="h-4 w-4" />
            </button>
          </div>

          {/* Utility deck controls */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="ap-speed-btn"
              onClick={onCycleSpeed}
              title="Cycle playback speed (0.75x – 2.5x)"
              className="ap-tabular rounded-lg border border-[var(--ap-border)] bg-[var(--ap-surface-subtle)] px-2.5 py-1 text-xs font-semibold text-[var(--ap-text)] transition hover:border-[var(--ap-accent)]"
            >
              {playbackSpeed}x
            </button>

            <button
              type="button"
              onClick={() => {
                setShowSleepMenu((prev) => !prev);
                setShowChapters(false);
              }}
              title="Sleep timer"
              aria-label="Sleep timer"
              className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium transition ${
                sleepTimerMode !== 'off'
                  ? 'border-[var(--ap-accent)] bg-[var(--ap-accent-soft)] text-[var(--ap-accent-strong)]'
                  : 'border-[var(--ap-border)] text-[var(--ap-text-secondary)] hover:bg-[var(--ap-surface-subtle)]'
              }`}
            >
              <Moon className="h-3.5 w-3.5" />
              {sleepTimerMode !== 'off' && (
                <span className="ap-tabular text-[11px]">
                  {sleepTimerMode === 'end-of-episode'
                    ? 'End'
                    : sleepRemainingSec !== null
                      ? formatTime(sleepRemainingSec)
                      : sleepTimerMode}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setShowChapters((prev) => !prev);
                setShowSleepMenu(false);
              }}
              title="Episode chapters"
              aria-label="Show chapters"
              className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium transition ${
                showChapters
                  ? 'border-[var(--ap-accent)] bg-[var(--ap-accent-soft)] text-[var(--ap-accent-strong)]'
                  : 'border-[var(--ap-border)] text-[var(--ap-text-secondary)] hover:bg-[var(--ap-surface-subtle)]'
              }`}
            >
              <ListTree className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{episode.chapters.length}</span>
            </button>

            <button
              type="button"
              onClick={onQuickBookmark}
              title="Bookmark current timestamp"
              aria-label="Add bookmark at current timestamp"
              className="flex items-center gap-1 rounded-lg border border-[var(--ap-border)] px-2.5 py-1 text-xs font-medium text-[var(--ap-text-secondary)] transition hover:border-[var(--ap-accent)] hover:text-[var(--ap-accent-strong)]"
            >
              <BookmarkPlus className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Bookmark</span>
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
