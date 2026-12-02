# Requirements Document

## Introduction

The Morgue is the static React, Vite and TypeScript app in `apps/morgue`. It presents captured Kubernetes incident bundles through an Ouija board. The board shows the verdict of a pre-computed, validated investigator answer, and every claim in the answer is tied to the evidence the pod left behind. The product tagline is "No spectral evidence. Only what the pod left behind."

The signature feature is the Evidence Challenge. The user burns an evidence item. The Morgue removes it with `withoutEvidence`, reruns `classify` in the browser, and shows how the verdict and claim levels changed. Every design decision in this spec protects that feature.

The hosted app has no backend. It reads bundles and pre-computed answers from static files and never calls an LLM. Only the investigator CLI reads API keys, so no key is bundled into the app.

### Existing APIs this spec relies on (verified in the repository)

- `@spectral/schema`: `EvidenceBundle`, `EvidenceItem`, `Claim`, `Citation`, `ClaimLevel` (`confirmed`, `probable`, `hypothesis`), `Answer` (`question`, `verdict`, `claims`, `cannotEstablish`, `silent`), `parseBundle`, `verifyManifest`, `validateCitations`, `withoutEvidence(bundle, evidenceId)`, `REMOVED_REASON`.
- `@spectral/classifier`: `classify(bundle)` returning `Findings` (`verdict` of `OOM`, `PROBE`, `IMAGE`, `ROLLOUT`, `DELETED` or `UNKNOWN`, `claims`, `cannotEstablish`). `cannotEstablish` is a field of `Findings` and of `Answer`, produced by the classifier's `buildCannotEstablish`.
- `@spectral/schema` (after the schema move in the Assumptions): `PrecomputedAnswer` (`bundleId`, `question`, `removedEvidenceId`, `answer`, `provenance`), `AnswerIndex` and `AnswerIndexEntry` (`file`, `bundleId`, `question`, `removedEvidenceId`, `verdict`, `silent`), `Provenance` (`model`, `providerHost`, `timestamp`, `attempts`, `levelCapChanged`, `promptTrimmed`, `trimmedEvidenceIds`, `failureReasons`) and `InvestigationResult`. These schemas are defined today in `packages/investigator/src/provenance.ts`. Pre-computed files already exist in `apps/morgue/public/data/`.

### Assumptions (please confirm or correct at review)

- **Verdict word.** The board word is the `verdict` of the displayed Answer or Findings. A silent Answer shows `SILENT`. The seven board words are `OOM`, `PROBE`, `IMAGE`, `ROLLOUT`, `DELETED`, `UNKNOWN` and `SILENT`.
- **Browser-safe imports.** The `@spectral/investigator` barrel also exports Node-only code (CLI, provider client). The Morgue therefore never imports `@spectral/investigator`. The answer and provenance schemas (`Provenance`, `InvestigationResult`, `PrecomputedAnswer`, `AnswerIndexEntry`, `AnswerIndex`) move to `packages/schema`, and the Morgue imports them from `@spectral/schema`. The investigator imports them from `@spectral/schema` and may re-export them so that existing consumers keep working.
- **Data layout.** Pre-computed answers and `index.json` stay in `public/data/`. Bundles are copied to `public/data/bundles/` by the prepare-data script. Bundle sources are `fixtures/captured/*.json`. The older `fixtures/*.json` files are not used.
- **Answer-to-bundle link.** An answer belongs to a bundle through `bundleId`. A bundle's preset questions are the distinct `question` values in the index entries with that `bundleId`.
- **Exact single burn.** A pre-computed variant matches when the burned set equals one evidence ID and an index entry has the same `bundleId`, the same `question` and `removedEvidenceId` equal to that ID. After two or more burns, no variant is used.
- **Displayed levels.** The levels shown after a burn are those of the displayed answer: the pre-computed variant when one matches, otherwise the classifier claims.
- **Out of scope.** Any backend, LLM call, API key in the app, sound, live collection from a cluster, user-uploaded bundles, and changes to `packages/classifier` or to `packages/schema` and `packages/investigator` other than the schema move described above.

### Phases

Each requirement carries a phase tag. Phase 1 is tonight's work and must stand alone.

- **Phase 1 (MVP):** static data, Morgue list, incident page, evidence board, claim selection, data loader and prepare-data script. Requirements 1 to 7 and 12.
- **Phase 2 (Ouija and Evidence Challenge polish):** planchette animation, Burn and Restore all, change summary. Requirements 8 to 10.
- **Phase 3 (Deploy):** GitHub Pages workflow, base path, hash routing check. Requirement 11.

Accessibility, theming and the test requirements apply from Phase 1 and are extended as features land (Requirement 12).

## Glossary

- **Morgue**: The `apps/morgue` web application, and its home screen listing incidents.
- **Drawer**: One entry on the Morgue home screen, representing one Bundle.
- **Bundle**: A validated `EvidenceBundle` for one incident.
- **Incident_Page**: The screen for one Bundle, containing the Ouija_Board, the Parchment and the Evidence_Board.
- **Ouija_Board**: The SVG board with a Planchette that spells the Verdict_Word.
- **Planchette**: The animated pointer on the Ouija_Board.
- **Verdict_Word**: One of `OOM`, `PROBE`, `IMAGE`, `ROLLOUT`, `DELETED`, `UNKNOWN`, `SILENT`.
- **Parchment**: The answer panel showing claims, Cannot_See_List and Provenance_Footer.
- **Claim**: A `Claim` from the schema package, with an ID, text, level and citations.
- **Level_Badge**: The visual label for a Claim level (`confirmed`, `probable`, `hypothesis`).
- **Citation_Chip**: A control showing one cited evidence ID, for one Citation.
- **Evidence_Card**: One card on the Evidence_Board for one `EvidenceItem`.
- **Evidence_Board**: The area of Evidence_Cards and Empty_Graves.
- **Empty_Grave**: A marker for one `missingEvidence` record, showing its kind and reason.
- **Cannot_See_List**: The "The spirits cannot see:" list, rendered from `cannotEstablish`.
- **Provenance_Footer**: The footer showing model, host, time and the text "pre-computed and validated".
- **Answer_Index**: `public/data/index.json`, an `AnswerIndex`.
- **Precomputed_Answer**: One `PrecomputedAnswer` file listed in the Answer_Index.
- **Preset_Question**: A question from the Answer_Index for the current Bundle.
- **Data_Loader**: The browser module that fetches and validates Bundles, the Answer_Index and Precomputed_Answers.
- **Prepare_Data_Script**: The Node script that copies and validates data at build time.
- **Live_Verdict**: The verdict returned by `classify` on a Bundle in the browser.
- **Burn**: Removing one Evidence_Card from the working Bundle with `withoutEvidence`.
- **Burned_Set**: The ordered set of evidence IDs burned on the current Incident_Page.
- **Working_Bundle**: The Bundle after applying the Burned_Set.
- **Rules_Only**: The label for a displayed answer built from classifier Findings, not from a Precomputed_Answer.
- **Change_Summary**: The list of differences between the answer before and after a Burn, such as "a1: probable -> removed".
- **Selected_Claim**: The Claim the user has chosen on the Parchment.
- **Quote_Mark**: The highlight of a Citation quote inside an Evidence_Card's content.
- **Reduced_Motion**: The user setting `prefers-reduced-motion: reduce`.

## Requirements

### Requirement 1: Prepare and validate data at build time (Phase 1)

**User Story:** As a maintainer, I want the build to fail on invalid data, so that the hosted app never shows an unvalidated Bundle or answer.

#### Acceptance Criteria

1. WHEN the Prepare_Data_Script runs, THE Prepare_Data_Script SHALL copy every `fixtures/captured/*.json` file into `public/data/bundles/`.
2. WHEN the Prepare_Data_Script copies a Bundle, THE Prepare_Data_Script SHALL validate the Bundle with `parseBundle` and `verifyManifest`.
3. WHEN the Prepare_Data_Script runs, THE Prepare_Data_Script SHALL validate `public/data/index.json` with `AnswerIndex`.
4. WHEN the Prepare_Data_Script runs, THE Prepare_Data_Script SHALL validate every file listed in the Answer_Index with `PrecomputedAnswer`.
5. WHEN the Prepare_Data_Script validates a Precomputed_Answer, THE Prepare_Data_Script SHALL run `validateCitations` against the Bundle with the matching `bundleId`, with the evidence item named by `removedEvidenceId` removed through `withoutEvidence`.
6. IF an Answer_Index entry has a `file` that does not exist, a `bundleId` with no Bundle, or fields that differ from those in the file, THEN THE Prepare_Data_Script SHALL report the entry and exit with a non-zero code.
7. IF any Bundle, index or answer fails validation, THEN THE Prepare_Data_Script SHALL print the file path and each issue, and exit with a non-zero code.
8. THE Morgue build script SHALL run the Prepare_Data_Script before the Vite build, so that an invalid data set fails the build.
9. WHEN the Prepare_Data_Script finishes successfully, THE Prepare_Data_Script SHALL write `public/data/bundles/index.json` listing the copied Bundle file names.
10. THE Prepare_Data_Script SHALL print only file paths, IDs and issue messages, and SHALL print no evidence content.

### Requirement 2: Load data in the browser (Phase 1)

**User Story:** As an SRE, I want the app to load only validated data, so that what I see is what the pod left behind.

#### Acceptance Criteria

1. WHEN the Morgue starts, THE Data_Loader SHALL fetch `data/bundles/index.json`, each listed Bundle and `data/index.json` using URLs relative to the Vite base path.
2. WHEN the Data_Loader receives a Bundle, THE Data_Loader SHALL validate the Bundle with `parseBundle` and `verifyManifest` before any component uses the Bundle.
3. WHEN the Data_Loader receives the Answer_Index or a Precomputed_Answer, THE Data_Loader SHALL validate the value with `AnswerIndex` or `PrecomputedAnswer`.
4. IF a fetched Bundle or answer fails validation, THEN THE Data_Loader SHALL discard the value and return an error naming the file and the validation issues.
5. IF a Bundle fails validation, THEN THE Morgue SHALL omit the Bundle from the drawer list and SHALL show a visible notice that one Bundle was rejected, with the file name.
6. IF a fetch fails, THEN THE Morgue SHALL show the file name, the failure and a "Try again" button that repeats the fetch.
7. WHILE data is loading, THE Morgue SHALL show a loading message in text.
8. THE Data_Loader SHALL load a Precomputed_Answer only when the Incident_Page needs it, and SHALL cache the validated result for the session.
9. FOR ALL valid Bundles, serialising the loaded Bundle to JSON and loading it again SHALL produce an equal Bundle (round-trip property).

### Requirement 3: Morgue home screen (Phase 1)

**User Story:** As an SRE, I want a list of incidents with their verdicts, so that I can pick one to investigate.

#### Acceptance Criteria

1. THE Morgue home screen SHALL show the tagline "No spectral evidence. Only what the pod left behind."
2. THE Morgue home screen SHALL show a three-step how-it-works strip with the steps: "1. The collector captures what the pod left behind", "2. The classifier and investigator answer only from that evidence", "3. Burn evidence and ask again to test the answer".
3. THE Morgue home screen SHALL show one Drawer per valid Bundle.
4. THE Drawer SHALL show the pod name, namespace, trigger, Live_Verdict and `collectedAt` time.
5. WHEN a Drawer is activated by click, Enter or Space, THE Morgue SHALL open the Incident_Page for that Bundle.
6. THE Morgue SHALL compute each Live_Verdict by running `classify` on the Bundle in the browser.
7. THE Morgue home screen SHALL show the Live_Verdict as the Verdict_Word as text, so that the verdict does not depend on colour.
8. IF `classify` throws for a Bundle, THEN THE Drawer SHALL show "UNKNOWN" and the text "could not be classified", and the other Drawers SHALL still render.
9. THE Morgue home screen SHALL sort Drawers by `collectedAt`, newest first, and by pod name when the times are equal.
10. THE Morgue home screen SHALL show the instruction "Open a drawer to question the spirits" above the Drawer list.

### Requirement 4: Routing (Phase 1, base path in Phase 3)

**User Story:** As an SRE, I want links that survive a page refresh, so that I can share an incident page.

#### Acceptance Criteria

1. THE Morgue SHALL use hash routing, with `#/` for the home screen and `#/incident/<bundleId>` for an Incident_Page.
2. WHEN the page is refreshed on an Incident_Page URL, THE Morgue SHALL show the same Incident_Page.
3. IF the `bundleId` in the URL matches no valid Bundle, THEN THE Morgue SHALL show "No such incident" and a link back to the home screen.
4. THE Incident_Page SHALL show a "Back to the morgue" link to `#/`.
5. WHEN the route changes, THE Morgue SHALL move keyboard focus to the main heading of the new screen.

### Requirement 5: Incident page and Parchment (Phase 1)

**User Story:** As an SRE, I want to read the answer and its confidence, so that I know what the evidence supports.

#### Acceptance Criteria

1. WHEN the Incident_Page opens, THE Incident_Page SHALL show the pod name, namespace, trigger, cluster and `collectedAt` time.
2. THE Incident_Page SHALL list the Preset_Questions for the Bundle, taken from the Answer_Index entries with `removedEvidenceId` equal to null.
3. WHEN the Incident_Page opens, THE Incident_Page SHALL select the first Preset_Question.
4. WHEN a Preset_Question is selected and "Ask the spirits" is activated, THE Incident_Page SHALL load the full-bundle Precomputed_Answer and show it on the Parchment.
5. THE Parchment SHALL show each Claim with its text, a Level_Badge and one Citation_Chip per Citation.
6. THE Level_Badge SHALL show the level as text and SHALL use a distinct icon or shape for each of `confirmed`, `probable` and `hypothesis`.
7. THE Parchment SHALL show the Cannot_See_List under the heading "The spirits cannot see:", with one item per `cannotEstablish` entry.
8. WHERE `cannotEstablish` is empty, THE Parchment SHALL show "The spirits cannot see: nothing recorded as missing".
9. THE Parchment SHALL show the Provenance_Footer with the model, provider host, timestamp and the text "pre-computed and validated".
10. IF the displayed answer is silent, THEN THE Parchment SHALL show "THE SPIRITS ARE SILENT", no Claims, the Cannot_See_List and the Provenance_Footer.
11. IF the Bundle has no Preset_Question, THEN THE Incident_Page SHALL show the Rules_Only answer from `classify` with the text "No pre-computed question for this incident".
12. THE Parchment SHALL show a Claim labelled `hypothesis` with the text "hypothesis" and SHALL NOT use the words "confirmed" or "established" for it.
13. IF the Precomputed_Answer fails to load or validate, THEN THE Incident_Page SHALL show the Rules_Only answer and a notice naming the failed file.

### Requirement 6: Evidence board (Phase 1)

**User Story:** As an SRE, I want to see each piece of evidence and what is missing, so that I can check a claim myself.

#### Acceptance Criteria

1. THE Evidence_Board SHALL show one Evidence_Card per `EvidenceItem` in the Working_Bundle.
2. THE Evidence_Card SHALL show the evidence ID, kind, `capturedAt` time and a content preview in a monospace font.
3. THE Evidence_Card SHALL show a "Show full content" control that expands the full `content`, and a "Show less" control that collapses the content.
4. THE Evidence_Board SHALL show one Empty_Grave per `missingEvidence` record in the Working_Bundle, with the kind and the reason.
5. THE Evidence_Board SHALL render evidence content as text and SHALL NOT interpret the content as HTML.
6. THE Evidence_Board SHALL order Evidence_Cards by evidence ID ascending.
7. WHERE a `missingEvidence` record has the reason `REMOVED_REASON`, THE Empty_Grave SHALL show the text "burned in Evidence Challenge".
8. THE Evidence_Board SHALL show the evidence content as stored, with no further redaction or transformation.

### Requirement 7: Claim selection and quote marking (Phase 1)

**User Story:** As an SRE, I want to select a claim and see its exact quotes in the evidence, so that I can verify the claim.

#### Acceptance Criteria

1. WHEN a Claim is activated by click, Enter or Space, THE Parchment SHALL set the Selected_Claim to that Claim.
2. WHEN a Claim is the Selected_Claim, THE Evidence_Board SHALL highlight each Evidence_Card whose ID appears in a Citation of the Selected_Claim.
3. WHEN a Claim is the Selected_Claim, THE Evidence_Card SHALL apply the Quote_Mark to the first exact occurrence of each cited quote inside the card's content.
4. WHEN a Claim is the Selected_Claim, THE Evidence_Board SHALL scroll the first cited Evidence_Card into view, unless Reduced_Motion is set, in which case the scroll SHALL be instant.
5. WHEN a Citation_Chip is activated, THE Evidence_Board SHALL move keyboard focus to the Evidence_Card with that evidence ID.
6. WHEN the Selected_Claim is activated again, THE Parchment SHALL clear the selection and remove all highlights and Quote_Marks.
7. IF a cited quote is collapsed out of the content preview, THEN THE Evidence_Card SHALL expand to show the quote.
8. IF a cited evidence ID is absent from the Working_Bundle, THEN THE Citation_Chip SHALL show the text "burned" and SHALL NOT link to an Evidence_Card.
9. THE Quote_Mark SHALL be distinguishable without colour, using an underline or outline in addition to colour.
10. THE Evidence_Card SHALL mark a quote only where the quote text equals the content text exactly, with no normalisation of case or whitespace.
11. THE Evidence_Card SHALL expose the highlighted state and the Selected_Claim through accessible attributes, so that a screen reader announces "cited by claim <id>".

### Requirement 8: Ouija board and Planchette (Phase 2)

**User Story:** As an SRE, I want the board to spell the verdict, so that the answer arrives in a memorable but clear way.

#### Acceptance Criteria

1. THE Ouija_Board SHALL be drawn with SVG and SHALL show the alphabet, the digits and the words YES, NO and GOODBYE.
2. THE Incident_Page SHALL show a button labelled "Ask the spirits", enabled whenever a Preset_Question is selected.
3. WHEN "Ask the spirits" is activated, THE Ouija_Board SHALL move the Planchette to each letter of the Verdict_Word in order and then show the Verdict_Word in text beside the board.
4. THE Ouija_Board SHALL complete the spelling of any Verdict_Word within 2 seconds of the activation.
5. WHILE Reduced_Motion is set, THE Ouija_Board SHALL show the Verdict_Word and place the Planchette at the last letter without animation.
6. WHEN the spelling completes, THE Parchment SHALL show the answer, and the Parchment SHALL be in the DOM and readable before the spelling completes for assistive technology.
7. THE Ouija_Board SHALL expose the Verdict_Word through an `aria-live` region, announced once per ask.
8. IF the answer is silent, THEN THE Ouija_Board SHALL spell "SILENT" and show "THE SPIRITS ARE SILENT".
9. WHEN "Ask the spirits" is activated while a spelling is running, THE Ouija_Board SHALL complete the running spelling at once and start the new one.
10. THE Ouija_Board SHALL use the Motion library for animation.
11. THE Incident_Page SHALL show, before the first ask, the instruction "Pick a question, then press Ask the spirits".
12. THE Morgue SHALL play no sound.

### Requirement 9: Evidence Challenge (Phase 2)

**User Story:** As an SRE, I want to burn evidence and ask again, so that I can see which findings depend on which evidence.

#### Acceptance Criteria

1. THE Evidence_Card SHALL show a "Burn" button with the accessible name "Burn evidence <id>".
2. WHEN "Burn" is activated, THE Morgue SHALL apply `withoutEvidence` to the Working_Bundle, append the evidence ID to the Burned_Set and rerun `classify` on the new Working_Bundle.
3. WHEN a Burn completes, THE Incident_Page SHALL update the Verdict_Word, the claim levels, the Cannot_See_List and the Evidence_Board from the new answer, without a page reload.
4. WHERE the Burned_Set contains exactly one evidence ID and the Answer_Index has an entry with the current `bundleId`, the selected `question` and `removedEvidenceId` equal to that ID, THE Incident_Page SHALL load and show that Precomputed_Answer.
5. IF no such Answer_Index entry exists, or the Burned_Set has two or more IDs, THEN THE Incident_Page SHALL show the Findings from `classify` on the Working_Bundle and label them "rules only" next to the Parchment heading.
6. WHEN a Burn completes, THE Incident_Page SHALL show the Change_Summary comparing the answer before the Burn with the answer after the Burn.
7. THE Change_Summary SHALL list, for each Claim ID in the earlier answer, the level change in the form "<id>: <old level> -> <new level>", with "removed" as the new level when the Claim is absent after the Burn.
8. THE Change_Summary SHALL list the Verdict_Word change in the form "verdict: <old> -> <new>" and each Cannot_See_List entry that was added.
9. WHEN the Change_Summary has no differences, THE Incident_Page SHALL show "No change: the remaining evidence supports the same answer".
10. WHEN "Restore all" is activated, THE Morgue SHALL reset the Burned_Set to empty, return the Working_Bundle to the loaded Bundle and show the full-bundle answer.
11. WHILE the Burned_Set is not empty, THE Incident_Page SHALL show "Restore all" enabled and the count of burned items.
12. WHILE the Burned_Set is empty, THE Incident_Page SHALL show "Restore all" disabled.
13. IF `withoutEvidence` returns a failure result, THEN THE Morgue SHALL leave the Burned_Set unchanged and show the first issue message.
14. IF the answer after a Burn has no Claims and the Live_Verdict is `UNKNOWN`, THEN THE Ouija_Board SHALL spell "UNKNOWN" and the Parchment SHALL list what the spirits cannot see, with the burned kinds.
15. IF a displayed precomputed answer is silent after a Burn, THEN THE Ouija_Board SHALL spell "SILENT" and show "THE SPIRITS ARE SILENT".
16. WHEN a Burn changes the displayed answer, THE Ouija_Board SHALL respell the new Verdict_Word under the rules of Requirement 8.
17. THE Evidence_Challenge state SHALL be held in memory only, and a page refresh SHALL return the Incident_Page to the full Bundle.
18. FOR ALL Bundles and ALL sequences of Burns, THE Morgue SHALL show no Claim level, for a Claim ID present before and after a Burn, higher than the level of that Claim before the Burn, in the Rules_Only answer.
19. FOR ALL Bundles and ALL evidence items, THE Working_Bundle after a Burn SHALL contain the same evidence items as the Bundle before the Burn minus the burned item, with no renumbering of IDs.

### Requirement 10: Evidence Challenge feedback (Phase 2)

**User Story:** As an SRE, I want it obvious what changed after a burn and what I can do next, so that the challenge is not confusing.

#### Acceptance Criteria

1. WHEN a Burn completes, THE Incident_Page SHALL move keyboard focus to the Change_Summary heading.
2. THE Incident_Page SHALL show the next action as text: "Burn another card, ask a different question, or Restore all".
3. WHEN a Burn completes, THE Evidence_Board SHALL replace the burned Evidence_Card with an Empty_Grave in the same position, with a transition that is skipped while Reduced_Motion is set.
4. WHEN a Burn completes and a Claim is Selected_Claim, THE Morgue SHALL keep the selection if the Claim still exists, and SHALL clear the selection otherwise.
5. WHEN a Preset_Question is changed while the Burned_Set is not empty, THE Incident_Page SHALL keep the Burned_Set and re-evaluate the displayed answer under Requirement 9.
6. THE Evidence_Card SHALL show a "burn would change" hint only after a Burn has been tried, and SHALL NOT precompute hints that reveal the answer before the user acts.
7. IF a Burn lowers the Verdict_Word to `UNKNOWN`, THEN THE Incident_Page SHALL show "The spirits are less certain: the evidence that supported this answer is gone".

### Requirement 11: Static hosting on GitHub Pages (Phase 3)

**User Story:** As a maintainer, I want a free static deploy, so that judges can open the app from a link.

#### Acceptance Criteria

1. THE Morgue SHALL be a fully static site with no backend, Lambda, API Gateway, Amplify or SAM resources.
2. THE Morgue SHALL set the Vite `base` from an environment variable at build time, defaulting to `/spectral-evidence/` for the GitHub Pages build and `/` for local development.
3. THE repository SHALL contain a GitHub Actions workflow that installs dependencies with `pnpm`, runs the Morgue tests, runs the Morgue build including the Prepare_Data_Script and publishes the build output to GitHub Pages.
4. IF the tests or the Prepare_Data_Script fail, THEN THE workflow SHALL stop before publishing.
5. THE workflow SHALL grant only the permissions needed to deploy to GitHub Pages.
6. THE workflow SHALL read no secret, and THE built app SHALL contain no `LLM_API_KEY` value and no `.env` content.
7. WHEN a built page is served under the base path, THE Morgue SHALL load all data and assets from URLs under the base path, including after a refresh on an Incident_Page URL.
8. THE Morgue SHALL use no paid service.

### Requirement 12: Design, accessibility and tests (Phase 1, extended in Phases 2 and 3)

**User Story:** As an SRE, I want a readable, keyboard-friendly interface, so that the spooky theme never blocks the task.

#### Acceptance Criteria

1. THE Morgue SHALL use a dark, candlelit theme, an engraved serif font for headings and a monospace font for evidence text.
2. THE Morgue SHALL meet a text contrast ratio of at least 4.5:1 for body text and 3:1 for large text and interactive component borders.
3. THE Morgue SHALL make every interactive element reachable and operable by keyboard, with a visible focus indicator.
4. THE Morgue SHALL show one primary next action on each screen: "Open a drawer" on the home screen, "Ask the spirits" on the Incident_Page before the first ask, and "Burn" or "Restore all" after.
5. THE Morgue SHALL convey every Claim level, Verdict_Word and state as text in addition to colour or motion.
6. WHILE Reduced_Motion is set, THE Morgue SHALL disable the Planchette travel, card transitions and smooth scrolling.
7. THE Morgue SHALL use no sound.
8. THE Morgue SHALL import shared types and schemas from `@spectral/schema` and `@spectral/classifier`, SHALL NOT import `@spectral/investigator`, and SHALL NOT redefine shared types.
9. THE Morgue SHALL read no API key and SHALL include no `.env` file content in the build output.
10. THE Morgue package SHALL export its public API from `src/index.ts`, keep tests next to the source they cover, and run its tests with Vitest.
11. THE Data_Loader tests SHALL cover a valid Bundle, a Bundle with a failed manifest, a Bundle that fails `parseBundle`, an invalid index, an invalid answer and a failed fetch.
12. THE Morgue tests SHALL include a fast-check property test showing that, for any Bundle in the fixtures and any sequence of Burns, no Claim level present before and after a Burn is raised by the Burn in the Rules_Only answer (Requirement 9.18).
13. THE Morgue tests SHALL include component tests showing that selecting a Claim highlights each cited Evidence_Card and applies the Quote_Mark to the exact cited quote in the card's content.
14. THE Morgue tests SHALL include a component test showing that Burn removes the Evidence_Card, shows an Empty_Grave, updates the Verdict_Word and shows the Change_Summary.
15. THE Morgue tests SHALL include a component test showing that Reduced_Motion makes the Ouija_Board show the Verdict_Word without animation.
16. THE Morgue tests SHALL use only the synthetic fixtures in `fixtures/` and the files in `public/data/`.
