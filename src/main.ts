import "./styles.css";

import { HorizonAudio } from "./audio";
import { GameEngine } from "./game";
import { WorldScene } from "./scene";
import type { Card, Difficulty, EvaluationStep, GameSnapshot, Pole } from "./types";
import { createUI, type UIController } from "./ui";

declare global {
  interface Window {
    __zeroRushV3: {
      get state(): GameSnapshot;
      get cards(): readonly Card[];
      get analysis(): GameEngine["analysis"];
      selectCard(id: string): void;
      setOrder(ids: string[]): void;
      launch(): Promise<void>;
      solve(pole: Pole): Promise<void>;
      setDifficulty(difficulty: Difficulty): void;
      get metrics(): { frameSamples: number; frameP50Ms: number; frameP95Ms: number };
      ready: boolean;
    };
  }
}

const root = document.querySelector<HTMLElement>("#app");
const canvas = document.querySelector<HTMLCanvasElement>("#world");
if (!root || !canvas) throw new Error("Zero Rush requires #app and #world.");

const savedQuality = localStorage.getItem("zero-rush-v3-quality") === "reduced";
const savedMuted = localStorage.getItem("zero-rush-v3-muted") === "true";
const audio = new HorizonAudio();
audio.setMuted(savedMuted);

let engine = new GameEngine("easy");
let world = new WorldScene(canvas, { quality: savedQuality ? "low" : "auto" });
let ui: UIController;
let equationSteps: EvaluationStep[] = [];
let selectedCardId: string | null = null;
let launchProgress = 0;
let playing = false;
let raf = 0;
let lastFrame = performance.now();
const frameDurations: number[] = [];
let lastWorldOrderKey = "";
let lastWorldResultsKey = "";

function visiblePoleValue(pole: Pole): number | null {
  const snapshot = engine.snapshot;
  if (snapshot.difficulty === "easy") return engine.analysis[pole];
  if (pole === "dusk" && snapshot.difficulty === "medium") return engine.analysis.dusk;
  return snapshot[pole === "dusk" ? "foundDusk" : "foundDawn"] ? engine.analysis[pole] : null;
}

function helperText(snapshot = engine.snapshot): string {
  if (snapshot.phase === "rushing") return "Follow the charge. Every card transforms the value from left to right.";
  if (snapshot.phase === "complete") return "Both horizons are yours. The same cards made the lowest and highest truth.";
  if (!snapshot.orderedIds.length) return "Choose a starting card. Its operator folds away; only its number begins the route.";
  if (snapshot.orderedIds.length < engine.cards.length) {
    return `${engine.cards.length - snapshot.orderedIds.length} ${engine.cards.length - snapshot.orderedIds.length === 1 ? "card" : "cards"} left. Tap to add; tap a placed card to return it.`;
  }
  return snapshot.difficulty === "easy" ? "Route complete—sending the charge now." : "Route armed. Launch when the order feels right.";
}

function render(): void {
  const snapshot = engine.snapshot;
  const orderKey = snapshot.orderedIds.join("|");
  if (orderKey !== lastWorldOrderKey) {
    world.setOrder(snapshot.orderedIds);
    lastWorldOrderKey = orderKey;
  }
  world.setSelection(selectedCardId);
  const results = {
    result: snapshot.result,
    dusk: visiblePoleValue("dusk"),
    dawn: visiblePoleValue("dawn"),
  };
  const resultsKey = `${results.result ?? "_"}|${results.dusk ?? "_"}|${results.dawn ?? "_"}`;
  if (resultsKey !== lastWorldResultsKey) {
    world.setResults(results);
    lastWorldResultsKey = resultsKey;
  }
  ui.render({
    snapshot,
    puzzle: engine.puzzle,
    analysis: engine.analysis,
    selectedCardId,
    equationSteps,
    launchProgress,
    helperText: helperText(snapshot),
  });
}

function resetPresentation(): void {
  equationSteps = [];
  selectedCardId = null;
  launchProgress = 0;
  world.setWorldBalance(0);
  world.setCards(engine.cards);
  lastWorldOrderKey = "";
  lastWorldResultsKey = "";
  render();
}

function changeDifficulty(difficulty: Difficulty, start = false): void {
  if (playing) return;
  engine.setDifficulty(difficulty);
  if (start) engine.start();
  world.setCards(engine.cards);
  lastWorldOrderKey = "";
  lastWorldResultsKey = "";
  equationSteps = [];
  selectedCardId = null;
  launchProgress = 0;
  world.setWorldBalance(0);
  if (start) render();
}

function moveCard(id: string, direction: -1 | 1): void {
  if (playing) return;
  const snapshot = engine.snapshot;
  const index = snapshot.orderedIds.indexOf(id);
  if (index < 0) return;
  const target = Math.max(0, Math.min(snapshot.orderedIds.length - 1, index + direction));
  if (target === index) return;
  engine.reorder(index, target);
  selectedCardId = id;
  audio.card(engine.cards.find((card) => card.id === id)?.value ?? 1, target);
  render();
}

function selectCard(id: string): void {
  if (playing || engine.snapshot.phase === "complete") return;
  void audio.unlock();
  const card = engine.cards.find((candidate) => candidate.id === id);
  if (!card) return;
  engine.tapCard(id);
  selectedCardId = id;
  equationSteps = [];
  launchProgress = 0;
  audio.card(card.value, engine.snapshot.orderedIds.indexOf(id));
  render();
  if (engine.difficulty === "easy" && engine.snapshot.phase === "armed") {
    window.setTimeout(() => void runLaunch(), 150);
  }
}

function resultBalance(result: number): number {
  const span = Math.max(1, engine.analysis.dawn - engine.analysis.dusk);
  return Math.max(-1, Math.min(1, ((result - engine.analysis.dusk) / span) * 2 - 1));
}

async function runLaunch(): Promise<void> {
  if (playing) return;
  if (engine.snapshot.phase === "resolved") engine.rearm();
  if (engine.snapshot.phase !== "armed") {
    ui.toast(`Place all ${engine.cards.length} cards before launching.`);
    return;
  }

  playing = true;
  void audio.unlock();
  audio.arm();
  const before = engine.snapshot;
  const evaluation = engine.launch();
  equationSteps = [];
  launchProgress = 0;
  render();

  await world.playRush(evaluation.steps, ({ index, step }) => {
    equationSteps = evaluation.steps.slice(0, index + 1);
    launchProgress = (index + 1) / evaluation.steps.length;
    audio.step(step.value, index, evaluation.steps.length);
    world.setWorldBalance(resultBalance(step.value));
    render();
  });

  const snapshot = engine.resolve();
  const attempt = snapshot.attempts.at(-1);
  playing = false;
  launchProgress = 1;
  world.setWorldBalance(evaluation.valid ? resultBalance(evaluation.answer) : 0);
  render();

  if (!evaluation.valid) {
    audio.invalid();
    ui.toast("That route falls between whole numbers. Reshape it and rush again.");
    ui.announce(`Route result ${evaluation.answer} is not a non-negative whole number.`);
    return;
  }

  const foundDuskNow = !before.foundDusk && snapshot.foundDusk;
  const foundDawnNow = !before.foundDawn && snapshot.foundDawn;
  if (snapshot.phase === "complete") {
    world.celebrate("both");
    audio.complete();
    ui.toast("Horizon complete.", "success");
    ui.announce(`Horizon complete. Dusk ${engine.analysis.dusk} and Dawn ${engine.analysis.dawn} found in ${snapshot.attempts.length} routes.`);
  } else if (foundDuskNow || foundDawnNow) {
    const pole: Pole = foundDuskNow ? "dusk" : "dawn";
    world.celebrate(pole);
    audio.record(pole);
    ui.toast(`${pole === "dusk" ? "Dusk" : "Dawn"} found: ${evaluation.answer}.`, pole);
    ui.announce(`${pole === "dusk" ? "Lowest" : "Highest"} horizon found at ${evaluation.answer}. Now find the opposite extreme.`);
  } else if (attempt?.isNewDusk || attempt?.isNewDawn) {
    const pole: Pole = attempt.isNewDusk ? "dusk" : "dawn";
    audio.record(pole);
    ui.toast(`${pole === "dusk" ? "New low" : "New high"}: ${evaluation.answer}.`, pole);
    ui.announce(`New ${pole === "dusk" ? "lowest" : "highest"} route: ${evaluation.answer}.`);
  } else {
    ui.toast(`Route settled at ${evaluation.answer}.`);
    ui.announce(`Route result ${evaluation.answer}.`);
  }
}

function recreateWorld(reducedQuality: boolean): void {
  world.dispose();
  world = new WorldScene(canvas!, { quality: reducedQuality ? "low" : "high" });
  world.setCards(engine.cards);
  lastWorldOrderKey = "";
  lastWorldResultsKey = "";
  const snapshot = engine.snapshot;
  world.setOrder(snapshot.orderedIds);
  world.setWorldBalance(snapshot.result === null ? 0 : resultBalance(snapshot.result));
  render();
}

ui = createUI(root, {
  onSelectDifficulty: (difficulty) => changeDifficulty(difficulty),
  onStart: (difficulty) => {
    changeDifficulty(difficulty, true);
  },
  onCardSelect: selectCard,
  onMoveCard: moveCard,
  onUndo: () => {
    if (playing) return;
    engine.undo();
    equationSteps = [];
    launchProgress = 0;
    audio.undo();
    render();
  },
  onReset: () => {
    if (playing) return;
    engine.clear();
    resetPresentation();
  },
  onLaunch: () => void runLaunch(),
  onNewPuzzle: () => {
    if (playing) return;
    engine.restart();
    resetPresentation();
    ui.toast("A fresh horizon is ready.");
  },
  onHome: () => {
    if (playing) return;
    engine.setDifficulty(engine.difficulty);
    resetPresentation();
    ui.showHome(engine.difficulty);
  },
  onToggleMute: (muted) => {
    audio.setMuted(muted);
    localStorage.setItem("zero-rush-v3-muted", String(muted));
  },
  onToggleQuality: (reducedQuality) => {
    localStorage.setItem("zero-rush-v3-quality", reducedQuality ? "reduced" : "ultra");
    recreateWorld(reducedQuality);
  },
});
ui.setSettings({ muted: savedMuted, reducedQuality: savedQuality });
world.setCards(engine.cards);
world.setWorldBalance(0);

type DragState = { id: string; x: number; y: number; moved: boolean; pointerId: number };
let drag: DragState | null = null;

canvas.addEventListener("pointerdown", (event) => {
  if (playing || engine.snapshot.phase === "intro" || engine.snapshot.phase === "complete") return;
  const id = world.hitTest(event.clientX, event.clientY);
  if (!id) return;
  drag = { id, x: event.clientX, y: event.clientY, moved: false, pointerId: event.pointerId };
  selectedCardId = id;
  world.setSelection(id);
  if (event.isTrusted) canvas.setPointerCapture(event.pointerId);
});

canvas.addEventListener("pointermove", (event) => {
  const hover = world.hitTest(event.clientX, event.clientY);
  world.setHover(hover);
  if (!drag || drag.pointerId !== event.pointerId) return;
  const distance = Math.hypot(event.clientX - drag.x, event.clientY - drag.y);
  if (distance < 10) return;
  drag.moved = true;
  const overId = hover;
  const order = engine.snapshot.orderedIds;
  const from = order.indexOf(drag.id);
  const to = overId ? order.indexOf(overId) : -1;
  if (from >= 0 && to >= 0 && from !== to) {
    engine.reorder(from, to);
    render();
  }
});

function releasePointer(event: PointerEvent): void {
  if (!drag || drag.pointerId !== event.pointerId) return;
  const current = drag;
  drag = null;
  if (!current.moved) selectCard(current.id);
}

canvas.addEventListener("pointerup", releasePointer);
canvas.addEventListener("pointercancel", () => { drag = null; });
canvas.addEventListener("pointerleave", () => world.setHover(null));

window.addEventListener("keydown", (event) => {
  const target = event.target as HTMLElement | null;
  if (target?.matches("input, textarea, [contenteditable=true]") || engine.snapshot.phase === "intro") return;
  if (/^[1-8]$/.test(event.key)) {
    const card = engine.cards[Number(event.key) - 1];
    if (card) selectCard(card.id);
  } else if (event.key === "Backspace" || event.key === "Delete") {
    event.preventDefault();
    if (!playing) {
      engine.undo();
      render();
    }
  } else if (event.key === "Enter") {
    event.preventDefault();
    void runLaunch();
  }
});

window.addEventListener("resize", () => world.resize());
document.addEventListener("visibilitychange", () => { lastFrame = performance.now(); });

function frame(now: number): void {
  const rawFrameMs = now - lastFrame;
  if (rawFrameMs > 0 && rawFrameMs < 500) {
    frameDurations.push(rawFrameMs);
    if (frameDurations.length > 240) frameDurations.shift();
  }
  const delta = Math.min(rawFrameMs / 1000, 0.12);
  lastFrame = now;
  world.update(delta, now / 1000);
  raf = requestAnimationFrame(frame);
}
raf = requestAnimationFrame(frame);

window.__zeroRushV3 = {
  get state() { return engine.snapshot; },
  get cards() { return engine.cards; },
  get analysis() { return engine.analysis; },
  selectCard,
  setOrder(ids) {
    if (playing) return;
    engine.clear();
    for (const id of ids) engine.tapCard(id);
    render();
  },
  launch: runLaunch,
  async solve(pole) {
    if (playing) return;
    const ids = pole === "dusk" ? engine.analysis.duskOrder : engine.analysis.dawnOrder;
    engine.clear();
    for (const id of ids) engine.tapCard(id);
    render();
    await runLaunch();
  },
  setDifficulty(difficulty) {
    changeDifficulty(difficulty, true);
  },
  get metrics() {
    const sorted = [...frameDurations].sort((a, b) => a - b);
    const percentile = (amount: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * amount))] ?? 0;
    return { frameSamples: sorted.length, frameP50Ms: percentile(0.5), frameP95Ms: percentile(0.95) };
  },
  ready: true,
};

window.addEventListener("beforeunload", () => {
  cancelAnimationFrame(raf);
  world.dispose();
  ui.destroy();
}, { once: true });
