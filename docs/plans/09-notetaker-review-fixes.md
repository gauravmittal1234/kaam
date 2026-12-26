# Plan 09: fixes for the review of the notetaker

Source: `docs/reviews/09-notetaker.md` (1 high, 9 medium, 8 low, one item for a decision). Each finding is checked against the code first, then a failing test, then the smallest sound fix.

| Order | Findings | Where | Shape |
|---|---|---|---|
| 1 | 1 | extension | The confirmed tab is part of the state. Another tab, or a closed one, ends the consent step and clears the ticks; Start refuses any other tab. |
| 2 | 4, 8, 11, 17 | extension, contract | A delete that has not reached the server is said to be waiting, and belongs to one account (`accountId`). "Drained" is believed only when nothing waits. The server's own words are shown. |
| 3 | 5, 9, 10, delete question | both, contract, one column | `micOnlyBasis`: headphones, or the others told. No training promise. Consent says where the sound goes. |
| 4 | 2, 3, 14, 16 | server, one column | Decode each piece; look for the pitch of a voice; keep every word, mark what cannot be tied to speech; charge by the sound in the file. |
| 5 | 6, 7, 15 | server | Numbers, days and months must have been said; a second pass must agree; every paid try counts; the limit is named. |
| 6 | 12, 13 | server, storage port | "Deleted" depends on the files. Upkeep removes files no record names. Staff are told when audio outlives its limit. |

Finding 18 was fixed before this started (`b2e73ff`).
