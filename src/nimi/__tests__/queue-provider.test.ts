import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NimiAppIntegrationProvider } from '@nimiplatform/sdk/app';
import { createStarterState } from '@/core/podcasts';
import {
  ANTENNAPOD_QUEUE_INTEGRATION_ID,
  ANTENNAPOD_QUEUE_LIST_OP,
  ANTENNAPOD_QUEUE_OPERATIONS,
  ANTENNAPOD_SUBSCRIPTIONS_LIST_OP,
  dispatchAntennaPodQueueOperation,
  resolveIntegrationProviderFromScope,
  selectQueueListPayload,
  selectSubscriptionsListPayload,
  serveAntennaPodQueueScope,
} from '@/nimi/queue-provider';
import {
  guardNimiIntegrationRuntime,
  setRequireRuntimeOverride,
  type RequireRuntimeFn,
} from '@/nimi/runtime';

describe('AntennaPod cross-app integration provider (antennapod.queue.v1)', () => {
  afterEach(() => {
    setRequireRuntimeOverride(null);
  });

  it('declares queue.list and subscriptions.list with retryPolicy none and supportsCancel false', () => {
    expect(ANTENNAPOD_QUEUE_INTEGRATION_ID).toBe('io.github.nimiplatform.antennapod.queue.v1');
    expect(ANTENNAPOD_QUEUE_OPERATIONS.map((op) => op.name)).toEqual([
      ANTENNAPOD_QUEUE_LIST_OP,
      ANTENNAPOD_SUBSCRIPTIONS_LIST_OP,
    ]);
    for (const op of ANTENNAPOD_QUEUE_OPERATIONS) {
      expect(op.effect).toBe('read');
      expect(op.retryPolicy).toBe('none');
      expect(op.supportsCancel).toBe(false);
    }
  });

  it('omits action when calling requireNimiRuntime for integration operations', async () => {
    const spy = vi.fn<RequireRuntimeFn>(async () => ({
      ok: false as const,
      reason: 'disconnected',
      reasonCode: 'NIMI_CONNECTION_REQUIRED',
      prompted: false,
    }));
    setRequireRuntimeOverride(spy);

    await guardNimiIntegrationRuntime({ feature: 'AntennaPod Queue Integration', silent: true });

    expect(spy).toHaveBeenCalledTimes(1);
    const arg = spy.mock.calls[0]?.[0];
    expect(arg).toEqual({ feature: 'AntennaPod Queue Integration', silent: true });
    expect('action' in (arg ?? {})).toBe(false);
  });

  it('selects and filters queue.list and subscriptions.list payloads accurately', () => {
    const state = createStarterState();

    const queue = selectQueueListPayload(state);
    expect(queue.totalQueued).toBe(4);
    expect(queue.playbackSpeed).toBe(1.25);
    expect(queue.items[0]).toMatchObject({
      queuePosition: 1,
      episodeId: 'ep-ss-42',
      podcastTitle: 'Systems & Signals',
      isActive: true,
      bookmarkCount: 2,
    });

    const filteredQueue = selectQueueListPayload(state, { podcastId: 'pod-orbital-dispatch' });
    expect(filteredQueue.totalQueued).toBe(1);
    expect(filteredQueue.items[0].episodeId).toBe('ep-od-19');

    const subs = selectSubscriptionsListPayload(state, { category: 'Science' });
    expect(subs.totalSubscriptions).toBe(1);
    expect(subs.subscriptions[0]).toMatchObject({
      id: 'pod-orbital-dispatch',
      title: 'The Orbital Dispatch',
      episodeCount: 3,
      completedCount: 1,
      unplayedCount: 2,
    });
  });

  it('serves registered integration calls over direct scope.client.integration and unregisters on abort', async () => {
    const state = createStarterState();
    const controller = new AbortController();
    const completedCalls: Array<{ callId: string; resultJson: string; errorCode: string }> = [];

    let pollCount = 0;
    const registerProvider = vi.fn(async () => ({ targetRef: 'target-ap-1' }));
    const unregisterProvider = vi.fn(async () => ({}));
    const pollProvider = vi.fn(async () => {
      pollCount += 1;
      if (pollCount === 1) {
        return {
          calls: [
            {
              callId: 'call-1',
              targetRef: 'target-ap-1',
              operation: ANTENNAPOD_QUEUE_LIST_OP,
              inputJson: '{"limit":2}',
            },
            {
              callId: 'call-2',
              targetRef: 'target-ap-1',
              operation: ANTENNAPOD_SUBSCRIPTIONS_LIST_OP,
              inputJson: '{"query":"Protocol"}',
            },
            {
              callId: 'call-3',
              targetRef: 'target-ap-1',
              operation: 'queue.unknown',
              inputJson: '{}',
            },
          ],
          canceledCallIds: [],
        };
      }
      controller.abort();
      return { calls: [], canceledCallIds: [] };
    });
    const completeProvider = vi.fn(
      async (req: { callId: string; resultJson: string; errorCode: string }) => {
        completedCalls.push(req);
        return {};
      },
    );

    const provider = {
      registerProvider,
      unregisterProvider,
      pollProvider,
      completeProvider,
    } as unknown as NimiAppIntegrationProvider;

    const resolved = resolveIntegrationProviderFromScope({
      signal: controller.signal,
      client: { integration: provider },
    } as never);
    expect(resolved).toBe(provider);

    await serveAntennaPodQueueScope(provider, () => state, controller.signal);

    expect(provider.registerProvider).toHaveBeenCalledWith(
      expect.objectContaining({
        integrationId: ANTENNAPOD_QUEUE_INTEGRATION_ID,
      }),
    );
    expect(completedCalls).toHaveLength(3);

    const queueRes = JSON.parse(completedCalls[0].resultJson) as { items: unknown[]; totalQueued: number };
    expect(queueRes.totalQueued).toBe(4);
    expect(queueRes.items).toHaveLength(2);
    expect(completedCalls[0].errorCode).toBe('');

    const subsRes = JSON.parse(completedCalls[1].resultJson) as {
      subscriptions: Array<{ id: string }>;
    };
    expect(subsRes.subscriptions).toHaveLength(1);
    expect(subsRes.subscriptions[0].id).toBe('pod-open-protocol');

    expect(completedCalls[2].errorCode).toBe('ANTENNAPOD_UNSUPPORTED_OPERATION');
    expect(provider.unregisterProvider).toHaveBeenCalledWith({ targetRef: 'target-ap-1' });
  });

  it('rejects invalid JSON input payloads with ANTENNAPOD_INVALID_INPUT', () => {
    const state = createStarterState();
    expect(() =>
      dispatchAntennaPodQueueOperation(() => state, ANTENNAPOD_QUEUE_LIST_OP, '{bad-json'),
    ).toThrow('ANTENNAPOD_INVALID_INPUT');
  });
});
