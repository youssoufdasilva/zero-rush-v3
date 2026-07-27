export type Operator = "+" | "-" | "*" | "÷";
export type Difficulty = "easy" | "medium" | "hard";
export type Pole = "dusk" | "dawn";

export interface Card {
  id: string;
  operator: Operator;
  value: number;
}

export interface EvaluationStep {
  card: Card;
  value: number;
}

export interface Evaluation {
  answer: number;
  valid: boolean;
  steps: EvaluationStep[];
}

export interface PuzzleDefinition {
  difficulty: Difficulty;
  name: string;
  cards: Card[];
  zeroGuaranteed: boolean;
}

export interface PuzzleAnalysis {
  dusk: number;
  dawn: number;
  duskOrder: string[];
  dawnOrder: string[];
  validOrders: number;
  uniqueResults: number;
}

export interface Attempt {
  order: string[];
  result: number;
  valid: boolean;
  isNewDusk: boolean;
  isNewDawn: boolean;
  timestamp: number;
}

export interface GameSnapshot {
  difficulty: Difficulty;
  phase: "intro" | "arranging" | "armed" | "rushing" | "resolved" | "complete";
  orderedIds: string[];
  result: number | null;
  runningValue: number | null;
  bestDusk: number | null;
  bestDawn: number | null;
  foundDusk: boolean;
  foundDawn: boolean;
  attempts: Attempt[];
}
