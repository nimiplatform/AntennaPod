import type {
  NimiLocalAppTextMessage,
  NimiLocalAppTextTurnEvent,
  NimiLocalAppTextTurnInput,
} from '@nimiplatform/sdk/app';
import { parseDurationString } from '@/core/opml';
import { formatTime } from '@/core/podcasts';
import type { PodcastEpisode, PodcastSubscription } from '@/core/types';
import {
  guardNimiRuntime,
  isNimiConnectionRequiredResult,
  registerActiveNimiOperation,
  type NimiRequireRuntimeBlockedResult,
  type RequireRuntimeFn,
} from './runtime';

export const PODCAST_CURATOR_SLOT_ID = 'podcast_curator';
export const CURATOR_MAX_TOKENS = 2048;

export const SAMPLE_DIGEST_PROMPT = `Focus on practical engineering takeaways and bookmark the most quotable timestamps from this episode:
[08:15] Hybrid logical clocks let two laptops merge queue edits cleanly even after a twelve-hour flight without Wi-Fi.
[18:00] Zero-spinner local interactions: clicking play, reordering a podcast queue, or saving a bookmark commits in under a millisecond.
[31:20] Portable export formats like OPML 2.0 and JSON snapshots ensure listeners never feel trapped inside a single platform.`;

export const SAMPLE_COMMUTE_PROMPT =
  'Build a 60-minute morning commute queue focused on local-first systems, calm audio interface design, and open podcast protocols.';

export interface CuratedBookmarkDraft {
  readonly timeSec: number;
  readonly title: string;
  readonly quote: string;
  readonly note: string;
  readonly chapterTitle?: string;
}

export interface EpisodeDigestResult {
  readonly summary: string;
  readonly takeaways: readonly string[];
  readonly bookmarks: readonly CuratedBookmarkDraft[];
  readonly rawText: string;
}

export interface CommuteQueueItemDraft {
  readonly episodeId: string;
  readonly title: string;
  readonly podcastTitle: string;
  readonly durationSec: number;
  readonly reason: string;
}

export interface CommuteQueueResult {
  readonly rationale: string;
  readonly targetMinutes: number;
  readonly totalMinutes: number;
  readonly episodes: readonly CommuteQueueItemDraft[];
  readonly rawText: string;
}

export type CuratorStreamResult<T> =
  | { readonly status: 'completed'; readonly data: T }
  | { readonly status: 'cancelled'; readonly partialText: string }
  | { readonly status: 'connection-required'; readonly blocked: NimiRequireRuntimeBlockedResult }
  | { readonly status: 'failed'; readonly message: string; readonly partialText: string };

type RawStreamOutcome =
  | { readonly status: 'completed'; readonly text: string }
  | { readonly status: 'cancelled'; readonly partialText: string }
  | { readonly status: 'connection-required'; readonly blocked: NimiRequireRuntimeBlockedResult }
  | { readonly status: 'failed'; readonly message: string; readonly partialText: string };

function tryParseJson(candidate: string): unknown | null {
  try {
    return JSON.parse(candidate) as unknown;
  } catch {
    // Attempt cleanup of trailing commas before closing brackets/braces
    const cleaned = candidate.replace(/,\s*([}\]])/g, '$1');
    try {
      return JSON.parse(cleaned) as unknown;
    } catch {
      return null;
    }
  }
}

/**
 * Extracts a JSON object or array from model output, supporting fenced
 * ```json ... ``` blocks, generic ``` ... ``` blocks, and balanced braces
 * surrounded by explanatory prose.
 */
export function extractFencedJson(rawText: string): unknown | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  // 1. Check all markdown code fences (preferring json-tagged fences first)
  const fenceMatches: Array<{ lang: string; body: string }> = [];
  const fenceRe = /```([a-zA-Z0-9_-]*)\s*([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  while ((match = fenceRe.exec(trimmed)) !== null) {
    fenceMatches.push({ lang: (match[1] ?? '').toLowerCase(), body: (match[2] ?? '').trim() });
  }
  fenceMatches.sort((a, b) => (b.lang === 'json' ? 1 : 0) - (a.lang === 'json' ? 1 : 0));

  for (const fence of fenceMatches) {
    const parsed = tryParseJson(fence.body);
    if (parsed !== null) return parsed;
  }

  // 2. Direct parse of full output
  const direct = tryParseJson(trimmed);
  if (direct !== null) return direct;

  // 3. Balanced top-level JSON object scan
  const start = trimmed.indexOf('{');
  if (start !== -1) {
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < trimmed.length; i += 1) {
      const ch = trimmed[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === '{') {
        depth += 1;
      } else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          const slice = trimmed.slice(start, i + 1);
          const parsed = tryParseJson(slice);
          if (parsed !== null) return parsed;
          break;
        }
      }
    }

    const lastBrace = trimmed.lastIndexOf('}');
    if (lastBrace > start) {
      const fallbackSlice = trimmed.slice(start, lastBrace + 1);
      const parsed = tryParseJson(fallbackSlice);
      if (parsed !== null) return parsed;
    }
  }

  return null;
}

async function runCuratorTextStream(input: {
  readonly messages: readonly NimiLocalAppTextMessage[];
  readonly temperature?: number;
  readonly maxTokens?: number;
  readonly signal?: AbortSignal;
  readonly onDelta?: (delta: string, accumulated: string) => void;
  readonly requireRuntimeFn?: RequireRuntimeFn;
}): Promise<RawStreamOutcome> {
  const guardFn = input.requireRuntimeFn ?? guardNimiRuntime;
  const guard = await guardFn({
    feature: 'AI Podcast Curator',
    slotId: PODCAST_CURATOR_SLOT_ID,
    ...(input.signal ? { signal: input.signal } : {}),
  });

  if (isNimiConnectionRequiredResult(guard) || !guard.ok) {
    return { status: 'connection-required', blocked: guard };
  }

  const scope = guard.scope;
  if (scope.signal.aborted || input.signal?.aborted) {
    return { status: 'cancelled', partialText: '' };
  }

  let cancelled = false;
  let streamCancel: (() => Promise<void>) | null = null;
  const triggerCancel = () => {
    if (cancelled) return;
    cancelled = true;
    void streamCancel?.().catch(() => undefined);
  };

  const unregister = registerActiveNimiOperation(triggerCancel);
  const onAbort = () => triggerCancel();
  input.signal?.addEventListener('abort', onAbort, { once: true });
  scope.signal.addEventListener('abort', onAbort, { once: true });

  let accumulated = '';
  let sawTerminal = false;

  try {
    const turnInput: NimiLocalAppTextTurnInput = {
      selection: { slotId: PODCAST_CURATOR_SLOT_ID },
      messages: [...input.messages],
      ...(input.temperature !== undefined ? { temperature: input.temperature } : {}),
      maxTokens: input.maxTokens ?? CURATOR_MAX_TOKENS,
    };

    const stream = await scope.client.ai.text.streamTurn(turnInput);
    streamCancel = () => stream.cancel();

    if (cancelled || scope.signal.aborted || input.signal?.aborted) {
      await stream.cancel().catch(() => undefined);
      return { status: 'cancelled', partialText: accumulated };
    }

    for await (const event of stream as AsyncIterable<NimiLocalAppTextTurnEvent>) {
      if (cancelled || scope.signal.aborted || input.signal?.aborted) {
        await stream.cancel().catch(() => undefined);
        return { status: 'cancelled', partialText: accumulated };
      }

      if (event.type === 'delta' && event.text) {
        accumulated += event.text;
        input.onDelta?.(event.text, accumulated);
      } else if (event.type === 'completed') {
        sawTerminal = true;
        return { status: 'completed', text: accumulated };
      } else if (event.type === 'failed') {
        sawTerminal = true;
        const message = event.actionHint
          ? `${event.reasonCode}: ${event.actionHint}`
          : `AI curation failed (${event.reasonCode || 'unknown'})`;
        return { status: 'failed', message, partialText: accumulated };
      }
    }

    if (!sawTerminal) {
      if (cancelled) {
        return { status: 'cancelled', partialText: accumulated };
      }
      if (accumulated.trim().length > 0) {
        return { status: 'completed', text: accumulated };
      }
      return {
        status: 'failed',
        message: 'Stream ended before returning text.',
        partialText: accumulated,
      };
    }

    return { status: 'completed', text: accumulated };
  } catch (error) {
    if (cancelled || scope.signal.aborted || input.signal?.aborted) {
      return { status: 'cancelled', partialText: accumulated };
    }
    if (isNimiConnectionRequiredResult(error)) {
      return { status: 'connection-required', blocked: error };
    }
    return {
      status: 'failed',
      message: error instanceof Error ? error.message : String(error),
      partialText: accumulated,
    };
  } finally {
    unregister();
    input.signal?.removeEventListener('abort', onAbort);
    scope.signal.removeEventListener('abort', onAbort);
  }
}

// ============================================================================
// Mode 1: Distill Episode Show Notes & Actionable Bookmarks
// ============================================================================

export function buildEpisodeDigestMessages(input: {
  readonly episode: PodcastEpisode;
  readonly podcastTitle: string;
  readonly userPrompt?: string;
}): readonly NimiLocalAppTextMessage[] {
  const systemPrompt = [
    'You are AntennaPod AI Podcast Curator.',
    'Distill the provided podcast episode show notes, chapter timeline, and transcript excerpt into a concise summary, 3–5 actionable takeaways, and 2–4 timestamped bookmarks with key quotes.',
    'Respond ONLY with valid JSON matching this schema:',
    '{"summary":"2-sentence episode digest.","takeaways":["Actionable takeaway 1","Actionable takeaway 2"],"bookmarks":[{"timeSec":495,"title":"Short bookmark title","quote":"Concise key quote from the episode","note":"Actionable note for the listener","chapterTitle":"Matching chapter title"}]}',
    'Rules:',
    '- Use integer seconds in timeSec within the episode duration.',
    '- Keep quotes concise and faithful to the supplied text.',
  ].join('\n');

  const chaptersBlock =
    input.episode.chapters.length > 0
      ? input.episode.chapters
          .map(
            (ch) =>
              `- [${formatTime(ch.startSec)}–${formatTime(ch.endSec)}] ${ch.title}${ch.summary ? `: ${ch.summary}` : ''}`,
          )
          .join('\n')
      : '- No chapters declared.';

  const userLines = [
    `Podcast: ${input.podcastTitle}`,
    `Episode: ${input.episode.title}`,
    `Duration: ${formatTime(input.episode.durationSec)} (${input.episode.durationSec}s)`,
    '',
    'Chapters:',
    chaptersBlock,
    '',
    'Show Notes:',
    input.episode.showNotes || '(No show notes)',
    '',
    'Transcript Excerpt:',
    input.episode.transcript || '(No transcript excerpt)',
  ];

  if (input.userPrompt && input.userPrompt.trim()) {
    userLines.push('', 'Additional Listener Notes / Focus:', input.userPrompt.trim());
  }

  return [
    { role: 'system', text: systemPrompt },
    { role: 'user', text: userLines.join('\n') },
  ];
}

export function parseEpisodeDigestResponse(
  rawModelOutput: string,
  episode: Pick<PodcastEpisode, 'durationSec' | 'positionSec' | 'title'>,
): EpisodeDigestResult | null {
  const parsed = extractFencedJson(rawModelOutput);
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const obj = parsed as Record<string, unknown>;
    const summary =
      typeof obj.summary === 'string' && obj.summary.trim()
        ? obj.summary.trim()
        : `Key takeaways distilled for ${episode.title}.`;

    const takeaways = Array.isArray(obj.takeaways)
      ? obj.takeaways
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .map((item) => item.trim())
          .slice(0, 6)
      : [];

    const rawBookmarks = Array.isArray(obj.bookmarks) ? obj.bookmarks : [];
    const bookmarks: CuratedBookmarkDraft[] = [];

    for (let i = 0; i < rawBookmarks.length; i += 1) {
      const entry = rawBookmarks[i];
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      const bm = entry as Record<string, unknown>;
      const rawTime =
        bm.timeSec ?? bm.timestamp ?? bm.time ?? bm.startSec ?? episode.positionSec;
      const parsedSec =
        typeof rawTime === 'number' && Number.isFinite(rawTime)
          ? Math.round(rawTime)
          : typeof rawTime === 'string'
            ? parseDurationString(rawTime)
            : Math.round(episode.positionSec);
      const timeSec = Math.max(0, Math.min(episode.durationSec || parsedSec, parsedSec));
      const title =
        typeof bm.title === 'string' && bm.title.trim()
          ? bm.title.trim()
          : `Key Moment ${i + 1}`;
      const quote = typeof bm.quote === 'string' ? bm.quote.trim() : '';
      const note = typeof bm.note === 'string' ? bm.note.trim() : '';
      const chapterTitle =
        typeof bm.chapterTitle === 'string' && bm.chapterTitle.trim()
          ? bm.chapterTitle.trim()
          : undefined;
      bookmarks.push({
        timeSec,
        title,
        quote,
        note,
        ...(chapterTitle ? { chapterTitle } : {}),
      });
    }

    if (bookmarks.length === 0 && takeaways.length > 0) {
      bookmarks.push({
        timeSec: Math.round(episode.positionSec),
        title: takeaways[0].slice(0, 72),
        quote: summary.slice(0, 160),
        note: takeaways[0],
      });
    }

    return {
      summary,
      takeaways: takeaways.length > 0 ? takeaways : [summary],
      bookmarks,
      rawText: rawModelOutput.trim(),
    };
  }

  // Fallback for prose output with bullet points and/or timestamps
  const trimmed = rawModelOutput.trim();
  if (!trimmed) return null;

  const lines = trimmed
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const takeaways = lines
    .filter((line) => /^[-•*\d.]+\s+/.test(line))
    .map((line) => line.replace(/^[-•*\d.]+\s+/, '').trim())
    .slice(0, 5);

  const bookmarks: CuratedBookmarkDraft[] = [];
  const tsRe = /(?:\[|\()?(\d{1,2}:\d{2}(?::\d{2})?)(?:\]|\))?\s*[-–—:]?\s*(.+)/;
  for (const line of lines) {
    const match = tsRe.exec(line);
    if (match) {
      const sec = Math.min(episode.durationSec || 3600, parseDurationString(match[1]));
      const text = match[2].trim();
      if (text) {
        bookmarks.push({
          timeSec: sec,
          title: text.slice(0, 68),
          quote: text,
          note: 'Extracted from AI episode digest.',
        });
      }
    }
  }

  const summary =
    lines.find((line) => !/^[-•*#\d]/.test(line) && line.length > 20) ||
    lines[0] ||
    `Digest for ${episode.title}`;

  if (bookmarks.length === 0) {
    bookmarks.push({
      timeSec: Math.round(episode.positionSec),
      title: `Episode Digest (${formatTime(episode.positionSec)})`,
      quote: summary.slice(0, 160),
      note: takeaways[0] ?? summary,
    });
  }

  return {
    summary,
    takeaways: takeaways.length > 0 ? takeaways : [summary],
    bookmarks: bookmarks.slice(0, 5),
    rawText: trimmed,
  };
}

export async function streamEpisodeDigest(input: {
  readonly episode: PodcastEpisode;
  readonly podcastTitle: string;
  readonly userPrompt?: string;
  readonly signal?: AbortSignal;
  readonly onDelta?: (delta: string, accumulated: string) => void;
  readonly requireRuntimeFn?: RequireRuntimeFn;
}): Promise<CuratorStreamResult<EpisodeDigestResult>> {
  const outcome = await runCuratorTextStream({
    messages: buildEpisodeDigestMessages({
      episode: input.episode,
      podcastTitle: input.podcastTitle,
      userPrompt: input.userPrompt,
    }),
    temperature: 0.3,
    maxTokens: CURATOR_MAX_TOKENS,
    signal: input.signal,
    onDelta: input.onDelta,
    requireRuntimeFn: input.requireRuntimeFn,
  });

  if (outcome.status !== 'completed') return outcome;

  const parsed = parseEpisodeDigestResponse(outcome.text, input.episode);
  if (!parsed) {
    return {
      status: 'failed',
      message: 'Could not extract structured digest takeaways from the model response.',
      partialText: outcome.text,
    };
  }

  return { status: 'completed', data: parsed };
}

// ============================================================================
// Mode 2: Build Commute Queue
// ============================================================================

export function buildCommuteQueueMessages(input: {
  readonly episodes: readonly PodcastEpisode[];
  readonly subscriptions: readonly PodcastSubscription[];
  readonly userPrompt: string;
}): readonly NimiLocalAppTextMessage[] {
  const podMap = new Map(input.subscriptions.map((s) => [s.id, s]));
  const candidates = input.episodes
    .filter((ep) => !ep.completed)
    .map((ep) => {
      const pod = podMap.get(ep.podcastId);
      const mins = Math.max(1, Math.round((ep.durationSec - ep.positionSec) / 60));
      return `- id="${ep.id}" | podcast="${pod?.title ?? 'Unknown'}" (${pod?.category ?? 'General'}) | remaining=${mins}m | title="${ep.title}" | notes="${ep.showNotes.slice(0, 120)}"`;
    })
    .join('\n');

  const systemPrompt = [
    'You are AntennaPod AI Commute Queue Curator.',
    'Choose an ordered subset of unplayed episodes from the candidate list whose combined remaining minutes best fits the listener’s target commute duration and topic request.',
    'Respond ONLY with valid JSON matching this schema:',
    '{"targetMinutes":60,"rationale":"Short explanation of why this listening order fits the commute.","episodes":[{"episodeId":"ep-id-from-list","reason":"1-sentence reason"}]}',
    'Rules:',
    '- Only pick episodeId values that appear verbatim in the candidate list.',
    '- Keep the total remaining time close to targetMinutes without wildly overshooting.',
  ].join('\n');

  return [
    { role: 'system', text: systemPrompt },
    {
      role: 'user',
      text: `Listener commute request: ${input.userPrompt.trim()}\n\nCandidate episodes:\n${candidates}`,
    },
  ];
}

function inferTargetMinutes(prompt: string): number {
  const hrMatch = /(\d+(?:\.\d+)?)\s*(?:hour|hr|h)\b/i.exec(prompt);
  const minMatch = /(\d+)\s*(?:minute|min|m)\b/i.exec(prompt);
  let mins = 0;
  if (hrMatch) mins += Math.round(Number.parseFloat(hrMatch[1]) * 60);
  if (minMatch) mins += Number.parseInt(minMatch[1], 10);
  return mins >= 10 && mins <= 360 ? mins : 45;
}

export function parseCommuteQueueResponse(
  rawModelOutput: string,
  episodes: readonly PodcastEpisode[],
  subscriptions: readonly PodcastSubscription[],
  userPrompt: string,
): CommuteQueueResult | null {
  const epMap = new Map(episodes.map((ep) => [ep.id, ep]));
  const podMap = new Map(subscriptions.map((sub) => [sub.id, sub]));
  const parsed = extractFencedJson(rawModelOutput);

  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const obj = parsed as Record<string, unknown>;
    const targetMinutes =
      typeof obj.targetMinutes === 'number' &&
      Number.isFinite(obj.targetMinutes) &&
      obj.targetMinutes > 0
        ? Math.round(obj.targetMinutes)
        : inferTargetMinutes(userPrompt);
    const rationale =
      typeof obj.rationale === 'string' && obj.rationale.trim()
        ? obj.rationale.trim()
        : `Curated commute queue targeting ~${targetMinutes} minutes.`;

    const rawItems = Array.isArray(obj.episodes)
      ? obj.episodes
      : Array.isArray(obj.queue)
        ? obj.queue
        : [];
    const selected: CommuteQueueItemDraft[] = [];
    const seen = new Set<string>();

    for (const entry of rawItems) {
      let candidateId = '';
      let reason = 'Fits your commute duration and interests.';
      if (typeof entry === 'string') {
        candidateId = entry.trim();
      } else if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
        const rec = entry as Record<string, unknown>;
        candidateId =
          typeof rec.episodeId === 'string'
            ? rec.episodeId.trim()
            : typeof rec.id === 'string'
              ? rec.id.trim()
              : '';
        if (typeof rec.reason === 'string' && rec.reason.trim()) {
          reason = rec.reason.trim();
        }
      }
      if (!candidateId || seen.has(candidateId)) continue;
      const ep = epMap.get(candidateId);
      if (!ep) continue;
      seen.add(candidateId);
      selected.push({
        episodeId: ep.id,
        title: ep.title,
        podcastTitle: podMap.get(ep.podcastId)?.title ?? 'Unknown Podcast',
        durationSec: Math.max(60, ep.durationSec - ep.positionSec),
        reason,
      });
    }

    if (selected.length > 0) {
      const totalMinutes = Math.round(
        selected.reduce((sum, item) => sum + item.durationSec, 0) / 60,
      );
      return {
        rationale,
        targetMinutes,
        totalMinutes,
        episodes: selected,
        rawText: rawModelOutput.trim(),
      };
    }
  }

  // Fallback: scan raw output for any referenced real episode IDs
  const trimmed = rawModelOutput.trim();
  if (!trimmed) return null;

  const targetMinutes = inferTargetMinutes(userPrompt);
  const found: CommuteQueueItemDraft[] = [];
  for (const ep of episodes) {
    if (trimmed.includes(ep.id)) {
      found.push({
        episodeId: ep.id,
        title: ep.title,
        podcastTitle: podMap.get(ep.podcastId)?.title ?? 'Unknown Podcast',
        durationSec: Math.max(60, ep.durationSec - ep.positionSec),
        reason: 'Selected by AI Podcast Curator.',
      });
    }
  }

  if (found.length === 0) return null;

  return {
    rationale: `Matched ${found.length} episode(s) for a ~${targetMinutes}-minute commute.`,
    targetMinutes,
    totalMinutes: Math.round(found.reduce((sum, item) => sum + item.durationSec, 0) / 60),
    episodes: found,
    rawText: trimmed,
  };
}

export async function streamCommuteQueue(input: {
  readonly episodes: readonly PodcastEpisode[];
  readonly subscriptions: readonly PodcastSubscription[];
  readonly userPrompt: string;
  readonly signal?: AbortSignal;
  readonly onDelta?: (delta: string, accumulated: string) => void;
  readonly requireRuntimeFn?: RequireRuntimeFn;
}): Promise<CuratorStreamResult<CommuteQueueResult>> {
  const prompt = input.userPrompt.trim() || SAMPLE_COMMUTE_PROMPT;
  const outcome = await runCuratorTextStream({
    messages: buildCommuteQueueMessages({
      episodes: input.episodes,
      subscriptions: input.subscriptions,
      userPrompt: prompt,
    }),
    temperature: 0.25,
    maxTokens: CURATOR_MAX_TOKENS,
    signal: input.signal,
    onDelta: input.onDelta,
    requireRuntimeFn: input.requireRuntimeFn,
  });

  if (outcome.status !== 'completed') return outcome;

  const parsed = parseCommuteQueueResponse(
    outcome.text,
    input.episodes,
    input.subscriptions,
    prompt,
  );
  if (!parsed) {
    return {
      status: 'failed',
      message: 'Could not match curated commute episodes from the model response.',
      partialText: outcome.text,
    };
  }

  return { status: 'completed', data: parsed };
}
