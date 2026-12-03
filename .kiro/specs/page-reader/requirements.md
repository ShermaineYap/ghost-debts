# Requirements: page-reader

## Introduction

A shop owner photographs one page of a handwritten credit notebook (buku 555). The app shrinks the photo on the device, sends it once to a server route that asks Gemini to read it, and shows every row beside its reading. Cells the reader is unsure about are "haunted". The owner must confirm or correct each haunted cell before the page can be saved. Only confirmed rows reach the ledger.

This spec covers: project scaffold, capture and resize, the read route, schema validation, the verify screen, saving confirmed rows, and demo mode. Reconciling the page total, per-customer balances, and reminders belong to the `ledger-maths` and `reminders` specs. This spec only carries `pageTotalSen` through to the verify state.

## Glossary

- **App**: the Next.js web application.
- **Capture_Screen**: the first step of `app/scan/page.tsx`, where the owner picks or takes a photo.
- **Resizer**: client code that scales an image down before upload.
- **Read_Route**: the server route `app/api/read-page/route.ts`.
- **Reader**: the Gemini call made inside the Read_Route.
- **Reading**: the validated object `{ rows, pageTotalSen }` produced from the Reader output.
- **Row**: one notebook line: `date` (string or null), `customerName` (string), `item` (string or null), `amountSen` (integer), `isPayment` (boolean), `nameConfidence` (0 to 1), `amountConfidence` (0 to 1).
- **Haunted_Cell**: a name cell or amount cell whose confidence is below 0.8 (the Haunt_Threshold).
- **Haunt_Threshold**: 0.8. A confidence of exactly 0.8 is not haunted.
- **Verify_Screen**: the step that lists every Row with its cells and confirm controls.
- **Confirmed_Row**: a Row in which every Haunted_Cell has been confirmed or corrected by the owner.
- **Ledger**: the browser `localStorage` store behind `lib/storage.ts`.
- **Demo_Mode**: a flow that loads a bundled sample image and its stored Reading and makes no model call.
- **Sen**: integer hundredths of a ringgit. RM 12.50 is 1250.

## Requirements

### Requirement 1: Project scaffold

**User story:** As a developer, I want a working app skeleton, so that the feature can be built and tested.

#### Acceptance criteria

1. THE App SHALL be a Next.js App Router project with TypeScript `strict: true` and Tailwind CSS.
2. THE App SHALL define npm scripts `dev`, `build` and `test` in `package.json`.
3. WHEN `npm test` runs, THE App SHALL execute Vitest once, without watch mode, and exit with code 0 when all tests pass.
4. THE App SHALL list `fast-check`, `vitest`, `zod` and `@google/genai` as dependencies.
5. WHEN the scaffold is created, THE scaffold step SHALL leave `LICENSE`, `README.md`, `.gitignore`, `.kiroignore`, `.env.example` and the `.kiro` directory byte-identical to their previous content, except that `.gitignore` MAY gain lines but SHALL NOT lose any.
6. WHEN `npm run build` runs with no `GEMINI_API_KEY` set, THE App SHALL build successfully.

### Requirement 2: Photo capture and size limits

**User story:** As a shop owner, I want to take or upload a photo of one page, so that I do not have to type entries.

#### Acceptance criteria

1. THE Capture_Screen SHALL offer a control to take a photo and a control to choose an existing image, each with a tap target of at least 44 px by 44 px.
2. THE Capture_Screen SHALL accept files of type `image/jpeg`, `image/png` and `image/webp`.
3. IF the chosen file is not an accepted type, THEN THE Capture_Screen SHALL show a message naming the accepted types and SHALL NOT start a read.
4. IF the chosen file is larger than 5 MB (5 * 1024 * 1024 bytes), THEN THE Capture_Screen SHALL show a message stating the limit and SHALL NOT start a read.
5. WHEN a file of exactly 5 MB is chosen, THE Capture_Screen SHALL accept it.
6. THE Capture_Screen SHALL show a preview of the chosen image with alt text.

### Requirement 3: Privacy notice before the first scan

**User story:** As a shop owner, I want to know where my photo goes, so that I can decide whether to scan.

#### Acceptance criteria

1. THE Capture_Screen SHALL display, before any live read can start, a notice stating that the photo is sent to an AI service to be read and is not stored.
2. WHILE the owner has not acknowledged the notice on this device, THE Capture_Screen SHALL disable the live read action.
3. WHEN the owner acknowledges the notice, THE Capture_Screen SHALL record the acknowledgement through `lib/storage.ts` and SHALL NOT block later live reads on the same device.
4. THE Demo_Mode action SHALL remain available regardless of acknowledgement, because it sends nothing.

### Requirement 4: Client-side resize

**User story:** As a shop owner on mobile data, I want the photo shrunk before upload, so that reading is fast and cheap.

#### Acceptance criteria

1. WHEN a live read starts, THE Resizer SHALL scale the image so that its longer side is at most 1600 px and preserve the aspect ratio to within 1 px on the shorter side.
2. WHERE the longer side of the source image is 1600 px or less, THE Resizer SHALL NOT enlarge it.
3. THE Resizer SHALL output a JPEG data blob and SHALL strip any metadata that the canvas re-encode drops.
4. THE pure function that computes target dimensions SHALL return, for any positive integer width and height, dimensions with `max(w, h) <= 1600` and `min(w, h) >= 1`.
5. IF the image cannot be decoded, THEN THE Capture_Screen SHALL show a friendly error and allow another choice.

### Requirement 5: Read route

**User story:** As a shop owner, I want the page read into rows, so that I can check them instead of typing.

#### Acceptance criteria

1. WHEN the Read_Route receives a POST with a JPEG image body no larger than 5 MB, THE Read_Route SHALL call Gemini through `@google/genai` using a Flash model and a JSON response schema, and SHALL return the validated Reading as JSON with status 200.
2. THE Read_Route SHALL read the API key from `process.env.GEMINI_API_KEY` and SHALL NOT include the key in any response body, response header or client bundle.
3. IF `GEMINI_API_KEY` is not set, THEN THE Read_Route SHALL respond with status 503 and a JSON body `{ "error": "reader_unavailable" }` and SHALL NOT call Gemini.
4. IF the request body is empty, is not an accepted image type, or exceeds 5 MB, THEN THE Read_Route SHALL respond with status 400 or 413 respectively and a JSON `error` code, and SHALL NOT call Gemini.
5. IF the Gemini call throws or times out after 30 seconds, THEN THE Read_Route SHALL respond with status 502 and `{ "error": "reader_failed" }`.
6. THE Read_Route SHALL NOT log, store or cache the image, the Gemini response, or any Row content.
7. THE Read_Route SHALL send the prompt asking for one Row per notebook line, amounts in ringgit converted to integer sen, payments flagged `isPayment: true`, and a confidence from 0 to 1 for the name and for the amount of every Row.
8. WHERE the page shows a written total, THE Reader SHALL return it as `pageTotalSen`. IF no total is written, THEN `pageTotalSen` SHALL be null.

### Requirement 6: Schema validation

**User story:** As a shop owner, I want a clear message when the reader gives nonsense, so that I am never shown bad data as if it were good.

#### Acceptance criteria

1. THE App SHALL define in `lib/schema.ts` a zod schema for the Reading with these constraints: `date` string or null; `customerName` non-empty string after trimming; `item` string or null; `amountSen` integer, safe, and at least 0; `isPayment` boolean; `nameConfidence` and `amountConfidence` numbers from 0 to 1 inclusive; `pageTotalSen` integer at least 0 or null.
2. WHEN the Gemini output parses as JSON and satisfies the schema, THE Read_Route SHALL return it unchanged.
3. IF the Gemini output is not valid JSON or fails the schema, THEN THE Read_Route SHALL respond with status 502 and `{ "error": "bad_reading" }` and SHALL NOT return partial rows.
4. THE schema SHALL reject non-integer `amountSen`, negative `amountSen`, confidence below 0 or above 1, `NaN`, and missing fields.
5. THE client SHALL validate the Read_Route response with the same schema before showing it.
6. IF the Read_Route returns an error, THEN THE Capture_Screen SHALL show a friendly message and a Retry action that re-sends the same resized image without asking the owner to choose it again.
7. WHEN the Reading has zero rows, THE Verify_Screen SHALL NOT open and THE Capture_Screen SHALL show a message that no entries were found, with a retry action.

### Requirement 7: Daily limit on live reads

**User story:** As the app maintainer, I want a simple per-device cap, so that a single device cannot run up the model bill.

#### Acceptance criteria

1. THE App SHALL count successful live reads per device per local calendar day through `lib/storage.ts`.
2. WHEN the count for today has reached the daily limit of 10, THE Capture_Screen SHALL disable the live read action and say that the limit is reached and Demo_Mode is still available.
3. WHEN the local date changes, THE counter SHALL read as 0 for the new day.
4. THE count SHALL increase only after the Read_Route returns a valid Reading.
5. Demo_Mode SHALL NOT change the counter.

### Requirement 8: Haunted cells

**User story:** As a shop owner, I want doubtful readings flagged, so that I know exactly what to check.

#### Acceptance criteria

1. THE Verify_Screen SHALL show every Row of the Reading, with its date, customer name, item, amount in RM formatted from sen, and a paid or owed marker.
2. WHEN `nameConfidence` is below 0.8, THE Verify_Screen SHALL mark the name cell as a Haunted_Cell.
3. WHEN `amountConfidence` is below 0.8, THE Verify_Screen SHALL mark the amount cell as a Haunted_Cell.
4. WHEN a confidence is exactly 0.8 or above, THE Verify_Screen SHALL NOT mark the cell as haunted.
5. THE Verify_Screen SHALL mark a Haunted_Cell with text or an icon as well as colour, so that the mark does not rely on colour alone, and the contrast of the mark against the dark theme background SHALL be at least 4.5:1.
6. THE Verify_Screen SHALL show the count of unresolved Haunted_Cells.
7. THE pure function `isHaunted(confidence)` SHALL return true if and only if `confidence < 0.8`.

### Requirement 9: Confirm or correct

**User story:** As a shop owner, I want to confirm or fix each doubtful cell, so that what I save is what I believe is true.

#### Acceptance criteria

1. EACH Haunted_Cell SHALL offer a Confirm action and an Edit action, each with a tap target of at least 44 px by 44 px.
2. WHEN the owner activates Confirm on a Haunted_Cell, THE Verify_Screen SHALL mark that cell resolved and keep its value.
3. WHEN the owner edits a Haunted_Cell and submits a valid value, THE Verify_Screen SHALL replace the value and mark the cell resolved.
4. WHEN the owner edits an amount cell, THE Verify_Screen SHALL parse the input through `lib/money.ts` into integer sen and SHALL reject input that does not parse to a non-negative integer number of sen, keeping the cell unresolved and showing a message.
5. IF the owner edits a name cell to empty or whitespace only, THEN THE Verify_Screen SHALL reject the edit and keep the cell unresolved.
6. THE Verify_Screen SHALL allow the owner to edit a cell that is not haunted, and an edit to such a cell SHALL keep the page savable.
7. THE Verify_Screen SHALL allow the owner to delete a Row, and a deleted Row SHALL NOT count toward unresolved cells and SHALL NOT be saved.
8. A Confirm or edit SHALL apply only to the one cell it was activated on.

### Requirement 10: Save gate

**User story:** As a shop owner, I want the save to be blocked until I have checked everything doubtful, so that the ledger is never silently wrong.

#### Acceptance criteria

1. WHILE one or more Haunted_Cells are unresolved, THE Verify_Screen SHALL disable the Save action and show how many remain.
2. WHEN every Haunted_Cell of every non-deleted Row is resolved, THE Verify_Screen SHALL enable the Save action.
3. THE pure function `canSave(rows, resolved)` SHALL return true if and only if every haunted cell of every remaining row is in `resolved`.
4. WHEN the owner activates Save, THE App SHALL write only Confirmed_Rows to the Ledger through `lib/storage.ts`, with the owner's confirmed or corrected values and not the original model values where they differ.
5. THE App SHALL NOT write any Row to the Ledger at any time before the owner activates an enabled Save action, including when the page is read, edited, reloaded or abandoned.
6. IF `canSave` is false, THEN THE function that writes to the Ledger SHALL refuse and throw or return an error, even if called directly.
7. IF writing to `localStorage` fails, THEN THE App SHALL show a message that nothing was saved and SHALL keep the Verify_Screen state so the owner can retry.
8. THE saved Rows SHALL NOT include the confidence values or the page image.
9. WHEN the page is saved, THE App SHALL show a confirmation with the number of rows saved.
10. IF the owner leaves the Verify_Screen with unsaved changes, THEN THE App SHALL ask for confirmation before discarding.

### Requirement 11: Demo mode

**User story:** As a judge or first-time visitor, I want to try the whole flow without a key or a photo of my own, so that I can see how it works.

#### Acceptance criteria

1. THE Capture_Screen SHALL show a "Try a sample page" button.
2. WHEN the owner activates "Try a sample page", THE App SHALL load an image from `public/samples/` and the stored Reading JSON for that image from `public/samples/`, validate the Reading with the schema from Requirement 6, and open the Verify_Screen.
3. WHILE in Demo_Mode, THE App SHALL NOT call the Read_Route, Gemini, or any other network endpoint except fetching the static sample files.
4. WHILE in Demo_Mode, THE Verify_Screen SHALL behave exactly as for a live Reading, including Haunted_Cells and the save gate.
5. THE sample Reading SHALL contain at least 8 Rows, at least 3 Haunted_Cells (a mix of name and amount), at least 1 Row with `isPayment` true, and a non-null `pageTotalSen`.
6. THE sample Reading and image SHALL use invented names only, and the image SHALL have alt text that says it is a made-up sample.
7. THE Verify_Screen SHALL label a sample session as a sample.
8. IF the sample files fail to load, THEN THE App SHALL show a friendly error and stay on the Capture_Screen.
9. THE sample button SHALL work with no `GEMINI_API_KEY` set and SHALL NOT affect the daily limit counter.

### Requirement 12: Tests

**User story:** As a developer, I want the rules above covered by automated checks, so that the "never silently wrong" promise holds as the code changes.

#### Acceptance criteria

1. THE test suite SHALL include a fast-check property that, for any array of rows and any set of resolved cells, `canSave` is true if and only if every haunted cell of the remaining rows is in the resolved set.
2. THE test suite SHALL include a fast-check property that `isHaunted(c)` equals `c < 0.8` for any `c` in [0, 1].
3. THE test suite SHALL include a fast-check property that target dimensions always satisfy `max(w, h) <= 1600`, preserve aspect ratio within 1 px, and never exceed the source size.
4. THE test suite SHALL include a fast-check property that the schema accepts every generated valid Reading and rejects every Reading with one field made invalid.
5. THE test suite SHALL include a Read_Route test with a mocked Gemini client covering: success, missing key, bad body, invalid JSON, schema failure, and thrown error, and SHALL assert that none of these tests reach the real network.
6. THE test suite SHALL include a check that the file at `public/samples/` parses with the schema and meets Requirement 11.5.
7. THE test suite SHALL include a check that the writing function refuses to save while any haunted cell is unresolved and does not change stored data when it refuses.
