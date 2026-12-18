import { useRef, useState } from 'react';
import { Download, FileAudio, FileCode2, Rss, Upload, X } from 'lucide-react';
import {
  exportOpml,
  parseOpml,
  parsePodcastRss,
  SAMPLE_PODCAST_RSS_XML,
  type ParsedOpmlFeed,
  type ParsedPodcastFeed,
} from '@/core/opml';
import type { PodcastSubscription } from '@/core/types';

type ImportTab = 'rss' | 'opml' | 'audio';

interface FeedImportModalProps {
  readonly subscriptions: readonly PodcastSubscription[];
  readonly onClose: () => void;
  readonly onImportRssFeed: (feed: ParsedPodcastFeed) => void;
  readonly onImportOpmlFeeds: (feeds: readonly ParsedOpmlFeed[]) => void;
  readonly onImportLocalAudioFiles: (files: FileList | File[]) => void;
}

export function FeedImportModal({
  subscriptions,
  onClose,
  onImportRssFeed,
  onImportOpmlFeeds,
  onImportLocalAudioFiles,
}: FeedImportModalProps) {
  const [tab, setTab] = useState<ImportTab>('rss');
  const [rssXml, setRssXml] = useState('');
  const [opmlXml, setOpmlXml] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const opmlFileRef = useRef<HTMLInputElement | null>(null);
  const audioFileRef = useRef<HTMLInputElement | null>(null);

  const handleParseRss = () => {
    setError(null);
    setStatusMessage(null);
    try {
      const parsed = parsePodcastRss(rssXml);
      onImportRssFeed(parsed);
      setStatusMessage(
        `Subscribed to "${parsed.title}" (${parsed.episodes.length} episode${parsed.episodes.length === 1 ? '' : 's'}).`,
      );
      setRssXml('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to parse Podcast RSS XML.');
    }
  };

  const handleParseOpml = () => {
    setError(null);
    setStatusMessage(null);
    try {
      const parsed = parseOpml(opmlXml);
      if (parsed.feeds.length === 0) {
        setError('OPML parsed cleanly, but no RSS podcast outlines with xmlUrl were found.');
        return;
      }
      onImportOpmlFeeds(parsed.feeds);
      setStatusMessage(`Imported ${parsed.feeds.length} podcast feed(s) from "${parsed.title}".`);
      setOpmlXml('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to parse OPML 2.0 XML.');
    }
  };

  const handleOpmlFileSelect = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setError(null);
    try {
      const text = await file.text();
      setOpmlXml(text);
    } catch {
      setError('Could not read the selected OPML file.');
    }
  };

  const handleExportOpml = () => {
    const xml = exportOpml(subscriptions);
    const blob = new Blob([xml], { type: 'text/x-opml+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'antennapod-subscriptions.opml';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setStatusMessage(`Exported ${subscriptions.length} subscriptions to OPML 2.0.`);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Import Podcast RSS, OPML 2.0, or Local Audio"
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
    >
      <div className="ap-card flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between border-b border-[var(--ap-border)] px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold text-[var(--ap-text)]">
              Add Podcast Feed, OPML 2.0 &amp; Local Audio
            </h2>
            <p className="text-xs text-[var(--ap-text-muted)]">
              Parse standard RSS 2.0 XML, import/export portable OPML 2.0 files, or load local audio offline.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close import dialog"
            className="rounded-lg p-1.5 text-[var(--ap-text-muted)] hover:bg-[var(--ap-surface-subtle)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-[var(--ap-border)] bg-[var(--ap-surface-subtle)] px-5 py-2">
          <button
            type="button"
            onClick={() => {
              setTab('rss');
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              tab === 'rss'
                ? 'bg-[var(--ap-surface)] text-[var(--ap-accent-strong)] shadow-xs'
                : 'text-[var(--ap-text-muted)] hover:text-[var(--ap-text)]'
            }`}
          >
            <Rss className="h-3.5 w-3.5" />
            <span>RSS 2.0 XML</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTab('opml');
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              tab === 'opml'
                ? 'bg-[var(--ap-surface)] text-[var(--ap-accent-strong)] shadow-xs'
                : 'text-[var(--ap-text-muted)] hover:text-[var(--ap-text)]'
            }`}
          >
            <FileCode2 className="h-3.5 w-3.5" />
            <span>OPML 2.0 Import / Export</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTab('audio');
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              tab === 'audio'
                ? 'bg-[var(--ap-surface)] text-[var(--ap-accent-strong)] shadow-xs'
                : 'text-[var(--ap-text-muted)] hover:text-[var(--ap-text)]'
            }`}
          >
            <FileAudio className="h-3.5 w-3.5" />
            <span>Local Audio</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          {error && (
            <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-300">
              {error}
            </div>
          )}
          {statusMessage && (
            <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
              {statusMessage}
            </div>
          )}

          {tab === 'rss' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-[var(--ap-text-secondary)]">
                  Paste Podcast RSS 2.0 XML (supports iTunes duration &amp; Podlove chapters)
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setRssXml(SAMPLE_PODCAST_RSS_XML);
                    setError(null);
                  }}
                  className="text-xs font-semibold text-[var(--ap-accent-strong)] hover:underline"
                >
                  Load sample RSS feed
                </button>
              </div>
              <textarea
                rows={10}
                value={rssXml}
                onChange={(e) => setRssXml(e.target.value)}
                placeholder="<rss version=&quot;2.0&quot;><channel>...</channel></rss>"
                className="w-full rounded-xl border border-[var(--ap-border)] bg-[var(--ap-surface-subtle)] p-3 font-mono text-xs text-[var(--ap-text)] outline-none focus:border-[var(--ap-accent)]"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleParseRss}
                  disabled={!rssXml.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--ap-accent)] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[var(--ap-accent-strong)] disabled:opacity-45"
                >
                  <Rss className="h-3.5 w-3.5" />
                  <span>Parse &amp; Subscribe</span>
                </button>
              </div>
            </div>
          )}

          {tab === 'opml' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--ap-border)] bg-[var(--ap-surface-subtle)] p-3.5">
                <div>
                  <div className="text-xs font-semibold text-[var(--ap-text)]">
                    Export Current Subscriptions ({subscriptions.length})
                  </div>
                  <div className="text-[11px] text-[var(--ap-text-muted)]">
                    Download standard OPML 2.0 XML compatible with AntennaPod Android &amp; any podcast client.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleExportOpml}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ap-border-strong)] bg-[var(--ap-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--ap-text)] transition hover:border-[var(--ap-accent)]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export .opml</span>
                </button>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-[var(--ap-text-secondary)]">
                    Import OPML 2.0 File or XML
                  </label>
                  <button
                    type="button"
                    onClick={() => opmlFileRef.current?.click()}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ap-accent-strong)] hover:underline"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Choose .opml file</span>
                  </button>
                  <input
                    ref={opmlFileRef}
                    type="file"
                    accept=".opml,.xml,text/xml,application/xml"
                    className="hidden"
                    onChange={(e) => {
                      void handleOpmlFileSelect(e.target.files);
                    }}
                  />
                </div>
                <textarea
                  rows={8}
                  value={opmlXml}
                  onChange={(e) => setOpmlXml(e.target.value)}
                  placeholder="<opml version=&quot;2.0&quot;><body><outline type=&quot;rss&quot; text=&quot;...&quot; xmlUrl=&quot;https://...&quot; /></body></opml>"
                  className="w-full rounded-xl border border-[var(--ap-border)] bg-[var(--ap-surface-subtle)] p-3 font-mono text-xs text-[var(--ap-text)] outline-none focus:border-[var(--ap-accent)]"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleParseOpml}
                    disabled={!opmlXml.trim()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--ap-accent)] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[var(--ap-accent-strong)] disabled:opacity-45"
                  >
                    <FileCode2 className="h-3.5 w-3.5" />
                    <span>Import OPML Feeds</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === 'audio' && (
            <div className="space-y-4">
              <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-[var(--ap-border-strong)] bg-[var(--ap-surface-subtle)] px-6 py-10 text-center">
                <FileAudio className="h-9 w-9 text-[var(--ap-accent)]" />
                <h3 className="mt-2.5 text-sm font-semibold text-[var(--ap-text)]">
                  Play Local Audio Offline
                </h3>
                <p className="mt-1 max-w-md text-xs text-[var(--ap-text-muted)]">
                  Select or drag-and-drop local <code>.mp3</code>, <code>.m4a</code>, <code>.ogg</code>, or{' '}
                  <code>.wav</code> podcast files anywhere onto AntennaPod. Audio stays on your device.
                </p>
                <button
                  type="button"
                  onClick={() => audioFileRef.current?.click()}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[var(--ap-accent)] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[var(--ap-accent-strong)]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Choose Audio Files</span>
                </button>
                <input
                  ref={audioFileRef}
                  type="file"
                  accept="audio/*,.mp3,.m4a,.ogg,.wav"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      onImportLocalAudioFiles(e.target.files);
                      setStatusMessage(`Loaded ${e.target.files.length} local audio file(s) into your Queue.`);
                    }
                  }}
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
