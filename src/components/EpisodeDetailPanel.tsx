import { useState } from 'react';
import {
  Bookmark,
  BookmarkPlus,
  CheckCircle2,
  ListPlus,
  ListTree,
  Play,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { computeEpisodeProgress, formatTime, getActiveChapter } from '@/core/podcasts';
import type { PodcastEpisode, PodcastSubscription } from '@/core/types';
import { PodcastArtwork } from './AntennaPodMark';

interface EpisodeDetailPanelProps {
  readonly episode: PodcastEpisode;
  readonly podcast: PodcastSubscription;
  readonly isActive: boolean;
  readonly isQueued: boolean;
  readonly onClose: () => void;
  readonly onPlayEpisode: (episodeId: string, startSec?: number) => void;
  readonly onToggleQueue: (episodeId: string) => void;
  readonly onToggleCompleted: (episodeId: string) => void;
  readonly onAddBookmark: (
    episodeId: string,
    input: { readonly timeSec: number; readonly title: string; readonly quote: string; readonly note: string },
  ) => void;
  readonly onDeleteBookmark: (episodeId: string, bookmarkId: string) => void;
  readonly onOpenAiDigest: (episodeId: string) => void;
}

export function EpisodeDetailPanel({
  episode,
  podcast,
  isActive,
  isQueued,
  onClose,
  onPlayEpisode,
  onToggleQueue,
  onToggleCompleted,
  onAddBookmark,
  onDeleteBookmark,
  onOpenAiDigest,
}: EpisodeDetailPanelProps) {
  const [bmTitle, setBmTitle] = useState('');
  const [bmQuote, setBmQuote] = useState('');
  const [bmNote, setBmNote] = useState('');
  const [showTranscript, setShowTranscript] = useState(false);

  const progress = computeEpisodeProgress(episode);
  const currentChapter = getActiveChapter(episode, episode.positionSec);

  const handleBookmarkSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onAddBookmark(episode.id, {
      timeSec: episode.positionSec,
      title: bmTitle.trim() || `Note at ${formatTime(episode.positionSec)}`,
      quote: bmQuote.trim(),
      note: bmNote.trim(),
    });
    setBmTitle('');
    setBmQuote('');
    setBmNote('');
  };

  return (
    <aside className="ap-card flex h-full flex-col overflow-hidden rounded-2xl">
      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b border-[var(--ap-border)] p-4">
        <div className="flex min-w-0 items-center gap-3">
          <PodcastArtwork
            title={podcast.title}
            color={podcast.artworkColor}
            accent={podcast.artworkAccent}
            glyph={podcast.artworkGlyph}
            size={52}
          />
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold text-[var(--ap-accent-strong)]">
              {podcast.title}
            </div>
            <h3 className="line-clamp-2 text-sm font-bold text-[var(--ap-text)]">
              {episode.title}
            </h3>
            <div className="ap-tabular mt-0.5 text-xs text-[var(--ap-text-muted)]">
              {formatTime(episode.positionSec)} / {formatTime(episode.durationSec)} · {progress}%
              {episode.isLocalFile ? ' · Local File' : ''}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close episode inspector"
          className="rounded-lg p-1.5 text-[var(--ap-text-muted)] hover:bg-[var(--ap-surface-subtle)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Action Row */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--ap-border)] bg-[var(--ap-surface-subtle)] px-4 py-2.5">
        <button
          type="button"
          onClick={() => onPlayEpisode(episode.id)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--ap-accent)] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[var(--ap-accent-strong)]"
        >
          <Play className="h-3.5 w-3.5" />
          <span>{isActive ? 'Resume' : 'Play'}</span>
        </button>

        <button
          type="button"
          onClick={() => onToggleQueue(episode.id)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ap-border)] bg-[var(--ap-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--ap-text-secondary)] transition hover:border-[var(--ap-accent)]"
        >
          <ListPlus className="h-3.5 w-3.5" />
          <span>{isQueued ? 'In Queue' : 'Add to Queue'}</span>
        </button>

        <button
          type="button"
          onClick={() => onToggleCompleted(episode.id)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ap-border)] bg-[var(--ap-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--ap-text-secondary)] transition hover:border-[var(--ap-accent)]"
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          <span>{episode.completed ? 'Mark Unplayed' : 'Mark Played'}</span>
        </button>

        <button
          type="button"
          onClick={() => onOpenAiDigest(episode.id)}
          className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-[var(--ap-accent)] bg-[var(--ap-accent-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ap-accent-strong)] transition hover:opacity-90"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Distill Notes</span>
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 space-y-5 overflow-y-auto p-4 text-sm">
        {/* Show Notes */}
        <section>
          <h4 className="mb-1.5 text-xs font-semibold tracking-wide text-[var(--ap-text-muted)] uppercase">
            Show Notes
          </h4>
          <p className="whitespace-pre-line text-xs leading-relaxed text-[var(--ap-text-secondary)]">
            {episode.showNotes}
          </p>
          {episode.transcript && episode.transcript !== episode.showNotes && (
            <div className="mt-2">
              <button
                type="button"
                onClick={() => setShowTranscript((prev) => !prev)}
                className="text-xs font-semibold text-[var(--ap-accent-strong)] hover:underline"
              >
                {showTranscript ? 'Hide transcript excerpt' : 'Show transcript excerpt'}
              </button>
              {showTranscript && (
                <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-[var(--ap-surface-subtle)] p-2.5 font-sans text-[11px] leading-relaxed text-[var(--ap-text-secondary)]">
                  {episode.transcript}
                </pre>
              )}
            </div>
          )}
        </section>

        {/* Saved AI Digest Notes */}
        {episode.digestNotes.length > 0 && (
          <section className="rounded-xl border border-[var(--ap-accent)]/30 bg-[var(--ap-accent-soft)] p-3">
            <h4 className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[var(--ap-accent-strong)]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Saved Episode Digests ({episode.digestNotes.length})</span>
            </h4>
            <div className="space-y-2.5">
              {episode.digestNotes.map((digest) => (
                <div key={digest.id} className="space-y-1 text-xs text-[var(--ap-text)]">
                  <p className="leading-relaxed">{digest.summary}</p>
                  {digest.takeaways.length > 0 && (
                    <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-[var(--ap-text-secondary)]">
                      {digest.takeaways.map((point, idx) => (
                        <li key={idx}>{point}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Chapters */}
        {episode.chapters.length > 0 && (
          <section>
            <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-[var(--ap-text-muted)] uppercase">
              <ListTree className="h-3.5 w-3.5" />
              <span>Chapters ({episode.chapters.length})</span>
            </h4>
            <div className="space-y-1">
              {episode.chapters.map((chapter) => {
                const isCurrent = currentChapter?.id === chapter.id;
                return (
                  <button
                    key={chapter.id}
                    type="button"
                    onClick={() => onPlayEpisode(episode.id, chapter.startSec)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition ${
                      isCurrent
                        ? 'bg-[var(--ap-accent-soft)] font-semibold text-[var(--ap-accent-strong)]'
                        : 'hover:bg-[var(--ap-surface-subtle)]'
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
          </section>
        )}

        {/* Timestamped Bookmarks */}
        <section>
          <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-[var(--ap-text-muted)] uppercase">
            <Bookmark className="h-3.5 w-3.5" />
            <span>Timestamped Bookmarks ({episode.bookmarks.length})</span>
          </h4>

          {episode.bookmarks.length === 0 ? (
            <p className="mb-3 text-xs text-[var(--ap-text-muted)]">
              No bookmarks saved on this episode yet. Capture a moment below or use the AI Curator.
            </p>
          ) : (
            <div className="mb-3 space-y-2">
              {episode.bookmarks.map((bm) => (
                <div
                  key={bm.id}
                  className="rounded-xl border border-[var(--ap-border)] bg-[var(--ap-surface-subtle)] p-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onPlayEpisode(episode.id, bm.timeSec)}
                      className="flex items-center gap-1.5 text-left text-xs font-semibold text-[var(--ap-accent-strong)] hover:underline"
                    >
                      <span className="ap-tabular rounded bg-[var(--ap-accent-soft)] px-1.5 py-0.5 text-[10px]">
                        {formatTime(bm.timeSec)}
                      </span>
                      <span>{bm.title}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteBookmark(episode.id, bm.id)}
                      aria-label={`Delete bookmark ${bm.title}`}
                      className="rounded p-1 text-[var(--ap-text-muted)] hover:bg-[var(--ap-surface)] hover:text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {bm.quote && (
                    <blockquote className="mt-1.5 border-l-2 border-[var(--ap-accent)] pl-2 text-[11px] italic text-[var(--ap-text-secondary)]">
                      “{bm.quote}”
                    </blockquote>
                  )}
                  {bm.note && (
                    <p className="mt-1 text-[11px] text-[var(--ap-text-muted)]">{bm.note}</p>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Add manual bookmark form */}
          <form
            onSubmit={handleBookmarkSubmit}
            className="space-y-2 rounded-xl border border-[var(--ap-border)] p-3"
          >
            <div className="flex items-center justify-between text-xs font-semibold text-[var(--ap-text)]">
              <span className="flex items-center gap-1.5">
                <BookmarkPlus className="h-3.5 w-3.5 text-[var(--ap-accent)]" />
                Add Bookmark at {formatTime(episode.positionSec)}
              </span>
            </div>
            <input
              type="text"
              value={bmTitle}
              onChange={(e) => setBmTitle(e.target.value)}
              placeholder="Bookmark title (e.g., Key architecture trade-off)"
              className="w-full rounded-lg border border-[var(--ap-border)] bg-[var(--ap-surface-subtle)] px-2.5 py-1.5 text-xs text-[var(--ap-text)] outline-none focus:border-[var(--ap-accent)]"
            />
            <input
              type="text"
              value={bmQuote}
              onChange={(e) => setBmQuote(e.target.value)}
              placeholder="Optional quote"
              className="w-full rounded-lg border border-[var(--ap-border)] bg-[var(--ap-surface-subtle)] px-2.5 py-1.5 text-xs text-[var(--ap-text)] outline-none focus:border-[var(--ap-accent)]"
            />
            <div className="flex gap-2">
              <input
                type="text"
                value={bmNote}
                onChange={(e) => setBmNote(e.target.value)}
                placeholder="Personal note"
                className="flex-1 rounded-lg border border-[var(--ap-border)] bg-[var(--ap-surface-subtle)] px-2.5 py-1.5 text-xs text-[var(--ap-text)] outline-none focus:border-[var(--ap-accent)]"
              />
              <button
                type="submit"
                className="rounded-lg bg-[var(--ap-accent)] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[var(--ap-accent-strong)]"
              >
                Save
              </button>
            </div>
          </form>
        </section>
      </div>
    </aside>
  );
}
