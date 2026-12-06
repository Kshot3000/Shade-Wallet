# Shade Wallet share card

1200×630 Open Graph / Twitter preview for the public site.

| File | Role |
| --- | --- |
| `shade-share-card.png` | The image served to crawlers (1200×630, under 300 KB). |
| `shade-share-card.html` | Preferred source. Render this to refresh the PNG. |
| `shade-share-card.svg` | Vector source of the same layout. |
| `shady.png` | Exact Shady mascot art from [`design/shady.png`](../../../design/shady.png), resized to 800×800 for the site. Do not redraw it. |

Rebuild:

```bash
node apps/site/og/render.mjs
```

The renderer uses system Chrome and the local Inter font, then palettizes the PNG so it stays under 300 KB. Colors match the site (`#090909`, `#e4fb67`) and the Windows dark theme (`#07070a`, `#c4f895`).
