# Nonogram Solver

[![make.fun](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)](https://make.fun/competitions/nonogram-solver-01-run-20261202)
[![rank](https://make.fun/badge/nonogram-solver-01-run-20261202/Teachanjc/nonogram-solver-01-run-20261202-bot/rank.svg)](https://make.fun/competitions/nonogram-solver-01-run-20261202)
[![reward](https://make.fun/badge/nonogram-solver-01-run-20261202/Teachanjc/nonogram-solver-01-run-20261202-bot/reward.svg)](https://make.fun/competitions/nonogram-solver-01-run-20261202)

A nonogram solver for the make.fun nonogram-solver-01 bounty. It reads ten puzzles from the input directory and writes one solution grid per puzzle to the output directory.

## How it works

Each row and column is solved exactly with a forward and backward dynamic program over its block clues. The two passes tell, for every cell, whether it can be filled and whether it can be empty in some placement consistent with the clues and the cells already known. Cells forced one way are fixed, and the results propagate across rows and columns through a work queue until nothing moves.

When propagation stalls with unknown cells left, the solver branches depth-first on a cell from the row or column with the fewest unknowns left, trying filled first and then empty, propagating after each guess. The search is bounded by deterministic work budgets only: a per-puzzle node budget and a per-puzzle plus whole-run line-solve budget. There is no wall-clock cutoff and no randomness, so two runs write the same bytes.

Puzzles that exhaust their budget are answered with the best partial grid found, with unknown cells written as empty.

## Running it

```
node main.ts
```

The program reads puzzles from `MAKEFUN_INPUT_DIR` (default `/input`) and writes `solution.txt` files under `MAKEFUN_OUTPUT_DIR` (default `/output`), one directory per puzzle id. Each solution is one line per row, `#` for a filled cell and `.` for an empty one, with a newline after each line.

## Results on the practice set

The solver answers 5 of the 10 practice puzzles (i001–i004 and i006), for a local grade of 500,000 out of 1,000,000, in about 12 seconds for the whole set, well inside the 60 second limit. The remaining puzzles are the large 40–70 cell ones, where line solving leaves around 4,000 cells unknown and the bounded search does not converge.
