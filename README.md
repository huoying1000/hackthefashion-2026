# Hemline

**Virtual Try-On Innovation** · Compare two illustrated coats, keep a favorite and see the price difference. Fitting lab lets you inspect two images together. It starts in local simulation. The optional Clothsy proxy has been exercised with an injected provider only. Live integration and contest eligibility remain unverified.

## Run locally

Use Node.js 22.14+ and a modern Chromium browser. From the directory containing this README, run `node server.js`. From the parent competition workspace, run `node project/server.js`. No packages, credentials or internet connection are required. Open [Compare coats](http://127.0.0.1:3000/) or [Fitting lab](http://127.0.0.1:3000/fitting-lab.html). Use Ctrl+C to stop. Opening index.html directly gives access to the illustrated comparison only.

1. Compare The Trench with The Crop. Both use the same illustrated dress form. The sample difference is $56.
2. Turn on Hem guides to compare the illustrated edges. Choose Slider and drag the divider, or use the keyboard arrows. Choose A only or B only to inspect a silhouette. The dashed lines refer to the drawings only.
3. Select Keep A and a reason. Swap A ↔ B to change the order. The garment and reason stay together. Swap back and try another B to carry the winner forward. Each new pair starts a fresh decision.
4. Under Simulate failure, choose B. Retry B while A remains available. Choose Both to try recovering in either order. Use Remove to discard just one preview and Preview to restore it.
5. Set The Utility as B. It costs $72 less than The Trench. Keep B for Price, undo the choice, or delete the session.

## Try the two-image demo

Leave **Local simulation** selected. Use the built-in dress form and Wrap coat, confirm permission and select **Run fitting**. Expand **Local request history** to see two simulated upload receipts, creation, polling and result retrieval. Try **Simulate a failure**, retry, or cancel during processing. **Clear local data** clears this tab and requests removal of temporary server data. The simulation overlays two images. It cannot predict fit, drape or size.

Use synthetic files for local tests. Each PNG or JPEG may be up to 4 MB, 128–4096 pixels per side and 12 megapixels. The browser prepares 560 × 820 PNGs. Previews stay in the tab until you start a run. The loopback server validates and re-encodes layers, holds at most eight lab sessions in memory and expires them after five minutes. Local deletion does not erase originals, screenshots or provider records.

## Optional Clothsy connection

Keep the default for demos. Only an authorized operator should enable the external option after confirming rights, provider retention terms and credit budget.

1. In the competition tree the only credential source is `hackthefashion/.env`, with variable name `CLOTHSY_API_KEY`. In a separately extracted repository, use a private, ignored `.env` beside server.js and pass `--standalone`. Never put credentials in the browser, command line, Git or a distribution archive. There is no environment-variable fallback.
2. From this folder, the manual opt-in command is `node server.js --enable-clothsy` (append `--standalone` for the separate repository). To disable, stop and restart without the flag. Startup and capability checks do not read the key or contact Clothsy. The catalog mannequin never goes to Clothsy.
3. Fitting lab still opens in simulation. Selecting **Clothsy** clears the previous pair. Choose two new authorized files, review the previews and confirm all four statements. The adult subject must agree. **Send to Clothsy** authorizes one attempt, which may cost credits. The key is read only after both inputs and the final consent pass server checks. Changing files, switching modes, cancelling or starting another run requires fresh approval.
4. The proxy sends the two normalized PNGs, creates one job with an idempotency key, polls on demand and retrieves the signed image without forwarding credentials to the image endpoint. The browser sees local IDs and local URLs. Cancel stops local waiting. A provider may complete or charge for an interrupted request. Check provider usage before retrying. Nothing is automatically retried or switched to live.

The adapter follows Clothsy's [image upload](https://clothsyai.fabricvton.com/docs/api/endpoints/upload-image), [creation](https://clothsyai.fabricvton.com/docs/api/endpoints/create-try-on) and [status](https://clothsyai.fabricvton.com/docs/api/endpoints/get-try-on) contracts. Each `POST /api/v1/images` carries one multipart field named `file`. Hemline caps JPEG and PNG inputs at 4,000,000 bytes each. The local proxy accepts only the browser's normalized PNG layers, capped at 2,000,000 bytes each. A successful upload requires HTTP 201, an `img_` ID and a future `expiresAt`.

**Two separate clocks.** The local job expires in five minutes. A real Clothsy upload has a 24-hour availability window. Mode changes, cancellation and local cleanup cannot recall it. Expiration alone does not establish physical deletion. In simulation those 24-hour receipts are examples only. The full transport has run against injected responses. Live acceptance, result hosting, account permissions and provider deletion behavior remain unverified.

## Engineering

- engine.js owns session state, cancellation, stale response disposal and the offline adapter. See CONTRACT.md.
- app.js renders the rack, views, comparison, decision and privacy receipt. style.css and index.html contain the responsive layout and content policy.
- Run `node --test tests/transport.test.js` here for the isolated provider exercise. It uses synthetic PNGs, a virtual configuration file and a fake fetch implementation. Run `node --test tests/*.test.js` for the full Node suite.
- The internal delivery includes separate Playwright checks and a captioned offline walkthrough. These are evidence of browser behavior only.

## Keyboard and recovery

Use Tab and Shift+Tab to navigate. Enter or Space activates buttons. The slider supports Home, End and arrow keys. Swap and Keep require two ready previews. Press the selected reason again to remove just that reason. When one failed preview is hidden in a single view, use the button in Price check to reach its retry button. Deletion reports the number of local images released and pending tasks cancelled. Restart returns focus to Side by side.

## AI Usage

OpenAI Codex implemented and tested the integrated comparison, illustrations, local fitting pipeline, server proxy, consent handling, recovery and documentation. Gemini 4 Neon contributed comparison and interface work, including ideas for garment-following swaps, reference lines, fault controls and deletion feedback. Claude connected the comparison to Fitting lab, improved selection visibility, drafted the mode and consent markup, tested the comparison and produced the English local walkthrough and screenshots. Local simulation uses deterministic graphics. An explicitly authorized external run would use Clothsy for AI image generation. All recorded demonstrations and tests used synthetic data, with no live Clothsy inference.

## Sources and rights

All runtime code and illustrations were developed for this project. No third-party images, fonts or client libraries are bundled. The tests use the built-in Node.js test runner. Local production tools include Playwright for Python, Microsoft Edge and FFmpeg through imageio-ffmpeg. They are not shipped in the client. Distribution and license selection remain with the team.
