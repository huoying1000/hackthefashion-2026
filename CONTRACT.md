# Hemline integration contract v1

Open index.html directly. Load engine.js before the UI. No packages, network, uploads or storage. Use the global lexical binding Hemline in page scripts, not a property on window. CommonJS is available for local tests.

- Hemline.catalog contains four built-in items with id, name, color, price (fictional USD), cut and hex. No arbitrary URLs, files or human subjects.
- Hemline.createSession(adapter, onChange) returns a controller. Read its snapshot() on mount. onChange receives a fresh snapshot after each change. Start with two distinct selections, no renders.
- Each snapshot contains slots (indices 0 and 1, each with id, phase and url), kept (index or null), reason (string) and deleted (boolean). Phases are idle, pending, ready, error. Only ready has a temporary image URL. Render using img.src and remove old elements on change.
- select(index, id) replaces one item, invalidates that side and clears the decision. Duplicate or unknown items are rejected. render(index, fail = false) requests one preview, with explicit simulated failure for testing. retry by calling render(index). Only idle or error slots can start. UI may call both independently.
- discard(index) removes one rendered preview, retaining its catalog selection and clearing the decision. keep(index, reason) records a choice only after both previews succeed. Re-selecting the same winner without a reason preserves the previous reason. Choosing a different winner clears it. keep(null) clears the decision.
- swap() exchanges two ready slots and their images, preserving the winning garment and its reason. It returns false during loading, failure or deletion. Replacing either garment starts a fresh comparison.
- clear() aborts, releases images and blanks both slots. restart() restores defaults only after deletion. No decision or image survives reload. The UI resets its guides, slider and focus independently of the engine.
- adapter.render({item, signal, fail}) returns a Promise of {url, release()}. Adapter owns cleanup until resolution. Controller releases on replacement, deletion and stale resolution. Rejects map to a generic recoverable error without logging private details.

The offline adapter creates SVG Blob URLs for dress forms. Built-in drawings remain part of the app. Release revokes temporary browser access, with no claim of physical memory erasure. This contract is internal. It describes no Clothsy endpoint or remote deletion guarantee. A future server integration requires verified documentation, consent and retention review, server-only credentials, and separate end-to-end evidence.
