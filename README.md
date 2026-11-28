[![make.fun · black-friday-deal-finder-01](https://make.fun/badge/black-friday-deal-finder-01.svg)](https://make.fun/bounty/black-friday-deal-finder-01?utm_source=github&utm_medium=readme&utm_campaign=black-friday-deal-finder-01)
[![rank](https://make.fun/badge/black-friday-deal-finder-01/2014-y/black-friday-deal-finder-01/rank.svg)](https://make.fun/bounty/black-friday-deal-finder-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=black-friday-deal-finder-01)
[![reward](https://make.fun/badge/black-friday-deal-finder-01/2014-y/black-friday-deal-finder-01/reward.svg)](https://make.fun/bounty/black-friday-deal-finder-01?utm_source=github&utm_medium=readme&utm_campaign=black-friday-deal-finder-01)

# Black Friday Deal Finder 2026

A static Black Friday / Cyber Monday deal-finder site for the make.fun
bounty `black-friday-deal-finder-01`. **21 real deals**, each checked by
hand on the store's own product page in the early hours of Nov 29, 2026
(Beijing time). Every deal shows the product, store, store link, sale
price, usual price, check time, and a verdict on whether it is really
a deal.

- **Stores:** Best Buy, Walmart, Target
- **Categories:** Audio, TVs, Laptops, Gaming, Tablets & E-Readers,
  Smart Home, Home, Wearables
- **Verdicts:** 10 TRUE DEAL (40%+ off), 5 GOOD DEAL (25–39%),
  4 FAIR DEAL (15–24%), 2 MILD (under 15%)
- **Total savings if you bought one of everything:** $6,402.98

## How the deals were checked

Each price was read off the store's own product page (or the store's
own search listing) — not copied from another deals site. The store
link on every card goes to that same product page. One deal was
checked and **left out**: the Samsung 9100 PRO 2TB SSD. Newegg's Black
Friday promo listed it at $349.99, but the live product page showed
no price and another tracker reported the $349.99 was gone. A deal
that cannot be confirmed does not make the list.

Two honest caveats are on the page itself: the LG 65" C6 OLED is 48%
off list, but that sale price has held since late October (not a fresh
drop); and some doorbusters are flagged in-store only or end Nov 28
(US time). Prices move fast on Black Friday — re-check the linked
store page before you pay.

## Build

Requires Node 22.18+ (tested on Node 24). No dependencies, no network.

```sh
node main.ts
```

This reads `data/deals.json`, validates every entry (https store link,
sale price below usual price, all fields present), computes the
discount %, savings and verdict, and regenerates `app/`:

```
app/
  index.html   pre-rendered page (works with JS disabled)
  styles.css   styles
  app.js       search / filter / sort — no network requests
  deals.json   the deal data, with computed fields
```

## View

Open `app/index.html` directly in a browser, or serve the folder:

```sh
python3 -m http.server --directory app 8000
```

The page makes zero network requests: no trackers, no ads, no external
images or fonts. It works offline from these files, on desktop and
phone. Filters also work as deep links, e.g.
`app/index.html?category=TVs` or `app/index.html?min=40`.

## Layout

```
main.ts            build script (Node 22, built-ins only)
data/deals.json    source of truth for the deals
src/               template + CSS + JS used by the build
app/               generated static site
screenshots/      real renders (desktop 1280x800, mobile 390x844)
vendor/            reserved for makefun-frontend.ts (see vendor/README.md)
```

## Before submitting (for the person submitting to make.fun)

1. Copy `vendor/makefun-frontend.ts` from the make.fun kit into
   `vendor/`, unchanged. Do not edit it.
2. Bundle the agent transcripts for this entry (the bounty asks for
   them).
3. Submit before the deadline: **Nov 29, 2026, 08:42 Beijing time**
   (00:42 UTC).

## License

MIT. See `LICENSE`.
