# Peoples of Middle-earth

An interactive family tree of every people in Tolkien's legendarium: 611 entries covering the Ainur, Elves, Dwarves, Men, Hobbits, Ents, Eagles and the servants of the Enemy.

Hover a name for a short biography and dates. Select it to trace ancestors and descendants. "How is X related to…?" works out the relationship between any two people. A timeline slider fades everyone not alive in a given year, and a mini-map shows where you are.

## Running it

The site is a single static page in `public/index.html` with no build step.

```
npm install
npm run dev      # local preview
npm run deploy   # publish to Cloudflare (needs `wrangler login` first)
```

`wrangler.jsonc` serves `public/` through Cloudflare Workers static assets.

## Sources and credit

The relationships follow the "Definitive Family Tree of the Tolkien Legendarium" (v7) by u/PotterGandalf117. Biographies and dates summarise J.R.R. Tolkien's published writings and were written from memory, so some dates may be wrong.

This is an unofficial fan project. It is not affiliated with or endorsed by the Tolkien Estate or Middle-earth Enterprises.
