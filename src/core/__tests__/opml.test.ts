import { describe, expect, it } from 'vitest';
import {
  exportOpml,
  parseDurationString,
  parseOpml,
  parsePodcastRss,
  SAMPLE_PODCAST_RSS_XML,
} from '@/core/opml';
import { createStarterState } from '@/core/podcasts';

describe('OPML 2.0 & Podcast RSS 2.0 parser/serializer', () => {
  it('parses duration strings across HH:MM:SS, MM:SS, seconds, and human notation', () => {
    expect(parseDurationString('01:12:30')).toBe(4350);
    expect(parseDurationString('42:15')).toBe(2535);
    expect(parseDurationString('1840')).toBe(1840);
    expect(parseDurationString('00:05:12.500')).toBe(313);
    expect(parseDurationString('1h 15m')).toBe(4500);
    expect(parseDurationString('')).toBe(0);
  });

  it('round-trips subscriptions through OPML 2.0 export and parse with XML escaping', () => {
    const starter = createStarterState();
    const xml = exportOpml(starter.subscriptions, {
      title: 'AntennaPod & Friends "2026"',
      createdAt: 'Fri, 18 Dec 2026 12:00:00 GMT',
    });

    expect(xml).toContain('<opml version="2.0">');
    expect(xml).toContain('AntennaPod &amp; Friends &quot;2026&quot;');

    const parsed = parseOpml(xml);
    expect(parsed.title).toBe('AntennaPod & Friends "2026"');
    expect(parsed.feeds).toHaveLength(5);
    expect(parsed.feeds[0].title).toBe('Systems & Signals');
    expect(parsed.feeds[0].xmlUrl).toBe('https://feeds.systemssignals.fm/rss.xml');
    expect(parsed.feeds[0].category).toBe('Technology');
  });

  it('parses nested OPML folders as categories and deduplicates duplicate xmlUrls', () => {
    const nestedOpml = `<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0">
  <head><title>Nested List</title></head>
  <body>
    <outline text="Science &amp; Space">
      <outline type="rss" text="Deep Sky" xmlUrl="https://deepsky.fm/rss.xml" htmlUrl="https://deepsky.fm" />
      <outline type="rss" text="Deep Sky Dup" xmlUrl="https://deepsky.fm/rss.xml" />
    </outline>
    <outline text="History">
      <outline type="rss" text="Old Bridges" xmlUrl="https://bridges.org/feed.xml" />
    </outline>
  </body>
</opml>`;

    const parsed = parseOpml(nestedOpml);
    expect(parsed.feeds).toHaveLength(2);
    expect(parsed.feeds[0].category).toBe('Science & Space');
    expect(parsed.feeds[0].htmlUrl).toBe('https://deepsky.fm');
    expect(parsed.feeds[1].category).toBe('History');
  });

  it('rejects malformed OPML documents without root elements', () => {
    expect(() => parseOpml('<html><body>No opml</body></html>')).toThrow(/Invalid OPML/);
  });

  it('parses Podcast RSS 2.0 XML with iTunes metadata and Podlove Simple Chapters', () => {
    const parsed = parsePodcastRss(SAMPLE_PODCAST_RSS_XML);

    expect(parsed.title).toBe('Field Notes in Sound');
    expect(parsed.author).toBe('Mira Lind & Jonah Reyes');
    expect(parsed.category).toBe('Science');
    expect(parsed.episodes).toHaveLength(1);

    const ep = parsed.episodes[0];
    expect(ep.guid).toBe('fieldnotes-ep-14');
    expect(ep.durationSec).toBe(32 * 60 + 40);
    expect(ep.chapters).toHaveLength(3);
    expect(ep.chapters[0]).toMatchObject({
      title: 'Fjord Arrival & Hydrophone Rig',
      startSec: 0,
      endSec: 9 * 60 + 15,
    });
    expect(ep.chapters[2]).toMatchObject({
      title: 'Acoustic Timelines for Climate Research',
      startSec: 21 * 60 + 30,
      endSec: 32 * 60 + 40,
    });
  });

  it('falls back to extracting inline timestamp chapters from show notes when Podlove tags are absent', () => {
    const rssWithoutPsc = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd">
  <channel>
    <title>Minimalist Audio</title>
    <itunes:author>Lina Park</itunes:author>
    <description>Independent audio craft.</description>
    <item>
      <title>Ep. 3 — Microphone Placement</title>
      <guid>min-3</guid>
      <itunes:duration>25:00</itunes:duration>
      <enclosure url="https://cdn.minimalistaudio.org/ep3.mp3" type="audio/mpeg" length="12000000" />
      <description>00:00 Room Reflections
07:30 Proximity Effect
16:45 Pop Filter Geometry</description>
    </item>
  </channel>
</rss>`;

    const parsed = parsePodcastRss(rssWithoutPsc, 'https://minimalistaudio.org/rss.xml');
    expect(parsed.feedUrl).toBe('https://minimalistaudio.org/rss.xml');
    expect(parsed.episodes[0].audioUrl).toBe('https://cdn.minimalistaudio.org/ep3.mp3');
    expect(parsed.episodes[0].chapters).toHaveLength(3);
    expect(parsed.episodes[0].chapters[1]).toMatchObject({
      title: 'Proximity Effect',
      startSec: 450,
      endSec: 1005,
    });
  });
});
