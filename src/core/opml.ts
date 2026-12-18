import type { EpisodeChapter, PodcastSubscription } from './types';

export interface ParsedOpmlFeed {
  readonly title: string;
  readonly text: string;
  readonly xmlUrl: string;
  readonly htmlUrl?: string;
  readonly description?: string;
  readonly category?: string;
}

export interface ParsedOpmlDocument {
  readonly title: string;
  readonly dateCreated?: string;
  readonly feeds: readonly ParsedOpmlFeed[];
}

export interface ParsedRssEpisode {
  readonly guid: string;
  readonly title: string;
  readonly pubDate: string;
  readonly durationSec: number;
  readonly audioUrl?: string;
  readonly showNotes: string;
  readonly chapters: readonly EpisodeChapter[];
}

export interface ParsedPodcastFeed {
  readonly title: string;
  readonly author: string;
  readonly category: string;
  readonly feedUrl: string;
  readonly siteUrl?: string;
  readonly description: string;
  readonly episodes: readonly ParsedRssEpisode[];
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function unescapeXml(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-fA-F]+);/g, (_match, hex: string) => {
      const cp = Number.parseInt(hex, 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);/g, (_match, dec: string) => {
      const cp = Number.parseInt(dec, 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

export function stripHtml(raw: string): string {
  const decoded = unescapeXml(raw);
  return decoded
    .replace(/<(?:br|\/p|\/div|\/li|\/h[1-6])\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function parseDurationString(raw: string | number | undefined): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
    return Math.round(raw);
  }
  if (typeof raw !== 'string') return 0;
  const trimmed = raw.trim();
  if (!trimmed) return 0;

  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    return Math.max(0, Math.round(Number.parseFloat(trimmed)));
  }

  // HH:MM:SS(.mmm) or MM:SS(.mmm)
  const colonParts = trimmed.split(':');
  if (colonParts.length === 2 || colonParts.length === 3) {
    const nums = colonParts.map((part) => Number.parseFloat(part.trim()));
    if (nums.every((n) => Number.isFinite(n) && n >= 0)) {
      if (nums.length === 2) {
        return Math.round(nums[0] * 60 + nums[1]);
      }
      return Math.round(nums[0] * 3600 + nums[1] * 60 + nums[2]);
    }
  }

  // Human duration like "1h 14m 20s" or "42m"
  let total = 0;
  const hMatch = /(\d+(?:\.\d+)?)\s*h/i.exec(trimmed);
  const mMatch = /(\d+(?:\.\d+)?)\s*m/i.exec(trimmed);
  const sMatch = /(\d+(?:\.\d+)?)\s*s/i.exec(trimmed);
  if (hMatch || mMatch || sMatch) {
    if (hMatch) total += Number.parseFloat(hMatch[1]) * 3600;
    if (mMatch) total += Number.parseFloat(mMatch[1]) * 60;
    if (sMatch) total += Number.parseFloat(sMatch[1]);
    return Math.max(0, Math.round(total));
  }

  return 0;
}

function parseAttributes(attrSource: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRe = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match: RegExpExecArray | null;
  while ((match = attrRe.exec(attrSource)) !== null) {
    const key = match[1].toLowerCase();
    const rawVal = match[2] ?? match[3] ?? '';
    attrs[key] = unescapeXml(rawVal).trim();
  }
  return attrs;
}

function readTagText(xml: string, tagNames: readonly string[]): string {
  for (const tag of tagNames) {
    const escapedTag = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`<${escapedTag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escapedTag}>`, 'i');
    const match = re.exec(xml);
    if (match && match[1].trim().length > 0) {
      return unescapeXml(match[1]).trim();
    }
  }
  return '';
}

function readTagAttributes(xml: string, tagName: string): Record<string, string> | null {
  const escapedTag = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`<${escapedTag}\\b([^>]*?)(?:\\/?)>`, 'i');
  const match = re.exec(xml);
  if (!match) return null;
  return parseAttributes(match[1]);
}

function normalizeIsoDate(raw: string): string {
  if (!raw) return new Date().toISOString();
  const parsed = Date.parse(raw);
  if (Number.isNaN(parsed)) return new Date().toISOString();
  return new Date(parsed).toISOString();
}

export function extractChaptersFromShowNotes(
  showNotes: string,
  totalDurationSec: number,
  prefix: string,
): EpisodeChapter[] {
  const rawMarkers: Array<{ startSec: number; title: string }> = [];
  const lineRe = /(?:^|\n)\s*(?:[-•*]?\s*)?(?:\[|\()?(\d{1,2}:\d{2}(?::\d{2})?)(?:\]|\))?\s*(?:[-–—:]\s*)?([^\n]{2,120})/g;
  let match: RegExpExecArray | null;
  while ((match = lineRe.exec(showNotes)) !== null) {
    const startSec = parseDurationString(match[1]);
    const title = match[2].trim();
    if (title && !rawMarkers.some((m) => m.startSec === startSec)) {
      rawMarkers.push({ startSec, title });
    }
  }

  rawMarkers.sort((a, b) => a.startSec - b.startSec);
  if (rawMarkers.length === 0) return [];

  const duration = Math.max(
    totalDurationSec,
    (rawMarkers[rawMarkers.length - 1]?.startSec ?? 0) + 300,
  );

  return rawMarkers.map((marker, idx) => {
    const nextStart = rawMarkers[idx + 1]?.startSec;
    const endSec =
      nextStart !== undefined && nextStart > marker.startSec
        ? nextStart
        : Math.max(marker.startSec + 60, duration);
    return {
      id: `${prefix}-ch-${idx + 1}`,
      title: marker.title,
      startSec: marker.startSec,
      endSec,
    };
  });
}

function extractPodloveChapters(
  itemXml: string,
  totalDurationSec: number,
  prefix: string,
): EpisodeChapter[] {
  const raw: Array<{ startSec: number; title: string }> = [];
  const chapterRe = /<psc:chapter\b([^>]*?)\/?>/gi;
  let match: RegExpExecArray | null;
  while ((match = chapterRe.exec(itemXml)) !== null) {
    const attrs = parseAttributes(match[1]);
    const startSec = parseDurationString(attrs.start);
    const title = attrs.title?.trim();
    if (title) {
      raw.push({ startSec, title });
    }
  }
  raw.sort((a, b) => a.startSec - b.startSec);
  if (raw.length === 0) return [];

  const duration = Math.max(totalDurationSec, (raw[raw.length - 1]?.startSec ?? 0) + 300);
  return raw.map((entry, idx) => {
    const next = raw[idx + 1];
    const endSec =
      next && next.startSec > entry.startSec
        ? next.startSec
        : Math.max(entry.startSec + 60, duration);
    return {
      id: `${prefix}-psc-${idx + 1}`,
      title: entry.title,
      startSec: entry.startSec,
      endSec,
    };
  });
}

export function parseOpml(xml: string): ParsedOpmlDocument {
  const source = xml.trim();
  if (!source || !/<opml\b/i.test(source)) {
    throw new Error('Invalid OPML document: missing <opml> root element.');
  }

  const headMatch = /<head\b[^>]*>([\s\S]*?)<\/head>/i.exec(source);
  const headXml = headMatch ? headMatch[1] : '';
  const title = readTagText(headXml, ['title']) || 'AntennaPod Subscriptions';
  const dateCreated = readTagText(headXml, ['dateCreated']) || undefined;

  const bodyMatch = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(source);
  if (!bodyMatch) {
    throw new Error('Invalid OPML document: missing <body> section.');
  }

  const bodyXml = bodyMatch[1];
  const tokenRe = /<outline\b([^>]*?)(\/)?>|<\/outline>/gi;
  const folderStack: string[] = [];
  const feeds: ParsedOpmlFeed[] = [];
  const seenUrls = new Set<string>();

  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(bodyXml)) !== null) {
    const full = match[0];
    if (full.startsWith('</')) {
      folderStack.pop();
      continue;
    }

    const attrs = parseAttributes(match[1] ?? '');
    const isSelfClosing = match[2] === '/';
    const xmlUrl = attrs.xmlurl || attrs.url || '';
    const label = attrs.title || attrs.text || '';

    if (xmlUrl) {
      const normalizedUrl = xmlUrl.trim();
      const dedupeKey = normalizedUrl.toLowerCase();
      if (!seenUrls.has(dedupeKey)) {
        seenUrls.add(dedupeKey);
        const category = attrs.category || folderStack[folderStack.length - 1] || undefined;
        feeds.push({
          title: label || normalizedUrl,
          text: attrs.text || label || normalizedUrl,
          xmlUrl: normalizedUrl,
          ...(attrs.htmlurl ? { htmlUrl: attrs.htmlurl } : {}),
          ...(attrs.description ? { description: attrs.description } : {}),
          ...(category ? { category } : {}),
        });
      }
      if (!isSelfClosing) {
        folderStack.push(label || 'Feeds');
      }
    } else if (!isSelfClosing) {
      folderStack.push(label || 'General');
    }
  }

  return {
    title,
    ...(dateCreated ? { dateCreated } : {}),
    feeds,
  };
}

export function exportOpml(
  subscriptions: readonly PodcastSubscription[],
  options: { readonly title?: string; readonly createdAt?: string } = {},
): string {
  const title = options.title ?? 'AntennaPod Subscriptions';
  const createdAt = options.createdAt ?? new Date().toUTCString();

  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<opml version="2.0">',
    '  <head>',
    `    <title>${escapeXml(title)}</title>`,
    `    <dateCreated>${escapeXml(createdAt)}</dateCreated>`,
    '  </head>',
    '  <body>',
  ];

  for (const sub of subscriptions) {
    const attrs = [
      'type="rss"',
      `text="${escapeXml(sub.title)}"`,
      `title="${escapeXml(sub.title)}"`,
      `xmlUrl="${escapeXml(sub.feedUrl)}"`,
    ];
    if (sub.siteUrl) {
      attrs.push(`htmlUrl="${escapeXml(sub.siteUrl)}"`);
    }
    if (sub.description) {
      attrs.push(`description="${escapeXml(sub.description)}"`);
    }
    if (sub.category) {
      attrs.push(`category="${escapeXml(sub.category)}"`);
    }
    lines.push(`    <outline ${attrs.join(' ')} />`);
  }

  lines.push('  </body>', '</opml>');
  return lines.join('\n');
}

export function parsePodcastRss(xml: string, fallbackFeedUrl = ''): ParsedPodcastFeed {
  const source = xml.trim();
  if (!source || !/<channel\b/i.test(source)) {
    throw new Error('Invalid Podcast RSS 2.0 XML: missing <channel> element.');
  }

  const channelMatch = /<channel\b[^>]*>([\s\S]*?)<\/channel>/i.exec(source);
  if (!channelMatch) {
    throw new Error('Invalid Podcast RSS 2.0 XML: unclosed <channel> element.');
  }
  const channelXml = channelMatch[1];

  // Channel header is everything before the first <item>
  const firstItemIdx = channelXml.search(/<item\b/i);
  const headerXml = firstItemIdx >= 0 ? channelXml.slice(0, firstItemIdx) : channelXml;

  const title = readTagText(headerXml, ['title']) || 'Untitled Podcast';
  const author =
    readTagText(headerXml, ['itunes:author', 'dc:creator', 'author', 'managingEditor']) ||
    'Independent Creator';
  const rawDescription =
    readTagText(headerXml, ['description', 'itunes:summary', 'itunes:subtitle']) ||
    'Independent RSS podcast feed.';
  const description = stripHtml(rawDescription);
  const siteUrl = readTagText(headerXml, ['link']) || undefined;

  const atomLinkAttrs = readTagAttributes(headerXml, 'atom:link');
  const feedUrl =
    (atomLinkAttrs?.rel === 'self' ? atomLinkAttrs.href : undefined) ||
    fallbackFeedUrl ||
    siteUrl ||
    `https://feeds.antennapod.local/${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.xml`;

  const catAttrs = readTagAttributes(headerXml, 'itunes:category');
  const category =
    catAttrs?.text || readTagText(headerXml, ['category']) || 'Independent';

  const episodes: ParsedRssEpisode[] = [];
  const itemRe = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let itemMatch: RegExpExecArray | null;
  let index = 0;

  while ((itemMatch = itemRe.exec(channelXml)) !== null) {
    index += 1;
    const itemXml = itemMatch[1];
    const epTitle = readTagText(itemXml, ['title']) || `Episode ${index}`;
    const guid =
      readTagText(itemXml, ['guid']) || `${feedUrl}#ep-${index}-${epTitle.slice(0, 24)}`;
    const pubDate = normalizeIsoDate(readTagText(itemXml, ['pubDate', 'dc:date']));

    const enclosureAttrs = readTagAttributes(itemXml, 'enclosure');
    const audioUrl = enclosureAttrs?.url || undefined;

    const rawDuration = readTagText(itemXml, ['itunes:duration', 'duration']);
    const parsedDuration = parseDurationString(rawDuration);

    const rawNotes =
      readTagText(itemXml, ['content:encoded', 'description', 'itunes:summary']) ||
      `Episode from ${title}.`;
    const showNotes = stripHtml(rawNotes);

    const idPrefix = `rss-${index}`;
    const pscChapters = extractPodloveChapters(itemXml, parsedDuration, idPrefix);
    const noteChapters =
      pscChapters.length > 0
        ? pscChapters
        : extractChaptersFromShowNotes(showNotes, parsedDuration, idPrefix);

    const durationSec =
      parsedDuration > 0
        ? parsedDuration
        : noteChapters.length > 0
          ? noteChapters[noteChapters.length - 1].endSec
          : 1800;

    const chapters: EpisodeChapter[] =
      noteChapters.length > 0
        ? noteChapters
        : [
            {
              id: `${idPrefix}-ch-1`,
              title: epTitle,
              startSec: 0,
              endSec: durationSec,
            },
          ];

    episodes.push({
      guid,
      title: epTitle,
      pubDate,
      durationSec,
      ...(audioUrl ? { audioUrl } : {}),
      showNotes,
      chapters,
    });
  }

  return {
    title,
    author,
    category,
    feedUrl,
    ...(siteUrl ? { siteUrl } : {}),
    description,
    episodes,
  };
}

export const SAMPLE_PODCAST_RSS_XML = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:psc="http://podlove.org/simple-chapters">
  <channel>
    <title>Field Notes in Sound</title>
    <link>https://fieldnotes.audio</link>
    <itunes:author>Mira Lind &amp; Jonah Reyes</itunes:author>
    <itunes:category text="Science" />
    <description>Acoustic ecology, independent radio engineering, and the stories hiding inside everyday soundscapes.</description>
    <item>
      <title>Ep. 14 — Listening to Glacier Melt with Hydrophones</title>
      <guid>fieldnotes-ep-14</guid>
      <pubDate>Tue, 15 Dec 2026 08:00:00 GMT</pubDate>
      <itunes:duration>32:40</itunes:duration>
      <description><![CDATA[<p>We lower paired hydrophones into an Alaskan fjord to hear ancient trapped air bubbles escape glacial ice.</p><p>00:00 Fjord arrival and rig setup<br/>09:15 Underwater acoustics of cracking ice<br/>21:30 Translating hydrophone recordings into climate timelines</p>]]></description>
      <psc:chapters version="1.2">
        <psc:chapter start="00:00:00" title="Fjord Arrival &amp; Hydrophone Rig" />
        <psc:chapter start="00:09:15" title="Why Glacial Bubbles Sound Like Static" />
        <psc:chapter start="00:21:30" title="Acoustic Timelines for Climate Research" />
      </psc:chapters>
    </item>
  </channel>
</rss>`;
