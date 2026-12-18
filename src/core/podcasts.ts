import type { ParsedOpmlFeed, ParsedPodcastFeed } from './opml';
import type {
  AntennaPodState,
  ArtworkGlyph,
  EpisodeBookmark,
  EpisodeChapter,
  EpisodeDigestNote,
  ListeningStats,
  PodcastEpisode,
  PodcastSubscription,
  SleepTimerMode,
  TopPodcastStat,
} from './types';

export const ANTENNAPOD_STORAGE_KEY = 'antennapod.nimi.state.v1';

export const PLAYBACK_SPEEDS: readonly number[] = Object.freeze([
  0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5,
]);

export const SLEEP_TIMER_OPTIONS: readonly {
  readonly mode: SleepTimerMode;
  readonly label: string;
  readonly seconds: number | null;
}[] = Object.freeze([
  { mode: 'off', label: 'Off', seconds: null },
  { mode: '15m', label: '15 min', seconds: 15 * 60 },
  { mode: '30m', label: '30 min', seconds: 30 * 60 },
  { mode: '45m', label: '45 min', seconds: 45 * 60 },
  { mode: 'end-of-episode', label: 'End of episode', seconds: null },
]);

const PALETTE: readonly {
  readonly color: string;
  readonly accent: string;
  readonly glyph: ArtworkGlyph;
}[] = [
  { color: '#0ea5e9', accent: '#0369a1', glyph: 'radio' },
  { color: '#1d9bf0', accent: '#1d4ed8', glyph: 'orbit' },
  { color: '#0891b2', accent: '#155e75', glyph: 'lattice' },
  { color: '#2563eb', accent: '#1e3a8a', glyph: 'compass' },
  { color: '#0284c7', accent: '#0c4a6e', glyph: 'rss' },
];

export function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${hrs}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

export function formatDurationCompact(seconds: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.max(1, Math.round((safe % 3600) / 60));
  if (hrs > 0) {
    const remMins = Math.floor((safe % 3600) / 60);
    return remMins > 0 ? `${hrs}h ${remMins}m` : `${hrs}h`;
  }
  return `${mins}m`;
}

export function computeEpisodeProgress(episode: Pick<PodcastEpisode, 'positionSec' | 'durationSec' | 'completed'>): number {
  if (episode.completed) return 100;
  if (episode.durationSec <= 0) return 0;
  const pct = Math.round((Math.max(0, episode.positionSec) / episode.durationSec) * 100);
  return Math.max(0, Math.min(100, pct));
}

export function computeRemainingSec(
  episode: Pick<PodcastEpisode, 'positionSec' | 'durationSec' | 'completed'>,
  speed = 1,
): number {
  if (episode.completed) return 0;
  const rawRemaining = Math.max(0, episode.durationSec - Math.max(0, episode.positionSec));
  const safeSpeed = speed > 0 && Number.isFinite(speed) ? speed : 1;
  return Math.round(rawRemaining / safeSpeed);
}

export function getNextPlaybackSpeed(current: number): number {
  const idx = PLAYBACK_SPEEDS.findIndex((s) => Math.abs(s - current) < 0.01);
  if (idx === -1) return 1;
  return PLAYBACK_SPEEDS[(idx + 1) % PLAYBACK_SPEEDS.length];
}

export function getActiveChapter(
  episode: Pick<PodcastEpisode, 'chapters'>,
  timeSec: number,
): EpisodeChapter | null {
  if (episode.chapters.length === 0) return null;
  const safeTime = Math.max(0, timeSec);
  for (let i = episode.chapters.length - 1; i >= 0; i -= 1) {
    if (safeTime >= episode.chapters[i].startSec) {
      return episode.chapters[i];
    }
  }
  return episode.chapters[0];
}

export function reorderQueue(
  queueIds: readonly string[],
  fromIndex: number,
  toIndex: number,
): string[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= queueIds.length ||
    toIndex >= queueIds.length ||
    fromIndex === toIndex
  ) {
    return [...queueIds];
  }
  const next = [...queueIds];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function moveQueueItem(
  queueIds: readonly string[],
  episodeId: string,
  direction: 'up' | 'down',
): string[] {
  const idx = queueIds.indexOf(episodeId);
  if (idx === -1) return [...queueIds];
  const target = direction === 'up' ? idx - 1 : idx + 1;
  return reorderQueue(queueIds, idx, target);
}

export function enqueueEpisode(
  queueIds: readonly string[],
  episodeId: string,
  position: 'next' | 'end' = 'end',
): string[] {
  const filtered = queueIds.filter((id) => id !== episodeId);
  if (position === 'next') {
    if (filtered.length === 0) return [episodeId];
    return [filtered[0], episodeId, ...filtered.slice(1)];
  }
  return [...filtered, episodeId];
}

export function dequeueEpisode(queueIds: readonly string[], episodeId: string): string[] {
  return queueIds.filter((id) => id !== episodeId);
}

export function countTotalBookmarks(state: Pick<AntennaPodState, 'episodes'>): number {
  return state.episodes.reduce((sum, ep) => sum + ep.bookmarks.length, 0);
}

export function computeListeningStats(state: AntennaPodState): ListeningStats {
  const completedCount = state.episodes.filter((ep) => ep.completed).length;
  const totalEpisodes = state.episodes.length;
  const completionRatePercent =
    totalEpisodes > 0 ? Math.round((completedCount / totalEpisodes) * 100) : 0;

  const totalListenedSec = Math.max(
    state.totalListenedSec,
    Object.values(state.listeningByPodcastSec).reduce((acc, sec) => acc + sec, 0),
  );

  const topPodcasts: TopPodcastStat[] = state.subscriptions
    .map((sub) => {
      const subEpisodes = state.episodes.filter((ep) => ep.podcastId === sub.id);
      const listenedSec = state.listeningByPodcastSec[sub.id] ?? 0;
      const episodesCompleted = subEpisodes.filter((ep) => ep.completed).length;
      return {
        podcastId: sub.id,
        title: sub.title,
        category: sub.category,
        color: sub.artworkColor,
        listenedSec,
        hours: Number((listenedSec / 3600).toFixed(1)),
        episodesCompleted,
        totalEpisodes: subEpisodes.length,
        sharePercent:
          totalListenedSec > 0 ? Math.round((listenedSec / totalListenedSec) * 100) : 0,
      };
    })
    .sort((a, b) => b.listenedSec - a.listenedSec);

  return {
    totalListenedSec,
    totalHours: Number((totalListenedSec / 3600).toFixed(1)),
    completedCount,
    totalEpisodes,
    completionRatePercent,
    totalBookmarks: countTotalBookmarks(state),
    queuedCount: state.queueIds.length,
    inboxCount: state.episodes.filter((ep) => ep.inInbox && !ep.completed).length,
    subscriptionCount: state.subscriptions.length,
    topPodcasts,
  };
}

export function createStarterState(): AntennaPodState {
  const subscriptions: PodcastSubscription[] = [
    {
      id: 'pod-systems-signals',
      title: 'Systems & Signals',
      author: 'Nadia Okafor & Dev Patel',
      category: 'Technology',
      feedUrl: 'https://feeds.systemssignals.fm/rss.xml',
      siteUrl: 'https://systemssignals.fm',
      description:
        'Deep technical conversations on local-first software, distributed storage engines, and resilient client architecture.',
      artworkColor: '#0ea5e9',
      artworkAccent: '#0369a1',
      artworkGlyph: 'radio',
      subscribedAt: '2026-09-14T10:00:00.000Z',
      autoQueueNew: true,
    },
    {
      id: 'pod-orbital-dispatch',
      title: 'The Orbital Dispatch',
      author: 'Dr. Elena Vance',
      category: 'Science',
      feedUrl: 'https://orbitaldispatch.org/feed.xml',
      siteUrl: 'https://orbitaldispatch.org',
      description:
        'Planetary science, deep-space telemetry, and instrument design told directly by mission engineers.',
      artworkColor: '#1d9bf0',
      artworkAccent: '#1d4ed8',
      artworkGlyph: 'orbit',
      subscribedAt: '2026-10-02T14:30:00.000Z',
      autoQueueNew: true,
    },
    {
      id: 'pod-craft-lattice',
      title: 'Craft & Lattice',
      author: 'Kenji Takahashi',
      category: 'Design',
      feedUrl: 'https://craftandlattice.design/podcast.rss',
      siteUrl: 'https://craftandlattice.design',
      description:
        'Industrial design, calm interfaces, physical instruments, and the tactile details that outlast trends.',
      artworkColor: '#0891b2',
      artworkAccent: '#155e75',
      artworkGlyph: 'lattice',
      subscribedAt: '2026-10-19T09:15:00.000Z',
      autoQueueNew: false,
    },
    {
      id: 'pod-chronicles-invention',
      title: 'Chronicles of Invention',
      author: 'Clara Lindholm',
      category: 'History',
      feedUrl: 'https://chroniclesofinvention.net/rss',
      siteUrl: 'https://chroniclesofinvention.net',
      description:
        'Narrative histories of undersea cables, mechanical computers, and quiet breakthroughs that built the modern world.',
      artworkColor: '#2563eb',
      artworkAccent: '#1e3a8a',
      artworkGlyph: 'compass',
      subscribedAt: '2026-11-05T16:45:00.000Z',
      autoQueueNew: false,
    },
    {
      id: 'pod-open-protocol',
      title: 'Open Protocol Weekly',
      author: 'Samir Haddad & Tessa Novak',
      category: 'Open Web',
      feedUrl: 'https://openprotocolweekly.org/episodes.xml',
      siteUrl: 'https://openprotocolweekly.org',
      description:
        'Tracking RSS 2.0, Podcasting 2.0 chapters, OPML portability, and independent publishing tools free of walled gardens.',
      artworkColor: '#0284c7',
      artworkAccent: '#0c4a6e',
      artworkGlyph: 'rss',
      subscribedAt: '2026-11-21T11:20:00.000Z',
      autoQueueNew: true,
    },
  ];

  const episodes: PodcastEpisode[] = [
    // 1. Systems & Signals (3 episodes)
    {
      id: 'ep-ss-42',
      podcastId: 'pod-systems-signals',
      guid: 'ss-ep-42',
      title: 'Ep. 42 — Local-First Sync Without a Central Server',
      pubDate: '2026-12-16T08:00:00.000Z',
      durationSec: 2640, // 44m
      positionSec: 1100, // 18:20
      completed: false,
      inInbox: false,
      lastPlayedAt: '2026-12-18T19:15:00.000Z',
      showNotes:
        'Nadia and Dev unpack CRDT state merges, offline-first media players, and why keeping user data in local storage eliminates entire classes of latency and lock-in. Includes benchmarks comparing operation logs vs. state snapshots.',
      transcript:
        '[00:00] Welcome back to Systems & Signals. Today we ask what happens when the local device—not the cloud database—is the primary source of truth.\n[08:15] Hybrid logical clocks let two laptops merge queue edits cleanly even after a twelve-hour flight without Wi-Fi.\n[18:00] The biggest usability win of local-first apps is zero spinners: clicking play, reordering a podcast queue, or saving a bookmark commits in under a millisecond.\n[31:20] Portable export formats like OPML 2.0 and JSON snapshots ensure users never feel trapped inside a single vendor.',
      chapters: [
        { id: 'ss42-c1', title: 'Why Local-First Feels Instant', startSec: 0, endSec: 495, summary: 'Comparing local disk writes to network round trips.' },
        { id: 'ss42-c2', title: 'Hybrid Logical Clocks & Conflict Merges', startSec: 495, endSec: 1080, summary: 'Deterministic ordering across offline devices.' },
        { id: 'ss42-c3', title: 'Designing Zero-Spinner Media Controls', startSec: 1080, endSec: 1880, summary: 'Optimistic local state for queues and bookmarks.' },
        { id: 'ss42-c4', title: 'Portability with Open Export Formats', startSec: 1880, endSec: 2640, summary: 'Why OPML and plain schemas preserve user freedom.' },
      ],
      bookmarks: [
        {
          id: 'bm-ss42-1',
          episodeId: 'ep-ss-42',
          timeSec: 495,
          title: 'Hybrid Logical Clocks for offline edits',
          quote: 'Hybrid logical clocks let two devices merge queue edits cleanly after a twelve-hour flight.',
          note: 'Revisit HLC tie-breaking rules for multi-device queue sync.',
          chapterTitle: 'Hybrid Logical Clocks & Conflict Merges',
          createdAt: '2026-12-18T18:40:00.000Z',
          source: 'manual',
        },
        {
          id: 'bm-ss42-2',
          episodeId: 'ep-ss-42',
          timeSec: 1080,
          title: 'Sub-millisecond local interactions',
          quote: 'Clicking play or saving a bookmark should commit in under a millisecond.',
          note: 'Core principle for responsive desktop & web audio tools.',
          chapterTitle: 'Designing Zero-Spinner Media Controls',
          createdAt: '2026-12-18T19:10:00.000Z',
          source: 'manual',
        },
      ],
      digestNotes: [],
    },
    {
      id: 'ep-ss-41',
      podcastId: 'pod-systems-signals',
      guid: 'ss-ep-41',
      title: 'Ep. 41 — SQLite WAL Mode & Edge Cache Architectures',
      pubDate: '2026-12-09T08:00:00.000Z',
      durationSec: 2280, // 38m
      positionSec: 2280,
      completed: true,
      inInbox: false,
      lastPlayedAt: '2026-12-12T21:00:00.000Z',
      showNotes:
        'A practical tour through Write-Ahead Logging in SQLite, concurrent reader isolation, checkpoint tuning, and why single-file databases dominate embedded and desktop apps.',
      transcript:
        '[00:00] SQLite ships inside every phone, browser, and satellite ground station.\n[12:40] Switching from rollback journal to WAL mode lets readers stream undisturbed while a writer appends frames.\n[26:10] Always bound your WAL checkpoint intervals so long-running read snapshots never bloat disk usage.',
      chapters: [
        { id: 'ss41-c1', title: 'Rollback Journals vs WAL', startSec: 0, endSec: 760 },
        { id: 'ss41-c2', title: 'Concurrent Readers & Isolation', startSec: 760, endSec: 1570 },
        { id: 'ss41-c3', title: 'Checkpoint Tuning in Production', startSec: 1570, endSec: 2280 },
      ],
      bookmarks: [
        {
          id: 'bm-ss41-1',
          episodeId: 'ep-ss-41',
          timeSec: 760,
          title: 'WAL concurrent reader guarantee',
          quote: 'WAL mode lets readers stream undisturbed while a writer appends frames.',
          note: 'Enable PRAGMA journal_mode=WAL on local indexes.',
          chapterTitle: 'Concurrent Readers & Isolation',
          createdAt: '2026-12-12T20:30:00.000Z',
          source: 'manual',
        },
      ],
      digestNotes: [],
    },
    {
      id: 'ep-ss-43',
      podcastId: 'pod-systems-signals',
      guid: 'ss-ep-43',
      title: 'Ep. 43 — Deterministic Simulation Testing for Distributed Queues',
      pubDate: '2026-12-18T07:30:00.000Z',
      durationSec: 2460, // 41m
      positionSec: 0,
      completed: false,
      inInbox: true,
      showNotes:
        'How injecting deterministic clocks, packet drops, and disk fsync faults uncovers race conditions in minutes instead of months in production.',
      transcript:
        '[00:00] Flaky integration tests destroy confidence; deterministic seeds turn rare distributed bugs into reproducible unit tests.\n[11:30] Simulating ten years of simulated uptime in a four-minute CI run.\n[25:00] Designing state machines so every external side effect passes through a mockable boundary.',
      chapters: [
        { id: 'ss43-c1', title: 'Why Flaky Tests Hide Real Bugs', startSec: 0, endSec: 690 },
        { id: 'ss43-c2', title: 'Virtual Clocks & Seeded Fault Injection', startSec: 690, endSec: 1500 },
        { id: 'ss43-c3', title: 'Isolating Side Effects at the Boundary', startSec: 1500, endSec: 2460 },
      ],
      bookmarks: [],
      digestNotes: [],
    },

    // 2. The Orbital Dispatch (3 episodes)
    {
      id: 'ep-od-19',
      podcastId: 'pod-orbital-dispatch',
      guid: 'od-ep-19',
      title: 'Ep. 19 — Mapping Subsurface Oceans on Europa',
      pubDate: '2026-12-15T12:00:00.000Z',
      durationSec: 2160, // 36m
      positionSec: 360, // 06:00
      completed: false,
      inInbox: false,
      lastPlayedAt: '2026-12-17T08:45:00.000Z',
      showNotes:
        'Ice-penetrating radar, magnetometer induction signatures, and how spacecraft navigate Jupiter’s radiation belts during low-altitude flybys.',
      transcript:
        '[00:00] Beneath Europa’s fractured ice shell lies a salty global ocean holding twice the water of Earth.\n[09:40] Dual-frequency radar separates shallow brine pockets from the deep ice-water boundary.\n[22:15] Radiation vaults machined from titanium shield flight electronics during each 49-flyby campaign.',
      chapters: [
        { id: 'od19-c1', title: 'Europa’s Fractured Ice Shell', startSec: 0, endSec: 580 },
        { id: 'od19-c2', title: 'Dual-Frequency Ice-Penetrating Radar', startSec: 580, endSec: 1335 },
        { id: 'od19-c3', title: 'Surviving Jupiter’s Radiation Belt', startSec: 1335, endSec: 1800 },
        { id: 'od19-c4', title: 'Plume Sampling & Astrobiology', startSec: 1800, endSec: 2160 },
      ],
      bookmarks: [
        {
          id: 'bm-od19-1',
          episodeId: 'ep-od-19',
          timeSec: 580,
          title: 'Brine pocket radar signatures',
          quote: 'Dual-frequency radar separates shallow brine pockets from the deep ice-water boundary.',
          note: 'Great analogy for multi-band signal separation.',
          chapterTitle: 'Dual-Frequency Ice-Penetrating Radar',
          createdAt: '2026-12-17T08:40:00.000Z',
          source: 'manual',
        },
      ],
      digestNotes: [],
    },
    {
      id: 'ep-od-18',
      podcastId: 'pod-orbital-dispatch',
      guid: 'od-ep-18',
      title: 'Ep. 18 — Optical Laser Relays Across Deep Space',
      pubDate: '2026-12-06T12:00:00.000Z',
      durationSec: 1920, // 32m
      positionSec: 1920,
      completed: true,
      inInbox: false,
      lastPlayedAt: '2026-12-10T17:20:00.000Z',
      showNotes:
        'Transitioning from X-band radio dishes to near-infrared photon-counting lasers increases interplanetary bandwidth by 10x to 100x.',
      transcript:
        '[00:00] Pointing a narrow laser beam across 200 million kilometers is like hitting a dime from ten miles away.\n[11:00] Superconducting nanowire detectors count individual photons arriving through Earth’s turbulent atmosphere.',
      chapters: [
        { id: 'od18-c1', title: 'Limits of Deep-Space Radio', startSec: 0, endSec: 660 },
        { id: 'od18-c2', title: 'Photon-Counting Ground Receivers', startSec: 660, endSec: 1320 },
        { id: 'od18-c3', title: 'Weather Diversity Across Observatories', startSec: 1320, endSec: 1920 },
      ],
      bookmarks: [],
      digestNotes: [],
    },
    {
      id: 'ep-od-20',
      podcastId: 'pod-orbital-dispatch',
      guid: 'od-ep-20',
      title: 'Ep. 20 — Why Lagrange Point Telescopes Need Origami Sunshields',
      pubDate: '2026-12-18T11:00:00.000Z',
      durationSec: 1740, // 29m
      positionSec: 0,
      completed: false,
      inInbox: true,
      showNotes:
        'Passive cryogenic cooling at L2: five tennis-court-sized Kapton membranes drop temperatures from 380 K down to 40 K without liquid helium.',
      transcript:
        '[00:00] Infrared astronomy demands mirrors colder than liquid nitrogen.\n[08:30] Five tensioned Kapton layers radiate heat out the sides so the cold side stays near 40 Kelvin passively.',
      chapters: [
        { id: 'od20-c1', title: 'Thermal Physics at Sun-Earth L2', startSec: 0, endSec: 510 },
        { id: 'od20-c2', title: 'Five-Layer Kapton Deployment', startSec: 510, endSec: 1180 },
        { id: 'od20-c3', title: 'Next-Generation Habitable Worlds Observatories', startSec: 1180, endSec: 1740 },
      ],
      bookmarks: [],
      digestNotes: [],
    },

    // 3. Craft & Lattice (3 episodes)
    {
      id: 'ep-cl-11',
      podcastId: 'pod-craft-lattice',
      guid: 'cl-ep-11',
      title: 'Ep. 11 — Tactile Knobs, Braun Radios & Calm Software',
      pubDate: '2026-12-14T15:00:00.000Z',
      durationSec: 1680, // 28m
      positionSec: 0,
      completed: false,
      inInbox: false,
      showNotes:
        'What Dieter Rams’s 1960s pocket radios teach modern audio apps about restraint, crisp typographic hierarchy, and zero-noise chrome.',
      transcript:
        '[00:00] A great radio disappears the moment your station locks in.\n[09:20] Color should signal function—play state, active progress, or alert—rather than decorate every panel.\n[18:45] Respecting the listener’s attention means never stacking promotional banners above playback controls.',
      chapters: [
        { id: 'cl11-c1', title: 'Lessons from the Braun T3 Pocket Radio', startSec: 0, endSec: 560 },
        { id: 'cl11-c2', title: 'Functional Color vs Visual Noise', startSec: 560, endSec: 1125 },
        { id: 'cl11-c3', title: 'Calm Interfaces for Daily Media Tools', startSec: 1125, endSec: 1680 },
      ],
      bookmarks: [],
      digestNotes: [],
    },
    {
      id: 'ep-cl-10',
      podcastId: 'pod-craft-lattice',
      guid: 'cl-ep-10',
      title: 'Ep. 10 — Typography That Survives Low-Contrast E-Ink',
      pubDate: '2026-12-03T15:00:00.000Z',
      durationSec: 1860, // 31m
      positionSec: 1860,
      completed: true,
      inInbox: false,
      lastPlayedAt: '2026-12-08T22:10:00.000Z',
      showNotes:
        'Open counters, tabular numerals for audio timestamps, and why high-legibility humanist sans faces shine in both bright sunlight and dark mode.',
      transcript:
        '[00:00] Tabular numerals prevent timecodes from jittering horizontally every second during playback.\n[14:00] Generous x-height and distinct glyphs make scanning episode titles effortless at a glance.',
      chapters: [
        { id: 'cl10-c1', title: 'Tabular Numerals for Timers & Scrubbers', startSec: 0, endSec: 600 },
        { id: 'cl10-c2', title: 'Dark & Light Surface Contrast Ratios', startSec: 600, endSec: 1260 },
        { id: 'cl10-c3', title: 'Micro-Typography in Dense Lists', startSec: 1260, endSec: 1860 },
      ],
      bookmarks: [],
      digestNotes: [],
    },
    {
      id: 'ep-cl-12',
      podcastId: 'pod-craft-lattice',
      guid: 'cl-ep-12',
      title: 'Ep. 12 — Designing Audio Controls You Can Use Eyes-Closed',
      pubDate: '2026-12-17T16:00:00.000Z',
      durationSec: 1440, // 24m
      positionSec: 0,
      completed: false,
      inInbox: true,
      showNotes:
        'Asymmetric skip intervals (-15s back, +30s forward), forgiving hit targets, chapter snap zones, and keyboard shortcuts for commuters.',
      transcript:
        '[00:00] Why podcast apps settle on -15 seconds backward and +30 seconds forward: replaying one missed sentence versus skipping an intro block.\n[10:30] Predictable spatial anchors let muscle memory take over on a morning walk.',
      chapters: [
        { id: 'cl12-c1', title: 'Why -15s / +30s Became Universal', startSec: 0, endSec: 480 },
        { id: 'cl12-c2', title: 'Spatial Memory & Sleep Timers', startSec: 480, endSec: 960 },
        { id: 'cl12-c3', title: 'Accessible Keyboard & Screen-Reader Audio UX', startSec: 960, endSec: 1440 },
      ],
      bookmarks: [],
      digestNotes: [],
    },

    // 4. Chronicles of Invention (3 episodes)
    {
      id: 'ep-ci-07',
      podcastId: 'pod-chronicles-invention',
      guid: 'ci-ep-07',
      title: 'Ep. 07 — The Atlantic Telegraph Cable of 1866',
      pubDate: '2026-12-13T10:00:00.000Z',
      durationSec: 2820, // 47m
      positionSec: 0,
      completed: false,
      inInbox: false,
      showNotes:
        'How William Thomson’s mirror galvanometer rescued transatlantic telegraphy after the disastrous 1858 insulation burnout.',
      transcript:
        '[00:00] Before 1866, news between London and New York traveled at the speed of a steamship—ten days across the Atlantic.\n[14:20] Driving 2,000 volts down the 1858 cable fried its gutta-percha insulation; Thomson realized gentler current paired with a sensitive mirror galvanometer solved dispersion.\n[33:10] Grappling a broken wire two miles beneath the ocean floor in mid-Atlantic.',
      chapters: [
        { id: 'ci07-c1', title: 'Steamship Latency & The 1858 Failure', startSec: 0, endSec: 860 },
        { id: 'ci07-c2', title: 'Lord Kelvin’s Mirror Galvanometer', startSec: 860, endSec: 1620 },
        { id: 'ci07-c3', title: 'SS Great Eastern & Mid-Ocean Grappling', startSec: 1620, endSec: 2300 },
        { id: 'ci07-c4', title: 'First Reliable Transatlantic Messages', startSec: 2300, endSec: 2820 },
      ],
      bookmarks: [],
      digestNotes: [],
    },
    {
      id: 'ep-ci-06',
      podcastId: 'pod-chronicles-invention',
      guid: 'ci-ep-06',
      title: 'Ep. 06 — Mechanical Tide Predictors & Analog Computing',
      pubDate: '2026-11-28T10:00:00.000Z',
      durationSec: 2340, // 39m
      positionSec: 620,
      completed: false,
      inInbox: false,
      showNotes:
        'Brass pulleys, Fourier harmonic gears, and how a single continuous wire summed 37 astronomical tide components in real time.',
      transcript:
        '[00:00] Long before silicon, brass harmonic analyzers traced an entire year of harbor tides onto a paper roll in four hours.',
      chapters: [
        { id: 'ci06-c1', title: 'Fourier Harmonics in Brass Gears', startSec: 0, endSec: 780 },
        { id: 'ci06-c2', title: 'Pulleys That Sum Sine Waves', startSec: 780, endSec: 1560 },
        { id: 'ci06-c3', title: 'Legacy in Modern Signal Processing', startSec: 1560, endSec: 2340 },
      ],
      bookmarks: [],
      digestNotes: [],
    },
    {
      id: 'ep-ci-08',
      podcastId: 'pod-chronicles-invention',
      guid: 'ci-ep-08',
      title: 'Ep. 08 — How Magnetic Tape Reshaped Radio Journalism',
      pubDate: '2026-12-18T09:00:00.000Z',
      durationSec: 2040, // 34m
      positionSec: 0,
      completed: false,
      inInbox: true,
      showNotes:
        'From live-only studio broadcasts to portable reel-to-reel field recorders and razor-blade splice editing that birthed narrative audio.',
      transcript:
        '[00:00] Before magnetic tape, radio had almost no editing—if an interview ran long, it aired live or not at all.\n[12:15] Razor blades and splicing blocks let producers weave ambient street audio directly with voice narration.',
      chapters: [
        { id: 'ci08-c1', title: 'The Live-Only Radio Era', startSec: 0, endSec: 680 },
        { id: 'ci08-c2', title: 'Portable Nagra Recorders & Splice Editing', startSec: 680, endSec: 1400 },
        { id: 'ci08-c3', title: 'Direct Line from Tape to Modern Podcasts', startSec: 1400, endSec: 2040 },
      ],
      bookmarks: [],
      digestNotes: [],
    },

    // 5. Open Protocol Weekly (2 episodes)
    {
      id: 'ep-op-54',
      podcastId: 'pod-open-protocol',
      guid: 'op-ep-54',
      title: 'Ep. 54 — RSS 2.0, Podcasting 2.0 Chapters & Independent Feeds',
      pubDate: '2026-12-18T06:00:00.000Z',
      durationSec: 1560, // 26m
      positionSec: 0,
      completed: false,
      inInbox: true,
      showNotes:
        'Why an open XML feed from 2002 still powers millions of independent shows—and how Podlove chapters and transcripts extend RSS without breaking old players.',
      transcript:
        '[00:00] Podcasting remains one of the few mass media ecosystems where any creator can publish an XML file and reach every listener directly.\n[08:40] Namespaced extensions like psc:chapters and podcast:transcript enrich modern clients while remaining 100% backwards-compatible.\n[18:10] Independent open-source managers like AntennaPod keep the open feed ecosystem thriving without tracking pixels.',
      chapters: [
        { id: 'op54-c1', title: 'Why RSS 2.0 Endured for Two Decades', startSec: 0, endSec: 520 },
        { id: 'op54-c2', title: 'Podlove Chapters & Transcript Tags', startSec: 520, endSec: 1090 },
        { id: 'op54-c3', title: 'Zero-Ad Open-Source Podcast Clients', startSec: 1090, endSec: 1560 },
      ],
      bookmarks: [],
      digestNotes: [],
    },
    {
      id: 'ep-op-53',
      podcastId: 'pod-open-protocol',
      guid: 'op-ep-53',
      title: 'Ep. 53 — Zero-Ad Listener Funding & OPML Portability',
      pubDate: '2026-12-11T06:00:00.000Z',
      durationSec: 1320, // 22m
      positionSec: 0,
      completed: false,
      inInbox: false,
      showNotes:
        'Moving your entire subscription graph between apps in two seconds with OPML 2.0, and how listener-supported shows thrive without surveillance ads.',
      transcript:
        '[00:00] OPML is the golden parachute of podcast listening—your subscriptions belong to you, never to an algorithm.',
      chapters: [
        { id: 'op53-c1', title: 'OPML 2.0 Portability in Practice', startSec: 0, endSec: 460 },
        { id: 'op53-c2', title: 'Direct Listener Patronage Models', startSec: 460, endSec: 920 },
        { id: 'op53-c3', title: 'Privacy-First Listening Statistics', startSec: 920, endSec: 1320 },
      ],
      bookmarks: [],
      digestNotes: [],
    },
  ];

  const listeningByPodcastSec: Record<string, number> = {
    'pod-systems-signals': 14_220, // 3.95h
    'pod-orbital-dispatch': 10_440, // 2.9h
    'pod-craft-lattice': 7_560, // 2.1h
    'pod-chronicles-invention': 6_480, // 1.8h
    'pod-open-protocol': 3_780, // 1.05h
  };

  return {
    schemaVersion: 1,
    subscriptions,
    episodes,
    queueIds: ['ep-ss-42', 'ep-od-19', 'ep-cl-11', 'ep-ci-07'],
    activeEpisodeId: 'ep-ss-42',
    playbackSpeed: 1.25,
    sleepTimerMode: 'off',
    theme: 'auto',
    totalListenedSec: Object.values(listeningByPodcastSec).reduce((a, b) => a + b, 0),
    listeningByPodcastSec,
    updatedAt: '2026-12-18T19:15:00.000Z',
  };
}

export function loadAntennaPodState(): AntennaPodState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createStarterState();
  }
  try {
    const raw = window.localStorage.getItem(ANTENNAPOD_STORAGE_KEY);
    if (!raw) return createStarterState();
    const parsed = JSON.parse(raw) as Partial<AntennaPodState>;
    if (
      !parsed ||
      parsed.schemaVersion !== 1 ||
      !Array.isArray(parsed.subscriptions) ||
      !Array.isArray(parsed.episodes) ||
      !Array.isArray(parsed.queueIds)
    ) {
      return createStarterState();
    }
    const starter = createStarterState();
    return {
      schemaVersion: 1,
      subscriptions: parsed.subscriptions,
      episodes: parsed.episodes,
      queueIds: parsed.queueIds,
      activeEpisodeId:
        typeof parsed.activeEpisodeId === 'string'
          ? parsed.activeEpisodeId
          : parsed.queueIds[0] ?? parsed.episodes[0]?.id ?? null,
      playbackSpeed:
        typeof parsed.playbackSpeed === 'number' &&
        Number.isFinite(parsed.playbackSpeed) &&
        parsed.playbackSpeed >= 0.5 &&
        parsed.playbackSpeed <= 3
          ? parsed.playbackSpeed
          : starter.playbackSpeed,
      sleepTimerMode:
        parsed.sleepTimerMode === 'off' ||
        parsed.sleepTimerMode === '15m' ||
        parsed.sleepTimerMode === '30m' ||
        parsed.sleepTimerMode === '45m' ||
        parsed.sleepTimerMode === 'end-of-episode'
          ? parsed.sleepTimerMode
          : 'off',
      theme:
        parsed.theme === 'auto' || parsed.theme === 'light' || parsed.theme === 'dark'
          ? parsed.theme
          : 'auto',
      totalListenedSec:
        typeof parsed.totalListenedSec === 'number' && Number.isFinite(parsed.totalListenedSec)
          ? Math.max(0, parsed.totalListenedSec)
          : starter.totalListenedSec,
      listeningByPodcastSec:
        parsed.listeningByPodcastSec && typeof parsed.listeningByPodcastSec === 'object'
          ? parsed.listeningByPodcastSec
          : starter.listeningByPodcastSec,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return createStarterState();
  }
}

export function saveAntennaPodState(state: AntennaPodState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    // Strip ephemeral blob: URLs before persisting so reloads never retain dead object URLs
    const serializable: AntennaPodState = {
      ...state,
      episodes: state.episodes.map((ep) =>
        ep.audioUrl?.startsWith('blob:') ? { ...ep, audioUrl: undefined } : ep,
      ),
    };
    window.localStorage.setItem(ANTENNAPOD_STORAGE_KEY, JSON.stringify(serializable));
  } catch {
    // Best-effort local persistence when storage quota is unavailable.
  }
}

export function seekEpisode(
  state: AntennaPodState,
  episodeId: string,
  targetSec: number,
): AntennaPodState {
  const now = new Date().toISOString();
  return {
    ...state,
    updatedAt: now,
    episodes: state.episodes.map((ep) => {
      if (ep.id !== episodeId) return ep;
      const clamped = Math.max(0, Math.min(ep.durationSec, Math.round(targetSec)));
      const completed = ep.durationSec > 0 && clamped >= ep.durationSec;
      return {
        ...ep,
        positionSec: clamped,
        completed,
        inInbox: false,
        lastPlayedAt: now,
      };
    }),
  };
}

export function skipEpisode(
  state: AntennaPodState,
  episodeId: string,
  deltaSec: number,
): AntennaPodState {
  const ep = state.episodes.find((item) => item.id === episodeId);
  if (!ep) return state;
  return seekEpisode(state, episodeId, ep.positionSec + deltaSec);
}

export function advancePlaybackPosition(
  state: AntennaPodState,
  deltaSec: number,
): {
  readonly state: AntennaPodState;
  readonly completedEpisodeId: string | null;
  readonly advancedToEpisodeId: string | null;
} {
  if (!state.activeEpisodeId || deltaSec <= 0) {
    return { state, completedEpisodeId: null, advancedToEpisodeId: null };
  }
  const active = state.episodes.find((ep) => ep.id === state.activeEpisodeId);
  if (!active) {
    return { state, completedEpisodeId: null, advancedToEpisodeId: null };
  }

  const now = new Date().toISOString();
  const nextPos = Math.min(active.durationSec, active.positionSec + deltaSec);
  const reachedEnd = active.durationSec > 0 && nextPos >= active.durationSec;
  const listenedGain = Math.max(0, nextPos - active.positionSec);

  const nextListeningByPodcast = {
    ...state.listeningByPodcastSec,
    [active.podcastId]: (state.listeningByPodcastSec[active.podcastId] ?? 0) + listenedGain,
  };

  let nextQueueIds = [...state.queueIds];
  let nextActiveId: string | null = state.activeEpisodeId;
  let advancedToEpisodeId: string | null = null;

  if (reachedEnd) {
    const currentQueueIdx = nextQueueIds.indexOf(active.id);
    if (currentQueueIdx !== -1) {
      nextQueueIds.splice(currentQueueIdx, 1);
      if (nextQueueIds.length > 0) {
        nextActiveId = nextQueueIds[Math.min(currentQueueIdx, nextQueueIds.length - 1)];
        advancedToEpisodeId = nextActiveId;
      }
    }
  }

  const nextState: AntennaPodState = {
    ...state,
    updatedAt: now,
    totalListenedSec: state.totalListenedSec + listenedGain,
    listeningByPodcastSec: nextListeningByPodcast,
    queueIds: nextQueueIds,
    activeEpisodeId: nextActiveId,
    episodes: state.episodes.map((ep) =>
      ep.id === active.id
        ? {
            ...ep,
            positionSec: Math.round(nextPos),
            completed: reachedEnd ? true : ep.completed,
            inInbox: false,
            lastPlayedAt: now,
          }
        : ep,
    ),
  };

  return {
    state: nextState,
    completedEpisodeId: reachedEnd ? active.id : null,
    advancedToEpisodeId,
  };
}

export function addEpisodeBookmark(
  state: AntennaPodState,
  episodeId: string,
  input: {
    readonly timeSec: number;
    readonly title: string;
    readonly quote?: string;
    readonly note?: string;
    readonly chapterTitle?: string;
    readonly source?: 'manual' | 'ai-curator';
  },
): AntennaPodState {
  const now = new Date().toISOString();
  return {
    ...state,
    updatedAt: now,
    episodes: state.episodes.map((ep) => {
      if (ep.id !== episodeId) return ep;
      const safeTime = Math.max(0, Math.min(ep.durationSec || input.timeSec, Math.round(input.timeSec)));
      const chapter = input.chapterTitle || getActiveChapter(ep, safeTime)?.title;
      const bm: EpisodeBookmark = {
        id: `bm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        episodeId: ep.id,
        timeSec: safeTime,
        title: input.title.trim() || `Bookmark at ${formatTime(safeTime)}`,
        quote: (input.quote ?? '').trim(),
        note: (input.note ?? '').trim(),
        ...(chapter ? { chapterTitle: chapter } : {}),
        createdAt: now,
        source: input.source ?? 'manual',
      };
      const sorted = [...ep.bookmarks, bm].sort((a, b) => a.timeSec - b.timeSec);
      return { ...ep, bookmarks: sorted };
    }),
  };
}

export function deleteEpisodeBookmark(
  state: AntennaPodState,
  episodeId: string,
  bookmarkId: string,
): AntennaPodState {
  const now = new Date().toISOString();
  return {
    ...state,
    updatedAt: now,
    episodes: state.episodes.map((ep) =>
      ep.id === episodeId
        ? { ...ep, bookmarks: ep.bookmarks.filter((b) => b.id !== bookmarkId) }
        : ep,
    ),
  };
}

export function saveEpisodeDigestAndBookmarks(
  state: AntennaPodState,
  episodeId: string,
  input: {
    readonly summary: string;
    readonly takeaways: readonly string[];
    readonly bookmarks: readonly {
      readonly timeSec: number;
      readonly title: string;
      readonly quote: string;
      readonly note: string;
      readonly chapterTitle?: string;
    }[];
  },
): AntennaPodState {
  const now = new Date().toISOString();
  return {
    ...state,
    updatedAt: now,
    episodes: state.episodes.map((ep) => {
      if (ep.id !== episodeId) return ep;
      const digest: EpisodeDigestNote = {
        id: `digest-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        summary: input.summary.trim(),
        takeaways: input.takeaways.map((t) => t.trim()).filter(Boolean),
        createdAt: now,
      };
      const newBookmarks: EpisodeBookmark[] = input.bookmarks.map((bm, idx) => {
        const safeTime = Math.max(
          0,
          Math.min(ep.durationSec || bm.timeSec, Math.round(bm.timeSec)),
        );
        const chapter = bm.chapterTitle || getActiveChapter(ep, safeTime)?.title;
        return {
          id: `bm-ai-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
          episodeId: ep.id,
          timeSec: safeTime,
          title: bm.title.trim() || `Key Takeaway ${idx + 1}`,
          quote: bm.quote.trim(),
          note: bm.note.trim(),
          ...(chapter ? { chapterTitle: chapter } : {}),
          createdAt: now,
          source: 'ai-curator',
        };
      });

      return {
        ...ep,
        digestNotes: [digest, ...ep.digestNotes],
        bookmarks: [...ep.bookmarks, ...newBookmarks].sort((a, b) => a.timeSec - b.timeSec),
      };
    }),
  };
}

export function applyCommuteQueue(
  state: AntennaPodState,
  selectedEpisodeIds: readonly string[],
): AntennaPodState {
  const validIds = selectedEpisodeIds.filter((id) =>
    state.episodes.some((ep) => ep.id === id),
  );
  if (validIds.length === 0) return state;

  const remaining = state.queueIds.filter((id) => !validIds.includes(id));
  const nextQueueIds = [...validIds, ...remaining];
  const now = new Date().toISOString();

  return {
    ...state,
    updatedAt: now,
    queueIds: nextQueueIds,
    activeEpisodeId: validIds[0],
    episodes: state.episodes.map((ep) =>
      validIds.includes(ep.id) ? { ...ep, inInbox: false } : ep,
    ),
  };
}

export function addParsedRssFeed(
  state: AntennaPodState,
  parsed: ParsedPodcastFeed,
): { readonly state: AntennaPodState; readonly podcastId: string; readonly addedEpisodes: number } {
  const now = new Date().toISOString();
  const existing = state.subscriptions.find(
    (sub) => sub.feedUrl.toLowerCase() === parsed.feedUrl.toLowerCase(),
  );

  const palette = PALETTE[state.subscriptions.length % PALETTE.length];
  const podcastId =
    existing?.id ?? `pod-rss-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  const nextSubscriptions = existing
    ? state.subscriptions
    : [
        {
          id: podcastId,
          title: parsed.title,
          author: parsed.author,
          category: parsed.category,
          feedUrl: parsed.feedUrl,
          ...(parsed.siteUrl ? { siteUrl: parsed.siteUrl } : {}),
          description: parsed.description,
          artworkColor: palette.color,
          artworkAccent: palette.accent,
          artworkGlyph: palette.glyph,
          subscribedAt: now,
          autoQueueNew: false,
        },
        ...state.subscriptions,
      ];

  const existingGuids = new Set(
    state.episodes
      .filter((ep) => ep.podcastId === podcastId)
      .map((ep) => ep.guid ?? ep.title.toLowerCase()),
  );

  const newEpisodes: PodcastEpisode[] = [];
  for (let i = 0; i < parsed.episodes.length; i += 1) {
    const item = parsed.episodes[i];
    if (existingGuids.has(item.guid)) continue;
    const epId = `ep-rss-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`;
    newEpisodes.push({
      id: epId,
      podcastId,
      guid: item.guid,
      title: item.title,
      pubDate: item.pubDate,
      durationSec: item.durationSec,
      positionSec: 0,
      completed: false,
      inInbox: true,
      showNotes: item.showNotes,
      transcript: item.showNotes,
      chapters: item.chapters,
      bookmarks: [],
      digestNotes: [],
      ...(item.audioUrl ? { audioUrl: item.audioUrl } : {}),
    });
  }

  return {
    podcastId,
    addedEpisodes: newEpisodes.length,
    state: {
      ...state,
      updatedAt: now,
      subscriptions: nextSubscriptions,
      episodes: [...newEpisodes, ...state.episodes],
    },
  };
}

export function importOpmlFeeds(
  state: AntennaPodState,
  feeds: readonly ParsedOpmlFeed[],
): { readonly state: AntennaPodState; readonly addedCount: number } {
  const now = new Date().toISOString();
  const existingUrls = new Set(state.subscriptions.map((s) => s.feedUrl.toLowerCase()));
  const newSubs: PodcastSubscription[] = [];
  const newEpisodes: PodcastEpisode[] = [];

  for (let i = 0; i < feeds.length; i += 1) {
    const feed = feeds[i];
    if (existingUrls.has(feed.xmlUrl.toLowerCase())) continue;
    existingUrls.add(feed.xmlUrl.toLowerCase());
    const palette = PALETTE[(state.subscriptions.length + newSubs.length) % PALETTE.length];
    const podcastId = `pod-opml-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`;
    newSubs.push({
      id: podcastId,
      title: feed.title,
      author: feed.category ? `${feed.category} Feed` : 'OPML Import',
      category: feed.category || 'Imported',
      feedUrl: feed.xmlUrl,
      ...(feed.htmlUrl ? { siteUrl: feed.htmlUrl } : {}),
      description: feed.description || `Imported via OPML 2.0 (${feed.xmlUrl}).`,
      artworkColor: palette.color,
      artworkAccent: palette.accent,
      artworkGlyph: palette.glyph,
      subscribedAt: now,
      autoQueueNew: false,
    });
    newEpisodes.push({
      id: `ep-opml-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
      podcastId,
      title: `${feed.title} — Imported Feed Preview`,
      pubDate: now,
      durationSec: 1800,
      positionSec: 0,
      completed: false,
      inInbox: true,
      showNotes: `Subscribed via OPML 2.0 from ${feed.xmlUrl}. Paste this podcast's RSS XML anytime to load full episode metadata and chapters.`,
      transcript: `Subscribed via OPML 2.0 from ${feed.xmlUrl}.`,
      chapters: [
        { id: `opml-ch-${i}-1`, title: 'Opening Segment', startSec: 0, endSec: 600 },
        { id: `opml-ch-${i}-2`, title: 'Main Discussion', startSec: 600, endSec: 1350 },
        { id: `opml-ch-${i}-3`, title: 'Closing Notes', startSec: 1350, endSec: 1800 },
      ],
      bookmarks: [],
      digestNotes: [],
    });
  }

  if (newSubs.length === 0) {
    return { state, addedCount: 0 };
  }

  return {
    addedCount: newSubs.length,
    state: {
      ...state,
      updatedAt: now,
      subscriptions: [...newSubs, ...state.subscriptions],
      episodes: [...newEpisodes, ...state.episodes],
    },
  };
}

export function createLocalAudioEpisode(
  state: AntennaPodState,
  input: {
    readonly fileName: string;
    readonly objectUrl: string;
    readonly durationSec?: number;
  },
): { readonly state: AntennaPodState; readonly episodeId: string } {
  const now = new Date().toISOString();
  const localPodId = 'pod-local-files';
  const hasLocalPod = state.subscriptions.some((s) => s.id === localPodId);
  const cleanTitle = input.fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || input.fileName;
  const durationSec = Math.max(60, Math.round(input.durationSec ?? 1800));
  const episodeId = `ep-local-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;

  const subscriptions = hasLocalPod
    ? state.subscriptions
    : [
        {
          id: localPodId,
          title: 'Local Audio Imports',
          author: 'Local Device Files',
          category: 'Local Audio',
          feedUrl: 'local://antennapod/imports',
          description:
            'Local .mp3, .m4a, .ogg, and .wav audio files dropped directly into AntennaPod for offline playback.',
          artworkColor: '#0284c7',
          artworkAccent: '#1e3a8a',
          artworkGlyph: 'audio' as ArtworkGlyph,
          subscribedAt: now,
          autoQueueNew: true,
        },
        ...state.subscriptions,
      ];

  const episode: PodcastEpisode = {
    id: episodeId,
    podcastId: localPodId,
    title: cleanTitle,
    pubDate: now,
    durationSec,
    positionSec: 0,
    completed: false,
    inInbox: false,
    showNotes: `Local audio file "${input.fileName}" loaded directly in your browser. Playback never leaves your device.`,
    transcript: `Local audio track: ${cleanTitle}.`,
    chapters: [
      { id: `${episodeId}-c1`, title: 'Start', startSec: 0, endSec: Math.round(durationSec / 2) },
      {
        id: `${episodeId}-c2`,
        title: 'Second Half',
        startSec: Math.round(durationSec / 2),
        endSec: durationSec,
      },
    ],
    bookmarks: [],
    digestNotes: [],
    audioUrl: input.objectUrl,
    isLocalFile: true,
    localFileName: input.fileName,
    lastPlayedAt: now,
  };

  return {
    episodeId,
    state: {
      ...state,
      updatedAt: now,
      subscriptions,
      episodes: [episode, ...state.episodes],
      queueIds: [episodeId, ...state.queueIds.filter((id) => id !== episodeId)],
      activeEpisodeId: episodeId,
    },
  };
}

/**
 * Emits a subtle, optional Web Audio confirmation tone when starting or pausing
 * simulated starter episodes so offline playback gives crisp tactile audio feedback.
 */
export function playSoftAudioCue(kind: 'play' | 'pause' | 'bookmark'): void {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;
  try {
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const baseFreq = kind === 'play' ? 523.25 : kind === 'bookmark' ? 659.25 : 392;
    osc.frequency.setValueAtTime(baseFreq, ctx.currentTime);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.035, ctx.currentTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.15);
    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 220);
  } catch {
    // Ignore autoplay or headless AudioContext restrictions.
  }
}
