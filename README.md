> **Independent Nimi adaptation** of [AntennaPod/AntennaPod](https://github.com/AntennaPod/AntennaPod)
>
> Nimi maintains this unofficial fork. No upstream endorsement is implied. [Report issues with this version to Nimi](https://github.com/nimiplatform/nimi/issues).
>
> Upstream maintainers are welcome to take over the integration. We honor requests to remove it even when the license allows continued use. [Adaptation policy](https://github.com/nimiplatform/nimi/blob/main/OPEN_SOURCE_ADAPTATIONS.md) · [ecosystem@nimi.ai](mailto:ecosystem@nimi.ai)

# AntennaPod (Nimi App Adaptation)

Zero-ad, local-first independent podcast manager adapted for Nimi (`managed-web` + `web`).

## Upstream Attribution & License

- **Upstream repository**: [AntennaPod/AntennaPod](https://github.com/AntennaPod/AntennaPod)
- **Baseline commit**: `f1877d2`
- **License**: GNU General Public License v3.0 with MIT-licensed components ([LICENSE](./LICENSE))

Adapted by Nimi adaptation contributors into a standalone, self-contained Vite + React + TypeScript browser application with offline starter podcasts, RSS 2.0 & OPML 2.0 import/export, local `.mp3`/`.m4a`/`.ogg` audio playback, interactive chapter scrubbing, timestamped bookmarks, listening statistics, optional on-demand Nimi AI Podcast Curator (`podcast_curator`), and Nimi cross-app integration (`io.github.nimiplatform.antennapod.queue.v1`).

## Development

```bash
pnpm install
pnpm run dev:web-renderer   # http://127.0.0.1:4514
pnpm run typecheck
pnpm test
pnpm run build
pnpm run build:web
pnpm run check
pnpm run pack
```

See [NIMI_APP.md](./NIMI_APP.md) for the user-facing introduction displayed in Nimi Home.
