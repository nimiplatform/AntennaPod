import { describe, expect, it } from 'vitest';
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
  createStarterState,
  dequeueEpisode,
  enqueueEpisode,
  formatTime,
  getActiveChapter,
  getNextPlaybackSpeed,
  moveQueueItem,
  reorderQueue,
  saveEpisodeDigestAndBookmarks,
  skipEpisode,
} from '@/core/podcasts';
import { parsePodcastRss, SAMPLE_PODCAST_RSS_XML } from '@/core/opml';

describe('AntennaPod core podcasts, queue & statistics engine', () => {
  it('provides 5 rich starter podcasts and 14 episodes with chapters and transcripts', () => {
    const state = createStarterState();
    expect(state.subscriptions).toHaveLength(5);
    expect(state.episodes).toHaveLength(14);
    expect(state.queueIds).toHaveLength(4);
    expect(countTotalBookmarks(state)).toBe(4);

    for (const ep of state.episodes) {
      expect(ep.chapters.length).toBeGreaterThanOrEqual(3);
      expect(ep.showNotes.length).toBeGreaterThan(20);
      expect(ep.transcript.length).toBeGreaterThan(20);
    }
  });

  it('reorders, moves, enqueues, and dequeues episodes deterministically', () => {
    const initial = ['ep-1', 'ep-2', 'ep-3', 'ep-4'];

    expect(reorderQueue(initial, 0, 2)).toEqual(['ep-2', 'ep-3', 'ep-1', 'ep-4']);
    expect(moveQueueItem(initial, 'ep-3', 'up')).toEqual(['ep-1', 'ep-3', 'ep-2', 'ep-4']);
    expect(moveQueueItem(initial, 'ep-1', 'up')).toEqual(initial);
    expect(moveQueueItem(initial, 'ep-2', 'down')).toEqual(['ep-1', 'ep-3', 'ep-2', 'ep-4']);
    expect(enqueueEpisode(initial, 'ep-5', 'next')).toEqual(['ep-1', 'ep-5', 'ep-2', 'ep-3', 'ep-4']);
    expect(enqueueEpisode(initial, 'ep-5', 'end')).toEqual(['ep-1', 'ep-2', 'ep-3', 'ep-4', 'ep-5']);
    expect(dequeueEpisode(initial, 'ep-2')).toEqual(['ep-1', 'ep-3', 'ep-4']);
  });

  it('computes playback progress, speed-adjusted remaining time, active chapters, and auto-advance', () => {
    const state = createStarterState();
    const active = state.episodes.find((ep) => ep.id === 'ep-ss-42')!;

    expect(formatTime(1100)).toBe('18:20');
    expect(formatTime(3665)).toBe('1:01:05');
    expect(computeEpisodeProgress(active)).toBe(42);
    expect(computeRemainingSec(active, 2)).toBe(770);
    expect(getActiveChapter(active, 1100)?.title).toBe('Designing Zero-Spinner Media Controls');
    expect(getNextPlaybackSpeed(1.25)).toBe(1.5);
    expect(getNextPlaybackSpeed(2.5)).toBe(0.75);

    const skippedBack = skipEpisode(state, 'ep-ss-42', -15);
    expect(skippedBack.episodes.find((e) => e.id === 'ep-ss-42')?.positionSec).toBe(1085);

    const advanced = advancePlaybackPosition(state, 2000);
    expect(advanced.completedEpisodeId).toBe('ep-ss-42');
    expect(advanced.advancedToEpisodeId).toBe('ep-od-19');
    expect(advanced.state.activeEpisodeId).toBe('ep-od-19');
    expect(advanced.state.queueIds).not.toContain('ep-ss-42');
    expect(advanced.state.episodes.find((e) => e.id === 'ep-ss-42')?.completed).toBe(true);
    expect(advanced.state.totalListenedSec).toBeGreaterThan(state.totalListenedSec);
  });

  it('computes listening statistics with sorted top podcasts and accurate completion rate', () => {
    const state = createStarterState();
    const stats = computeListeningStats(state);

    expect(stats.subscriptionCount).toBe(5);
    expect(stats.totalEpisodes).toBe(14);
    expect(stats.completedCount).toBe(3);
    expect(stats.completionRatePercent).toBe(Math.round((3 / 14) * 100));
    expect(stats.totalHours).toBeGreaterThan(10);
    expect(stats.topPodcasts[0].podcastId).toBe('pod-systems-signals');
    expect(stats.topPodcasts[0].listenedSec).toBeGreaterThanOrEqual(
      stats.topPodcasts[1].listenedSec,
    );
  });

  it('adds manual bookmarks, saves AI digest bookmarks, creates local audio episodes, and applies commute queues', () => {
    let state = createStarterState();
    const initialBookmarks = countTotalBookmarks(state);

    state = addEpisodeBookmark(state, 'ep-ss-42', {
      timeSec: 1200,
      title: 'Zero spinner check',
      quote: 'Sub-millisecond local updates.',
    });
    expect(countTotalBookmarks(state)).toBe(initialBookmarks + 1);

    state = saveEpisodeDigestAndBookmarks(state, 'ep-ss-42', {
      summary: 'Local-first sync recap.',
      takeaways: ['Use HLCs for deterministic ordering', 'Export OPML freely'],
      bookmarks: [
        { timeSec: 500, title: 'HLC merge', quote: 'Merge cleanly offline.', note: 'Key pattern' },
        { timeSec: 1900, title: 'OPML portability', quote: 'Avoid lock-in.', note: 'Open schema' },
      ],
    });
    expect(countTotalBookmarks(state)).toBe(initialBookmarks + 3);
    expect(state.episodes.find((e) => e.id === 'ep-ss-42')?.digestNotes).toHaveLength(1);

    const parsedRss = parsePodcastRss(SAMPLE_PODCAST_RSS_XML);
    const afterRss = addParsedRssFeed(state, parsedRss);
    expect(afterRss.addedEpisodes).toBe(1);
    expect(afterRss.state.subscriptions).toHaveLength(6);

    const afterLocal = createLocalAudioEpisode(afterRss.state, {
      fileName: 'interview_cut.m4a',
      objectUrl: 'blob:local-test-1',
      durationSec: 950,
    });
    expect(afterLocal.state.activeEpisodeId).toBe(afterLocal.episodeId);
    expect(afterLocal.state.queueIds[0]).toBe(afterLocal.episodeId);

    const commuted = applyCommuteQueue(afterLocal.state, ['ep-op-54', 'ep-cl-12']);
    expect(commuted.queueIds.slice(0, 2)).toEqual(['ep-op-54', 'ep-cl-12']);
    expect(commuted.activeEpisodeId).toBe('ep-op-54');
  });
});
