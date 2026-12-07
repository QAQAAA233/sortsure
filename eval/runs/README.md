# Evaluation runs

- `dev-01`: the 60-item development set, run once during development with an earlier version of the code. It includes 8 calls that failed (counted as "service error"). It is kept because the code was changed after reading it; it is not the final result.
- `test-final`: the frozen 300-item test set, run once with the code as submitted. `summary.json` has the numbers; `results.jsonl` has every item with the answer, the questions asked and the baseline answer.

The development set was used to find and fix problems. The test set was written and frozen before the final run and was not used to change the code.
