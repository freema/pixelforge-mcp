# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.3.1] - 2026-12-22

### Fixed

- Model aliases point to models Google still serves. `flash` and `pro` pointed to `gemini-3.1-flash-image-preview` and `gemini-3-pro-image-preview`, which Google lists as shut down on 2026-06-25, and the default `nano-banana` pointed to `nano-banana-pro-preview`, which is not in Google's model list. They now resolve to `gemini-3.1-flash-image` and `gemini-3-pro-image` (the default).
- An unknown `model` value is no longer silently replaced by the default model. A full Gemini model ID is sent to the API unchanged, as the tool schemas always said; a value that cannot be a model ID is rejected before any request. Tool responses report the model ID that was really used, not the alias that was asked for.
- `process_sprite` no longer overwrites the input file when `outputPath` is missing: the result is saved next to it as `<name>-processed.png`. The downscale it always applied (longest side 64 px) is now documented and controlled by the new `size` parameter; `size: 0` keeps the resolution.
- `forge_item_kit` honours `style`; its prompt did not mention the style or pixel art at all.
- `forge_background` and `forge_thumbnail` save data that matches the file extension. When the model answered with JPEG, the JPEG bytes used to be written to the `.png` path as they were.
- PNG files with a palette, grayscale, grayscale with alpha, 1/2/4-bit and 16-bit depth are now read. Interlaced PNGs and files that are not images are rejected with a clear message.
- `forge_animation`: when a frame fails midway, the error lists the frames that were already generated and saved.
- The temporary grid template is removed also when generation fails.

### Security

- `references` accepts only real images. The content of every reference file is sent to the Gemini API, and any readable file used to be sent as `image/png`. A file is now checked by its signature (PNG, JPEG or WebP, at most 15 MB) and refused otherwise.
- The API key travels in the `x-goog-api-key` header instead of the request URL, so it cannot end up in URL logs.

### Changed

- Arguments are validated before any paid API call: a missing `outputPath` or `outputPrefix`, a wrong type or an invalid model fails immediately. `forge_animation` accepts at most 16 `frames` (every frame is one request in the default mode).
- Requests to the Gemini API time out after 120 seconds (`PIXELFORGE_TIMEOUT_MS` changes that).
- New aliases: `nano-banana-3` / `banana-3` (`gemini-nano-banana-3`), `nano-banana-2.1` (`gemini-nano-banana-2.1`), `flash-lite` (`gemini-3.1-flash-lite-image`), `nano-banana-pro`. `gemini-2.5-flash-image` (`25`) stays, but Google shuts it down on 2027-03-15.
- `npm run test:run`, `check:all` and `prepublishOnly` run unit tests only. The integration tests call the paid Gemini API and now run solely through `npm run test:integration`; they used to run whenever `GEMINI_API_KEY` was set.

## [0.3.0] - 2026-11-06

### Added

- `background: "chromakey"` for `forge_sprite` and `forge_animation`: the sprite is generated on a pure green (`#00FF00`) screen that is removed with an HSV-based keyer, giving cleaner edges than the black/white backgrounds and never eating dark or light pixels of the sprite itself.
- `forge_animation` reference-chain mode (`useReferenceChain`, on by default): every frame is generated in its own request with the first frame as a reference image, which keeps proportions, colors and outlines consistent. Set `useReferenceChain: false` to get the previous single sprite-sheet behavior.
- Listing in the official [MCP Registry](https://registry.modelcontextprotocol.io) as `io.github.freema/pixelforge-mcp` (`server.json`, `mcpName`, publish workflow).
- README: documentation for backgrounds and chroma key transparency, `forge_tileset` and `forge_item_kit`.
- Node.js 24 in the CI matrix.

### Changed

- `forge_animation` now makes one Gemini request per frame by default (see reference-chain mode above), so an animation uses as many requests as it has frames.
- `@modelcontextprotocol/sdk` raised from `^1.17.1` to `^1.32.2`, and all transitive dependencies refreshed. `npm audit --omit=dev` reports no vulnerabilities. The update itself does not change the tool list or the tool schemas.
- Development dependencies refreshed within their current major versions (vitest 4.1, eslint 10.14, typescript-eslint 8.72, prettier 3.9, tsx 4.23).
- Releases are published to npm from GitHub Actions through trusted publishing (OIDC) with provenance; no npm token is involved.

### Fixed

- The server now reports its real version in the MCP `initialize` response (it was stuck at `0.1.0`).

## [0.2.0] - 2026-03-21

### Added

- Smart backgrounds (`auto` and named scene colors), `forge_tileset`, `forge_item_kit`, template-guided animations.

## [0.1.1] - 2026-03-08

### Fixed

- The publish workflow runs only on a GitHub release.

## [0.1.0] - 2026-03-08

### Added

- Initial release.

[0.3.1]: https://github.com/freema/pixelforge-mcp/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/freema/pixelforge-mcp/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/freema/pixelforge-mcp/compare/v0.1.1...v0.2.0
[0.1.1]: https://github.com/freema/pixelforge-mcp/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/freema/pixelforge-mcp/releases/tag/v0.1.0
