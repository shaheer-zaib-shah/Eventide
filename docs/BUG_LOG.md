# Eventide — Bug Log

Real faults found while building and testing Eventide (at least five by delivery). Each row records what happened, the cause, how it was found, the fix and the fixing commit.

| ID | Date | Module | What happened | Cause | How it was found | Fix | Fixing commit |
|---|---|---|---|---|---|---|---|

_No faults in the application code so far. Module 0's only failing test was a wrong expectation in the test itself (it expected a `TypeError` when assigning to a read-only property, which JavaScript only throws in strict mode); the test was corrected, so it is not logged as an application bug._
