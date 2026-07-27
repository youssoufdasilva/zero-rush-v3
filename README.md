# Zero Rush V3 — Horizon Rush

Arrange one hand. Send the charge. Bend the horizon from Dusk to Dawn.

This is a Three.js reimagining of Zero Rush built around one exact rule set and two emotional tempos: immediate arcade delight on Easy, then calm optimization flow on Medium and Hard.

## Run

```bash
npm install
npm run dev
```

Open `http://localhost:4197`.

## Verify

```bash
npm test
npm run build
npm run verify
```

The browser verification exercises the real tap/keyboard flow at 390×844 and 1366×768 and asserts the inspectable `window.__zeroRushV3` state—not merely a clean render.

## Controls

- Tap/click a card to add it to the rail; tap an ordered card to remove it.
- Use arrow controls or drag directly on the Three.js cards to refine an order.
- `1`–`8` select cards, `Backspace` undoes, and `Enter` launches a full Medium/Hard route.
- Easy launches as soon as all four cards land.

The complete product rationale and source links are in [RESEARCH.md](./RESEARCH.md). Exactness, browser verification, the five-pass blind visual review, and the remaining hardware-only frame-pacing gate are recorded in [QA.md](./QA.md).
