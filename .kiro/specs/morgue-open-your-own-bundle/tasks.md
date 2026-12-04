# Implementation Plan

One commit per task group, conventional messages, nothing pushed. Run `pnpm --filter morgue typecheck` and the group's tests before each commit. Do not edit existing tests.

- [ ] 1. In-memory local bundle store, `#/local` route and refresh redirect
  - [ ] 1.1 Add `local` to `Route`; extend `parseRoute` and `formatRoute` for `#/local/<id>` (same id rules as incident)
  - [ ] 1.2 Add `data/LocalStore.tsx` (`LocalStoreProvider`, `useLocalStore`: `get`, `open`, `notice`, `setNotice`); state in `useState` only
  - [ ] 1.3 Add `data/LocalModeContext.tsx`
  - [ ] 1.4 Wire `App.tsx`: provider, focus key for `local`, `Routed` renders the local view or redirects with the notice
  - [ ] 1.5 Add `components/LocalIncident.tsx` (DataContext with `bundles: []`, no-op loader, `LocalModeContext`)
  - [ ] 1.6 Tests: route parse/format round trip (property), unknown id redirects home with the message
  - Commit: `feat(morgue): add in-memory local bundle store and #/local route`
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 7.1_

- [ ] 2. File reading, size and type checks, validation and messages
  - [ ] 2.1 Add `data/localBundle.ts`: `checkFile`, `validateText` (JSON, `parseBundle`, `verifyManifest`), exact messages from Requirement 3
  - [ ] 2.2 Add `data/readFile.ts` with `FileReader` only
  - [ ] 2.3 Tests: each message, check order, 5 MB boundary, `.JSON` case, truncation, never throws (property)
  - Commit: `feat(morgue): read and validate local bundle files in the browser`
  - _Requirements: 2.1, 2.2, 2.3, 2.5, 3_

- [ ] 3. Home section, drop zone, copy button and nav control
  - [ ] 3.1 Add `LocalBundleSection.tsx` and `.css`: Drop_Zone, Choose file, steps, command, Copy, privacy line, Status_Region
  - [ ] 3.2 Drag state (enter counter, `Files` check, amber, "Release to open"), multi-file message, input reset
  - [ ] 3.3 Copy with `navigator.clipboard`; failure shows "select and copy"
  - [ ] 3.4 Insert the section between `cases` and `how` in `HomeScreen`; add optional `onScrollToLocal` and the "Your bundle" button to `HomeHeader`
  - [ ] 3.5 Valid drop: `store.open`, set hash; invalid: message in Status_Region, stay on home; new drop clears old messages
  - [ ] 3.6 Tests: component tests for drag state, Tab reachability, Enter/Space, aria-live, accessible name, copy success and failure
  - Commit: `feat(morgue): add "Open your own bundle" section to home`
  - _Requirements: 1, 2.4, 8, 9_

- [ ] 4. Local incident view
  - [ ] 4.0 Add `domain/genericQuestions.ts` with its own test
  - [ ] 4.1 `useIncidentState`: in local mode, no file lookup and an empty index for `selectDisplayedAnswer`; generic questions when `presetQuestions` is empty
  - [ ] 4.2 `ProvenanceFooter`: local text `rules only · your bundle never left this browser`; `IncidentPage` renders it in local mode before any answer
  - [ ] 4.3 `IncidentHeader`: "local bundle" ToeTag, "Your bundle" crumb with its accessible name, local eyebrow
  - [ ] 4.4 Check that existing tests still pass unchanged (default context is not local)
  - Commit: `feat(morgue): show local bundles in rules-only mode`
  - _Requirements: 5, 6_

- [ ] 5. Tests, full run and honest report
  - [ ] 5.0 Test: in local mode with the grimstone fixture (built-in id), `loadAnswer` is never called
  - [ ] 5.1 `App.local.test.tsx`: grimstone fixture shows OOM; burning E001 shows ROLLOUT; footer text; Burn, Restore all, What changed, timeline, Gone list, threads work
  - [ ] 5.2 Error tests: invalid JSON, schema failure, manifest mismatch, over 5 MB, non-`.json`; each has its own message and the hash stays `#/`
  - [ ] 5.3 No-network and no-persistence spies over the whole flow (`fetch`, `XMLHttpRequest.prototype.open`, `setItem` on local and session storage, cookie setter), plus a loader that fails the test if `loadAnswer` is called
  - [ ] 5.4 Refresh case: `#/local/<unknown>` redirects home with the message
  - [ ] 5.5 Property test (`numRuns >= 100`): local route shows the classifier's verdict and never shows non-Rules-only answer text
  - [ ] 5.6 Run `pnpm -r test` and `pnpm --filter morgue build`; report failures as they are, including any pre-existing ones
  - Commit: `test(morgue): cover the local bundle flow`
  - _Requirements: all_
