import type {
  Attempt,
  Card,
  Difficulty,
  EvaluationStep,
  GameSnapshot,
  PuzzleAnalysis,
  PuzzleDefinition,
} from "./types";

export interface UISettings {
  muted: boolean;
  reducedQuality: boolean;
}

export interface UIRenderState {
  snapshot: GameSnapshot;
  puzzle: PuzzleDefinition;
  analysis: PuzzleAnalysis;
  /** Visual/accessible order. Falls back to snapshot.orderedIds + unplaced cards. */
  cardOrder?: string[];
  selectedCardId?: string | null;
  equationSteps?: EvaluationStep[];
  launchProgress?: number;
  helperText?: string;
}

export interface UICallbacks {
  onSelectDifficulty: (difficulty: Difficulty) => void;
  onStart: (difficulty: Difficulty) => void;
  onCardSelect: (cardId: string) => void;
  onMoveCard: (cardId: string, direction: -1 | 1) => void;
  onUndo: () => void;
  onReset: () => void;
  onLaunch: () => void;
  onNewPuzzle: () => void;
  onHome: () => void;
  onToggleMute: (muted: boolean) => void;
  onToggleQuality: (reducedQuality: boolean) => void;
}

export interface UIController {
  showHome(selectedDifficulty?: Difficulty): void;
  render(state: UIRenderState): void;
  setSelectedCard(cardId: string | null): void;
  setSettings(settings: Partial<UISettings>): void;
  toast(message: string, tone?: "neutral" | "dusk" | "dawn" | "success"): void;
  announce(message: string): void;
  destroy(): void;
}

const difficultyCopy: Record<
  Difficulty,
  { title: string; count: string; tempo: string; promise: string; badge: string }
> = {
  easy: {
    title: "Rush",
    count: "4 cards",
    tempo: "30–90 sec",
    promise: "Both horizons are visible. Build a route and feel it fly.",
    badge: "Instant",
  },
  medium: {
    title: "Flow",
    count: "6 cards",
    tempo: "2–5 min",
    promise: "Dusk is known. Discover how high the same hand can rise.",
    badge: "Classic",
  },
  hard: {
    title: "Mastery",
    count: "8 cards",
    tempo: "Deep run",
    promise: "Both horizons are veiled. Read every transformation.",
    badge: "Expert",
  },
};

const noop = () => undefined;
const defaultCallbacks: UICallbacks = {
  onSelectDifficulty: noop,
  onStart: noop,
  onCardSelect: noop,
  onMoveCard: noop,
  onUndo: noop,
  onReset: noop,
  onLaunch: noop,
  onNewPuzzle: noop,
  onHome: noop,
  onToggleMute: noop,
  onToggleQuality: noop,
};

const operatorLabel: Record<Card["operator"], string> = {
  "+": "plus",
  "-": "minus",
  "*": "times",
  "÷": "divided by",
};

const operatorGlyph: Record<Card["operator"], string> = {
  "+": "+",
  "-": "−",
  "*": "×",
  "÷": "÷",
};

function svgIcon(name: "back" | "sound" | "muted" | "spark" | "undo" | "reset" | "arrow-left" | "arrow-right") {
  const paths: Record<typeof name, string> = {
    back: '<path d="m15 18-6-6 6-6"/><path d="M9 12h10"/>',
    sound: '<path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18 6a8.5 8.5 0 0 1 0 12"/>',
    muted: '<path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="m16 9 5 6"/><path d="m21 9-5 6"/>',
    spark: '<path d="m12 3 1.4 4.6L18 9l-4.6 1.4L12 15l-1.4-4.6L6 9l4.6-1.4L12 3Z"/><path d="m5 16 .7 2.3L8 19l-2.3.7L5 22l-.7-2.3L2 19l2.3-.7L5 16Z"/>',
    undo: '<path d="M9 7 4 12l5 5"/><path d="M20 17a7 7 0 0 0-7-7H4"/>',
    reset: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
    "arrow-left": '<path d="m15 18-6-6 6-6"/>',
    "arrow-right": '<path d="m9 18 6-6-6-6"/>',
  };
  return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${paths[name]}</svg>`;
}

function escapeHtml(value: string | number): string {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function cardSpoken(card: Card, index: number): string {
  return index === 0
    ? `${card.value}, starting value; operator ignored`
    : `${operatorLabel[card.operator]} ${card.value}`;
}

function orderedCards(state: UIRenderState): Card[] {
  const cards = new Map(state.puzzle.cards.map((card) => [card.id, card]));
  const explicit = state.cardOrder ?? state.snapshot.orderedIds;
  const ids = [...new Set([...explicit, ...state.puzzle.cards.map((card) => card.id)])];
  return ids.flatMap((id) => {
    const card = cards.get(id);
    return card ? [card] : [];
  });
}

function visibleTarget(
  difficulty: Difficulty,
  pole: "dusk" | "dawn",
  found: boolean,
): boolean {
  if (found || difficulty === "easy") return true;
  return difficulty === "medium" && pole === "dusk";
}

function targetMarkup(
  pole: "dusk" | "dawn",
  value: number,
  best: number | null,
  found: boolean,
  visible: boolean,
): string {
  const isDusk = pole === "dusk";
  const title = isDusk ? "Dusk" : "Dawn";
  const direction = isDusk ? "Lowest" : "Highest";
  const target = visible ? value : "?";
  const bestText = best === null ? "No route yet" : `Best ${best}`;
  const status = found ? "found" : visible ? "in sight" : "veiled";
  return `
    <section class="target target--${pole}${found ? " is-found" : ""}" aria-label="${title} target: ${visible ? value : "hidden"}; ${bestText}; ${status}">
      <span class="target__flare" aria-hidden="true"></span>
      <div class="target__heading"><span>${title}</span><small>${direction}</small></div>
      <div class="target__value" aria-hidden="true">${target}</div>
      <div class="target__best">${found ? `<span class="target__check">✓</span> Horizon found` : escapeHtml(bestText)}</div>
    </section>`;
}

function equationMarkup(state: UIRenderState): string {
  const cardsById = new Map(state.puzzle.cards.map((card) => [card.id, card]));
  const cards = state.snapshot.orderedIds.flatMap((id) => {
    const card = cardsById.get(id);
    return card ? [card] : [];
  });
  if (!cards.length) return '<span class="equation__empty">Choose your first card</span>';
  const steps = state.equationSteps ?? [];
  const stepValues = new Map(steps.map((step) => [step.card.id, step.value]));
  return cards
    .map((card, index) => {
      const symbol = index === 0 ? "" : operatorGlyph[card.operator];
      const result = stepValues.get(card.id);
      return `
        <span class="equation__step${result !== undefined ? " is-resolved" : ""}" data-card-id="${escapeHtml(card.id)}">
          ${index > 0 ? `<span class="equation__operator">${symbol}</span>` : ""}
          <span class="equation__number">${card.value}</span>
          ${result !== undefined ? `<span class="equation__result">${result}</span>` : ""}
        </span>`;
    })
    .join('<span class="equation__join" aria-hidden="true"></span>');
}

function cardMirrorMarkup(state: UIRenderState, selectedId: string | null): string {
  const cards = orderedCards(state);
  const placedIds = new Set(state.snapshot.orderedIds);
  const locked = state.snapshot.phase === "rushing" || state.snapshot.phase === "resolved" || state.snapshot.phase === "complete";
  return cards
    .map((card) => {
      const selected = card.id === selectedId;
      const placed = placedIds.has(card.id);
      const routeIndex = state.snapshot.orderedIds.indexOf(card.id);
      const first = routeIndex === 0;
      return `
        <li class="mirror-card-wrap ${placed ? "is-route" : "is-hand"}">
          <button
            class="mirror-card${selected ? " is-selected" : ""}${first && placed ? " is-first" : ""}${placed ? " is-placed" : " is-unplaced"}"
            type="button"
            data-card-select="${escapeHtml(card.id)}"
            aria-label="${placed ? `Route card ${state.snapshot.orderedIds.indexOf(card.id) + 1} of ${state.snapshot.orderedIds.length}` : "Available card"}: ${cardSpoken(card, placed ? state.snapshot.orderedIds.indexOf(card.id) : 1)}. ${placed ? "Activate to return it to your hand." : "Activate to add it to the route."}"
            aria-pressed="${selected}"
            ${locked ? "disabled" : ""}
          >
            <span class="mirror-card__operator" aria-hidden="true">${first && placed ? "·" : operatorGlyph[card.operator]}</span>
            <span class="mirror-card__value" aria-hidden="true">${card.value}</span>
            ${placed ? `<span class="mirror-card__order" aria-hidden="true">${routeIndex + 1}</span>` : ""}
            ${first && placed ? '<span class="mirror-card__start" aria-hidden="true">START</span>' : '<span class="mirror-card__start" aria-hidden="true">SHIFT</span>'}
          </button>
        </li>`;
    })
    .join("");
}

function attemptMarkup(attempt: Attempt, index: number, cardsById: Map<string, Card>): string {
  const route = attempt.order
    .map((id, cardIndex) => {
      const card = cardsById.get(id);
      if (!card) return "";
      return cardIndex === 0 ? String(card.value) : `${operatorGlyph[card.operator]}${card.value}`;
    })
    .filter(Boolean)
    .join(" ");
  const tone = attempt.isNewDusk ? "dusk" : attempt.isNewDawn ? "dawn" : "neutral";
  const marker = attempt.isNewDusk ? "New low" : attempt.isNewDawn ? "New high" : `Run ${index + 1}`;
  return `
    <li class="ghost ghost--${tone}">
      <span class="ghost__line" aria-hidden="true"></span>
      <span class="ghost__marker">${marker}</span>
      <span class="ghost__route">${escapeHtml(route)}</span>
      <strong class="ghost__result">${attempt.valid ? attempt.result : "—"}</strong>
    </li>`;
}

export function createUI(root: HTMLElement, callbacks: Partial<UICallbacks> = {}): UIController {
  const actions: UICallbacks = { ...defaultCallbacks, ...callbacks };
  let selectedDifficulty: Difficulty = "easy";
  let selectedCardId: string | null = null;
  let settings: UISettings = { muted: false, reducedQuality: false };
  let latest: UIRenderState | null = null;
  let toastTimer = 0;

  root.classList.add("zr-ui");
  root.innerHTML = `
    <div class="zr-ui__grain" aria-hidden="true"></div>
    <main class="screen screen--home" data-screen="home"></main>
    <main class="screen screen--game" data-screen="game" hidden>
      <header class="gamebar">
        <button class="icon-button" type="button" data-action="home" aria-label="Back to difficulty selection">${svgIcon("back")}</button>
        <a class="gamebar__brand" href="#" data-action="home" aria-label="Zero Rush home">
          <span class="gamebar__zero">0</span><span>ZERO RUSH</span>
        </a>
        <div class="gamebar__meta">
          <span class="difficulty-pill" data-ui="difficulty"></span>
          <span class="attempt-count" data-ui="attempt-count"></span>
        </div>
        <div class="settings">
          <button class="icon-button" type="button" data-action="mute" data-ui="mute-button"></button>
          <button class="quality-button" type="button" data-action="quality" data-ui="quality-button"></button>
        </div>
      </header>

      <div class="target-deck" data-ui="targets"></div>

      <section class="equation-panel" aria-label="Current route equation">
        <div class="equation-panel__eyebrow"><span>ROUTE SIGNAL</span><span data-ui="phase-label"></span></div>
        <div class="equation" data-ui="equation"></div>
        <div class="launch-meter" aria-hidden="true"><span data-ui="launch-meter"></span></div>
      </section>

      <section class="route-controls" aria-label="Arrange cards">
        <p class="route-controls__hint" data-ui="helper"></p>
        <div class="move-dock" data-ui="move-dock" aria-label="Selected card movement"></div>
        <div class="route-controls__legend" aria-hidden="true"><span>ROUTE ORDER</span><span>HAND</span></div>
        <ol class="card-mirror" data-ui="cards" aria-label="Card route. Select a card, then use its arrow buttons or your keyboard arrow keys to reorder it."></ol>
      </section>

      <aside class="history" aria-label="Previous routes">
        <div class="history__heading"><span>Route echoes</span><small data-ui="history-count"></small></div>
        <ol class="history__list" data-ui="history"></ol>
      </aside>

      <nav class="control-dock" aria-label="Game controls">
        <button class="dock-button" type="button" data-action="undo">${svgIcon("undo")}<span>Undo</span></button>
        <button class="dock-button" type="button" data-action="reset">${svgIcon("reset")}<span>Reset</span></button>
        <button class="launch-button" type="button" data-action="launch">
          <span class="launch-button__halo" aria-hidden="true"></span>
          ${svgIcon("spark")}
          <span data-ui="launch-label">Launch route</span>
        </button>
        <button class="dock-button dock-button--new" type="button" data-action="new"><span>New hand</span></button>
      </nav>

      <section class="completion" data-ui="completion" aria-labelledby="completion-title" hidden></section>
    </main>
    <div class="toast" data-ui="toast" role="status" aria-live="polite" aria-atomic="true"></div>
    <div class="sr-only" data-ui="live" role="status" aria-live="assertive" aria-atomic="true"></div>`;

  const home = root.querySelector<HTMLElement>('[data-screen="home"]')!;
  const game = root.querySelector<HTMLElement>('[data-screen="game"]')!;
  const $ = <T extends Element>(selector: string): T => {
    const element = root.querySelector<T>(selector);
    if (!element) throw new Error(`Zero Rush UI element missing: ${selector}`);
    return element;
  };

  const renderHome = () => {
    home.innerHTML = `
      <section class="home-hero">
        <div class="home-hero__orb" aria-hidden="true"><span>0</span></div>
        <p class="kicker">THE HORIZON IS YOURS</p>
        <h1><span>ZERO</span> <span>RUSH</span></h1>
        <p class="home-hero__lede">One hand. Two extremes. Arrange every card, then send your route racing from dusk to dawn.</p>
      </section>
      <section class="difficulty" aria-labelledby="difficulty-title">
        <div class="difficulty__heading">
          <div><p class="kicker">CHOOSE YOUR HORIZON</p><h2 id="difficulty-title">How do you want to play?</h2></div>
          <p>Every mode uses the same pure rule: evaluate left to right and find both extremes.</p>
        </div>
        <div class="difficulty__grid" role="radiogroup" aria-label="Difficulty">
          ${(Object.keys(difficultyCopy) as Difficulty[])
            .map((difficulty, index) => {
              const copy = difficultyCopy[difficulty];
              const checked = difficulty === selectedDifficulty;
              return `
                <button class="difficulty-card difficulty-card--${difficulty}${checked ? " is-selected" : ""}" type="button" role="radio" aria-checked="${checked}" data-difficulty="${difficulty}">
                  <span class="difficulty-card__index">0${index + 1}</span>
                  <span class="difficulty-card__badge">${copy.badge}</span>
                  <span class="difficulty-card__title">${copy.title}</span>
                  <span class="difficulty-card__stats"><b>${copy.count}</b><i></i>${copy.tempo}</span>
                  <span class="difficulty-card__promise">${copy.promise}</span>
                  <span class="difficulty-card__select">${checked ? "Selected" : "Choose"}<span aria-hidden="true">→</span></span>
                </button>`;
            })
            .join("")}
        </div>
        <button class="home-launch" type="button" data-action="start">
          <span>Play ${difficultyCopy[selectedDifficulty].title}</span><b aria-hidden="true">→</b>
        </button>
      </section>
      <footer class="home-footer">
        <span>NO TIMER</span><i></i><span>NO PEMDAS</span><i></i><span>PURE FLOW</span>
      </footer>`;
  };

  const syncSettings = () => {
    const mute = root.querySelector<HTMLButtonElement>('[data-ui="mute-button"]');
    if (mute) {
      mute.innerHTML = settings.muted ? svgIcon("muted") : svgIcon("sound");
      mute.setAttribute("aria-label", settings.muted ? "Turn sound on" : "Mute sound");
      mute.setAttribute("aria-pressed", String(settings.muted));
    }
    const quality = root.querySelector<HTMLButtonElement>('[data-ui="quality-button"]');
    if (quality) {
      quality.textContent = settings.reducedQuality ? "ECO" : "ULTRA";
      quality.setAttribute("aria-label", settings.reducedQuality ? "Use ultra visual quality" : "Use reduced visual quality");
      quality.setAttribute("aria-pressed", String(settings.reducedQuality));
    }
    root.dataset.quality = settings.reducedQuality ? "reduced" : "ultra";
  };

  const renderCompletion = (state: UIRenderState) => {
    const panel = $<HTMLElement>('[data-ui="completion"]');
    const complete = state.snapshot.phase === "complete" || (state.snapshot.foundDusk && state.snapshot.foundDawn);
    panel.hidden = !complete;
    if (!complete) return;
    panel.innerHTML = `
      <div class="completion__horizon" aria-hidden="true"><span></span></div>
      <div class="completion__content">
        <p class="kicker">HORIZON COMPLETE</p>
        <h2 id="completion-title">You bent the whole sky.</h2>
        <p>From <strong class="dusk-ink">${state.analysis.dusk}</strong> to <strong class="dawn-ink">${state.analysis.dawn}</strong> in ${state.snapshot.attempts.length} ${state.snapshot.attempts.length === 1 ? "route" : "routes"}.</p>
        <button class="completion__next" type="button" data-action="new"><span>Chase a new horizon</span><b aria-hidden="true">→</b></button>
        <button class="completion__home" type="button" data-action="home">Change difficulty</button>
      </div>`;
  };

  const renderGame = (state: UIRenderState) => {
    latest = state;
    selectedCardId = state.selectedCardId ?? selectedCardId;
    selectedDifficulty = state.snapshot.difficulty;
    home.hidden = true;
    game.hidden = false;
    root.dataset.phase = state.snapshot.phase;
    root.dataset.difficulty = state.snapshot.difficulty;
    const locked = state.snapshot.phase === "rushing" || state.snapshot.phase === "complete";

    $<HTMLElement>('[data-ui="difficulty"]').textContent = difficultyCopy[state.snapshot.difficulty].title;
    $<HTMLElement>('[data-ui="attempt-count"]').textContent = `${state.snapshot.attempts.length} ${state.snapshot.attempts.length === 1 ? "ROUTE" : "ROUTES"}`;
    $<HTMLElement>('[data-ui="phase-label"]').textContent = state.snapshot.phase === "rushing" ? "SIGNAL IN FLIGHT" : state.snapshot.phase === "complete" ? "BOTH HORIZONS FOUND" : "LEFT → RIGHT";
    $<HTMLElement>('[data-ui="targets"]').innerHTML =
      targetMarkup("dusk", state.analysis.dusk, state.snapshot.bestDusk, state.snapshot.foundDusk, visibleTarget(state.snapshot.difficulty, "dusk", state.snapshot.foundDusk)) +
      '<div class="target-deck__axis" aria-hidden="true"><span></span><b>0</b><span></span></div>' +
      targetMarkup("dawn", state.analysis.dawn, state.snapshot.bestDawn, state.snapshot.foundDawn, visibleTarget(state.snapshot.difficulty, "dawn", state.snapshot.foundDawn));

    $<HTMLElement>('[data-ui="equation"]').innerHTML = equationMarkup(state);
    const progress = Math.max(0, Math.min(1, state.launchProgress ?? (state.snapshot.phase === "resolved" || state.snapshot.phase === "complete" ? 1 : 0)));
    $<HTMLElement>('[data-ui="launch-meter"]').style.transform = `scaleX(${progress})`;
    $<HTMLElement>('[data-ui="helper"]').textContent = state.helperText ?? (state.snapshot.phase === "rushing" ? "Watch each operation transform the signal." : "Tap a card to select it. Use arrows or your keyboard to move it.");
    $<HTMLOListElement>('[data-ui="cards"]').innerHTML = cardMirrorMarkup(state, selectedCardId);
    const selectedIndex = selectedCardId ? state.snapshot.orderedIds.indexOf(selectedCardId) : -1;
    const selectedCard = selectedCardId ? state.puzzle.cards.find((card) => card.id === selectedCardId) : undefined;
    $<HTMLElement>('[data-ui="move-dock"]').innerHTML = selectedCard && selectedIndex >= 0 && state.snapshot.orderedIds.length > 1 && !locked
      ? `<span>MOVE <b>${selectedIndex + 1}</b></span>
         <button class="mini-move" type="button" data-card-move="-1" data-card-id="${escapeHtml(selectedCard.id)}" aria-label="Move ${cardSpoken(selectedCard, selectedIndex)} left" ${selectedIndex === 0 ? "disabled" : ""}>${svgIcon("arrow-left")}</button>
         <button class="mini-move" type="button" data-card-move="1" data-card-id="${escapeHtml(selectedCard.id)}" aria-label="Move ${cardSpoken(selectedCard, selectedIndex)} right" ${selectedIndex === state.snapshot.orderedIds.length - 1 ? "disabled" : ""}>${svgIcon("arrow-right")}</button>`
      : "";

    const cardsById = new Map(state.puzzle.cards.map((card) => [card.id, card]));
    const attempts = state.snapshot.attempts.slice().reverse();
    $<HTMLElement>('[data-ui="history-count"]').textContent = attempts.length ? `${attempts.length} RECORDED` : "FIRST RUN";
    $<HTMLOListElement>('[data-ui="history"]').innerHTML = attempts.length
      ? attempts.map((attempt, reverseIndex) => attemptMarkup(attempt, state.snapshot.attempts.length - reverseIndex - 1, cardsById)).join("")
      : '<li class="history__empty">Your routes will leave light here.</li>';

    const launch = $<HTMLButtonElement>('[data-action="launch"]');
    launch.disabled = locked || state.snapshot.orderedIds.length !== state.puzzle.cards.length;
    launch.classList.toggle("is-armed", state.snapshot.phase === "armed");
    $<HTMLElement>('[data-ui="launch-label"]').textContent = state.snapshot.phase === "rushing" ? "Rushing…" : state.snapshot.phase === "resolved" ? "Launch again" : state.snapshot.difficulty === "easy" ? "Rush now" : "Launch route";
    $<HTMLButtonElement>('[data-action="undo"]').disabled = locked || state.snapshot.orderedIds.length < 2;
    $<HTMLButtonElement>('[data-action="reset"]').disabled = locked;
    renderCompletion(state);
    syncSettings();
  };

  const onClick = (event: Event) => {
    const target = (event.target as HTMLElement).closest<HTMLElement>("button, a");
    if (!target || !root.contains(target)) return;
    const difficulty = target.dataset.difficulty as Difficulty | undefined;
    if (difficulty) {
      selectedDifficulty = difficulty;
      actions.onSelectDifficulty(difficulty);
      renderHome();
      root.querySelector<HTMLElement>(`[data-difficulty="${difficulty}"]`)?.focus();
      return;
    }
    const selectId = target.dataset.cardSelect;
    if (selectId) {
      selectedCardId = selectId;
      actions.onCardSelect(selectId);
      if (latest) renderGame({ ...latest, selectedCardId });
      root.querySelector<HTMLElement>(`[data-card-select="${CSS.escape(selectId)}"]`)?.focus();
      return;
    }
    const move = target.dataset.cardMove;
    const moveId = target.dataset.cardId;
    if (move && moveId) {
      actions.onMoveCard(moveId, Number(move) as -1 | 1);
      return;
    }
    switch (target.dataset.action) {
      case "start":
        actions.onStart(selectedDifficulty);
        break;
      case "home":
        event.preventDefault();
        actions.onHome();
        break;
      case "undo":
        actions.onUndo();
        break;
      case "reset":
        actions.onReset();
        break;
      case "launch":
        actions.onLaunch();
        break;
      case "new":
        actions.onNewPuzzle();
        break;
      case "mute":
        settings.muted = !settings.muted;
        actions.onToggleMute(settings.muted);
        syncSettings();
        break;
      case "quality":
        settings.reducedQuality = !settings.reducedQuality;
        actions.onToggleQuality(settings.reducedQuality);
        syncSettings();
        break;
    }
  };

  const onKeydown = (event: KeyboardEvent) => {
    const card = (event.target as HTMLElement).closest<HTMLElement>("[data-card-select]");
    if (!card || !card.dataset.cardSelect || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
    event.preventDefault();
    actions.onMoveCard(card.dataset.cardSelect, event.key === "ArrowLeft" ? -1 : 1);
  };

  root.addEventListener("click", onClick);
  root.addEventListener("keydown", onKeydown);
  renderHome();
  syncSettings();

  return {
    showHome(difficulty = selectedDifficulty) {
      selectedDifficulty = difficulty;
      latest = null;
      home.hidden = false;
      game.hidden = true;
      root.dataset.phase = "intro";
      renderHome();
    },
    render: renderGame,
    setSelectedCard(cardId) {
      selectedCardId = cardId;
      if (latest) renderGame({ ...latest, selectedCardId });
    },
    setSettings(next) {
      settings = { ...settings, ...next };
      syncSettings();
    },
    toast(message, tone = "neutral") {
      const element = $<HTMLElement>('[data-ui="toast"]');
      window.clearTimeout(toastTimer);
      element.textContent = message;
      element.dataset.tone = tone;
      element.classList.remove("is-visible");
      requestAnimationFrame(() => element.classList.add("is-visible"));
      toastTimer = window.setTimeout(() => element.classList.remove("is-visible"), 2600);
    },
    announce(message) {
      const live = $<HTMLElement>('[data-ui="live"]');
      live.textContent = "";
      requestAnimationFrame(() => {
        live.textContent = message;
      });
    },
    destroy() {
      window.clearTimeout(toastTimer);
      root.removeEventListener("click", onClick);
      root.removeEventListener("keydown", onKeydown);
      root.replaceChildren();
      root.classList.remove("zr-ui");
    },
  };
}
