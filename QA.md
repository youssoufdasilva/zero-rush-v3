# Zero Rush V3 — Release Audit

## Independent visual gate

The same harsh visual critic reviewed five successive rendered passes at 1366×768 and 390×844, including empty Easy, one-card Easy, solved Dusk, and six-card Hard states. Scores progressed **58 → 76 → 86 → 88 → 92**.

The final blind comparison chose V3 over V2 for want-to-touch appeal, arithmetic causality, premium cohesion, phone/desktop parity, and mass-market potential. The final 92/100 pass found no visual auto-fails: all primary glyphs are visible, controls do not collide, frequent targets are at least 44px, state is not encoded by color alone, and the first operator is visibly neutralized.

Representative final renders are in `artifacts/pass4/` and `artifacts/pass5-hard-{desktop,mobile}.png`.

## Exactness

- 19 Vitest cases pass.
- Easy and Medium extrema are checked exhaustively.
- Hard enumerates all **40,320** orders and proves exact targets of Dusk 5 and Dawn 135 for the canonical hand.
- Invalid fractional/intermediate routes are rejected consistently.
- First-card operator neutralization, undo, reorder, target visibility, and attempt tracking have regression coverage.

## Real interaction verification

Playwright drives the actual product—not a mocked layout—at desktop 1366×768 and mobile 390×844.

- 8 core browser checks pass across both projects: real card taps, Dusk solution, reorder, undo, removal, mode card counts, target visibility, 44px touch sizing, overflow, and console/page-error traps.
- 2 additional Hard-layout checks prove the movement dock occupies a reserved lane without intersecting any route-card hitbox. Measured separation is 5px desktop and 6px mobile.
- Tap/click, direct Three.js pointer drag, visible arrow controls, number keys, arrow keys, Backspace, and Enter all reach equivalent game state.

## Performance design

The scene adapts before it becomes expensive: low-core devices default to reduced quality; DPR is capped; shadows, antialiasing, geometry segments, particles, and card texture resolution step down; per-frame card animation is allocation-free; and frame p50/p95 are inspectable through `window.__zeroRushV3.metrics`.

This container exposes only SwiftShader software WebGL, so it cannot substantiate a real mobile-GPU shipping claim. Representative device validation through an eight-card rush remains the hardware release gate, with a target of p95 ≤25ms. That limitation is evidence-related, not a known visual or functional defect.

