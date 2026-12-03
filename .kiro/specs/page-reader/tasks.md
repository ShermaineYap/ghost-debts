# Implementation plan: page-reader

Scaffold first. Do not overwrite `LICENSE`, `README.md`, `.gitignore`, `.kiroignore`, `.env.example` or `.kiro`.

- [x] 1. Scaffold the Next.js app without touching existing files
  - [x] 1.1 Generate the app in a temporary directory (`npx create-next-app@latest ../_scaffold --ts --tailwind --app --eslint --no-src-dir --import-alias "@/*" --use-npm`), then copy everything except `README.md`, `.gitignore`, `LICENSE`, `.kiroignore`, `.env.example`, `.git` and `.kiro` into the repo, and delete the temporary directory.
    - Append any missing lines from the generated `.gitignore` to the existing one. Do not remove lines.
    - Back up the five protected files and the `.kiro` tree first, and compare afterwards with `git status` and `git diff --stat`; only `.gitignore` may show additions.
    - _Requirements: 1.1, 1.5_
  - [x] 1.2 Confirm `tsconfig.json` has `"strict": true`. Make the layout mobile-first and use the dark theme in `app/globals.css`.
    - _Requirements: 1.1_
  - [x] 1.3 Install `zod`, `@google/genai`, and dev dependencies `vitest`, `fast-check`.
    - _Requirements: 1.4_
  - [x] 1.4 Add `vitest.config.ts` (node environment, `@` alias, `tests/**/*.test.ts`). Set scripts `"test": "vitest --run"`, keep `dev` and `build`.
    - _Requirements: 1.2, 1.3_
  - [x] 1.5 Add a trivial passing test, run `npm test` and `npm run build` with no `GEMINI_API_KEY` set, and verify the protected files are unchanged.
    - _Requirements: 1.3, 1.5, 1.6_

- [x] 2. Schema and pure logic
  - [x] 2.1 Write `lib/schema.ts` with `rowSchema`, `readingSchema`, and the stored row schema.
    - _Requirements: 6.1, 6.4_
  - [x] 2.2 Write property tests for the schema: accepts generated valid readings; rejects each single invalid field (non-integer, negative, confidence out of range, NaN, empty name, missing field).
    - _Requirements: 6.4, 12.4_
  - [x] 2.3 Write `lib/money.ts` (`parseRm`, `formatRm`) with integer arithmetic only. Property test: `parseRm(formatRm(n)) === n` for non-negative safe integers; invalid text returns null.
    - _Requirements: 9.4_
  - [x] 2.4 Write `lib/haunt.ts` (`HAUNT_THRESHOLD`, `isHaunted`, `cellKey`, `hauntedCells`, `canSave`).
    - _Requirements: 8.2, 8.3, 8.4, 8.7, 10.3_
  - [x] 2.5 Property tests for `isHaunted` (including the 0.8 boundary as an example) and `canSave`.
    - _Requirements: 12.1, 12.2_
  - [x] 2.6 Write `lib/image.ts` `targetSize`. Property test: long side at most 1600, never larger than source, aspect error within 1 px, both sides at least 1.
    - _Requirements: 4.1, 4.2, 4.4, 12.3_

- [x] 3. Storage and save guard
  - [x] 3.1 Write `lib/storage.ts`: try/catch get and set, a store interface that tests can fake, the privacy-notice flag, the daily counter with a local-date key, and a pages list.
    - _Requirements: 3.3, 7.1, 7.3_
  - [x] 3.2 Unit tests with a throwing store and a fake clock: counter rollover, failure returns an error and does not throw.
    - _Requirements: 7.3, 10.7_
  - [x] 3.3 Write `lib/ledger.ts` `saveConfirmedPage`: check `canSave` first, map to the stored shape without confidence, write once.
    - _Requirements: 10.4, 10.5, 10.6, 10.8_
  - [x] 3.4 Property test: when `canSave` is false the store is unchanged and the result is `unresolved`. Unit test: saved rows hold the corrected values; a failing store returns `storage`.
    - _Requirements: 10.6, 10.7, 12.7_

- [x] 4. Read route
  - [x] 4.1 Write `lib/reader.ts`: `READER_MODEL`, `buildPrompt`, the model response schema (Gemini `Type` format), and `readPage(bytes, client)` that returns the response text.
    - _Requirements: 5.1, 5.7, 5.8_
  - [x] 4.2 Write `app/api/read-page/route.ts` following the design: key check, type and size checks, 30 s timeout, JSON parse, zod validation, `Cache-Control: no-store`, no logging.
    - _Requirements: 5.1 to 5.6, 6.2, 6.3_
  - [x] 4.3 Route tests with an injected fake client: success, missing key, empty body, wrong type, over 5 MB, invalid JSON, schema failure, thrown error. Assert that no response body contains the key.
    - _Requirements: 5.2, 5.3, 5.4, 5.5, 6.3, 12.5_
  - [x] 4.4 Grep the route and `lib/reader.ts` to confirm there is no `console.` call and no use of the key outside the server.
    - _Requirements: 5.2, 5.6_

- [x] 5. Sample page for demo mode
  - [x] 5.1 Create `public/samples/sample-page-1.json` with invented names, at least 8 rows, at least 3 haunted cells (names and amounts), one payment, and a non-null `pageTotalSen`.
    - _Requirements: 11.5, 11.6_
  - [x] 5.2 Create `public/samples/sample-page-1.svg`, a drawn notebook page whose lines match the JSON rows, with the text of the names in the JSON.
    - _Requirements: 11.2, 11.6_
  - [x] 5.3 Test that the JSON parses with `readingSchema` and meets 11.5.
    - _Requirements: 12.6_

- [x] 6. Capture screen
  - [x] 6.1 Build `components/CaptureStep.tsx`: camera input (`capture="environment"`), file input, type and size checks, preview with alt text, 44 px targets.
    - _Requirements: 2.1 to 2.6_
  - [x] 6.2 Add the privacy notice and the acknowledgement gate. Live read stays disabled until acknowledged.
    - _Requirements: 3.1 to 3.4_
  - [x] 6.3 Implement `resizeImage(file)` and wire the live read: resize, POST, zod parse, then Verify. Increase the daily counter only on a valid Reading. Disable the action at the limit.
    - _Requirements: 4.1, 4.3, 4.5, 6.5, 7.1 to 7.4_
  - [x] 6.4 Error states: friendly messages from the design table, Retry that re-sends the kept resized image, and the zero-rows message.
    - _Requirements: 6.6, 6.7_

- [x] 7. Verify screen
  - [x] 7.1 Build `components/HauntedCell.tsx`: haunted mark with icon and text, Confirm and Edit, resolved state.
    - _Requirements: 8.5, 9.1, 9.2, 9.8_
  - [x] 7.2 Build `components/RowVerifier.tsx`: all rows, unresolved count, edit with validation (`parseRm` for amounts, non-empty names), edit of non-haunted cells, delete row.
    - _Requirements: 8.1, 8.6, 9.3 to 9.7_
  - [x] 7.3 Add the Save footer: disabled with a reason while cells remain, enabled when `canSave`, calls `saveConfirmedPage`, shows the count saved or the storage error, and keeps state on failure.
    - _Requirements: 10.1, 10.2, 10.4, 10.7, 10.9_
  - [x] 7.4 Add the unsaved-changes confirmation on leaving. Verify that nothing is written to storage before Save by inspecting `localStorage` after read, edit and reload.
    - _Requirements: 10.5, 10.10_

- [x] 8. Demo mode wiring
  - [x] 8.1 Add `loadSample()` and the "Try a sample page" button on the Capture screen. It makes only static fetches, shows the sample banner, and does not touch the daily counter.
    - _Requirements: 11.1 to 11.4, 11.7, 11.9_
  - [x] 8.2 Show a friendly error and stay on Capture if the sample files fail to load.
    - _Requirements: 11.8_

- [x] 9. Final checks
  - [x] 9.1 Run `npm test` and `npm run build`. Start the dev server in the background with no key, and walk the demo flow on a 390 px viewport: sample, haunted count, Save disabled, resolve all, Save enabled, saved.
    - Done with a temporary jsdom walkthrough of the demo flow (not committed). No headless browser could be installed in the sandbox, so the 390 px visual check is still open.
    - _Requirements: 1.3, 1.6, 11.3, 11.4_
  - [x] 9.2 Confirm `.env.example`, `README.md`, `LICENSE`, `.gitignore` (no lines lost), `.kiroignore` and `.kiro` are intact with `git diff`.
    - _Requirements: 1.5_
