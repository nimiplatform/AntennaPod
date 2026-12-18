import { describe, expect, it, vi } from 'vitest';
import type { NimiLocalAppTextTurnEvent } from '@nimiplatform/sdk/app';
import { createStarterState } from '@/core/podcasts';
import {
  CURATOR_MAX_TOKENS,
  extractFencedJson,
  parseCommuteQueueResponse,
  parseEpisodeDigestResponse,
  PODCAST_CURATOR_SLOT_ID,
  streamCommuteQueue,
  streamEpisodeDigest,
} from '@/nimi/curator';
import { NIMI_CONNECTION_REQUIRED_REASON_CODE, type RequireRuntimeFn } from '@/nimi/runtime';

describe('AI Podcast Curator JSON parser & runtime streaming', () => {
  it('extracts fenced JSON blocks, generic fences, trailing commas, and prose-wrapped JSON objects', () => {
    const fenced = `Here is your episode digest:\n\`\`\`json\n{"summary":"Great episode.","takeaways":["Point A",],"bookmarks":[]}\n\`\`\`\nEnjoy!`;
    expect(extractFencedJson(fenced)).toEqual({
      summary: 'Great episode.',
      takeaways: ['Point A'],
      bookmarks: [],
    });

    const wrapped = `Sure! {"targetMinutes":45,"episodes":[{"episodeId":"ep-ss-43"}]} Hope that helps.`;
    expect(extractFencedJson(wrapped)).toEqual({
      targetMinutes: 45,
      episodes: [{ episodeId: 'ep-ss-43' }],
    });

    expect(extractFencedJson('')).toBeNull();
    expect(extractFencedJson('Just plain prose without JSON')).toBeNull();
  });

  it('parses structured episode digests and clamps out-of-range timestamps', () => {
    const state = createStarterState();
    const episode = state.episodes.find((ep) => ep.id === 'ep-ss-42')!;

    const raw = `\`\`\`json
{
  "summary": "Local-first storage removes spinner latency and keeps podcast libraries portable.",
  "takeaways": [
    "Pair hybrid logical clocks with local state snapshots.",
    "Export subscriptions with OPML 2.0 to prevent vendor lock-in."
  ],
  "bookmarks": [
    {
      "timeSec": "08:15",
      "title": "Offline Queue Merges",
      "quote": "Hybrid logical clocks merge edits after a flight.",
      "note": "Apply to queue ordering"
    },
    {
      "timeSec": 99999,
      "title": "Portable OPML Exports",
      "quote": "Open schemas keep listeners in control.",
      "note": "Clamped to duration"
    }
  ]
}
\`\`\``;

    const digest = parseEpisodeDigestResponse(raw, episode);
    expect(digest).not.toBeNull();
    expect(digest?.takeaways).toHaveLength(2);
    expect(digest?.bookmarks).toHaveLength(2);
    expect(digest?.bookmarks[0].timeSec).toBe(495);
    expect(digest?.bookmarks[1].timeSec).toBe(episode.durationSec);
  });

  it('validates commute queue selections strictly against real episode IDs', () => {
    const state = createStarterState();
    const raw = `\`\`\`json
{
  "targetMinutes": 55,
  "rationale": "Combines calm design and open podcast protocols within 55 minutes.",
  "episodes": [
    { "episodeId": "ep-op-54", "reason": "Covers RSS 2.0 and Podlove chapters." },
    { "episodeId": "ep-nonexistent-999", "reason": "Hallucinated ID should be ignored." },
    { "episodeId": "ep-cl-12", "reason": "Explores eyes-closed podcast controls." }
  ]
}
\`\`\``;

    const plan = parseCommuteQueueResponse(
      raw,
      state.episodes,
      state.subscriptions,
      '55 minute commute',
    );
    expect(plan).not.toBeNull();
    expect(plan?.episodes.map((e) => e.episodeId)).toEqual(['ep-op-54', 'ep-cl-12']);
    expect(plan?.targetMinutes).toBe(55);
    expect(plan?.totalMinutes).toBe(50);
  });

  it('calls requireNimiRuntime with podcast_curator slot and generous maxTokens: 2048', async () => {
    const state = createStarterState();
    const episode = state.episodes.find((ep) => ep.id === 'ep-ss-42')!;
    const controller = new AbortController();
    const streamTurnSpy = vi.fn(async () => ({
      cancel: vi.fn(async () => undefined),
      async *[Symbol.asyncIterator]() {
        yield {
          type: 'delta',
          text: '```json\n{"summary":"Concise digest.","takeaways":["Takeaway 1"],"bookmarks":[{"timeSec":495,"title":"HLC","quote":"Offline sync.","note":"Key"}]}\n```',
        } as NimiLocalAppTextTurnEvent;
        yield { type: 'completed' } as NimiLocalAppTextTurnEvent;
      },
    }));

    const requireSpy = vi.fn<RequireRuntimeFn>(async () => ({
      ok: true as const,
      scope: {
        signal: controller.signal,
        client: {
          ai: { text: { streamTurn: streamTurnSpy } },
        },
      } as never,
    }));

    const res = await streamEpisodeDigest({
      episode,
      podcastTitle: 'Systems & Signals',
      requireRuntimeFn: requireSpy,
    });

    expect(requireSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        feature: 'AI Podcast Curator',
        slotId: PODCAST_CURATOR_SLOT_ID,
      }),
    );
    expect(streamTurnSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        selection: { slotId: PODCAST_CURATOR_SLOT_ID },
        maxTokens: CURATOR_MAX_TOKENS,
      }),
    );
    expect(CURATOR_MAX_TOKENS).toBe(2048);
    expect(res.status).toBe('completed');
    if (res.status === 'completed') {
      expect(res.data.bookmarks).toHaveLength(1);
    }
  });

  it('returns connection-required cleanly when runtime is disconnected', async () => {
    const state = createStarterState();
    const requireSpy = vi.fn<RequireRuntimeFn>(async () => ({
      ok: false as const,
      reason: 'disconnected',
      reasonCode: NIMI_CONNECTION_REQUIRED_REASON_CODE,
      prompted: true,
      slotId: PODCAST_CURATOR_SLOT_ID,
    }));

    const res = await streamCommuteQueue({
      episodes: state.episodes,
      subscriptions: state.subscriptions,
      userPrompt: '40 minute walk',
      requireRuntimeFn: requireSpy,
    });

    expect(res.status).toBe('connection-required');
  });
});
