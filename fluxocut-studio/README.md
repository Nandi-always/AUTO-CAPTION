# Fluxo Studio — Phase 1

A local-first, dark editorial-style dashboard foundation for an AI-powered multilingual video caption editor.

## Requirements
- Windows 10/11
- Node.js 20 LTS or newer
- npm

## Run locally
1. Extract this ZIP.
2. Open the `fluxocut-studio` folder in VS Code.
3. Open Terminal in that folder.
4. Run `npm install`
5. Run `npm run dev`
6. Open the local URL printed by Vite (usually http://localhost:5173).

## Current Phase 1 scope
- Responsive dashboard shell and navigation
- New project creation
- Project search, rename, delete and reopen state
- Local persistence using browser localStorage
- Caption preset collection management (create and delete)
- Template discovery cards and category filters
- No cloud account, subscription, paid API or backend dependency

The starter dashboard intentionally shows a real empty state until projects are created. It does not fabricate transcription results or pretend AI work has happened.

## Planned phases
1. Dashboard and product shell (this package)
2. Video upload, metadata, thumbnail and preview
3. FastAPI backend + FFmpeg audio extraction
4. Faster-Whisper transcription and word timestamps
5. Translation / transliteration
6. Caption template engine and word-level styling
7. Timeline and editing tools
8. Silence detection and removal
9. FFmpeg export
10. Integration testing and performance optimization

## Important implementation note
The AI/video-processing phases are not implemented in this Phase 1 starter. They will be connected through explicit backend APIs rather than simulated in the browser.
