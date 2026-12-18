export type NavSection = 'home' | 'queue' | 'inbox' | 'subscriptions' | 'statistics';

export type SleepTimerMode = 'off' | '15m' | '30m' | '45m' | 'end-of-episode';

export type ThemePreference = 'auto' | 'light' | 'dark';

export type ArtworkGlyph = 'radio' | 'orbit' | 'lattice' | 'compass' | 'rss' | 'audio';

export interface EpisodeChapter {
  readonly id: string;
  readonly title: string;
  readonly startSec: number;
  readonly endSec: number;
  readonly summary?: string;
}

export interface EpisodeBookmark {
  readonly id: string;
  readonly episodeId: string;
  readonly timeSec: number;
  readonly title: string;
  readonly quote: string;
  readonly note: string;
  readonly chapterTitle?: string;
  readonly createdAt: string;
  readonly source: 'manual' | 'ai-curator';
}

export interface EpisodeDigestNote {
  readonly id: string;
  readonly summary: string;
  readonly takeaways: readonly string[];
  readonly createdAt: string;
}

export interface PodcastSubscription {
  readonly id: string;
  readonly title: string;
  readonly author: string;
  readonly category: string;
  readonly feedUrl: string;
  readonly siteUrl?: string;
  readonly description: string;
  readonly artworkColor: string;
  readonly artworkAccent: string;
  readonly artworkGlyph: ArtworkGlyph;
  readonly subscribedAt: string;
  readonly autoQueueNew: boolean;
}

export interface PodcastEpisode {
  readonly id: string;
  readonly podcastId: string;
  readonly guid?: string;
  readonly title: string;
  readonly pubDate: string;
  readonly durationSec: number;
  readonly positionSec: number;
  readonly completed: boolean;
  readonly inInbox: boolean;
  readonly showNotes: string;
  readonly transcript: string;
  readonly chapters: readonly EpisodeChapter[];
  readonly bookmarks: readonly EpisodeBookmark[];
  readonly digestNotes: readonly EpisodeDigestNote[];
  readonly audioUrl?: string;
  readonly isLocalFile?: boolean;
  readonly localFileName?: string;
  readonly lastPlayedAt?: string;
}

export interface AntennaPodState {
  readonly schemaVersion: 1;
  readonly subscriptions: readonly PodcastSubscription[];
  readonly episodes: readonly PodcastEpisode[];
  readonly queueIds: readonly string[];
  readonly activeEpisodeId: string | null;
  readonly playbackSpeed: number;
  readonly sleepTimerMode: SleepTimerMode;
  readonly theme: ThemePreference;
  readonly totalListenedSec: number;
  readonly listeningByPodcastSec: Readonly<Record<string, number>>;
  readonly updatedAt: string;
}

export interface TopPodcastStat {
  readonly podcastId: string;
  readonly title: string;
  readonly category: string;
  readonly color: string;
  readonly listenedSec: number;
  readonly hours: number;
  readonly episodesCompleted: number;
  readonly totalEpisodes: number;
  readonly sharePercent: number;
}

export interface ListeningStats {
  readonly totalListenedSec: number;
  readonly totalHours: number;
  readonly completedCount: number;
  readonly totalEpisodes: number;
  readonly completionRatePercent: number;
  readonly totalBookmarks: number;
  readonly queuedCount: number;
  readonly inboxCount: number;
  readonly subscriptionCount: number;
  readonly topPodcasts: readonly TopPodcastStat[];
}
