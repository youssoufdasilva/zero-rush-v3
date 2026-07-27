import { describe, expect, it } from "vitest";

import {
  GameEngine,
  PUZZLE_ANALYSES,
  PUZZLES,
  analyzePuzzle,
  evaluateCards,
  permutationCount,
} from "./game";
import type { Card, Difficulty } from "./types";

const card = (id: string, operator: Card["operator"], value: number): Card => ({
  id,
  operator,
  value,
});

function arrange(engine: GameEngine, ids: readonly string[]): void {
  for (const id of ids) engine.tapCard(id);
}

describe("curated launch hands", () => {
  it.each([
    ["easy", 4, true],
    ["medium", 6, true],
    ["hard", 8, false],
  ] satisfies Array<[Difficulty, number, boolean]>) (
    "%s has the intended progression and unique card ids",
    (difficulty, count, zeroGuaranteed) => {
      const puzzle = PUZZLES[difficulty];
      expect(puzzle.cards).toHaveLength(count);
      expect(new Set(puzzle.cards.map(({ id }) => id))).toHaveLength(count);
      expect(puzzle.zeroGuaranteed).toBe(zeroGuaranteed);
    },
  );

  it("has increasingly wide exact target ranges", () => {
    const easyRange = PUZZLE_ANALYSES.easy.dawn - PUZZLE_ANALYSES.easy.dusk;
    const mediumRange = PUZZLE_ANALYSES.medium.dawn - PUZZLE_ANALYSES.medium.dusk;
    const hardRange = PUZZLE_ANALYSES.hard.dawn - PUZZLE_ANALYSES.hard.dusk;
    expect(easyRange).toBeLessThan(mediumRange);
    expect(mediumRange).toBeLessThan(hardRange);
  });
});

describe("evaluateCards", () => {
  it("ignores the first operator and evaluates strictly left-to-right", () => {
    const evaluation = evaluateCards([
      card("a", "-", 9),
      card("b", "+", 1),
      card("c", "÷", 2),
      card("d", "-", 5),
    ]);

    expect(evaluation.answer).toBe(0);
    expect(evaluation.valid).toBe(true);
    expect(evaluation.steps.map(({ value }) => value)).toEqual([9, 10, 5, 0]);
  });

  it("does not use conventional operator precedence", () => {
    const evaluation = evaluateCards([
      card("a", "+", 2),
      card("b", "+", 3),
      card("c", "*", 4),
    ]);
    expect(evaluation.answer).toBe(20);
  });

  it("allows a fractional intermediate when the final value is whole", () => {
    const evaluation = evaluateCards([
      card("a", "+", 3),
      card("b", "÷", 2),
      card("c", "*", 2),
    ]);
    expect(evaluation.steps.map(({ value }) => value)).toEqual([3, 1.5, 3]);
    expect(evaluation.valid).toBe(true);
  });

  it("accepts zero but rejects fractional, negative, and empty finals", () => {
    expect(evaluateCards([card("a", "+", 1), card("b", "-", 1)]).valid).toBe(true);
    expect(evaluateCards([card("a", "+", 3), card("b", "÷", 2)]).valid).toBe(false);
    expect(evaluateCards([card("a", "+", 1), card("b", "-", 2)]).valid).toBe(false);
    expect(evaluateCards([]).valid).toBe(false);
  });
});

describe("exact exhaustive puzzle analysis", () => {
  it("reports factorial positional search sizes", () => {
    expect(permutationCount(4)).toBe(24);
    expect(permutationCount(6)).toBe(720);
    expect(permutationCount(8)).toBe(40_320);
  });

  it("finds the known Easy solution space exactly", () => {
    expect(PUZZLE_ANALYSES.easy).toEqual({
      dusk: 0,
      dawn: 12,
      duskOrder: ["e-plus-9", "e-plus-1", "e-divide-2", "e-minus-5"],
      dawnOrder: ["e-minus-5", "e-plus-1", "e-divide-2", "e-plus-9"],
      validOrders: 12,
      uniqueResults: 5,
    });
  });

  it("uses exhaustive, stable comparison data for Medium", () => {
    expect(PUZZLE_ANALYSES.medium).toEqual({
      dusk: 0,
      dawn: 50,
      duskOrder: [
        "m-plus-12",
        "m-divide-2",
        "m-minus-7",
        "m-plus-5",
        "m-minus-4",
        "m-times-3",
      ],
      dawnOrder: [
        "m-minus-7",
        "m-plus-5",
        "m-divide-2",
        "m-plus-12",
        "m-times-3",
        "m-minus-4",
      ],
      validOrders: 417,
      uniqueResults: 41,
    });
  });

  it("audits all 40,320 Hard orders and proves zero is absent", () => {
    const analysis = analyzePuzzle(PUZZLES.hard);
    expect(permutationCount(PUZZLES.hard.cards.length)).toBe(40_320);
    expect(analysis).toEqual({
      dusk: 5,
      dawn: 135,
      duskOrder: [
        "h-times-4",
        "h-times-2",
        "h-plus-6",
        "h-plus-5a",
        "h-plus-5b",
        "h-divide-2a",
        "h-divide-2b",
        "h-minus-1",
      ],
      dawnOrder: [
        "h-divide-2a",
        "h-divide-2b",
        "h-plus-6",
        "h-plus-5a",
        "h-plus-5b",
        "h-times-4",
        "h-times-2",
        "h-minus-1",
      ],
      validOrders: 30_368,
      uniqueResults: 108,
    });
    expect(analysis).toEqual(PUZZLE_ANALYSES.hard);
  });

  it("treats duplicate-looking cards as distinct positional cards", () => {
    const duplicateFaces = {
      difficulty: "easy" as const,
      name: "Twins",
      zeroGuaranteed: false,
      cards: [card("one", "+", 1), card("two", "+", 1)],
    };
    const analysis = analyzePuzzle(duplicateFaces);
    expect(permutationCount(duplicateFaces.cards.length)).toBe(2);
    expect(analysis.validOrders).toBe(2);
    expect(analysis.duskOrder).toEqual(["one", "two"]);
  });
});

describe("GameEngine", () => {
  it("supports tap selection, toggling, reordering, undo, and clear", () => {
    const engine = new GameEngine("easy");
    expect(engine.snapshot.phase).toBe("intro");

    engine.start();
    engine.tapCard("e-plus-9");
    engine.tapCard("e-plus-1");
    engine.tapCard("e-plus-9");
    expect(engine.snapshot.orderedIds).toEqual(["e-plus-1"]);

    engine.undo();
    expect(engine.snapshot.orderedIds).toEqual(["e-plus-9", "e-plus-1"]);
    engine.reorder(0, 1);
    expect(engine.snapshot.orderedIds).toEqual(["e-plus-1", "e-plus-9"]);
    engine.undo();
    expect(engine.snapshot.orderedIds).toEqual(["e-plus-9", "e-plus-1"]);

    engine.clear();
    expect(engine.snapshot.orderedIds).toEqual([]);
    expect(engine.snapshot.phase).toBe("arranging");
    engine.undo();
    expect(engine.snapshot.orderedIds).toEqual(["e-plus-9", "e-plus-1"]);
  });

  it("arms only a complete unique route and resolves a deterministic attempt", () => {
    const engine = new GameEngine("easy", () => 12_345);
    const invalidOrder = ["e-plus-9", "e-plus-1", "e-minus-5", "e-divide-2"];
    arrange(engine, invalidOrder);
    expect(engine.snapshot.phase).toBe("armed");

    const evaluation = engine.launch();
    expect(evaluation.answer).toBe(2.5);
    expect(engine.snapshot).toMatchObject({
      phase: "rushing",
      result: null,
      runningValue: 9,
    });
    expect(() => engine.tapCard("e-plus-9")).toThrow(/during a rush/);

    const resolved = engine.resolve();
    expect(resolved).toMatchObject({
      phase: "resolved",
      result: 2.5,
      runningValue: 2.5,
      bestDusk: null,
      bestDawn: null,
      foundDusk: false,
      foundDawn: false,
    });
    expect(resolved.attempts).toEqual([{
      order: invalidOrder,
      result: 2.5,
      valid: false,
      isNewDusk: false,
      isNewDawn: false,
      timestamp: 12_345,
    }]);
  });

  it("tracks personal bests, exact poles, and completion independently", () => {
    let now = 100;
    const engine = new GameEngine("easy", () => now++);

    arrange(engine, engine.analysis.duskOrder);
    engine.launch();
    let snapshot = engine.resolve();
    expect(snapshot).toMatchObject({
      phase: "resolved",
      bestDusk: 0,
      bestDawn: 0,
      foundDusk: true,
      foundDawn: false,
    });
    expect(snapshot.attempts[0]).toMatchObject({ isNewDusk: true, isNewDawn: true, timestamp: 100 });

    engine.clear();
    arrange(engine, engine.analysis.dawnOrder);
    engine.launch();
    snapshot = engine.resolve();
    expect(snapshot).toMatchObject({
      phase: "complete",
      bestDusk: 0,
      bestDawn: 12,
      foundDusk: true,
      foundDawn: true,
    });
    expect(snapshot.attempts[1]).toMatchObject({ isNewDusk: false, isNewDawn: true, timestamp: 101 });
  });

  it("returns defensive snapshots", () => {
    const engine = new GameEngine("easy");
    engine.tapCard("e-plus-9");
    const snapshot = engine.snapshot;
    snapshot.orderedIds.push("invented");
    expect(engine.snapshot.orderedIds).toEqual(["e-plus-9"]);
  });

  it("restarts cleanly and difficulty changes replace all puzzle state", () => {
    const engine = new GameEngine("easy");
    arrange(engine, engine.analysis.duskOrder);
    engine.launch();
    engine.resolve();

    expect(engine.restart()).toMatchObject({
      difficulty: "easy",
      phase: "arranging",
      orderedIds: [],
      attempts: [],
      foundDusk: false,
    });

    expect(engine.setDifficulty("hard")).toMatchObject({
      difficulty: "hard",
      phase: "intro",
      orderedIds: [],
      attempts: [],
      bestDawn: null,
    });
    expect(engine.cards).toHaveLength(8);
    expect(engine.analysis).toEqual(PUZZLE_ANALYSES.hard);
  });

  it("rejects illegal and duplicate placement operations", () => {
    const engine = new GameEngine("easy");
    expect(() => engine.tapCard("not-a-card")).toThrow(/Unknown card/);
    expect(() => engine.launch()).toThrow(/Every card/);
    expect(() => engine.reorder(0, 1)).toThrow(/Invalid source/);
    expect(() => engine.resolve()).toThrow(/launched/);
  });
});
