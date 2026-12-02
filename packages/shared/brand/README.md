# RutApp Brand Tokens

Shared visual tokens for RutApp surfaces (`apps/sistema`, `apps/totem`, docs, and deliverables).

## Files

- `tokens.css`: CSS custom properties for color, typography, radius, and shadows.

## Usage

Import the token file in a web app or static HTML:

```css
@import "../../packages/shared/brand/tokens.css";
```

Or in HTML:

```html
<link rel="stylesheet" href="../../packages/shared/brand/tokens.css" />
```

## Core palette

| Token | Value | Purpose |
|---|---:|---|
| `--rutapp-primary` | `#1D6FE8` | Primary brand blue |
| `--rutapp-dark` | `#0B1A2E` | Deep brand/text color |
| `--rutapp-accent` | `#60A5FA` | Accent/highlight blue |
| `--rutapp-surface` | `#FFFFFF` | Card/surface background |
| `--rutapp-surface-alt` | `#F4F7FB` | App background |
| `--rutapp-text` | `#0B1A2E` | Primary text |

## Notes

- Tokens include a `[data-theme="dark"]` override block.
- Semantic aliases (`--color-primary`, `--color-surface`, etc.) are provided for gradual migration.
- Keep app-specific layout/component styles outside this package; this package is for shared primitives.
