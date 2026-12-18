# AntennaPod

Zero-ad, local-first independent podcast manager in your browser—manage your Queue, triage your Inbox, browse Subscriptions, import or export OPML 2.0 and Podcast RSS 2.0 feeds, play local audio files, scrub interactive chapters, capture timestamped bookmarks, and inspect Listening Statistics without any login wall.

## What you can do today

- **Manage Podcasts Across Five Clean Views**: Open directly into **Home**, **Queue**, **Inbox**, **Subscriptions**, and **Statistics** with automatic light and dark surface themes. Explore five preloaded independent technology, science, design, history, and open-web podcasts (14 episodes total) with chapter timelines, rich show notes, transcript excerpts, and starter bookmarks.
- **Listen with the Persistent Bottom Podcast Deck**: Play, pause, skip `-15s` or `+30s`, scrub across interactive chapter markers, adjust playback speed from `0.75x` to `2.5x`, set a **Sleep Timer** (`15m`, `30m`, `45m`, or `End of Episode`), and reorder your upcoming Queue. Starter episodes run a smooth offline timer with subtle Web Audio cues so every control works immediately without network access.
- **Play Local Audio Files**: Drag and drop or choose local `.mp3`, `.m4a`, `.ogg`, or `.wav` files to listen directly in-browser via HTML5 `<audio>` and `URL.createObjectURL`.
- **Import & Export OPML 2.0 and Parse Podcast RSS 2.0**: Paste standard Podcast RSS 2.0 XML feeds (supporting `itunes:duration`, show notes, Podlove Simple Chapters, and inline timestamps) to subscribe immediately, or import and export portable OPML 2.0 subscription files.
- **Capture Timestamped Bookmarks & Review Listening Statistics**: Save notes and quotes pinned to the exact second and chapter, jump back with one click, and view total listening hours, completion rate, and a top-podcasts breakdown chart.
- **Use the On-Demand AI Podcast Curator**:
  - **Distill Episode Show Notes & Actionable Bookmarks**: Open the **AI Podcast Curator** drawer to extract concise key takeaways and timestamped bookmarks from the active episode's show notes or pasted transcript, then save them directly onto the episode in one click.
  - **Build Commute Queue**: Enter your target commute duration and topic preference to curate a time-boxed listening queue from your subscriptions and inbox, then apply it to your Queue in one click.
- **Provide Cross-App Queue & Subscription Access (`io.github.nimiplatform.antennapod.queue.v1`)**: When approved in Nimi Home Integrations, other local Nimi apps can read your ordered listening queue (`queue.list`) and podcast subscriptions (`subscriptions.list`).

## Setup and sign-in

- No account, remote server, or Nimi PC connection is required to subscribe to pasted RSS feeds, import or export OPML 2.0 files, manage your Queue and Inbox, play starter episodes or local audio files, save bookmarks, or view Listening Statistics.
- Connecting to Nimi PC is requested only on demand when you run an action inside the **AI Podcast Curator** drawer (`podcast_curator` text slot). Model selection is managed in Nimi Center, and cross-app integration permissions are managed in Nimi Home Integrations.

## Data and storage

- Your subscriptions, episodes, queue order, inbox status, playback positions, playback speed, timestamped bookmarks, saved AI digests, and listening statistics are stored locally in your browser's `localStorage` so your workspace stays private and persists across reloads and transient disconnects.
- Imported local `.mp3`, `.m4a`, `.ogg`, and `.wav` files play directly in-browser via `URL.createObjectURL` and are never uploaded to external servers. Local file object URLs remain playable for the active browser session while episode metadata, progress, and bookmarks persist locally.
- No publisher cloud account, ad network, or telemetry is bundled.
- When you use the AI Podcast Curator drawer, only the active episode metadata, show notes or transcript text you choose to distill, or your subscription episode catalog titles and durations for queue curation are sent to your configured Nimi Runtime text model.

## Limits and help

- Because this app runs fully client-side without a proxy server, live HTTP RSS feed polling is limited by remote feed CORS headers; pasting RSS 2.0 XML directly or importing OPML 2.0 files works reliably offline.
- Audio playback supports browser-decoded formats (`.mp3`, `.m4a`, `.ogg`, `.wav`). Background mobile downloads, Android Auto, and gpodder server sync are not bundled in this web adaptation.
- AI-generated takeaways, bookmarks, and commute queue plans are assistive drafts—review them before saving or applying them.
- Adapted from the open-source [AntennaPod](https://github.com/AntennaPod/AntennaPod) project (GPL-3.0 with MIT-licensed parts). Report Nimi adaptation issues at [nimiplatform/AntennaPod](https://github.com/nimiplatform/AntennaPod/issues).
