# The Black Paper

This directory is the public page for Shade Wallet’s white paper, published
under the name **The Black Paper**.

- Source of truth: [`docs/WHITEPAPER.md`](../../../docs/WHITEPAPER.md). That
  filename is unchanged.
- Generated HTML: `index.html`. Do not edit it by hand.
- Look: `black-paper.css`, plus the smoke textures `smoke-a.webp` and
  `smoke-b.webp`.

After you change the paper, regenerate the page from the repository root:

```bash
npm run build:black-paper
```

To rebuild the smoke textures:

```bash
python3 apps/site/scripts/make-smoke.py
```

On GitHub Pages the page is:

<https://kshot3000.github.io/Shade-Wallet/apps/site/black-paper/>
