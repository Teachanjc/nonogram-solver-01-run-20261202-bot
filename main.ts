import * as fs from "node:fs";
import * as path from "node:path";

const UNKNOWN = 0;
const FILLED = 1;
const EMPTY = 2;

type Clue = number[];

type Puzzle = {
  width: number;
  height: number;
  rows: Clue[];
  cols: Clue[];
};

type WorkState = {
  lineSolves: number;
  nodes: number;
  probes: number;
};

function parsePuzzle(text: string): Puzzle {
  const lines = text.split("\n").map((s) => s.trim()).filter((s) => s.length > 0);
  const dims = lines[0].split(/\s+/).map(Number);
  const width = dims[0];
  const height = dims[1];
  const rows: Clue[] = [];
  const cols: Clue[] = [];
  for (let y = 0; y < height; y++) {
    const t = lines[1 + y];
    rows.push(t === "0" ? [] : t.split(/\s+/).map(Number));
  }
  for (let x = 0; x < width; x++) {
    const t = lines[1 + height + x];
    cols.push(t === "0" ? [] : t.split(/\s+/).map(Number));
  }
  return { width, height, rows, cols };
}

let scratchBuf = new Uint8Array(0);

function solveLine(line: Int8Array, clue: Clue, out: Int8Array): boolean {
  const L = line.length;
  const k = clue.length;
  const W = k + 1;
  const tableSize = (L + 1) * W;
  const need = tableSize * 4 + (L + 1);
  if (scratchBuf.length < need) scratchBuf = new Uint8Array(need);
  scratchBuf.fill(0, 0, need);
  const A = scratchBuf.subarray(0, tableSize);
  const B = scratchBuf.subarray(tableSize, tableSize * 2);
  const C = scratchBuf.subarray(tableSize * 2, tableSize * 3);
  const D = scratchBuf.subarray(tableSize * 3, tableSize * 4);
  const emptyPref = scratchBuf.subarray(tableSize * 4, tableSize * 4 + L + 1);
  for (let i = 0; i < L; i++) emptyPref[i + 1] = emptyPref[i] + (line[i] === EMPTY ? 1 : 0);
  A[0] = 1;
  for (let i = 1; i <= L; i++) {
    const cell = line[i - 1];
    const canEmpty = cell !== FILLED;
    const canFill = cell !== EMPTY;
    A[i * W] = canEmpty && A[(i - 1) * W] ? 1 : 0;
    for (let j = 1; j <= k; j++) {
      let a = 0;
      if (canEmpty && (A[(i - 1) * W + j] || B[(i - 1) * W + j])) a = 1;
      A[i * W + j] = a;
      let b = 0;
      const bl = clue[j - 1];
      if (i >= bl && canFill && emptyPref[i] - emptyPref[i - bl] === 0) {
        if (i - bl === 0) {
          if (j === 1) b = 1;
        } else if (A[(i - bl) * W + j - 1]) {
          b = 1;
        }
      }
      B[i * W + j] = b;
    }
  }
  C[L * W + k] = 1;
  for (let i = L - 1; i >= 0; i--) {
    const cell = line[i];
    const canEmpty = cell !== FILLED;
    const canFill = cell !== EMPTY;
    C[i * W + k] = canEmpty && C[(i + 1) * W + k] ? 1 : 0;
    for (let j = 0; j < k; j++) {
      let c = 0;
      if (canEmpty && (C[(i + 1) * W + j] || D[(i + 1) * W + j])) c = 1;
      C[i * W + j] = c;
      let d = 0;
      const bl = clue[j];
      if (i + bl <= L && canFill && emptyPref[i + bl] - emptyPref[i] === 0) {
        if (i + bl === L) {
          if (j === k - 1) d = 1;
        } else if (C[(i + bl) * W + j + 1]) {
          d = 1;
        }
      }
      D[i * W + j] = d;
    }
  }
  if (!A[L * W + k] && !B[L * W + k]) return false;
  const mayFill = new Uint8Array(L);
  const mayEmpty = new Uint8Array(L);
  for (let p = 0; p < L; p++) {
    for (let j = 0; j <= k; j++) {
      if (
        (A[p * W + j] || B[p * W + j]) &&
        (C[(p + 1) * W + j] || D[(p + 1) * W + j])
      ) {
        mayEmpty[p] = 1;
        break;
      }
    }
  }
  for (let j = 0; j < k; j++) {
    const bl = clue[j];
    for (let s = 0; s + bl <= L; s++) {
      if (emptyPref[s + bl] - emptyPref[s] !== 0) continue;
      if (!A[s * W + j]) continue;
      if (!C[(s + bl) * W + j + 1]) continue;
      for (let t = s; t < s + bl; t++) mayFill[t] = 1;
    }
  }
  for (let p = 0; p < L; p++) {
    if (line[p] !== UNKNOWN) {
      out[p] = line[p];
      continue;
    }
    const f = mayFill[p];
    const e = mayEmpty[p];
    if (f && !e) out[p] = FILLED;
    else if (e && !f) out[p] = EMPTY;
    else if (!f && !e) return false;
    else out[p] = UNKNOWN;
  }
  return true;
}

type PropResult = "solved" | "stuck" | "contradiction";

function propagate(
  grid: Int8Array,
  puzzle: Puzzle,
  state: WorkState,
  unknown: { count: number },
): PropResult {
  const { width, height, rows, cols } = puzzle;
  const rowQ: number[] = [];
  const colQ: number[] = [];
  const inRow = new Uint8Array(height);
  const inCol = new Uint8Array(width);
  for (let y = 0; y < height; y++) {
    rowQ.push(y);
    inRow[y] = 1;
  }
  for (let x = 0; x < width; x++) {
    colQ.push(x);
    inCol[x] = 1;
  }
  const line = new Int8Array(Math.max(width, height));
  const out = new Int8Array(Math.max(width, height));
  while (rowQ.length > 0 || colQ.length > 0) {
    while (rowQ.length > 0) {
      const y = rowQ.pop() as number;
      inRow[y] = 0;
      for (let x = 0; x < width; x++) line[x] = grid[y * width + x];
      state.lineSolves++;
      if (!solveLine(line.subarray(0, width), rows[y], out.subarray(0, width))) {
        return "contradiction";
      }
      for (let x = 0; x < width; x++) {
        const v = out[x];
        const idx = y * width + x;
        if (grid[idx] === UNKNOWN && v !== UNKNOWN) {
          grid[idx] = v;
          unknown.count--;
          if (!inCol[x]) {
            inCol[x] = 1;
            colQ.push(x);
          }
        }
      }
    }
    while (colQ.length > 0) {
      const x = colQ.pop() as number;
      inCol[x] = 0;
      for (let y = 0; y < height; y++) line[y] = grid[y * width + x];
      state.lineSolves++;
      if (!solveLine(line.subarray(0, height), cols[x], out.subarray(0, height))) {
        return "contradiction";
      }
      for (let y = 0; y < height; y++) {
        const v = out[y];
        const idx = y * width + x;
        if (grid[idx] === UNKNOWN && v !== UNKNOWN) {
          grid[idx] = v;
          unknown.count--;
          if (!inRow[y]) {
            inRow[y] = 1;
            rowQ.push(y);
          }
        }
      }
    }
  }
  return unknown.count === 0 ? "solved" : "stuck";
}

function countUnknown(grid: Int8Array): number {
  let n = 0;
  for (let i = 0; i < grid.length; i++) if (grid[i] === UNKNOWN) n++;
  return n;
}

function pickCell(grid: Int8Array, puzzle: Puzzle): number {
  const { width, height } = puzzle;
  let bestIdx = -1;
  let bestCount = Number.POSITIVE_INFINITY;
  for (let y = 0; y < height; y++) {
    let c = 0;
    let first = -1;
    for (let x = 0; x < width; x++) {
      if (grid[y * width + x] === UNKNOWN) {
        c++;
        if (first < 0) first = y * width + x;
      }
    }
    if (c > 0 && c < bestCount) {
      bestCount = c;
      bestIdx = first;
    }
  }
  for (let x = 0; x < width; x++) {
    let c = 0;
    let first = -1;
    for (let y = 0; y < height; y++) {
      if (grid[y * width + x] === UNKNOWN) {
        c++;
        if (first < 0) first = y * width + x;
      }
    }
    if (c > 0 && c < bestCount) {
      bestCount = c;
      bestIdx = first;
    }
  }
  return bestIdx;
}

function search(
  grid: Int8Array,
  puzzle: Puzzle,
  nodeBudget: number,
  lineBudget: number,
  state: WorkState,
): boolean {
  if (state.lineSolves >= lineBudget) return false;
  const unknown = { count: countUnknown(grid) };
  const st = propagate(grid, puzzle, state, unknown);
  if (st === "contradiction") return false;
  if (st === "solved") return true;
  if (state.nodes >= nodeBudget) return false;
  if (state.lineSolves >= lineBudget) return false;
  state.nodes++;
  const idx = pickCell(grid, puzzle);
  if (idx < 0) return false;
  for (const v of [FILLED, EMPTY]) {
    const next = grid.slice();
    next[idx] = v;
    if (search(next, puzzle, nodeBudget, lineBudget, state)) {
      grid.set(next);
      return true;
    }
    if (state.nodes >= nodeBudget) return false;
    if (state.lineSolves >= lineBudget) return false;
  }
  return false;
}

function nodeBudgetFor(puzzle: Puzzle): number {
  const cells = puzzle.width * puzzle.height;
  if (cells <= 1200) return 20000;
  if (cells <= 2500) return 1500;
  return 200;
}

function solvePuzzle(puzzle: Puzzle, state: WorkState): Int8Array {
  const grid = new Int8Array(puzzle.width * puzzle.height);
  const budget = nodeBudgetFor(puzzle);
  const before = state.nodes;
  const lineBudget = Math.min(state.lineSolves + 250000, 1000000);
  search(grid, puzzle, before + budget, lineBudget, state);
  return grid;
}

function gridToText(grid: Int8Array, width: number, height: number): string {
  const parts: string[] = [];
  for (let y = 0; y < height; y++) {
    let row = "";
    for (let x = 0; x < width; x++) {
      row += grid[y * width + x] === FILLED ? "#" : ".";
    }
    parts.push(row);
  }
  return parts.join("\n") + "\n";
}

function main(): void {
  const inputDir = process.env.MAKEFUN_INPUT_DIR || "/input";
  const outputDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
  const ids = fs
    .readdirSync(inputDir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
  const state: WorkState = { lineSolves: 0, nodes: 0, probes: 0 };
  for (const id of ids) {
    const puzzlePath = path.join(inputDir, id, "puzzle.txt");
    if (!fs.existsSync(puzzlePath)) continue;
    const puzzle = parsePuzzle(fs.readFileSync(puzzlePath, "utf8"));
    const grid = solvePuzzle(puzzle, state);
    const outDir = path.join(outputDir, id);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, "solution.txt"), gridToText(grid, puzzle.width, puzzle.height));
  }
  process.stderr.write(
    `done lineSolves=${state.lineSolves} nodes=${state.nodes} probes=${state.probes}\n`,
  );
}

main();
