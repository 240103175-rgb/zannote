# ZanNote design system (#301)

Source of truth: `apps/web/src/app/globals.css` (tokens). This page explains them.

## Colour
| Token | Light | Dark | Use |
|---|---|---|---|
| `--canvas` | `#f7f8f6` porcelain | `#08120f` forest black | page background |
| `--sheet` | `#ffffff` | `#0f1c17` | cards, documents |
| `--ink` | `#121815` obsidian | `#e6ece8` | text |
| `--muted` | `#5d6963` | `#97a9a0` | secondary text (≥4.5:1) |
| `--desk` | `#103b2c` deep emerald | `#1d6a50` | primary buttons |
| `--sky-ink` | `#18543e` rich emerald | `#8fd4b9` | links, accents in text |
| `--sky-soft` | `#ddede5` soft mint | `#133127` | soft fills, selection |
| `--forest` | `#071c15` | — | the landing's night band |
| `--breach` / `--marker` / `--ok` | red / yellow / green | | review meaning only: violation, supporting norm, compliant |

Emerald is the signature accent, not a fill for everything. Red, yellow and green carry meaning in
contract review and are not used decoratively.

## Type
- Headlines and documents: Literata (variable, optical sizes, full Cyrillic + Kazakh letters).
  Landing headlines are light (420–460) and tight (−0.03em), sized with `clamp()`.
- Interface: Onest. The workspace keeps compact sizes; only the public site uses display sizes.

## Motion
| Token | Value | For |
|---|---|---|
| `--d-press` | 140ms | button press |
| `--d-hover` | 200ms | hover, underline |
| `--d-menu` | 240ms | dropdowns, popovers |
| `--d-panel` | 340ms | panels, hero cards |
| `--d-reveal` | 640ms | scroll reveals |
| `--ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` | entrances |
| `--ease-in-out` | `cubic-bezier(0.65, 0, 0.35, 1)` | idle float |

Rules:
- Motion explains state or structure; it never fakes a server result.
- Only `transform` and `opacity` are animated.
- `prefers-reduced-motion: reduce` turns every animation off.
- Scroll reveals never hide content in server HTML: only blocks still below the fold after
  hydration are hidden until they scroll in (`components/landing/Reveal.tsx`).
- No scroll hijacking.

## Landing hero panels
`components/landing/HeroPanels.tsx`: five drawings of real features, each a link:
`/library`, `/#contract`, `/#how`, `/library/saved`, `/app`. On screens ≤900px they become a
horizontal scroll-snap row. e2e: `e2e/landing.spec.ts` checks links, overflow and reduced motion.
