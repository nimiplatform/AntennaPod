import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  Bookmark,
  Check,
  CheckCircle2,
  Home,
  Inbox,
  ListOrdered,
  ListPlus,
  Moon,
  Play,
  Plus,
  Radio,
  Rss,
  Search,
  Sparkles,
  Sun,
  SunMoon,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  addEpisodeBookmark,
  addParsedRssFeed,
  advancePlaybackPosition,
  applyCommuteQueue,
  computeEpisodeProgress,
  computeListeningStats,
  computeRemainingSec,
  countTotalBookmarks,
  createLocalAudioEpisode,
  deleteEpisodeBookmark,
  dequeueEpisode,
  enqueueEpisode,
  formatDurationCompact,
  formatTime,
  getActiveChapter,
  getNextPlaybackSpeed,
  importOpmlFeeds,
  loadAntennaPodState,
  moveQueueItem,
  playSoftAudioCue,
  reorderQueue,
  saveAntennaPodState,
  saveEpisodeDigestAndBookmarks,
  seekEpisode,
  skipEpisode,
  SLEEP_TIMER_OPTIONS,
} from '@/core/podcasts';
import type { ParsedOpmlFeed, ParsedPodcastFeed } from '@/core/opml';
import type {
  AntennaPodState,
  NavSection,
  PodcastEpisode,
  SleepTimerMode,
  ThemePreference,
} from '@/core/types';
import { attachAntennaPodQueueProvider } from '@/nimi/queue-provider';
import { startPassiveNimiLifecycleObserver } from '@/nimi/runtime';
import type { EpisodeDigestResult } from '@/nimi/curator';
import { AiCuratorDrawer, type CuratorMode } from '@/components/AiCuratorDrawer';
import { AntennaPodMark, PodcastArtwork } from '@/components/AntennaPodMark';
import { EpisodeDetailPanel } from '@/components/EpisodeDetailPanel';
import { FeedImportModal } from '@/components/FeedImportModal';
import { PlayerBar } from '@/components/PlayerBar';
import { StatisticsView } from '@/components/StatisticsView';

const THEME_CYCLE: readonly ThemePreference[] = ['auto', 'light', 'dark'];

function formatRelativeDate(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '';
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export default function App() {
  const [state, setState] = useState<AntennaPodState>(() => loadAntennaPodState());
  const [nav, setNav] = useState<NavSection>('home');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPodcastId, setSelectedPodcastId] = useState<string | null>(null);
  const [inspectedEpisodeId, setInspectedEpisodeId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);
  const [showImportModal, setShowImportModal] = useState(false);
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [aiDrawerMode, setAiDrawerMode] = useState<CuratorMode>('digest');
  const [dragActive, setDragActive] = useState(false);
  const [dragQueueIdx, setDragQueueIdx] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const stateRef = useRef<AntennaPodState>(state);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    stateRef.current = state;
    saveAntennaPodState(state);
  }, [state]);

  // Apply theme preference cleanly without conflicting with surface_tone: auto
  useEffect(() => {
    const root = document.documentElement;
    if (state.theme === 'auto') {
      delete root.dataset.apTheme;
    } else {
      root.dataset.apTheme = state.theme;
    }
  }, [state.theme]);

  // Cleanup local object URLs on unmount
  useEffect(() => {
    return () => {
      for (const url of objectUrlsRef.current) {
        URL.revokeObjectURL(url);
      }
      objectUrlsRef.current = [];
    };
  }, []);

  // Passively attach Nimi lifecycle observer & cross-app queue provider
  useEffect(() => {
    const stopLifecycle = startPassiveNimiLifecycleObserver();
    const stopProvider = attachAntennaPodQueueProvider({
      readState: () => stateRef.current,
    });
    return () => {
      stopLifecycle();
      stopProvider();
    };
  }, []);

  const flashToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const podcastMap = useMemo(
    () => new Map(state.subscriptions.map((sub) => [sub.id, sub])),
    [state.subscriptions],
  );
  const episodeMap = useMemo(
    () => new Map(state.episodes.map((ep) => [ep.id, ep])),
    [state.episodes],
  );

  const activeEpisode = state.activeEpisodeId
    ? episodeMap.get(state.activeEpisodeId) ?? null
    : null;
  const activePodcast = activeEpisode ? podcastMap.get(activeEpisode.podcastId) ?? null : null;

  const inspectedEpisode = inspectedEpisodeId
    ? episodeMap.get(inspectedEpisodeId) ?? null
    : null;
  const inspectedPodcast = inspectedEpisode
    ? podcastMap.get(inspectedEpisode.podcastId) ?? null
    : null;

  const stats = useMemo(() => computeListeningStats(state), [state]);
  const totalBookmarks = useMemo(() => countTotalBookmarks(state), [state]);

  const queuedEpisodes = useMemo(
    () =>
      state.queueIds
        .map((id) => episodeMap.get(id))
        .filter((ep): ep is PodcastEpisode => Boolean(ep)),
    [state.queueIds, episodeMap],
  );

  const inboxEpisodes = useMemo(
    () =>
      state.episodes
        .filter((ep) => ep.inInbox && !ep.completed)
        .sort((a, b) => b.pubDate.localeCompare(a.pubDate)),
    [state.episodes],
  );

  const normalizedSearch = searchQuery.trim().toLowerCase();

  const matchesSearch = useCallback(
    (ep: PodcastEpisode) => {
      if (!normalizedSearch) return true;
      const pod = podcastMap.get(ep.podcastId);
      const hay = `${ep.title} ${ep.showNotes} ${pod?.title ?? ''} ${pod?.author ?? ''} ${pod?.category ?? ''}`.toLowerCase();
      return hay.includes(normalizedSearch);
    },
    [normalizedSearch, podcastMap],
  );

  const isHtmlAudioActive = Boolean(activeEpisode?.audioUrl);

  // Synchronize real HTML5 <audio> for imported local audio files
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !activeEpisode?.audioUrl) return;
    audio.playbackRate = state.playbackSpeed;
  }, [state.playbackSpeed, activeEpisode?.audioUrl]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!activeEpisode?.audioUrl) {
      if (audio.src && !audio.paused) {
        audio.pause();
      }
      return;
    }
    if (audio.src !== activeEpisode.audioUrl) {
      audio.src = activeEpisode.audioUrl;
      audio.currentTime = activeEpisode.positionSec;
    }
    audio.playbackRate = state.playbackSpeed;
    if (isPlaying) {
      void audio.play().catch(() => {
        setIsPlaying(false);
      });
    } else if (!audio.paused) {
      audio.pause();
    }
  }, [activeEpisode?.id, activeEpisode?.audioUrl, isPlaying, state.playbackSpeed]);

  // Simulated offline playback timer for built-in starter & RSS episodes without local audio blob
  useEffect(() => {
    if (!isPlaying || !activeEpisode || isHtmlAudioActive) return;

    const tickMs = 500;
    const timer = window.setInterval(() => {
      const currentSpeed = stateRef.current.playbackSpeed;
      const deltaSec = (tickMs / 1000) * currentSpeed;
      let shouldPause = false;

      setState((prev) => {
        const result = advancePlaybackPosition(prev, deltaSec);
        if (result.completedEpisodeId) {
          if (prev.sleepTimerMode === 'end-of-episode' || !result.advancedToEpisodeId) {
            shouldPause = true;
          }
          if (prev.sleepTimerMode === 'end-of-episode') {
            return { ...result.state, sleepTimerMode: 'off' };
          }
        }
        return result.state;
      });

      if (shouldPause) {
        setIsPlaying(false);
        setSleepRemainingSec(null);
      }
    }, tickMs);

    return () => window.clearInterval(timer);
  }, [isPlaying, activeEpisode?.id, isHtmlAudioActive]);

  // Sleep timer countdown
  useEffect(() => {
    if (!isPlaying || sleepRemainingSec === null) return;
    const timer = window.setInterval(() => {
      setSleepRemainingSec((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          setIsPlaying(false);
          setState((curr) => ({ ...curr, sleepTimerMode: 'off' }));
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isPlaying, sleepRemainingSec]);

  const handleTogglePlay = useCallback(() => {
    if (!activeEpisode) return;
    setIsPlaying((prev) => {
      const next = !prev;
      if (!activeEpisode.audioUrl) {
        playSoftAudioCue(next ? 'play' : 'pause');
      }
      return next;
    });
  }, [activeEpisode]);

  const handlePlayEpisode = useCallback(
    (episodeId: string, startSec?: number) => {
      const target = episodeMap.get(episodeId);
      if (!target) return;
      setState((prev) => {
        let next: AntennaPodState = {
          ...prev,
          activeEpisodeId: episodeId,
          queueIds: prev.queueIds.includes(episodeId)
            ? prev.queueIds
            : [episodeId, ...prev.queueIds],
          episodes: prev.episodes.map((ep) =>
            ep.id === episodeId ? { ...ep, inInbox: false } : ep,
          ),
        };
        if (startSec !== undefined) {
          next = seekEpisode(next, episodeId, startSec);
        }
        return next;
      });
      if (audioRef.current && target.audioUrl && startSec !== undefined) {
        audioRef.current.currentTime = startSec;
      }
      setIsPlaying(true);
      if (!target.audioUrl) {
        playSoftAudioCue('play');
      }
    },
    [episodeMap],
  );

  const handleSeek = useCallback(
    (targetSec: number) => {
      if (!activeEpisode) return;
      if (audioRef.current && activeEpisode.audioUrl) {
        audioRef.current.currentTime = targetSec;
      }
      setState((prev) => seekEpisode(prev, activeEpisode.id, targetSec));
    },
    [activeEpisode],
  );

  const handleSkip = useCallback(
    (deltaSec: number) => {
      if (!activeEpisode) return;
      if (audioRef.current && activeEpisode.audioUrl) {
        audioRef.current.currentTime = Math.max(
          0,
          Math.min(activeEpisode.durationSec, audioRef.current.currentTime + deltaSec),
        );
      }
      setState((prev) => skipEpisode(prev, activeEpisode.id, deltaSec));
    },
    [activeEpisode],
  );

  const handleNextInQueue = useCallback(() => {
    if (state.queueIds.length === 0) return;
    const currentIdx = activeEpisode ? state.queueIds.indexOf(activeEpisode.id) : -1;
    const nextId =
      currentIdx >= 0 && currentIdx + 1 < state.queueIds.length
        ? state.queueIds[currentIdx + 1]
        : state.queueIds[0];
    if (nextId && nextId !== activeEpisode?.id) {
      handlePlayEpisode(nextId);
    }
  }, [state.queueIds, activeEpisode, handlePlayEpisode]);

  const handleCycleSpeed = useCallback(() => {
    setState((prev) => ({
      ...prev,
      playbackSpeed: getNextPlaybackSpeed(prev.playbackSpeed),
    }));
  }, []);

  const handleSelectSleepTimer = useCallback((mode: SleepTimerMode) => {
    const opt = SLEEP_TIMER_OPTIONS.find((item) => item.mode === mode);
    setState((prev) => ({ ...prev, sleepTimerMode: mode }));
    setSleepRemainingSec(opt?.seconds ?? null);
  }, []);

  const handleQuickBookmark = useCallback(() => {
    if (!activeEpisode) return;
    const chapter = getActiveChapter(activeEpisode, activeEpisode.positionSec);
    setState((prev) =>
      addEpisodeBookmark(prev, activeEpisode.id, {
        timeSec: activeEpisode.positionSec,
        title: chapter
          ? `${chapter.title} (${formatTime(activeEpisode.positionSec)})`
          : `Bookmark at ${formatTime(activeEpisode.positionSec)}`,
        note: 'Captured from bottom player deck.',
      }),
    );
    playSoftAudioCue('bookmark');
    flashToast(`Saved bookmark at ${formatTime(activeEpisode.positionSec)}`);
  }, [activeEpisode, flashToast]);

  const handleAddBookmark = useCallback(
    (
      episodeId: string,
      input: { readonly timeSec: number; readonly title: string; readonly quote: string; readonly note: string },
    ) => {
      setState((prev) => addEpisodeBookmark(prev, episodeId, input));
      playSoftAudioCue('bookmark');
      flashToast(`Saved bookmark at ${formatTime(input.timeSec)}`);
    },
    [flashToast],
  );

  const handleDeleteBookmark = useCallback((episodeId: string, bookmarkId: string) => {
    setState((prev) => deleteEpisodeBookmark(prev, episodeId, bookmarkId));
  }, []);

  const handleToggleQueue = useCallback((episodeId: string, position: 'next' | 'end' = 'end') => {
    setState((prev) => {
      const exists = prev.queueIds.includes(episodeId);
      const nextQueueIds = exists
        ? dequeueEpisode(prev.queueIds, episodeId)
        : enqueueEpisode(prev.queueIds, episodeId, position);
      return {
        ...prev,
        queueIds: nextQueueIds,
        episodes: prev.episodes.map((ep) =>
          ep.id === episodeId && !exists ? { ...ep, inInbox: false } : ep,
        ),
      };
    });
  }, []);

  const handleToggleCompleted = useCallback((episodeId: string) => {
    setState((prev) => ({
      ...prev,
      queueIds: prev.queueIds.filter((id) => id !== episodeId),
      episodes: prev.episodes.map((ep) => {
        if (ep.id !== episodeId) return ep;
        const completed = !ep.completed;
        return {
          ...ep,
          completed,
          inInbox: false,
          positionSec: completed ? ep.durationSec : 0,
        };
      }),
    }));
  }, []);

  const handleDismissInbox = useCallback((episodeId: string) => {
    setState((prev) => ({
      ...prev,
      episodes: prev.episodes.map((ep) =>
        ep.id === episodeId ? { ...ep, inInbox: false } : ep,
      ),
    }));
  }, []);

  const handleMoveQueue = useCallback((episodeId: string, direction: 'up' | 'down') => {
    setState((prev) => ({
      ...prev,
      queueIds: moveQueueItem(prev.queueIds, episodeId, direction),
    }));
  }, []);

  const handleImportRssFeed = useCallback(
    (parsed: ParsedPodcastFeed) => {
      setState((prev) => addParsedRssFeed(prev, parsed).state);
      flashToast(`Subscribed to ${parsed.title}`);
    },
    [flashToast],
  );

  const handleImportOpmlFeeds = useCallback(
    (feeds: readonly ParsedOpmlFeed[]) => {
      let added = 0;
      setState((prev) => {
        const res = importOpmlFeeds(prev, feeds);
        added = res.addedCount;
        return res.state;
      });
      flashToast(
        added > 0
          ? `Imported ${added} new podcast subscription${added === 1 ? '' : 's'}`
          : 'All OPML feeds were already subscribed',
      );
    },
    [flashToast],
  );

  const handleImportLocalAudioFiles = useCallback(
    (fileList: FileList | File[]) => {
      const files = Array.from(fileList).filter(
        (file) =>
          file.type.startsWith('audio/') || /\.(mp3|m4a|ogg|wav|opus|flac)$/i.test(file.name),
      );
      if (files.length === 0) {
        flashToast('Please drop an .mp3, .m4a, .ogg, or .wav audio file.');
        return;
      }

      for (const file of files) {
        const objectUrl = URL.createObjectURL(file);
        objectUrlsRef.current.push(objectUrl);
        setState(
          (prev) =>
            createLocalAudioEpisode(prev, {
              fileName: file.name,
              objectUrl,
            }).state,
        );
      }
      setIsPlaying(true);
      flashToast(`Playing local audio: ${files[0].name}`);
    },
    [flashToast],
  );

  const handleSaveAiDigest = useCallback(
    (episodeId: string, digest: EpisodeDigestResult) => {
      setState((prev) =>
        saveEpisodeDigestAndBookmarks(prev, episodeId, {
          summary: digest.summary,
          takeaways: digest.takeaways,
          bookmarks: digest.bookmarks,
        }),
      );
      flashToast(
        `Saved digest & ${digest.bookmarks.length} bookmark${digest.bookmarks.length === 1 ? '' : 's'} to episode`,
      );
    },
    [flashToast],
  );

  const handleApplyCommuteQueue = useCallback(
    (episodeIds: readonly string[]) => {
      setState((prev) => applyCommuteQueue(prev, episodeIds));
      setNav('queue');
      flashToast(`Applied ${episodeIds.length} episodes to your Queue`);
    },
    [flashToast],
  );

  const handleCycleTheme = useCallback(() => {
    setState((prev) => {
      const idx = THEME_CYCLE.indexOf(prev.theme);
      const nextTheme = THEME_CYCLE[(idx + 1) % THEME_CYCLE.length];
      return { ...prev, theme: nextTheme };
    });
  }, []);

  const handleUnsubscribe = useCallback(
    (podcastId: string) => {
      const pod = podcastMap.get(podcastId);
      setState((prev) => {
        const removedIds = new Set(
          prev.episodes.filter((ep) => ep.podcastId === podcastId).map((ep) => ep.id),
        );
        const nextQueueIds = prev.queueIds.filter((id) => !removedIds.has(id));
        const nextActiveId =
          prev.activeEpisodeId && removedIds.has(prev.activeEpisodeId)
            ? nextQueueIds[0] ?? null
            : prev.activeEpisodeId;
        return {
          ...prev,
          subscriptions: prev.subscriptions.filter((s) => s.id !== podcastId),
          episodes: prev.episodes.filter((ep) => ep.podcastId !== podcastId),
          queueIds: nextQueueIds,
          activeEpisodeId: nextActiveId,
        };
      });
      if (selectedPodcastId === podcastId) {
        setSelectedPodcastId(null);
      }
      if (pod) {
        flashToast(`Unsubscribed from ${pod.title}`);
      }
    },
    [podcastMap, selectedPodcastId, flashToast],
  );

  const totalQueueRemainingSec = useMemo(
    () =>
      queuedEpisodes.reduce(
        (sum, ep) => sum + computeRemainingSec(ep, state.playbackSpeed),
        0,
      ),
    [queuedEpisodes, state.playbackSpeed],
  );

  const filteredQueue = useMemo(
    () => queuedEpisodes.filter(matchesSearch),
    [queuedEpisodes, matchesSearch],
  );

  const filteredInbox = useMemo(
    () => inboxEpisodes.filter(matchesSearch),
    [inboxEpisodes, matchesSearch],
  );

  const filteredSubscriptions = useMemo(() => {
    if (!normalizedSearch) return state.subscriptions;
    return state.subscriptions.filter((sub) =>
      `${sub.title} ${sub.author} ${sub.category} ${sub.description}`
        .toLowerCase()
        .includes(normalizedSearch),
    );
  }, [state.subscriptions, normalizedSearch]);

  const selectedPodcast = selectedPodcastId ? podcastMap.get(selectedPodcastId) ?? null : null;
  const selectedPodcastEpisodes = useMemo(
    () =>
      selectedPodcastId
        ? state.episodes
            .filter((ep) => ep.podcastId === selectedPodcastId && matchesSearch(ep))
            .sort((a, b) => b.pubDate.localeCompare(a.pubDate))
        : [],
    [state.episodes, selectedPodcastId, matchesSearch],
  );

  const hasNextInQueue = useMemo(() => {
    if (!activeEpisode || state.queueIds.length < 2) return false;
    const idx = state.queueIds.indexOf(activeEpisode.id);
    return idx >= 0 && idx + 1 < state.queueIds.length;
  }, [activeEpisode, state.queueIds]);

  const navItems: ReadonlyArray<{
    readonly id: NavSection;
    readonly label: string;
    readonly testId: string;
    readonly badge?: number;
    readonly icon: typeof Home;
  }> = [
    { id: 'home', label: 'Home', testId: 'ap-nav-home', icon: Home },
    {
      id: 'queue',
      label: 'Queue',
      testId: 'ap-nav-queue',
      badge: queuedEpisodes.length,
      icon: ListOrdered,
    },
    {
      id: 'inbox',
      label: 'Inbox',
      testId: 'ap-nav-inbox',
      badge: inboxEpisodes.length,
      icon: Inbox,
    },
    {
      id: 'subscriptions',
      label: 'Subscriptions',
      testId: 'ap-nav-subs',
      badge: state.subscriptions.length,
      icon: Radio,
    },
    { id: 'statistics', label: 'Statistics', testId: 'ap-nav-stats', icon: BarChart3 },
  ];

  return (
    <div
      className="flex h-full flex-col overflow-hidden bg-[var(--ap-bg)] text-[var(--ap-text)]"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setDragActive(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) {
          setDragActive(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragActive(false);
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          handleImportLocalAudioFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* Hidden HTML5 audio element for imported local audio files */}
      <audio
        ref={audioRef}
        className="hidden"
        onLoadedMetadata={(e) => {
          const duration = e.currentTarget.duration;
          if (activeEpisode && Number.isFinite(duration) && duration > 0) {
            setState((prev) => ({
              ...prev,
              episodes: prev.episodes.map((ep) =>
                ep.id === activeEpisode.id
                  ? { ...ep, durationSec: Math.round(duration) }
                  : ep,
              ),
            }));
          }
        }}
        onTimeUpdate={(e) => {
          if (!activeEpisode) return;
          const nextPos = Math.round(e.currentTarget.currentTime);
          setState((prev) => {
            const ep = prev.episodes.find((item) => item.id === activeEpisode.id);
            if (!ep || Math.abs(ep.positionSec - nextPos) < 1) return prev;
            const gained = nextPos > ep.positionSec ? Math.min(5, nextPos - ep.positionSec) : 0;
            return {
              ...prev,
              totalListenedSec: prev.totalListenedSec + gained,
              listeningByPodcastSec: {
                ...prev.listeningByPodcastSec,
                [ep.podcastId]: (prev.listeningByPodcastSec[ep.podcastId] ?? 0) + gained,
              },
              episodes: prev.episodes.map((item) =>
                item.id === activeEpisode.id ? { ...item, positionSec: nextPos } : item,
              ),
            };
          });
        }}
        onEnded={() => {
          if (!activeEpisode) return;
          const res = advancePlaybackPosition(stateRef.current, activeEpisode.durationSec);
          setState(res.state);
          if (!res.advancedToEpisodeId || stateRef.current.sleepTimerMode === 'end-of-episode') {
            setIsPlaying(false);
            setSleepRemainingSec(null);
          }
        }}
      />

      {/* Local audio drag-and-drop overlay */}
      {dragActive && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-sky-950/65 backdrop-blur-xs">
          <div className="rounded-2xl border-2 border-dashed border-sky-400 bg-[var(--ap-surface)] px-10 py-8 text-center shadow-2xl">
            <Upload className="mx-auto h-10 w-10 text-[var(--ap-accent)]" />
            <div className="mt-2 text-base font-bold text-[var(--ap-text)]">
              Drop Local Audio to Play in AntennaPod
            </div>
            <div className="mt-1 text-xs text-[var(--ap-text-muted)]">
              Supports .mp3, .m4a, .ogg, and .wav — played 100% offline in your browser
            </div>
          </div>
        </div>
      )}

      {/* Toast notification */}
      {toast && (
        <div
          role="status"
          className="fixed top-4 right-4 z-50 flex items-center gap-2 rounded-xl border border-[var(--ap-border-strong)] bg-[var(--ap-surface)] px-3.5 py-2 text-xs font-medium text-[var(--ap-text)] shadow-lg"
        >
          <Check className="h-3.5 w-3.5 text-emerald-500" />
          <span>{toast}</span>
        </div>
      )}

      {/* Main Workspace (Sidebar + Content + Optional Inspector) */}
      <div className="flex min-h-0 flex-1">
        {/* Left Navigation Rail */}
        <aside className="flex w-56 shrink-0 flex-col border-r border-[var(--ap-border)] bg-[var(--ap-surface)]">
          <div className="flex items-center gap-2.5 border-b border-[var(--ap-border)] px-4 py-3.5">
            <AntennaPodMark size={30} />
            <div className="min-w-0">
              <div className="truncate text-sm font-bold tracking-tight text-[var(--ap-text)]">
                AntennaPod
              </div>
              <div className="text-[11px] text-[var(--ap-text-muted)]">
                Independent Podcasts
              </div>
            </div>
          </div>

          <nav aria-label="Primary navigation" className="flex-1 space-y-1 p-2.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = nav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={item.testId}
                  onClick={() => {
                    setNav(item.id);
                    if (item.id !== 'subscriptions') setSelectedPodcastId(null);
                  }}
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-sm font-medium transition ${
                    active
                      ? 'bg-[var(--ap-accent-soft)] font-semibold text-[var(--ap-accent-strong)]'
                      : 'text-[var(--ap-text-secondary)] hover:bg-[var(--ap-surface-subtle)]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </span>
                  {item.badge !== undefined && (
                    <span
                      className={`ap-tabular rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        active
                          ? 'bg-[var(--ap-accent)] text-white'
                          : 'bg-[var(--ap-surface-subtle)] text-[var(--ap-text-muted)]'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Local-first RSS / OPML / Audio utility button */}
          <div className="border-t border-[var(--ap-border)] p-3">
            <button
              type="button"
              onClick={() => setShowImportModal(true)}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--ap-border-strong)] bg-[var(--ap-surface-subtle)] px-3 py-2 text-xs font-semibold text-[var(--ap-text)] transition hover:border-[var(--ap-accent)] hover:text-[var(--ap-accent-strong)]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>RSS / OPML / Audio</span>
            </button>
          </div>
        </aside>

        {/* Main Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Clean Top Toolbar */}
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ap-border)] bg-[var(--ap-surface)] px-5 py-3">
            <div className="relative min-w-[200px] flex-1 max-w-md">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--ap-text-muted)]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search episodes, shows, or notes…"
                aria-label="Search episodes and podcasts"
                className="w-full rounded-xl border border-[var(--ap-border)] bg-[var(--ap-surface-subtle)] py-1.5 pr-3 pl-9 text-xs text-[var(--ap-text)] outline-none transition focus:border-[var(--ap-accent)]"
              />
            </div>

            <div className="flex items-center gap-2">
              <span
                data-testid="ap-bookmark-count"
                className="ap-tabular inline-flex items-center gap-1.5 rounded-xl border border-[var(--ap-border)] bg-[var(--ap-surface-subtle)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ap-text-secondary)]"
              >
                <Bookmark className="h-3.5 w-3.5 text-[var(--ap-accent)]" />
                <span>
                  {totalBookmarks} {totalBookmarks === 1 ? 'bookmark' : 'bookmarks'}
                </span>
              </span>

              <button
                type="button"
                onClick={handleCycleTheme}
                title={`Theme: ${state.theme} (click to switch)`}
                aria-label={`Switch theme (current: ${state.theme})`}
                className="inline-flex items-center gap-1 rounded-xl border border-[var(--ap-border)] px-2.5 py-1.5 text-xs font-medium text-[var(--ap-text-secondary)] transition hover:bg-[var(--ap-surface-subtle)]"
              >
                {state.theme === 'dark' ? (
                  <Moon className="h-3.5 w-3.5" />
                ) : state.theme === 'light' ? (
                  <Sun className="h-3.5 w-3.5" />
                ) : (
                  <SunMoon className="h-3.5 w-3.5" />
                )}
                <span className="hidden capitalize sm:inline">{state.theme}</span>
              </button>

              <button
                type="button"
                data-testid="ap-open-ai-btn"
                onClick={() => {
                  setAiDrawerMode('digest');
                  setAiDrawerOpen((prev) => !prev);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--ap-accent)] px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[var(--ap-accent-strong)]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>AI Curator</span>
              </button>
            </div>
          </header>

          {/* Scrollable Content + Optional Right Episode Inspector */}
          <div className="flex min-h-0 flex-1 gap-4 overflow-hidden p-5">
            <main className="min-w-0 flex-1 overflow-y-auto pr-1">
              {/* HOME VIEW */}
              {nav === 'home' && (
                <div className="space-y-6">
                  {/* Continue Listening Hero */}
                  {activeEpisode && activePodcast && (
                    <section className="ap-card rounded-2xl p-5">
                      <div className="mb-3 flex items-center justify-between">
                        <span className="text-xs font-semibold tracking-wide text-[var(--ap-accent-strong)] uppercase">
                          Continue Listening
                        </span>
                        <span className="ap-tabular text-xs text-[var(--ap-text-muted)]">
                          {computeEpisodeProgress(activeEpisode)}% ·{' '}
                          {formatDurationCompact(
                            computeRemainingSec(activeEpisode, state.playbackSpeed),
                          )}{' '}
                          left at {state.playbackSpeed}x
                        </span>
                      </div>

                      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                        <PodcastArtwork
                          title={activePodcast.title}
                          color={activePodcast.artworkColor}
                          accent={activePodcast.artworkAccent}
                          glyph={activePodcast.artworkGlyph}
                          size={76}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-[var(--ap-text-muted)]">
                            {activePodcast.title} · {activePodcast.author}
                          </div>
                          <h1 className="mt-0.5 text-lg font-bold text-[var(--ap-text)]">
                            {activeEpisode.title}
                          </h1>
                          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--ap-text-secondary)]">
                            {activeEpisode.showNotes}
                          </p>
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={handleTogglePlay}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--ap-accent)] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[var(--ap-accent-strong)]"
                            >
                              <Play className="h-3.5 w-3.5" />
                              <span>{isPlaying ? 'Playing' : 'Resume Episode'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setInspectedEpisodeId(activeEpisode.id)}
                              className="rounded-xl border border-[var(--ap-border)] px-3 py-1.5 text-xs font-semibold text-[var(--ap-text-secondary)] transition hover:border-[var(--ap-accent)]"
                            >
                              Chapters &amp; Bookmarks ({activeEpisode.bookmarks.length})
                            </button>
                          </div>
                        </div>
                      </div>
                    </section>
                  )}

                  {/* Up Next in Queue */}
                  <section>
                    <div className="mb-3 flex items-center justify-between">
                      <h2 className="text-sm font-bold text-[var(--ap-text)]">
                        Up Next in Queue ({queuedEpisodes.length})
                      </h2>
                      <button
                        type="button"
                        onClick={() => setNav('queue')}
                        className="text-xs font-semibold text-[var(--ap-accent-strong)] hover:underline"
                      >
                        Manage Queue
                      </button>
                    </div>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {filteredQueue.slice(0, 4).map((ep, idx) => {
                        const pod = podcastMap.get(ep.podcastId);
                        if (!pod) return null;
                        return (
                          <div
                            key={ep.id}
                            className="ap-card flex items-center gap-3 rounded-xl p-3 transition hover:border-[var(--ap-accent)]"
                          >
                            <PodcastArtwork
                              title={pod.title}
                              color={pod.artworkColor}
                              accent={pod.artworkAccent}
                              glyph={pod.artworkGlyph}
                              size={48}
                            />
                            <div className="min-w-0 flex-1">
                              <button
                                type="button"
                                onClick={() => setInspectedEpisodeId(ep.id)}
                                className="block w-full truncate text-left text-xs font-semibold text-[var(--ap-text)] hover:text-[var(--ap-accent-strong)]"
                              >
                                {idx + 1}. {ep.title}
                              </button>
                              <div className="mt-0.5 truncate text-[11px] text-[var(--ap-text-muted)]">
                                {pod.title} · {formatDurationCompact(ep.durationSec)}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handlePlayEpisode(ep.id)}
                              aria-label={`Play ${ep.title}`}
                              className="rounded-full bg-[var(--ap-accent-soft)] p-2 text-[var(--ap-accent-strong)] transition hover:bg-[var(--ap-accent)] hover:text-white"
                            >
                              <Play className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </section>

                  {/* Fresh in Inbox */}
                  <section>
                    <div className="mb-3 flex items-center justify-between">
                      <h2 className="text-sm font-bold text-[var(--ap-text)]">
                        Fresh in Inbox ({inboxEpisodes.length})
                      </h2>
                      <button
                        type="button"
                        onClick={() => setNav('inbox')}
                        className="text-xs font-semibold text-[var(--ap-accent-strong)] hover:underline"
                      >
                        Open Inbox
                      </button>
                    </div>
                    <div className="space-y-2">
                      {filteredInbox.slice(0, 3).map((ep) => {
                        const pod = podcastMap.get(ep.podcastId);
                        if (!pod) return null;
                        return (
                          <div
                            key={ep.id}
                            className="ap-card flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5"
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <PodcastArtwork
                                title={pod.title}
                                color={pod.artworkColor}
                                accent={pod.artworkAccent}
                                glyph={pod.artworkGlyph}
                                size={40}
                              />
                              <div className="min-w-0">
                                <button
                                  type="button"
                                  onClick={() => setInspectedEpisodeId(ep.id)}
                                  className="block truncate text-left text-xs font-semibold text-[var(--ap-text)] hover:text-[var(--ap-accent-strong)]"
                                >
                                  {ep.title}
                                </button>
                                <div className="text-[11px] text-[var(--ap-text-muted)]">
                                  {pod.title} · {formatRelativeDate(ep.pubDate)} ·{' '}
                                  {formatDurationCompact(ep.durationSec)}
                                </div>
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleToggleQueue(ep.id, 'end')}
                                className="rounded-lg bg-[var(--ap-accent-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--ap-accent-strong)] transition hover:bg-[var(--ap-accent)] hover:text-white"
                              >
                                + Queue
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDismissInbox(ep.id)}
                                aria-label={`Dismiss ${ep.title} from inbox`}
                                className="rounded-lg p-1.5 text-[var(--ap-text-muted)] hover:bg-[var(--ap-surface-subtle)]"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>

                  {/* Subscribed Shows Row */}
                  <section>
                    <div className="mb-3 flex items-center justify-between">
                      <h2 className="text-sm font-bold text-[var(--ap-text)]">
                        Subscribed Podcasts ({state.subscriptions.length})
                      </h2>
                      <button
                        type="button"
                        onClick={() => setNav('subscriptions')}
                        className="text-xs font-semibold text-[var(--ap-accent-strong)] hover:underline"
                      >
                        View All
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                      {state.subscriptions.slice(0, 5).map((sub) => (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => {
                            setSelectedPodcastId(sub.id);
                            setNav('subscriptions');
                          }}
                          className="ap-card flex flex-col items-center rounded-xl p-3 text-center transition hover:border-[var(--ap-accent)]"
                        >
                          <PodcastArtwork
                            title={sub.title}
                            color={sub.artworkColor}
                            accent={sub.artworkAccent}
                            glyph={sub.artworkGlyph}
                            size={64}
                          />
                          <div className="mt-2 line-clamp-1 text-xs font-semibold text-[var(--ap-text)]">
                            {sub.title}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[var(--ap-text-muted)]">
                            {sub.category}
                          </div>
                        </button>
                      ))}
                    </div>
                  </section>
                </div>
              )}

              {/* QUEUE VIEW */}
              {nav === 'queue' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-xl font-bold text-[var(--ap-text)]">Queue</h2>
                      <p className="ap-tabular text-xs text-[var(--ap-text-muted)]">
                        {queuedEpisodes.length} episode{queuedEpisodes.length === 1 ? '' : 's'} ·{' '}
                        {formatDurationCompact(totalQueueRemainingSec)} remaining at{' '}
                        {state.playbackSpeed}x
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAiDrawerMode('commute');
                        setAiDrawerOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ap-accent)] bg-[var(--ap-accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--ap-accent-strong)] transition hover:opacity-90"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Build Commute Queue</span>
                    </button>
                  </div>

                  {filteredQueue.length === 0 ? (
                    <div className="ap-card rounded-2xl p-8 text-center text-sm text-[var(--ap-text-muted)]">
                      Your queue is empty. Add episodes from Inbox or Subscriptions to start listening.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {filteredQueue.map((ep, idx) => {
                        const pod = podcastMap.get(ep.podcastId);
                        if (!pod) return null;
                        const progress = computeEpisodeProgress(ep);
                        const isCurrent = state.activeEpisodeId === ep.id;
                        return (
                          <div
                            key={ep.id}
                            draggable
                            onDragStart={() => setDragQueueIdx(idx)}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={() => {
                              if (dragQueueIdx !== null && dragQueueIdx !== idx) {
                                setState((prev) => ({
                                  ...prev,
                                  queueIds: reorderQueue(prev.queueIds, dragQueueIdx, idx),
                                }));
                              }
                              setDragQueueIdx(null);
                            }}
                            className={`ap-card flex items-center gap-3 rounded-xl p-3 transition ${
                              isCurrent ? 'border-[var(--ap-accent)] ring-1 ring-[var(--ap-accent)]/30' : ''
                            }`}
                          >
                            <span className="ap-tabular w-5 text-center text-xs font-bold text-[var(--ap-text-muted)]">
                              {idx + 1}
                            </span>
                            <PodcastArtwork
                              title={pod.title}
                              color={pod.artworkColor}
                              accent={pod.artworkAccent}
                              glyph={pod.artworkGlyph}
                              size={48}
                            />
                            <div className="min-w-0 flex-1">
                              <button
                                type="button"
                                onClick={() => setInspectedEpisodeId(ep.id)}
                                className="block w-full truncate text-left text-sm font-semibold text-[var(--ap-text)] hover:text-[var(--ap-accent-strong)]"
                              >
                                {ep.title}
                              </button>
                              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[var(--ap-text-muted)]">
                                <span>{pod.title}</span>
                                <span>·</span>
                                <span className="ap-tabular">
                                  {formatTime(ep.positionSec)} / {formatTime(ep.durationSec)}
                                </span>
                                <span>·</span>
                                <span>{ep.chapters.length} ch</span>
                              </div>
                              <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-[var(--ap-surface-subtle)]">
                                <div
                                  className="h-full rounded-full bg-[var(--ap-accent)]"
                                  style={{ width: `${progress}%` }}
                                />
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handlePlayEpisode(ep.id)}
                                aria-label={`Play ${ep.title}`}
                                className="rounded-lg bg-[var(--ap-accent)] p-2 text-white transition hover:bg-[var(--ap-accent-strong)]"
                              >
                                <Play className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => handleMoveQueue(ep.id, 'up')}
                                aria-label={`Move ${ep.title} up in queue`}
                                className="rounded-lg p-1.5 text-[var(--ap-text-muted)] hover:bg-[var(--ap-surface-subtle)] disabled:opacity-30"
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === filteredQueue.length - 1}
                                onClick={() => handleMoveQueue(ep.id, 'down')}
                                aria-label={`Move ${ep.title} down in queue`}
                                className="rounded-lg p-1.5 text-[var(--ap-text-muted)] hover:bg-[var(--ap-surface-subtle)] disabled:opacity-30"
                              >
                                <ArrowDown className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleQueue(ep.id)}
                                aria-label={`Remove ${ep.title} from queue`}
                                className="rounded-lg p-1.5 text-[var(--ap-text-muted)] hover:bg-[var(--ap-surface-subtle)] hover:text-rose-500"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* INBOX VIEW */}
              {nav === 'inbox' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-xl font-bold text-[var(--ap-text)]">Inbox</h2>
                      <p className="text-xs text-[var(--ap-text-muted)]">
                        New episodes waiting for triage — queue what you want to hear, dismiss the rest.
                      </p>
                    </div>
                    <span className="ap-tabular rounded-full bg-[var(--ap-surface-subtle)] px-3 py-1 text-xs font-semibold text-[var(--ap-text-secondary)]">
                      {inboxEpisodes.length} new
                    </span>
                  </div>

                  {filteredInbox.length === 0 ? (
                    <div className="ap-card rounded-2xl p-8 text-center text-sm text-[var(--ap-text-muted)]">
                      Inbox zero! Every fresh episode has been triaged.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {filteredInbox.map((ep) => {
                        const pod = podcastMap.get(ep.podcastId);
                        if (!pod) return null;
                        return (
                          <div
                            key={ep.id}
                            className="ap-card flex flex-col gap-3 rounded-xl p-4 sm:flex-row sm:items-center"
                          >
                            <PodcastArtwork
                              title={pod.title}
                              color={pod.artworkColor}
                              accent={pod.artworkAccent}
                              glyph={pod.artworkGlyph}
                              size={52}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-semibold text-[var(--ap-accent-strong)]">
                                {pod.title} · {formatRelativeDate(ep.pubDate)}
                              </div>
                              <button
                                type="button"
                                onClick={() => setInspectedEpisodeId(ep.id)}
                                className="mt-0.5 block w-full text-left text-sm font-bold text-[var(--ap-text)] hover:text-[var(--ap-accent-strong)]"
                              >
                                {ep.title}
                              </button>
                              <p className="mt-1 line-clamp-2 text-xs text-[var(--ap-text-secondary)]">
                                {ep.showNotes}
                              </p>
                            </div>
                            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handlePlayEpisode(ep.id)}
                                className="inline-flex items-center gap-1 rounded-lg bg-[var(--ap-accent)] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[var(--ap-accent-strong)]"
                              >
                                <Play className="h-3.5 w-3.5" />
                                <span>Play</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleQueue(ep.id, 'end')}
                                className="inline-flex items-center gap-1 rounded-lg border border-[var(--ap-border)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ap-text-secondary)] hover:border-[var(--ap-accent)]"
                              >
                                <ListPlus className="h-3.5 w-3.5" />
                                <span>Queue</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleCompleted(ep.id)}
                                title="Mark as played"
                                aria-label={`Mark ${ep.title} played`}
                                className="rounded-lg border border-[var(--ap-border)] p-1.5 text-[var(--ap-text-muted)] hover:text-emerald-500"
                              >
                                <CheckCircle2 className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDismissInbox(ep.id)}
                                title="Dismiss from inbox"
                                aria-label={`Dismiss ${ep.title}`}
                                className="rounded-lg border border-[var(--ap-border)] p-1.5 text-[var(--ap-text-muted)] hover:text-rose-500"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* SUBSCRIPTIONS VIEW */}
              {nav === 'subscriptions' && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-xl font-bold text-[var(--ap-text)]">
                        {selectedPodcast ? selectedPodcast.title : 'Subscriptions'}
                      </h2>
                      <p className="text-xs text-[var(--ap-text-muted)]">
                        {selectedPodcast
                          ? `${selectedPodcast.author} · ${selectedPodcast.category}`
                          : `${state.subscriptions.length} independent podcast feeds · zero ads`}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {selectedPodcast && (
                        <button
                          type="button"
                          onClick={() => setSelectedPodcastId(null)}
                          className="rounded-xl border border-[var(--ap-border)] px-3 py-1.5 text-xs font-semibold text-[var(--ap-text-secondary)] hover:bg-[var(--ap-surface-subtle)]"
                        >
                          All Subscriptions
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setShowImportModal(true)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--ap-accent)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--ap-accent-strong)]"
                      >
                        <Rss className="h-3.5 w-3.5" />
                        <span>Add RSS / OPML</span>
                      </button>
                    </div>
                  </div>

                  {!selectedPodcast ? (
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {filteredSubscriptions.map((sub) => {
                        const subEps = state.episodes.filter((ep) => ep.podcastId === sub.id);
                        const unplayed = subEps.filter((ep) => !ep.completed).length;
                        return (
                          <div
                            key={sub.id}
                            className="ap-card flex flex-col justify-between rounded-2xl p-4 transition hover:border-[var(--ap-accent)]"
                          >
                            <div>
                              <div className="flex items-start gap-3">
                                <PodcastArtwork
                                  title={sub.title}
                                  color={sub.artworkColor}
                                  accent={sub.artworkAccent}
                                  glyph={sub.artworkGlyph}
                                  size={58}
                                />
                                <div className="min-w-0 flex-1">
                                  <button
                                    type="button"
                                    onClick={() => setSelectedPodcastId(sub.id)}
                                    className="block truncate text-left text-sm font-bold text-[var(--ap-text)] hover:text-[var(--ap-accent-strong)]"
                                  >
                                    {sub.title}
                                  </button>
                                  <div className="truncate text-xs text-[var(--ap-text-muted)]">
                                    {sub.author}
                                  </div>
                                  <span className="mt-1 inline-block rounded-full bg-[var(--ap-accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ap-accent-strong)]">
                                    {sub.category}
                                  </span>
                                </div>
                              </div>
                              <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-[var(--ap-text-secondary)]">
                                {sub.description}
                              </p>
                            </div>
                            <div className="mt-4 flex items-center justify-between border-t border-[var(--ap-border)] pt-3 text-xs">
                              <span className="ap-tabular text-[var(--ap-text-muted)]">
                                {subEps.length} episodes · {unplayed} unplayed
                              </span>
                              <button
                                type="button"
                                onClick={() => setSelectedPodcastId(sub.id)}
                                className="font-semibold text-[var(--ap-accent-strong)] hover:underline"
                              >
                                Browse
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="ap-card flex flex-wrap items-start justify-between gap-4 rounded-2xl p-4">
                        <div className="flex min-w-0 items-start gap-4">
                          <PodcastArtwork
                            title={selectedPodcast.title}
                            color={selectedPodcast.artworkColor}
                            accent={selectedPodcast.artworkAccent}
                            glyph={selectedPodcast.artworkGlyph}
                            size={72}
                          />
                          <div className="min-w-0 max-w-xl">
                            <p className="text-xs leading-relaxed text-[var(--ap-text-secondary)]">
                              {selectedPodcast.description}
                            </p>
                            <div className="mt-2 truncate font-mono text-[11px] text-[var(--ap-text-muted)]">
                              Feed: {selectedPodcast.feedUrl}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleUnsubscribe(selectedPodcast.id)}
                          className="rounded-lg border border-rose-500/35 px-3 py-1.5 text-xs font-semibold text-rose-500 hover:bg-rose-500/10"
                        >
                          Unsubscribe
                        </button>
                      </div>

                      <div className="space-y-2">
                        {selectedPodcastEpisodes.map((ep) => {
                          const isQueued = state.queueIds.includes(ep.id);
                          return (
                            <div
                              key={ep.id}
                              className="ap-card flex items-center justify-between gap-3 rounded-xl px-4 py-3"
                            >
                              <div className="min-w-0 flex-1">
                                <button
                                  type="button"
                                  onClick={() => setInspectedEpisodeId(ep.id)}
                                  className="block truncate text-left text-sm font-semibold text-[var(--ap-text)] hover:text-[var(--ap-accent-strong)]"
                                >
                                  {ep.title}
                                </button>
                                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[var(--ap-text-muted)]">
                                  <span>{formatRelativeDate(ep.pubDate)}</span>
                                  <span>·</span>
                                  <span className="ap-tabular">
                                    {formatDurationCompact(ep.durationSec)}
                                  </span>
                                  <span>·</span>
                                  <span>{ep.chapters.length} chapters</span>
                                  {ep.bookmarks.length > 0 && (
                                    <>
                                      <span>·</span>
                                      <span className="text-[var(--ap-accent-strong)]">
                                        {ep.bookmarks.length} bookmarks
                                      </span>
                                    </>
                                  )}
                                  {ep.completed && (
                                    <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-300">
                                      Played
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handlePlayEpisode(ep.id)}
                                  className="rounded-lg bg-[var(--ap-accent)] p-2 text-white hover:bg-[var(--ap-accent-strong)]"
                                  aria-label={`Play ${ep.title}`}
                                >
                                  <Play className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleQueue(ep.id, 'end')}
                                  className="rounded-lg border border-[var(--ap-border)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ap-text-secondary)] hover:border-[var(--ap-accent)]"
                                >
                                  {isQueued ? 'Queued' : '+ Queue'}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* STATISTICS VIEW */}
              {nav === 'statistics' && <StatisticsView stats={stats} />}
            </main>

            {/* Right Episode Detail Inspector */}
            {inspectedEpisode && inspectedPodcast && (
              <div className="hidden w-96 shrink-0 xl:block">
                <EpisodeDetailPanel
                  episode={inspectedEpisode}
                  podcast={inspectedPodcast}
                  isActive={state.activeEpisodeId === inspectedEpisode.id}
                  isQueued={state.queueIds.includes(inspectedEpisode.id)}
                  onClose={() => setInspectedEpisodeId(null)}
                  onPlayEpisode={handlePlayEpisode}
                  onToggleQueue={(id) => handleToggleQueue(id, 'end')}
                  onToggleCompleted={handleToggleCompleted}
                  onAddBookmark={handleAddBookmark}
                  onDeleteBookmark={handleDeleteBookmark}
                  onOpenAiDigest={(id) => {
                    setState((prev) => ({ ...prev, activeEpisodeId: id }));
                    setAiDrawerMode('digest');
                    setAiDrawerOpen(true);
                  }}
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Persistent Bottom Podcast Player Bar */}
      <PlayerBar
        episode={activeEpisode}
        podcast={activePodcast}
        isPlaying={isPlaying}
        playbackSpeed={state.playbackSpeed}
        sleepTimerMode={state.sleepTimerMode}
        sleepRemainingSec={sleepRemainingSec}
        hasNextInQueue={hasNextInQueue}
        onTogglePlay={handleTogglePlay}
        onSkip={handleSkip}
        onSeek={handleSeek}
        onNextInQueue={handleNextInQueue}
        onCycleSpeed={handleCycleSpeed}
        onSelectSleepTimer={handleSelectSleepTimer}
        onQuickBookmark={handleQuickBookmark}
        onInspectEpisode={(id) => setInspectedEpisodeId(id)}
      />

      {/* RSS 2.0 / OPML 2.0 / Local Audio Import Modal */}
      {showImportModal && (
        <FeedImportModal
          subscriptions={state.subscriptions}
          onClose={() => setShowImportModal(false)}
          onImportRssFeed={handleImportRssFeed}
          onImportOpmlFeeds={handleImportOpmlFeeds}
          onImportLocalAudioFiles={handleImportLocalAudioFiles}
        />
      )}

      {/* On-Demand AI Podcast Digest & Queue Curator Drawer */}
      {aiDrawerOpen && (
        <AiCuratorDrawer
          activeEpisode={activeEpisode}
          activePodcast={activePodcast}
          episodes={state.episodes}
          subscriptions={state.subscriptions}
          initialMode={aiDrawerMode}
          onClose={() => setAiDrawerOpen(false)}
          onSaveDigestAndBookmarks={handleSaveAiDigest}
          onApplyCommuteQueue={handleApplyCommuteQueue}
        />
      )}
    </div>
  );
}
