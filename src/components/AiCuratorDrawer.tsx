import { useEffect, useRef, useState } from 'react';
import {
  BookmarkCheck,
  BookmarkPlus,
  ListMusic,
  Loader2,
  Sparkles,
  Square,
  Wand2,
  X,
} from 'lucide-react';
import { formatDurationCompact, formatTime } from '@/core/podcasts';
import type { PodcastEpisode, PodcastSubscription } from '@/core/types';
import {
  PODCAST_CURATOR_SLOT_ID,
  SAMPLE_COMMUTE_PROMPT,
  SAMPLE_DIGEST_PROMPT,
  streamCommuteQueue,
  streamEpisodeDigest,
  type CommuteQueueResult,
  type EpisodeDigestResult,
} from '@/nimi/curator';

export type CuratorMode = 'digest' | 'commute';

interface AiCuratorDrawerProps {
  readonly activeEpisode: PodcastEpisode | null;
  readonly activePodcast: PodcastSubscription | null;
  readonly episodes: readonly PodcastEpisode[];
  readonly subscriptions: readonly PodcastSubscription[];
  readonly initialMode?: CuratorMode;
  readonly onClose: () => void;
  readonly onSaveDigestAndBookmarks: (
    episodeId: string,
    digest: EpisodeDigestResult,
  ) => void;
  readonly onApplyCommuteQueue: (episodeIds: readonly string[]) => void;
}

export function AiCuratorDrawer({
  activeEpisode,
  activePodcast,
  episodes,
  subscriptions,
  initialMode = 'digest',
  onClose,
  onSaveDigestAndBookmarks,
  onApplyCommuteQueue,
}: AiCuratorDrawerProps) {
  const [mode, setMode] = useState<CuratorMode>(initialMode);
  const [inputText, setInputText] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamPreview, setStreamPreview] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [digestResult, setDigestResult] = useState<EpisodeDigestResult | null>(null);
  const [commuteResult, setCommuteResult] = useState<CommuteQueueResult | null>(null);
  const [savedFeedback, setSavedFeedback] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleLoadSample = () => {
    setErrorMessage(null);
    setSavedFeedback(false);
    setInputText(mode === 'digest' ? SAMPLE_DIGEST_PROMPT : SAMPLE_COMMUTE_PROMPT);
  };

  const handleStop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
  };

  const handleGenerate = async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setStreaming(true);
    setErrorMessage(null);
    setStreamPreview('');
    setSavedFeedback(false);

    if (mode === 'digest') {
      if (!activeEpisode || !activePodcast) {
        setStreaming(false);
        setErrorMessage('Select an episode to distill show notes and bookmarks.');
        return;
      }
      setDigestResult(null);
      const outcome = await streamEpisodeDigest({
        episode: activeEpisode,
        podcastTitle: activePodcast.title,
        userPrompt: inputText,
        signal: controller.signal,
        onDelta: (_delta, accumulated) => setStreamPreview(accumulated),
      });

      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setStreaming(false);

      if (outcome.status === 'completed') {
        setDigestResult(outcome.data);
      } else if (outcome.status === 'failed') {
        setErrorMessage(outcome.message);
      }
      // connection-required and cancelled exit cleanly without redundant error toasts.
      return;
    }

    setCommuteResult(null);
    const outcome = await streamCommuteQueue({
      episodes,
      subscriptions,
      userPrompt: inputText || SAMPLE_COMMUTE_PROMPT,
      signal: controller.signal,
      onDelta: (_delta, accumulated) => setStreamPreview(accumulated),
    });

    if (abortRef.current === controller) {
      abortRef.current = null;
    }
    setStreaming(false);

    if (outcome.status === 'completed') {
      setCommuteResult(outcome.data);
    } else if (outcome.status === 'failed') {
      setErrorMessage(outcome.message);
    }
  };

  const handleSave = () => {
    if (mode === 'digest' && digestResult && activeEpisode) {
      onSaveDigestAndBookmarks(activeEpisode.id, digestResult);
      setSavedFeedback(true);
      return;
    }
    if (mode === 'commute' && commuteResult && commuteResult.episodes.length > 0) {
      onApplyCommuteQueue(commuteResult.episodes.map((ep) => ep.episodeId));
      setSavedFeedback(true);
    }
  };

  return (
    <aside
      data-testid="ap-ai-drawer"
      aria-label="AI Podcast Digest and Queue Curator"
      className="fixed inset-y-0 right-0 z-30 flex w-full max-w-md flex-col border-l border-[var(--ap-border)] bg-[var(--ap-surface)] shadow-2xl"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b border-[var(--ap-border)] px-4 py-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[var(--ap-accent)]" />
            <h2 className="text-sm font-bold text-[var(--ap-text)]">AI Podcast Curator</h2>
          </div>
          <p className="mt-0.5 text-xs text-[var(--ap-text-muted)]">
            On-demand episode digests, timestamped bookmarks &amp; commute queues.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close AI Podcast Curator"
          className="rounded-lg p-1.5 text-[var(--ap-text-muted)] hover:bg-[var(--ap-surface-subtle)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Model Pill (mounted strictly inside on-demand AI drawer) */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--ap-border)] bg-[var(--ap-surface-subtle)] px-4 py-2">
        <span className="text-[11px] font-medium text-[var(--ap-text-muted)]">Model</span>
        <nimi-model-pill slot-id={PODCAST_CURATOR_SLOT_ID}></nimi-model-pill>
      </div>

      {/* Mode Switcher */}
      <div className="grid grid-cols-2 gap-1.5 border-b border-[var(--ap-border)] p-3">
        <button
          type="button"
          onClick={() => {
            setMode('digest');
            setErrorMessage(null);
            setSavedFeedback(false);
          }}
          className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition ${
            mode === 'digest'
              ? 'bg-[var(--ap-accent-soft)] text-[var(--ap-accent-strong)]'
              : 'text-[var(--ap-text-muted)] hover:bg-[var(--ap-surface-subtle)]'
          }`}
        >
          <BookmarkPlus className="h-3.5 w-3.5" />
          <span>Distill Episode</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setMode('commute');
            setErrorMessage(null);
            setSavedFeedback(false);
          }}
          className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition ${
            mode === 'commute'
              ? 'bg-[var(--ap-accent-soft)] text-[var(--ap-accent-strong)]'
              : 'text-[var(--ap-text-muted)] hover:bg-[var(--ap-surface-subtle)]'
          }`}
        >
          <ListMusic className="h-3.5 w-3.5" />
          <span>Commute Queue</span>
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {mode === 'digest' && activeEpisode && activePodcast && (
          <div className="rounded-xl border border-[var(--ap-border)] bg-[var(--ap-surface-subtle)] p-3">
            <div className="text-[11px] font-semibold text-[var(--ap-accent-strong)]">
              Active Episode Context
            </div>
            <div className="mt-0.5 text-xs font-semibold text-[var(--ap-text)]">
              {activeEpisode.title}
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--ap-text-muted)]">
              {activePodcast.title} · {activeEpisode.chapters.length} chapters ·{' '}
              {formatDurationCompact(activeEpisode.durationSec)}
            </div>
          </div>
        )}

        {mode === 'commute' && (
          <div className="rounded-xl border border-[var(--ap-border)] bg-[var(--ap-surface-subtle)] p-3 text-xs text-[var(--ap-text-secondary)]">
            Curates from{' '}
            <strong>{episodes.filter((ep) => !ep.completed).length} unplayed episodes</strong>{' '}
            across <strong>{subscriptions.length} subscriptions</strong> to match your commute window.
          </div>
        )}

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="ap-ai-input"
              className="text-xs font-semibold text-[var(--ap-text-secondary)]"
            >
              {mode === 'digest'
                ? 'Focus or Additional Show Notes / Transcript'
                : 'Commute Duration & Topic Goal'}
            </label>
            <button
              type="button"
              data-testid="ap-ai-sample-btn"
              onClick={handleLoadSample}
              className="text-xs font-semibold text-[var(--ap-accent-strong)] hover:underline"
            >
              Load Sample
            </button>
          </div>

          <textarea
            id="ap-ai-input"
            data-testid="ap-ai-input"
            rows={4}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={
              mode === 'digest'
                ? 'Optional focus or pasted transcript excerpt to distill into key takeaways and bookmarks…'
                : 'e.g., 45-minute train commute on systems architecture and calm design…'
            }
            className="w-full rounded-xl border border-[var(--ap-border)] bg-[var(--ap-surface-subtle)] p-3 text-xs text-[var(--ap-text)] outline-none focus:border-[var(--ap-accent)]"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="ap-ai-generate-btn"
            disabled={streaming || (mode === 'digest' && !activeEpisode)}
            onClick={() => void handleGenerate()}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--ap-accent)] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[var(--ap-accent-strong)] disabled:opacity-50"
          >
            {streaming ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Curating…</span>
              </>
            ) : (
              <>
                <Wand2 className="h-3.5 w-3.5" />
                <span>
                  {mode === 'digest' ? 'Distill Takeaways & Bookmarks' : 'Build Commute Queue'}
                </span>
              </>
            )}
          </button>

          {streaming && (
            <button
              type="button"
              onClick={handleStop}
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--ap-border)] px-3 py-2 text-xs font-semibold text-[var(--ap-text-secondary)] hover:bg-[var(--ap-surface-subtle)]"
            >
              <Square className="h-3 w-3" />
              <span>Stop</span>
            </button>
          )}
        </div>

        {errorMessage && (
          <div
            data-testid="ap-ai-error"
            role="alert"
            className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-600 dark:text-rose-300"
          >
            {errorMessage}
          </div>
        )}

        {streaming && streamPreview && (
          <div className="rounded-xl border border-[var(--ap-border)] bg-[var(--ap-surface-subtle)] p-3">
            <div className="mb-1 text-[11px] font-semibold text-[var(--ap-text-muted)]">
              Streaming response…
            </div>
            <pre className="max-h-36 overflow-y-auto whitespace-pre-wrap font-mono text-[11px] text-[var(--ap-text-secondary)]">
              {streamPreview}
            </pre>
          </div>
        )}

        {/* Digest Result Preview */}
        {mode === 'digest' && digestResult && (
          <div className="space-y-3 rounded-xl border border-[var(--ap-border)] bg-[var(--ap-surface-subtle)] p-3.5">
            <div>
              <h3 className="text-xs font-bold text-[var(--ap-text)]">Episode Digest</h3>
              <p className="mt-1 text-xs leading-relaxed text-[var(--ap-text-secondary)]">
                {digestResult.summary}
              </p>
            </div>

            {digestResult.takeaways.length > 0 && (
              <div>
                <h4 className="text-[11px] font-semibold tracking-wide text-[var(--ap-text-muted)] uppercase">
                  Key Takeaways
                </h4>
                <ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-[var(--ap-text-secondary)]">
                  {digestResult.takeaways.map((point, idx) => (
                    <li key={idx}>{point}</li>
                  ))}
                </ul>
              </div>
            )}

            {digestResult.bookmarks.length > 0 && (
              <div>
                <h4 className="text-[11px] font-semibold tracking-wide text-[var(--ap-text-muted)] uppercase">
                  Extracted Bookmarks ({digestResult.bookmarks.length})
                </h4>
                <div className="mt-1.5 space-y-2">
                  {digestResult.bookmarks.map((bm, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-[var(--ap-border)] bg-[var(--ap-surface)] p-2.5 text-xs"
                    >
                      <div className="flex items-center gap-1.5 font-semibold text-[var(--ap-text)]">
                        <span className="ap-tabular rounded bg-[var(--ap-accent-soft)] px-1.5 py-0.5 text-[10px] text-[var(--ap-accent-strong)]">
                          {formatTime(bm.timeSec)}
                        </span>
                        <span className="truncate">{bm.title}</span>
                      </div>
                      {bm.quote && (
                        <p className="mt-1 italic text-[11px] text-[var(--ap-text-secondary)]">
                          “{bm.quote}”
                        </p>
                      )}
                      {bm.note && (
                        <p className="mt-0.5 text-[11px] text-[var(--ap-text-muted)]">{bm.note}</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button
              type="button"
              data-testid="ap-ai-save-btn"
              onClick={handleSave}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
            >
              <BookmarkCheck className="h-4 w-4" />
              <span>
                {savedFeedback
                  ? 'Saved Takeaways & Bookmarks'
                  : 'Save Takeaways & Bookmarks to Episode'}
              </span>
            </button>
          </div>
        )}

        {/* Commute Queue Result Preview */}
        {mode === 'commute' && commuteResult && (
          <div className="space-y-3 rounded-xl border border-[var(--ap-border)] bg-[var(--ap-surface-subtle)] p-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-[var(--ap-text)]">Curated Commute Queue</h3>
              <span className="ap-tabular rounded-full bg-[var(--ap-accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ap-accent-strong)]">
                ~{commuteResult.totalMinutes} min
              </span>
            </div>
            <p className="text-xs text-[var(--ap-text-secondary)]">{commuteResult.rationale}</p>

            <div className="space-y-2">
              {commuteResult.episodes.map((item, idx) => (
                <div
                  key={item.episodeId}
                  className="rounded-lg border border-[var(--ap-border)] bg-[var(--ap-surface)] p-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--ap-text)]">
                      {idx + 1}. {item.title}
                    </span>
                    <span className="ap-tabular shrink-0 text-[11px] text-[var(--ap-text-muted)]">
                      {formatDurationCompact(item.durationSec)}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-[var(--ap-accent-strong)]">
                    {item.podcastTitle}
                  </div>
                  <div className="mt-1 text-[11px] text-[var(--ap-text-muted)]">{item.reason}</div>
                </div>
              ))}
            </div>

            <button
              type="button"
              data-testid="ap-ai-save-btn"
              onClick={handleSave}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
            >
              <ListMusic className="h-4 w-4" />
              <span>{savedFeedback ? 'Applied to Queue' : 'Apply Commute Queue'}</span>
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
