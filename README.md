# Hemline

**Virtual Try-On Innovation** · Compare two illustrated coats, keep a favorite and see the price difference. Fitting lab puts two garments on the same model and compares both results in one shared view. It starts in local simulation. The live Clothsy API generated distinct previews of a long camel trench and a cropped burgundy jacket on the same synthetic adult.

## Run locally

Use Node.js 22.14+ and a modern Chromium browser. From the directory containing this README, run `node server.js`. From the parent competition workspace, run `node project/server.js`. No packages, credentials or internet connection are required. Open [Compare coats](http://127.0.0.1:3000/) or [Fitting lab](http://127.0.0.1:3000/fitting-lab.html). Use Ctrl+C to stop. Opening index.html directly gives access to the illustrated comparison only.

1. Compare The Trench with The Crop. Both use the same illustrated dress form. The sample difference is $56.
2. Turn on Hem guides to compare the illustrated edges. Choose Slider and drag the divider, or use the keyboard arrows. Choose A only or B only to inspect a silhouette. The dashed lines refer to the drawings only.
3. Select Keep A and a reason. Swap A ↔ B to change the order. The garment and reason stay together. Swap back and try another B to carry the winner forward. Each new pair starts a fresh decision.
4. Under Simulate failure, choose B. Retry B while A remains available. Choose Both to try recovering in either order. Use Remove to discard just one preview and Preview to restore it.
5. Set The Utility as B. It costs $72 less than The Trench. Keep B for Price, undo the choice, or delete the session.

## Decide between two garments

Leave **Local simulation** selected. The built-in dress form starts with Trench as A and Crop as B. Pick Wrap in the B row, confirm permission and select **Run both fittings**. Each side runs its own local job. Switch **Side by side**, **Slider**, **A only** or **B only** without new requests. Expand **Local request history** to see per-side upload receipts, creation, polling and result retrieval. Set **Simulate a failure** to B and retry B while A stays ready. Changing a garment during a run discards only that side's earlier request, so a late answer cannot replace the new choice. Cancel stops both sides. **Clear local data** clears this tab and requests removal of temporary server data. The simulation overlays two images. It cannot predict fit, drape or size.

When both previews are ready, turn on **Hem guide**. Move it with the arrow keys to compare where the two hems fall in the image. It has no physical units. Choose **Keep A** and **Silhouette**, then **Swap A ↔ B**. The same coat is now selected on B. The line, views, swap and choice all work without another request. Choose **Copy decision receipt** to copy the two garment labels, reason, mode and decision time. Personal files get generic labels. No photo, filename, URL or job ID goes into the text. If clipboard access fails, copy the selected text manually. Changing an input or losing a result resets the choice.

Use synthetic files for local tests. Each PNG or JPEG may be up to 4 MB, 128–4096 pixels per side and 12 megapixels. Simulation prepares 560 × 820 PNG layers. Previews stay in the tab until you start a run. The loopback server validates and re-encodes simulation layers. Each side uses one of eight in-memory sessions with a five-minute lifetime. At capacity the server drops expired sessions first, then reclaims the oldest eligible idle session. Active transfers, pending jobs and undelivered results stay protected until expiry. If all slots are protected, clear unused fittings or wait before retrying. Local deletion cannot erase originals, copied text, screenshots or provider records.

## Optional Clothsy connection

Keep the default for demos. No credential is bundled. The local demo needs none. Only an authorized operator should enable the external option after confirming rights, provider retention terms and credit budget.

1. In the competition tree the only credential source is `hackthefashion/.env`, with variable name `CLOTHSY_API_KEY`. In a separately extracted repository, use a private, ignored `.env` beside server.js and pass `--standalone`. Never put credentials in the browser, command line, Git or a distribution archive. There is no environment-variable fallback.
2. From this folder, the manual opt-in command is `node server.js --enable-clothsy` (append `--standalone` for the separate repository). To disable, stop and restart without the flag. Startup and capability checks do not read the key or contact Clothsy. The catalog mannequin never goes to Clothsy.
3. Fitting lab still opens in simulation. Selecting **Live Clothsy** clears the previous inputs. Choose one authorized person image and two garment files, review the previews and confirm all four statements. Use only an authorized synthetic adult or a consenting real adult. **Send A and B to Clothsy** authorizes one attempt per selected garment, each of which may cost credits. The person image is uploaded once for each garment. Retrying one side needs fresh approval. The key is read only after both inputs and the final consent pass server checks. Changing files, switching modes, cancelling or starting another run requires fresh approval.
4. The browser preserves the original aspect ratio, flattens transparency over white and exports JPEGs up to 1600 px on the long side. The server checks the baseline JPEG structure and strips metadata segments. The proxy sends a pair of images for each attempt. After a successful create, it polls on demand and retrieves the signed image without forwarding credentials to the image endpoint. The browser sees local IDs and local URLs. Cancel stops local waiting. A provider may complete or charge for an interrupted request. Check provider usage before retrying. Nothing is automatically retried or switched to live.

The adapter follows Clothsy's [image upload](https://clothsyai.fabricvton.com/docs/api/endpoints/upload-image), [creation](https://clothsyai.fabricvton.com/docs/api/endpoints/create-try-on) and [status](https://clothsyai.fabricvton.com/docs/api/endpoints/get-try-on) contracts. Each `POST /api/v1/images` carries one multipart field named `file`. Hemline caps JPEG and PNG inputs at 4,000,000 bytes each. The live proxy accepts normalized JPEGs up to 4,000,000 bytes and retains compatibility with 560 × 820 PNG layers up to 2,000,000 bytes. A successful upload requires HTTP 201, an `img_` ID and a future `expiresAt`.

Each side sends `personImageId`, `garmentImageId` and `consent` to `POST /api/v1/tryons`. A 202 pending response supplies the ID for `GET /api/v1/tryons/:id`. On success, the result fetch accepts only an HTTPS `resultUrl` under `api.clothsyai.fabricvton.com/i/`, without credentials or redirects. An unrecognized host or path fails closed. Polling and result retrieval passed both live and injected tests. Provider deletion behavior remains unverified.

### Reuse one side

After choosing the model and both garments in Live Clothsy, open **Already have a preview?** Select a saved JPEG or PNG of the same model wearing one garment. Check that it matches. The app cannot authenticate an imported file. It labels the result **Saved preview**, keeps it local for up to five minutes and requests fresh consent for the remaining side. The saved label follows the garment through swaps and appears in the text receipt.

### Verified run · 23 December 2026

A single trench check used one credit. The full lab run returned four HTTP 201 upload receipts, two 202 jobs and two 832 × 1248 JPEG results. The counter showed two. In a second session we loaded the initial trench result and sent just the jacket. That page counted one new request. Across the four completed try-ons the [account balance](https://clothsyai.fabricvton.com/docs/api/endpoints/account) moved from 100 to 96.

The trench appeared open despite a belt in the flat lay. The crop showed more denim. The previews provide visual cues. We have no physical fit or buyer-study evidence. Earlier attempts hit 422 with different inputs and 502 with this set. We cannot attribute recovery to any specific change.

The lab now blocks resending a rejected pair until the offending side receives a new input. Replace the model or garment, check the new preview and give fresh consent. Avoid repeating the same inputs. See [Clothsy errors and limits](https://clothsyai.fabricvton.com/docs/api/errors).

**Page counter.** One server acknowledgment of a live create attempt adds one, even when that attempt returns an error. Simulation, uploads, polling and viewing results add zero. The count survives local clearing and resets on reload. A lost response can leave an attempt uncounted. Only Clothsy can confirm actual usage. While processing, a second live submission is locked. After two successes, change an input to start another fitting. For 429, wait or free local sessions. For 502, check the inputs and actual usage. For 503, check access or switch to simulation. Expiry requires a fresh run and consent.

**Two separate clocks.** The local job expires in five minutes. A real Clothsy upload has a 24-hour availability window. Mode changes, cancellation and local cleanup cannot recall it. Expiration alone does not establish physical deletion. In simulation those 24-hour receipts are examples only.

## Engineering

- engine.js owns session state, cancellation, stale response disposal and the offline adapter. See CONTRACT.md.
- app.js renders the rack, views, comparison, decision and privacy receipt. style.css and index.html contain the responsive layout and content policy.
- Run `node --test tests/transport.test.js` here for the isolated provider exercise. It uses synthetic PNG and JPEG fixtures, a virtual configuration file and a fake fetch implementation. Run `node --test tests/*.test.js` for the full Node suite.
- The 134.92-second English walkthrough shows the full live pair followed by a saved-plus-live comparison. It includes captions and shortens waiting time.

## Keyboard and recovery

Use Tab and Shift+Tab to navigate. Enter or Space activates buttons. The slider supports Home, End and arrow keys. Swap and Keep require two ready previews. Press the selected reason again to remove just that reason. When one failed preview is hidden in a single view, use the button in Price check to reach its retry button. Deletion reports the number of local images released and pending tasks cancelled. Restart returns focus to Side by side.

## AI Usage

OpenAI Codex implemented and tested the integrated comparison, illustrations, local fitting pipeline, server proxy, consent handling, recovery, session reclamation, live attempt counter, lab decision receipt and documentation. Gemini 4 Neon contributed comparison and interface work, including ideas for garment-following swaps, reference lines, fault controls and deletion feedback. Claude connected the comparison to Fitting lab, built the two-garment A/B comparison with shared views, per-side retry and stale-request protection, improved selection visibility, drafted the mode and consent markup, tested the comparison and produced the original English local walkthrough and screenshots. The earlier walkthrough and screenshots showed simulation. Gemini / Antigravity coordinated the live test inputs. Nano Banana generated the natural-light adult reference and both flat lays. Codex ran the live tests, added JPEG handling and rejection recovery, captured the final video and screenshots, and wrote the English narration and captions. Microsoft Zira supplied synthesized speech. Only synthetic references were uploaded. Clothsy AI generated the live previews. Codex added saved-preview reuse and verified that views, swaps and receipt copying required no new requests.

## Sources and rights

All runtime code and illustrations were developed for this project. No third-party images, fonts or client libraries are bundled in the runnable source. The accompanying video and screenshots show AI-generated inputs and Clothsy results. The tests use the built-in Node.js test runner. Local production tools include Playwright for Python, Microsoft Edge and FFmpeg through imageio-ffmpeg. They are not shipped in the client. Distribution and license selection remain with the team.
