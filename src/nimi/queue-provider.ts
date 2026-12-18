import {
  getNimiShell,
  waitForNimiShell,
  type NimiAppScope,
  type NimiShellElement,
} from '@nimiplatform/app-shell';
import type {
  NimiAppIntegrationProvider,
  NimiIntegrationProviderOperation,
} from '@nimiplatform/sdk/app';
import {
  computeEpisodeProgress,
  computeRemainingSec,
  loadAntennaPodState,
} from '@/core/podcasts';
import type { AntennaPodState } from '@/core/types';

export const ANTENNAPOD_QUEUE_INTEGRATION_ID =
  'io.github.nimiplatform.antennapod.queue.v1';
export const ANTENNAPOD_QUEUE_DISPLAY_NAME =
  'AntennaPod · Listening Queue & Podcast Subscriptions';
export const ANTENNAPOD_QUEUE_LIST_OP = 'queue.list';
export const ANTENNAPOD_SUBSCRIPTIONS_LIST_OP = 'subscriptions.list';

export interface QueueListInput {
  readonly podcastId?: string;
  readonly includeCompleted?: boolean;
  readonly limit?: number;
}

export interface ExportedQueueItem {
  readonly queuePosition: number;
  readonly episodeId: string;
  readonly podcastId: string;
  readonly podcastTitle: string;
  readonly title: string;
  readonly pubDate: string;
  readonly durationSec: number;
  readonly positionSec: number;
  readonly remainingSec: number;
  readonly progressPercent: number;
  readonly completed: boolean;
  readonly chapterCount: number;
  readonly bookmarkCount: number;
  readonly isActive: boolean;
}

export interface QueueListOutput {
  readonly totalQueued: number;
  readonly totalRemainingSec: number;
  readonly playbackSpeed: number;
  readonly items: readonly ExportedQueueItem[];
}

export interface SubscriptionsListInput {
  readonly category?: string;
  readonly query?: string;
  readonly limit?: number;
}

export interface ExportedSubscriptionSummary {
  readonly id: string;
  readonly title: string;
  readonly author: string;
  readonly category: string;
  readonly feedUrl: string;
  readonly siteUrl?: string;
  readonly episodeCount: number;
  readonly unplayedCount: number;
  readonly completedCount: number;
  readonly totalListenedSec: number;
}

export interface SubscriptionsListOutput {
  readonly totalSubscriptions: number;
  readonly subscriptions: readonly ExportedSubscriptionSummary[];
}

const QUEUE_LIST_INPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    podcastId: { type: 'string', maxLength: 96 },
    includeCompleted: { type: 'boolean' },
    limit: { type: 'integer', minimum: 1, maximum: 100 },
  },
});

const QUEUE_LIST_OUTPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    totalQueued: { type: 'integer' },
    totalRemainingSec: { type: 'integer' },
    playbackSpeed: { type: 'number' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          queuePosition: { type: 'integer' },
          episodeId: { type: 'string' },
          podcastId: { type: 'string' },
          podcastTitle: { type: 'string' },
          title: { type: 'string' },
          pubDate: { type: 'string' },
          durationSec: { type: 'integer' },
          positionSec: { type: 'integer' },
          remainingSec: { type: 'integer' },
          progressPercent: { type: 'integer' },
          completed: { type: 'boolean' },
          chapterCount: { type: 'integer' },
          bookmarkCount: { type: 'integer' },
          isActive: { type: 'boolean' },
        },
        required: [
          'queuePosition',
          'episodeId',
          'podcastId',
          'podcastTitle',
          'title',
          'pubDate',
          'durationSec',
          'positionSec',
          'remainingSec',
          'progressPercent',
          'completed',
          'chapterCount',
          'bookmarkCount',
          'isActive',
        ],
      },
    },
  },
  required: ['totalQueued', 'totalRemainingSec', 'playbackSpeed', 'items'],
});

const SUBSCRIPTIONS_LIST_INPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    category: { type: 'string', maxLength: 64 },
    query: { type: 'string', maxLength: 200 },
    limit: { type: 'integer', minimum: 1, maximum: 100 },
  },
});

const SUBSCRIPTIONS_LIST_OUTPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    totalSubscriptions: { type: 'integer' },
    subscriptions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          author: { type: 'string' },
          category: { type: 'string' },
          feedUrl: { type: 'string' },
          siteUrl: { type: 'string' },
          episodeCount: { type: 'integer' },
          unplayedCount: { type: 'integer' },
          completedCount: { type: 'integer' },
          totalListenedSec: { type: 'integer' },
        },
        required: [
          'id',
          'title',
          'author',
          'category',
          'feedUrl',
          'episodeCount',
          'unplayedCount',
          'completedCount',
          'totalListenedSec',
        ],
      },
    },
  },
  required: ['totalSubscriptions', 'subscriptions'],
});

export const ANTENNAPOD_QUEUE_OPERATIONS: readonly NimiIntegrationProviderOperation[] =
  Object.freeze([
    {
      name: ANTENNAPOD_QUEUE_LIST_OP,
      displayName: 'List podcast listening queue',
      description:
        'List ordered episodes in the AntennaPod playback queue along with podcast title, progress, remaining time, chapter count, and bookmark count.',
      inputSchemaJson: QUEUE_LIST_INPUT_SCHEMA,
      outputSchemaJson: QUEUE_LIST_OUTPUT_SCHEMA,
      effect: 'read',
      supportsCancel: false,
      retryPolicy: 'none',
    },
    {
      name: ANTENNAPOD_SUBSCRIPTIONS_LIST_OP,
      displayName: 'List podcast subscriptions',
      description:
        'List subscribed independent podcasts in AntennaPod with feed URLs, categories, episode counts, unplayed counts, and listening totals.',
      inputSchemaJson: SUBSCRIPTIONS_LIST_INPUT_SCHEMA,
      outputSchemaJson: SUBSCRIPTIONS_LIST_OUTPUT_SCHEMA,
      effect: 'read',
      supportsCancel: false,
      retryPolicy: 'none',
    },
  ]);

export function selectQueueListPayload(
  state: AntennaPodState,
  input: QueueListInput = {},
): QueueListOutput {
  const rawLimit =
    typeof input.limit === 'number' && Number.isFinite(input.limit)
      ? Math.trunc(input.limit)
      : 50;
  const limit = Math.max(1, Math.min(100, rawLimit));
  const includeCompleted = input.includeCompleted === true;

  const episodeMap = new Map(state.episodes.map((ep) => [ep.id, ep]));
  const podcastMap = new Map(state.subscriptions.map((sub) => [sub.id, sub]));

  const matched: ExportedQueueItem[] = [];
  let position = 0;

  for (const epId of state.queueIds) {
    const ep = episodeMap.get(epId);
    if (!ep) continue;
    if (!includeCompleted && ep.completed) continue;
    if (input.podcastId && ep.podcastId !== input.podcastId) continue;

    position += 1;
    const podcast = podcastMap.get(ep.podcastId);
    matched.push({
      queuePosition: position,
      episodeId: ep.id,
      podcastId: ep.podcastId,
      podcastTitle: podcast?.title ?? 'Unknown Podcast',
      title: ep.title,
      pubDate: ep.pubDate,
      durationSec: ep.durationSec,
      positionSec: ep.positionSec,
      remainingSec: computeRemainingSec(ep, state.playbackSpeed),
      progressPercent: computeEpisodeProgress(ep),
      completed: ep.completed,
      chapterCount: ep.chapters.length,
      bookmarkCount: ep.bookmarks.length,
      isActive: state.activeEpisodeId === ep.id,
    });
  }

  const totalRemainingSec = matched.reduce((sum, item) => sum + item.remainingSec, 0);

  return {
    totalQueued: matched.length,
    totalRemainingSec,
    playbackSpeed: state.playbackSpeed,
    items: matched.slice(0, limit),
  };
}

export function selectSubscriptionsListPayload(
  state: AntennaPodState,
  input: SubscriptionsListInput = {},
): SubscriptionsListOutput {
  const rawLimit =
    typeof input.limit === 'number' && Number.isFinite(input.limit)
      ? Math.trunc(input.limit)
      : 50;
  const limit = Math.max(1, Math.min(100, rawLimit));
  const categoryNeedle = input.category?.trim().toLowerCase() ?? '';
  const queryNeedle = input.query?.trim().toLowerCase() ?? '';

  const matched = state.subscriptions.filter((sub) => {
    if (categoryNeedle && sub.category.toLowerCase() !== categoryNeedle) return false;
    if (queryNeedle) {
      const hay = `${sub.title} ${sub.author} ${sub.category} ${sub.description} ${sub.feedUrl}`.toLowerCase();
      if (!hay.includes(queryNeedle)) return false;
    }
    return true;
  });

  const summaries: ExportedSubscriptionSummary[] = matched.slice(0, limit).map((sub) => {
    const subEpisodes = state.episodes.filter((ep) => ep.podcastId === sub.id);
    const completedCount = subEpisodes.filter((ep) => ep.completed).length;
    return {
      id: sub.id,
      title: sub.title,
      author: sub.author,
      category: sub.category,
      feedUrl: sub.feedUrl,
      ...(sub.siteUrl ? { siteUrl: sub.siteUrl } : {}),
      episodeCount: subEpisodes.length,
      unplayedCount: subEpisodes.length - completedCount,
      completedCount,
      totalListenedSec: Math.round(state.listeningByPodcastSec[sub.id] ?? 0),
    };
  });

  return {
    totalSubscriptions: matched.length,
    subscriptions: summaries,
  };
}

export function dispatchAntennaPodQueueOperation(
  readState: () => AntennaPodState,
  operation: string,
  inputJson: string,
): unknown {
  let parsed: unknown = {};
  if (inputJson && inputJson.trim().length > 0) {
    try {
      parsed = JSON.parse(inputJson) as unknown;
    } catch {
      throw new Error('ANTENNAPOD_INVALID_INPUT');
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('ANTENNAPOD_INVALID_INPUT');
  }

  const obj = parsed as Record<string, unknown>;

  if (operation === ANTENNAPOD_QUEUE_LIST_OP) {
    return selectQueueListPayload(readState(), {
      podcastId: typeof obj.podcastId === 'string' ? obj.podcastId : undefined,
      includeCompleted:
        typeof obj.includeCompleted === 'boolean' ? obj.includeCompleted : undefined,
      limit: typeof obj.limit === 'number' ? obj.limit : undefined,
    });
  }

  if (operation === ANTENNAPOD_SUBSCRIPTIONS_LIST_OP) {
    return selectSubscriptionsListPayload(readState(), {
      category: typeof obj.category === 'string' ? obj.category : undefined,
      query: typeof obj.query === 'string' ? obj.query : undefined,
      limit: typeof obj.limit === 'number' ? obj.limit : undefined,
    });
  }

  throw new Error('ANTENNAPOD_UNSUPPORTED_OPERATION');
}

export async function serveAntennaPodQueueScope(
  provider: NimiAppIntegrationProvider,
  readState: () => AntennaPodState,
  signal: AbortSignal,
): Promise<void> {
  const target = await provider.registerProvider({
    integrationId: ANTENNAPOD_QUEUE_INTEGRATION_ID,
    displayName: ANTENNAPOD_QUEUE_DISPLAY_NAME,
    skill:
      'List the ordered AntennaPod podcast queue with remaining durations and query subscribed independent podcast feeds.',
    operations: [...ANTENNAPOD_QUEUE_OPERATIONS],
  });

  try {
    while (!signal.aborted) {
      let batch;
      try {
        batch = await provider.pollProvider({ waitMs: 25_000 });
      } catch {
        if (signal.aborted) break;
        await new Promise((resolve) => setTimeout(resolve, 1500));
        continue;
      }

      for (const call of batch.calls) {
        if (signal.aborted) return;
        let resultJson = '';
        let errorCode = '';
        try {
          if (call.targetRef !== target.targetRef) {
            throw new Error('ANTENNAPOD_TARGET_MISMATCH');
          }
          const payload = dispatchAntennaPodQueueOperation(
            readState,
            call.operation,
            call.inputJson,
          );
          resultJson = JSON.stringify(payload);
        } catch (cause) {
          resultJson = '';
          errorCode =
            cause instanceof Error && /^ANTENNAPOD_[A-Z_]+$/.test(cause.message)
              ? cause.message
              : 'ANTENNAPOD_OPERATION_FAILED';
        }

        if (!signal.aborted) {
          await provider
            .completeProvider({
              callId: call.callId,
              resultJson,
              errorCode,
            })
            .catch(() => undefined);
        }
      }
    }
  } finally {
    await provider
      .unregisterProvider({ targetRef: target.targetRef })
      .catch(() => undefined);
  }
}

export function resolveIntegrationProviderFromScope(
  scope: NimiAppScope,
): NimiAppIntegrationProvider | null {
  const candidate = (
    scope.client as { integration?: Partial<NimiAppIntegrationProvider> }
  ).integration;
  if (
    candidate &&
    typeof candidate.registerProvider === 'function' &&
    typeof candidate.unregisterProvider === 'function' &&
    typeof candidate.pollProvider === 'function' &&
    typeof candidate.completeProvider === 'function'
  ) {
    return candidate as NimiAppIntegrationProvider;
  }
  return null;
}

/**
 * Passively attaches to `<nimi-shell>` and registers `io.github.nimiplatform.antennapod.queue.v1`
 * via direct `scope.client.integration` whenever a connected Runtime scope is active.
 * Never opens Nimi Center or clears local podcasts/queue/bookmarks on disconnect.
 */
export function attachAntennaPodQueueProvider(
  options: {
    readonly shell?: NimiShellElement | null;
    readonly readState?: () => AntennaPodState;
  } = {},
): () => void {
  const readState = options.readState ?? (() => loadAntennaPodState());
  let disposed = false;
  let activeController: AbortController | null = null;
  let activeScopeRef: NimiAppScope | null = null;
  let boundShell: NimiShellElement | null = null;

  const stopCurrent = (): void => {
    activeController?.abort();
    activeController = null;
    activeScopeRef = null;
  };

  const startForScope = (scope: NimiAppScope | null | undefined): void => {
    if (disposed) return;
    if (!scope || scope.signal.aborted) {
      stopCurrent();
      return;
    }
    if (activeScopeRef === scope) return;
    stopCurrent();

    const provider = resolveIntegrationProviderFromScope(scope);
    if (!provider) return;

    const controller = new AbortController();
    activeController = controller;
    activeScopeRef = scope;

    const onScopeAbort = () => controller.abort();
    scope.signal.addEventListener('abort', onScopeAbort, { once: true });

    void serveAntennaPodQueueScope(provider, readState, controller.signal)
      .catch(() => {
        // Provider unavailable or integration.provide not active on this session.
      })
      .finally(() => {
        scope.signal.removeEventListener('abort', onScopeAbort);
        if (activeController === controller) {
          activeController = null;
          activeScopeRef = null;
        }
      });
  };

  const onScopeChange = (event: Event): void => {
    const detail = (event as CustomEvent<{ scope?: NimiAppScope | null }>).detail;
    startForScope(detail?.scope ?? null);
  };

  const onDisconnected = (): void => {
    stopCurrent();
  };

  const onRevoked = (): void => {
    stopCurrent();
  };

  const bind = (shell: NimiShellElement): void => {
    if (disposed || boundShell === shell) return;
    boundShell = shell;
    shell.addEventListener('nimi:scope-change', onScopeChange);
    shell.addEventListener('nimi:disconnected', onDisconnected);
    shell.addEventListener('nimi:revoked', onRevoked);
    startForScope(shell.scope);
  };

  const immediate = options.shell ?? getNimiShell();
  if (immediate) {
    bind(immediate);
  } else if (typeof document !== 'undefined') {
    void waitForNimiShell({ timeoutMs: 15_000 })
      .then((shell) => bind(shell))
      .catch(() => undefined);
  }

  return () => {
    disposed = true;
    stopCurrent();
    if (boundShell) {
      boundShell.removeEventListener('nimi:scope-change', onScopeChange);
      boundShell.removeEventListener('nimi:disconnected', onDisconnected);
      boundShell.removeEventListener('nimi:revoked', onRevoked);
      boundShell = null;
    }
  };
}
