# Hemline

**Offline simulation for a consumer shopping decision.** Compare two illustrated coats, keep a favorite and see how much it costs to choose it. This prototype has no Clothsy integration and does not meet the contest's API requirement.

## Run locally

Extract the whole source archive first. Open **index.html** in a modern desktop Chromium browser with JavaScript enabled. Keep the adjacent files together. No installation, server, network, account, API key or photo is required. The page is responsive. Narrow layouts were tested with browser viewports on a desktop.

1. Compare The Trench with The Crop. Both use the same illustrated dress form. The sample difference is $56.
2. Turn on Hem guides to compare the illustrated edges. Choose Slider and drag the divider, or use the keyboard arrows. Choose A only or B only to inspect a silhouette. The dashed lines refer to the drawings only.
3. Select Keep A and a reason. Swap A ↔ B to change the order. The garment and reason stay together. Swap back and try another B to carry the winner forward. Each new pair starts a fresh decision.
4. Under Simulate failure, choose B. Retry B while A remains available. Choose Both to try recovering in either order. Use Remove to discard just one preview and Preview to restore it.
5. Set The Utility as B. It costs $72 less than The Trench. Keep B for Price, undo the choice, or delete the session.

## Scope and privacy

The built-in drawings and prices are fictional. No human likeness, sizing inference, generative try-on, real product feed or purchase is involved. The only image inputs are original SVG designs in studio.js. A short local timer simulates asynchronous work. The adapter creates browser Blob URLs and revokes them when replaced or cleared. Delete session also aborts jobs and removes the selection, error and decision state. Restart explicitly restores a sample pair. Reload starts fresh.

There is no application storage or remote service. URL revocation does not promise forensic erasure, removal of screenshots or deletion from a future provider. No secret belongs in this client. Any live integration would need a separate server, verified provider terms and documentation, consent, and tested retention and deletion behavior.

## Engineering

- engine.js owns session state, cancellation, stale response disposal and the offline adapter. See CONTRACT.md.
- app.js renders the rack, views, comparison, decision and privacy receipt. style.css and index.html contain the responsive layout and content policy.
- Run `node --test tests/engine.test.js` with Node.js 22+ from this folder. Tests use only built-in modules.
- The internal delivery includes separate Playwright checks and a captioned offline walkthrough. These are evidence of browser behavior only.

## Keyboard and recovery

Use Tab and Shift+Tab to navigate. Enter or Space activates buttons. The slider supports Home, End and arrow keys. Swap and Keep require two ready previews. Press the selected reason again to remove just that reason. When one failed preview is hidden in a single view, use the button in Price check to reach its retry button. Deletion reports the number of local images released and pending tasks cancelled. Restart returns focus to Side by side.

## AI Usage

OpenAI Codex (GPT-6.3 Astra, per the team's role record) developed and tested the integrated client, garment drawings, keyboard behavior, recording and documentation. Gemini 4 Neon contributed an independent comparison prototype. Hemline adapts its garment-following swap, visual reference lines, fault controls and local deletion receipt. The integrated implementation uses Hemline's own rendering and cancellation logic. No generative service is called at runtime.

## Sources and rights

All runtime code and illustrations were developed for this project. No third-party images, fonts or client libraries are bundled. The tests use the built-in Node.js test runner. Local production tools include Playwright for Python, Microsoft Edge and FFmpeg through imageio-ffmpeg. They are not shipped in the client. Distribution and license selection remain with the team.
