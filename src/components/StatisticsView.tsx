import { Bookmark, CheckCircle2, Clock, Radio } from 'lucide-react';
import { formatDurationCompact } from '@/core/podcasts';
import type { ListeningStats } from '@/core/types';

export function StatisticsView({ stats }: { readonly stats: ListeningStats }) {
  const topShows = stats.topPodcasts.slice(0, 6);
  const maxListenedSec = Math.max(3600, ...topShows.map((item) => item.listenedSec));

  const chartWidth = 640;
  const barHeight = 28;
  const rowGap = 18;
  const labelWidth = 175;
  const rightPadding = 68;
  const barAreaWidth = chartWidth - labelWidth - rightPadding;
  const chartHeight = Math.max(120, topShows.length * (barHeight + rowGap) + 28);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-[var(--ap-text)]">Listening Statistics</h2>
        <p className="mt-0.5 text-sm text-[var(--ap-text-muted)]">
          100% local listening totals computed privately from your AntennaPod playback history.
        </p>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="ap-card rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--ap-text-muted)]">
            <span>Total Listened</span>
            <Clock className="h-4 w-4 text-[var(--ap-accent)]" />
          </div>
          <div className="ap-tabular mt-2 text-2xl font-bold text-[var(--ap-text)]">
            {stats.totalHours} hrs
          </div>
          <div className="mt-1 text-xs text-[var(--ap-text-muted)]">
            {formatDurationCompact(stats.totalListenedSec)} cumulative audio
          </div>
        </div>

        <div className="ap-card rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--ap-text-muted)]">
            <span>Completion Rate</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="ap-tabular mt-2 text-2xl font-bold text-[var(--ap-text)]">
            {stats.completionRatePercent}%
          </div>
          <div className="mt-1 text-xs text-[var(--ap-text-muted)]">
            {stats.completedCount} of {stats.totalEpisodes} episodes finished
          </div>
        </div>

        <div className="ap-card rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--ap-text-muted)]">
            <span>Subscriptions</span>
            <Radio className="h-4 w-4 text-[var(--ap-accent)]" />
          </div>
          <div className="ap-tabular mt-2 text-2xl font-bold text-[var(--ap-text)]">
            {stats.subscriptionCount}
          </div>
          <div className="mt-1 text-xs text-[var(--ap-text-muted)]">
            {stats.queuedCount} queued · {stats.inboxCount} in inbox
          </div>
        </div>

        <div className="ap-card rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--ap-text-muted)]">
            <span>Saved Bookmarks</span>
            <Bookmark className="h-4 w-4 text-[var(--ap-accent)]" />
          </div>
          <div className="ap-tabular mt-2 text-2xl font-bold text-[var(--ap-text)]">
            {stats.totalBookmarks}
          </div>
          <div className="mt-1 text-xs text-[var(--ap-text-muted)]">
            Timestamped quotes &amp; notes
          </div>
        </div>
      </div>

      {/* Top Podcasts SVG Bar Chart */}
      <div className="ap-card rounded-xl p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-[var(--ap-text)]">
              Top Podcasts by Listening Time
            </h3>
            <p className="text-xs text-[var(--ap-text-muted)]">
              Hours listened per subscribed show
            </p>
          </div>
          <span className="rounded-full bg-[var(--ap-accent-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--ap-accent-strong)]">
            Local History
          </span>
        </div>

        {topShows.length === 0 ? (
          <div className="py-8 text-center text-sm text-[var(--ap-text-muted)]">
            Subscribe to a podcast and start listening to see your chart here.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <svg
              viewBox={`0 0 ${chartWidth} ${chartHeight}`}
              role="img"
              aria-label="Top podcasts listening hours bar chart"
              className="w-full min-w-[460px]"
            >
              <defs>
                <linearGradient id="ap-stat-bar" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#0ea5e9" />
                  <stop offset="100%" stopColor="#1d9bf0" />
                </linearGradient>
              </defs>

              {/* Vertical reference lines */}
              {[0.25, 0.5, 0.75, 1].map((fraction) => {
                const x = labelWidth + barAreaWidth * fraction;
                return (
                  <line
                    key={fraction}
                    x1={x}
                    y1={8}
                    x2={x}
                    y2={chartHeight - 16}
                    stroke="currentColor"
                    strokeOpacity="0.12"
                    strokeDasharray="3 3"
                  />
                );
              })}

              {topShows.map((show, idx) => {
                const y = 12 + idx * (barHeight + rowGap);
                const width = Math.max(
                  8,
                  Math.round((show.listenedSec / maxListenedSec) * barAreaWidth),
                );
                const truncatedLabel =
                  show.title.length > 22 ? `${show.title.slice(0, 21)}…` : show.title;
                return (
                  <g key={show.podcastId}>
                    <text
                      x={labelWidth - 12}
                      y={y + barHeight / 2 + 4}
                      textAnchor="end"
                      fill="currentColor"
                      fontSize="12"
                      fontWeight="600"
                    >
                      {truncatedLabel}
                    </text>
                    <rect
                      x={labelWidth}
                      y={y}
                      width={barAreaWidth}
                      height={barHeight}
                      rx="7"
                      fill="currentColor"
                      fillOpacity="0.06"
                    />
                    <rect
                      x={labelWidth}
                      y={y}
                      width={width}
                      height={barHeight}
                      rx="7"
                      fill="url(#ap-stat-bar)"
                    />
                    <text
                      x={labelWidth + width + 8}
                      y={y + barHeight / 2 + 4}
                      fill="currentColor"
                      fillOpacity="0.82"
                      fontSize="12"
                      fontWeight="600"
                    >
                      {show.hours}h ({show.sharePercent}%)
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        )}
      </div>

      {/* Per-show table */}
      <div className="ap-card overflow-hidden rounded-xl">
        <div className="border-b border-[var(--ap-border)] px-5 py-3">
          <h3 className="text-sm font-semibold text-[var(--ap-text)]">Show Breakdown</h3>
        </div>
        <div className="divide-y divide-[var(--ap-border)]">
          {stats.topPodcasts.map((show) => (
            <div
              key={show.podcastId}
              className="flex items-center justify-between gap-4 px-5 py-3 text-sm"
            >
              <div className="min-w-0">
                <div className="truncate font-medium text-[var(--ap-text)]">{show.title}</div>
                <div className="text-xs text-[var(--ap-text-muted)]">
                  {show.category} · {show.episodesCompleted}/{show.totalEpisodes} episodes completed
                </div>
              </div>
              <div className="ap-tabular shrink-0 text-right">
                <div className="font-semibold text-[var(--ap-text)]">{show.hours} hrs</div>
                <div className="text-xs text-[var(--ap-text-muted)]">{show.sharePercent}% share</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
