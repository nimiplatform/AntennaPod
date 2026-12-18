import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { NimiLocalAppTextTurnEvent } from '@nimiplatform/sdk/app';
import App from '@/App';
import { ANTENNAPOD_STORAGE_KEY } from '@/core/podcasts';
import {
  getActiveNimiOperationCount,
  registerActiveNimiOperation,
  setRequireRuntimeOverride,
  type RequireRuntimeFn,
} from '@/nimi/runtime';

describe('AntennaPod App UI, AI Podcast Curator & Transient-Disconnect Retention', () => {
  let shellEl: HTMLElement;

  beforeEach(() => {
    window.localStorage.clear();
    shellEl = document.createElement('nimi-shell');
    shellEl.setAttribute('app-id', 'io.github.nimiplatform.antennapod');
    document.body.appendChild(shellEl);
  });

  afterEach(() => {
    cleanup();
    setRequireRuntimeOverride(null);
    shellEl.remove();
  });

  it('opens immediately with zero login wall, exposes required nav hooks, and mounts no model pill outside drawer', () => {
    render(<App />);

    expect(screen.getByTestId('ap-nav-queue')).toBeInTheDocument();
    expect(screen.getByTestId('ap-nav-inbox')).toBeInTheDocument();
    expect(screen.getByTestId('ap-nav-subs')).toBeInTheDocument();
    expect(screen.getByTestId('ap-bookmark-count')).toHaveTextContent('4 bookmarks');
    expect(screen.getByTestId('ap-open-ai-btn')).toBeInTheDocument();

    // Non-intrusive contract: no <nimi-model-pill> mounted until drawer opens
    expect(document.querySelector('nimi-model-pill')).toBeNull();
    expect(screen.queryByTestId('ap-ai-drawer')).toBeNull();
  });

  it('navigates across Queue, Inbox, Subscriptions, and Statistics cleanly', () => {
    render(<App />);

    fireEvent.click(screen.getByTestId('ap-nav-queue'));
    expect(screen.getByRole('heading', { name: 'Queue' })).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('ap-nav-inbox'));
    expect(screen.getByRole('heading', { name: 'Inbox' })).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('ap-nav-subs'));
    expect(screen.getByRole('heading', { name: 'Subscriptions' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Systems & Signals' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'The Orbital Dispatch' })).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('ap-nav-stats'));
    expect(screen.getByRole('heading', { name: 'Listening Statistics' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Top podcasts listening hours bar chart/i })).toBeInTheDocument();
  });

  it('opens AI Podcast Curator drawer, loads sample, streams digest, and saves takeaways & bookmarks incrementing ap-bookmark-count', async () => {
    const controller = new AbortController();
    const mockRequire: RequireRuntimeFn = vi.fn(async () => ({
      ok: true as const,
      scope: {
        signal: controller.signal,
        client: {
          ai: {
            text: {
              streamTurn: vi.fn(async () => ({
                cancel: vi.fn(async () => undefined),
                async *[Symbol.asyncIterator]() {
                  yield {
                    type: 'delta',
                    text: [
                      '```json',
                      JSON.stringify({
                        summary:
                          'Local-first audio managers keep playback instantaneous and subscriptions portable via OPML 2.0.',
                        takeaways: [
                          'Use hybrid logical clocks for conflict-free offline queue merges.',
                          'Prefer local-first writes so play and bookmark controls commit instantaneously.',
                        ],
                        bookmarks: [
                          {
                            timeSec: 495,
                            title: 'Offline HLC Queue Merge',
                            quote: 'Hybrid logical clocks merge queue edits cleanly after a flight.',
                            note: 'Apply deterministic merge keys to queue operations.',
                          },
                          {
                            timeSec: 1880,
                            title: 'Portable OPML Subscriptions',
                            quote: 'OPML 2.0 ensures listeners never feel locked in.',
                            note: 'Keep OPML export one click away.',
                          },
                        ],
                      }),
                      '```',
                    ].join('\n'),
                  } as NimiLocalAppTextTurnEvent;
                  yield { type: 'completed' } as NimiLocalAppTextTurnEvent;
                },
              })),
            },
          },
        },
      } as never,
    }));
    setRequireRuntimeOverride(mockRequire);

    render(<App />);
    expect(screen.getByTestId('ap-bookmark-count')).toHaveTextContent('4 bookmarks');

    fireEvent.click(screen.getByTestId('ap-open-ai-btn'));
    const drawer = screen.getByTestId('ap-ai-drawer');
    expect(drawer).toBeInTheDocument();

    const pill = drawer.querySelector('nimi-model-pill');
    expect(pill).not.toBeNull();
    expect(pill?.getAttribute('slot-id')).toBe('podcast_curator');

    fireEvent.click(screen.getByTestId('ap-ai-sample-btn'));
    const input = screen.getByTestId('ap-ai-input') as HTMLTextAreaElement;
    expect(input.value).toContain('Hybrid logical clocks');

    fireEvent.click(screen.getByTestId('ap-ai-generate-btn'));

    const saveBtn = await screen.findByTestId('ap-ai-save-btn');
    fireEvent.click(saveBtn);

    expect(screen.getByTestId('ap-bookmark-count')).toHaveTextContent('6 bookmarks');
    expect(saveBtn).toHaveTextContent('Saved Takeaways & Bookmarks');

    // Verify saved digest & bookmarks persisted in localStorage
    const persisted = JSON.parse(
      window.localStorage.getItem(ANTENNAPOD_STORAGE_KEY) || '{}',
    ) as {
      episodes: Array<{ id: string; bookmarks: unknown[]; digestNotes: Array<{ summary: string }> }>;
    };
    const ep = persisted.episodes.find((item) => item.id === 'ep-ss-42');
    expect(ep?.bookmarks).toHaveLength(4);
    expect(ep?.digestNotes).toHaveLength(1);
    expect(ep?.digestNotes[0].summary).toContain('OPML 2.0');
  });

  it('displays ap-ai-error when AI curation fails with a runtime error', async () => {
    const controller = new AbortController();
    const mockRequire: RequireRuntimeFn = vi.fn(async () => ({
      ok: true as const,
      scope: {
        signal: controller.signal,
        client: {
          ai: {
            text: {
              streamTurn: vi.fn(async () => ({
                cancel: vi.fn(async () => undefined),
                async *[Symbol.asyncIterator]() {
                  yield {
                    type: 'failed',
                    reasonCode: 'MODEL_BUSY',
                    actionHint: 'Retry in a few seconds.',
                  } as NimiLocalAppTextTurnEvent;
                },
              })),
            },
          },
        },
      } as never,
    }));
    setRequireRuntimeOverride(mockRequire);

    render(<App />);
    fireEvent.click(screen.getByTestId('ap-open-ai-btn'));
    fireEvent.click(screen.getByTestId('ap-ai-generate-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('ap-ai-error')).toHaveTextContent('MODEL_BUSY');
    });
  });

  it('retains local subscriptions, queue order, playback speed, and bookmarks on transient disconnect while cancelling active Nimi ops', async () => {
    render(<App />);

    // Mutate local state (change playback speed & capture a quick bookmark)
    const speedBtn = screen.getByTestId('ap-speed-btn');
    expect(speedBtn).toHaveTextContent('1.25x');
    fireEvent.click(speedBtn);
    expect(speedBtn).toHaveTextContent('1.5x');

    fireEvent.click(screen.getByRole('button', { name: /Add bookmark at current timestamp/i }));
    expect(screen.getByTestId('ap-bookmark-count')).toHaveTextContent('5 bookmarks');

    const cancelSpy = vi.fn();
    registerActiveNimiOperation(cancelSpy);
    expect(getActiveNimiOperationCount()).toBe(1);

    // Emit transient disconnect from sibling <nimi-shell>
    shellEl.dispatchEvent(
      new CustomEvent('nimi:scope-change', {
        detail: { scope: null, retained: true, reason: 'transient-disconnect' },
      }),
    );

    await waitFor(() => {
      expect(cancelSpy).toHaveBeenCalledTimes(1);
    });
    expect(getActiveNimiOperationCount()).toBe(0);

    // Verify ALL local podcast state remained intact
    expect(screen.getByTestId('ap-speed-btn')).toHaveTextContent('1.5x');
    expect(screen.getByTestId('ap-bookmark-count')).toHaveTextContent('5 bookmarks');
    expect(screen.getByTestId('ap-nav-subs')).toHaveTextContent('5');
    expect(screen.getByTestId('ap-nav-queue')).toHaveTextContent('4');
  });
});
