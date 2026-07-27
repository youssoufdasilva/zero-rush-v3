import type {
  Attempt,
  Card,
  Difficulty,
  Evaluation,
  GameSnapshot,
  Operator,
  PuzzleAnalysis,
  PuzzleDefinition,
} from "./types";

/**
 * The launch hands are deliberately authored, not randomly generated. Their
 * exact solution spaces are exposed through PUZZLE_ANALYSES below.
 */
export const PUZZLES: Record<Difficulty, PuzzleDefinition> = {
  easy: {
    difficulty: "easy",
    name: "First Light",
    zeroGuaranteed: true,
    cards: [
      { id: "e-plus-9", operator: "+", value: 9 },
      { id: "e-plus-1", operator: "+", value: 1 },
      { id: "e-divide-2", operator: "÷", value: 2 },
      { id: "e-minus-5", operator: "-", value: 5 },
    ],
  },
  medium: {
    difficulty: "medium",
    name: "Crosswind",
    zeroGuaranteed: true,
    cards: [
      { id: "m-plus-12", operator: "+", value: 12 },
      { id: "m-minus-7", operator: "-", value: 7 },
      { id: "m-times-3", operator: "*", value: 3 },
      { id: "m-divide-2", operator: "÷", value: 2 },
      { id: "m-plus-5", operator: "+", value: 5 },
      { id: "m-minus-4", operator: "-", value: 4 },
    ],
  },
  hard: {
    difficulty: "hard",
    name: "Solar Divide",
    zeroGuaranteed: false,
    cards: [
      { id: "h-divide-2a", operator: "÷", value: 2 },
      { id: "h-times-4", operator: "*", value: 4 },
      { id: "h-minus-1", operator: "-", value: 1 },
      { id: "h-times-2", operator: "*", value: 2 },
      { id: "h-plus-6", operator: "+", value: 6 },
      { id: "h-divide-2b", operator: "÷", value: 2 },
      { id: "h-plus-5a", operator: "+", value: 5 },
      { id: "h-plus-5b", operator: "+", value: 5 },
    ],
  },
};

export const DIFFICULTIES: readonly Difficulty[] = ["easy", "medium", "hard"];

function applyOperator(running: number, operator: Operator, value: number): number {
  switch (operator) {
    case "+":
      return running + value;
    case "-":
      return running - value;
    case "*":
      return running * value;
    case "÷":
      return running / value;
  }
}

/**
 * Evaluates every card strictly left-to-right. The first card contributes only
 * its number: its printed operator is intentionally ignored.
 *
 * Fractional and negative intermediate values are allowed. Only the final
 * result determines validity: it must be finite, whole, and non-negative.
 */
export function evaluateCards(cards: readonly Card[]): Evaluation {
  if (cards.length === 0) {
    return { answer: 0, valid: false, steps: [] };
  }

  let running = cards[0].value;
  const steps = [{ card: cards[0], value: running }];

  for (let index = 1; index < cards.length; index += 1) {
    const card = cards[index];
    running = applyOperator(running, card.operator, card.value);
    steps.push({ card, value: running });
  }

  return {
    answer: running,
    valid: Number.isFinite(running) && running >= 0 && Number.isInteger(running),
    steps,
  };
}

/** Alias kept terse for consumers that treat evaluation as the central verb. */
export const evaluate = evaluateCards;

function validatePuzzle(puzzle: PuzzleDefinition): void {
  if (puzzle.cards.length === 0) {
    throw new Error("A puzzle must contain at least one card.");
  }

  const ids = new Set(puzzle.cards.map((card) => card.id));
  if (ids.size !== puzzle.cards.length) {
    throw new Error(`Puzzle "${puzzle.name}" contains duplicate card ids.`);
  }

  if (puzzle.cards.some((card) => !Number.isFinite(card.value) || card.value <= 0)) {
    throw new Error(`Puzzle "${puzzle.name}" contains a non-positive card value.`);
  }
}

/** Number of positional orders visited by the exhaustive analyzer. */
export function permutationCount(cardCount: number): number {
  if (!Number.isInteger(cardCount) || cardCount < 0) {
    throw new Error("Card count must be a non-negative integer.");
  }

  let result = 1;
  for (let factor = 2; factor <= cardCount; factor += 1) result *= factor;
  return result;
}

/**
 * Exhaustively analyzes every positional permutation. Duplicate-looking cards
 * still remain distinct by id, so Hard always audits all 8! = 40,320 orders.
 */
export function analyzePuzzle(puzzle: PuzzleDefinition): PuzzleAnalysis {
  validatePuzzle(puzzle);

  const cards = puzzle.cards;
  const used = new Array<boolean>(cards.length).fill(false);
  const order = new Array<Card>(cards.length);
  const results = new Set<number>();
  let dusk = Number.POSITIVE_INFINITY;
  let dawn = Number.NEGATIVE_INFINITY;
  let duskOrder: string[] = [];
  let dawnOrder: string[] = [];
  let validOrders = 0;

  const visit = (depth: number): void => {
    if (depth === cards.length) {
      const evaluation = evaluateCards(order);
      if (!evaluation.valid) return;

      validOrders += 1;
      results.add(evaluation.answer);

      if (evaluation.answer < dusk) {
        dusk = evaluation.answer;
        duskOrder = order.map((card) => card.id);
      }
      if (evaluation.answer > dawn) {
        dawn = evaluation.answer;
        dawnOrder = order.map((card) => card.id);
      }
      return;
    }

    for (let index = 0; index < cards.length; index += 1) {
      if (used[index]) continue;
      used[index] = true;
      order[depth] = cards[index];
      visit(depth + 1);
      used[index] = false;
    }
  };

  visit(0);

  if (validOrders === 0) {
    throw new Error(`Puzzle "${puzzle.name}" has no valid orders.`);
  }

  return {
    dusk,
    dawn,
    duskOrder,
    dawnOrder,
    validOrders,
    uniqueResults: results.size,
  };
}

/**
 * Ground-truth comparison data. These values come from exhaustive analysis at
 * module initialization—never sampling—and are safe for progress comparisons.
 */
export const PUZZLE_ANALYSES: Readonly<Record<Difficulty, PuzzleAnalysis>> = {
  easy: analyzePuzzle(PUZZLES.easy),
  medium: analyzePuzzle(PUZZLES.medium),
  hard: analyzePuzzle(PUZZLES.hard),
};

export function getPuzzle(difficulty: Difficulty): PuzzleDefinition {
  return PUZZLES[difficulty];
}

export function getPuzzleAnalysis(difficulty: Difficulty): PuzzleAnalysis {
  return PUZZLE_ANALYSES[difficulty];
}

type Clock = () => number;

/**
 * Deterministic state machine for UI, keyboard, pointer, and animation layers.
 * Rendering owns timing; the engine owns rules and phase transitions.
 */
export class GameEngine {
  private currentDifficulty: Difficulty;
  private currentPuzzle: PuzzleDefinition;
  private currentAnalysis: PuzzleAnalysis;
  private currentPhase: GameSnapshot["phase"] = "intro";
  private order: string[] = [];
  private orderHistory: string[][] = [];
  private currentResult: number | null = null;
  private currentRunningValue: number | null = null;
  private currentBestDusk: number | null = null;
  private currentBestDawn: number | null = null;
  private duskFound = false;
  private dawnFound = false;
  private attemptLog: Attempt[] = [];
  private readonly clock: Clock;

  constructor(difficulty: Difficulty = "easy", clock: Clock = Date.now) {
    this.clock = clock;
    this.currentDifficulty = difficulty;
    this.currentPuzzle = getPuzzle(difficulty);
    this.currentAnalysis = getPuzzleAnalysis(difficulty);
  }

  get difficulty(): Difficulty {
    return this.currentDifficulty;
  }

  get puzzle(): PuzzleDefinition {
    return this.currentPuzzle;
  }

  get analysis(): PuzzleAnalysis {
    return this.currentAnalysis;
  }

  get cards(): readonly Card[] {
    return this.currentPuzzle.cards;
  }

  get snapshot(): GameSnapshot {
    return this.getSnapshot();
  }

  getSnapshot(): GameSnapshot {
    return {
      difficulty: this.currentDifficulty,
      phase: this.currentPhase,
      orderedIds: [...this.order],
      result: this.currentResult,
      runningValue: this.currentRunningValue,
      bestDusk: this.currentBestDusk,
      bestDawn: this.currentBestDawn,
      foundDusk: this.duskFound,
      foundDawn: this.dawnFound,
      attempts: this.attemptLog.map((attempt) => ({ ...attempt, order: [...attempt.order] })),
    };
  }

  /** Leaves the title moment and opens an empty arrangement rail. */
  start(): GameSnapshot {
    if (this.currentPhase === "intro") this.currentPhase = "arranging";
    return this.getSnapshot();
  }

  /** Tap once to append a card; tap an already placed card to return it. */
  tapCard(cardId: string): GameSnapshot {
    this.assertCanArrange();
    this.assertCardId(cardId);
    this.rememberOrder();

    const existingIndex = this.order.indexOf(cardId);
    if (existingIndex >= 0) this.order.splice(existingIndex, 1);
    else this.order.push(cardId);

    this.resetTransientResult();
    this.updateArrangementPhase();
    return this.getSnapshot();
  }

  selectCard(cardId: string): GameSnapshot {
    return this.tapCard(cardId);
  }

  /** Moves a placed card between zero-based rail positions. */
  reorder(fromIndex: number, toIndex: number): GameSnapshot {
    this.assertCanArrange();
    this.assertOrderIndex(fromIndex);
    if (!Number.isInteger(toIndex) || toIndex < 0 || toIndex >= this.order.length) {
      throw new Error(`Invalid destination index: ${toIndex}.`);
    }
    if (fromIndex === toIndex) return this.getSnapshot();

    this.rememberOrder();
    const [cardId] = this.order.splice(fromIndex, 1);
    this.order.splice(toIndex, 0, cardId);
    this.resetTransientResult();
    this.updateArrangementPhase();
    return this.getSnapshot();
  }

  moveCard(cardId: string, toIndex: number): GameSnapshot {
    const fromIndex = this.order.indexOf(cardId);
    if (fromIndex < 0) throw new Error(`Card "${cardId}" is not on the rail.`);
    return this.reorder(fromIndex, toIndex);
  }

  undo(): GameSnapshot {
    this.assertNotRushing();
    const previous = this.orderHistory.pop();
    if (!previous) return this.getSnapshot();
    this.order = previous;
    this.resetTransientResult();
    this.updateArrangementPhase();
    return this.getSnapshot();
  }

  clear(): GameSnapshot {
    this.assertCanArrange();
    if (this.order.length === 0) return this.getSnapshot();
    this.rememberOrder();
    this.order = [];
    this.resetTransientResult();
    this.currentPhase = "arranging";
    return this.getSnapshot();
  }

  getOrderedCards(): Card[] {
    return this.order.map((id) => this.cardById(id));
  }

  getEvaluation(): Evaluation {
    return evaluateCards(this.getOrderedCards());
  }

  /** Arms the visible rush. The UI may animate evaluation.steps before resolve. */
  launch(): Evaluation {
    if (this.currentPhase !== "armed") {
      throw new Error("Every card must be arranged before launch.");
    }
    const evaluation = this.getEvaluation();
    this.currentPhase = "rushing";
    this.currentResult = null;
    this.currentRunningValue = evaluation.steps[0]?.value ?? null;
    return evaluation;
  }

  /** Commits the launched route as one attempt after its animation completes. */
  resolve(): GameSnapshot {
    if (this.currentPhase !== "rushing") {
      throw new Error("A rush must be launched before it can resolve.");
    }

    const evaluation = this.getEvaluation();
    const isNewDusk = evaluation.valid
      && (this.currentBestDusk === null || evaluation.answer < this.currentBestDusk);
    const isNewDawn = evaluation.valid
      && (this.currentBestDawn === null || evaluation.answer > this.currentBestDawn);

    if (isNewDusk) this.currentBestDusk = evaluation.answer;
    if (isNewDawn) this.currentBestDawn = evaluation.answer;

    this.duskFound ||= evaluation.valid && evaluation.answer === this.currentAnalysis.dusk;
    this.dawnFound ||= evaluation.valid && evaluation.answer === this.currentAnalysis.dawn;
    this.currentResult = evaluation.answer;
    this.currentRunningValue = evaluation.answer;
    this.attemptLog.push({
      order: [...this.order],
      result: evaluation.answer,
      valid: evaluation.valid,
      isNewDusk,
      isNewDawn,
      timestamp: this.clock(),
    });
    this.currentPhase = this.duskFound && this.dawnFound ? "complete" : "resolved";
    return this.getSnapshot();
  }

  /** Launch the unchanged route again, useful after a resolved animation. */
  rearm(): GameSnapshot {
    if (this.currentPhase !== "resolved") {
      throw new Error("Only a resolved route can be rearmed.");
    }
    this.resetTransientResult();
    this.currentPhase = "armed";
    return this.getSnapshot();
  }

  /** Fresh run on the current (or supplied) difficulty, skipping the intro. */
  restart(difficulty: Difficulty = this.currentDifficulty): GameSnapshot {
    this.resetForDifficulty(difficulty, "arranging");
    return this.getSnapshot();
  }

  /** Changes the hand and returns to its intro moment. */
  setDifficulty(difficulty: Difficulty): GameSnapshot {
    this.resetForDifficulty(difficulty, "intro");
    return this.getSnapshot();
  }

  private resetForDifficulty(
    difficulty: Difficulty,
    phase: GameSnapshot["phase"],
  ): void {
    this.currentDifficulty = difficulty;
    this.currentPuzzle = getPuzzle(difficulty);
    this.currentAnalysis = getPuzzleAnalysis(difficulty);
    this.currentPhase = phase;
    this.order = [];
    this.orderHistory = [];
    this.currentResult = null;
    this.currentRunningValue = null;
    this.currentBestDusk = null;
    this.currentBestDawn = null;
    this.duskFound = false;
    this.dawnFound = false;
    this.attemptLog = [];
  }

  private assertCanArrange(): void {
    if (this.currentPhase === "intro") this.currentPhase = "arranging";
    if (this.currentPhase === "rushing") {
      throw new Error("Cards cannot move during a rush.");
    }
    if (this.currentPhase === "complete") {
      throw new Error("Restart before changing a completed route.");
    }
  }

  private assertNotRushing(): void {
    if (this.currentPhase === "rushing") throw new Error("Undo is unavailable during a rush.");
  }

  private assertCardId(cardId: string): void {
    if (!this.currentPuzzle.cards.some((card) => card.id === cardId)) {
      throw new Error(`Unknown card id: "${cardId}".`);
    }
  }

  private assertOrderIndex(index: number): void {
    if (!Number.isInteger(index) || index < 0 || index >= this.order.length) {
      throw new Error(`Invalid source index: ${index}.`);
    }
  }

  private cardById(cardId: string): Card {
    const card = this.currentPuzzle.cards.find((candidate) => candidate.id === cardId);
    if (!card) throw new Error(`Unknown card id: "${cardId}".`);
    return card;
  }

  private rememberOrder(): void {
    this.orderHistory.push([...this.order]);
  }

  private resetTransientResult(): void {
    this.currentResult = null;
    this.currentRunningValue = null;
  }

  private updateArrangementPhase(): void {
    this.currentPhase = this.order.length === this.currentPuzzle.cards.length
      ? "armed"
      : "arranging";
  }
}
