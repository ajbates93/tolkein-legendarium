# Contributing

Corrections and missing characters are very welcome. The chart covers 611 people and was written largely from memory, so some details will be wrong.

Contributions are for the **data** (who is on the chart, how they are related, their biographies and dates). Changes to the site's code are not accepted.

## Two ways to help

| You want to… | Do this |
|---|---|
| Fix a biography, date, name, title or other name | [Open a correction issue](https://github.com/ajbates93/tolkien-legendarium/issues/new?template=correction.yml), or send a pull request (below) |
| Correct parents, children, spouses or a person's group | [Open a correction issue](https://github.com/ajbates93/tolkien-legendarium/issues/new?template=correction.yml) |
| Add someone who is missing | [Suggest a missing character](https://github.com/ajbates93/tolkien-legendarium/issues/new?template=new-character.yml) |

No GitHub experience is needed for an issue: fill in the form and it will be picked up.

New characters and relationship changes go through issues because each one has to be placed on the chart by hand and joined to their family, without overlapping anyone else.

## Which sources count

Tolkien rewrote his legendarium for sixty years, and his writings often disagree. Where they do, **the most authoritative published source wins**, in this order:

1. *The Hobbit* and *The Lord of the Rings*, including the appendices (published in his lifetime)
2. *The Silmarillion* (1977)
3. *Unfinished Tales* and *The Letters of J.R.R. Tolkien*
4. *The History of Middle-earth*, *The Nature of Middle-earth* and *The Fall of Númenor*

A later or conflicting version can still be mentioned in the biography, for example: *"In later writings, Gil-galad is instead the son of Orodreth."*

Films, television series, games and fan works are not used as sources.

Where the order above does not settle a question, the maintainer decides.

## Writing style

- **Use your own words.** Please do not paste text from the books, Tolkien Gateway or other wikis.
- **Keep biographies short:** two to four sentences, like the existing ones.
- **Give a source** for every change: book and chapter, and page or paragraph if you have it.

## Pull requests

If you are comfortable with GitHub, you can correct text directly. Open [`data/people.json`](data/people.json) or [`data/dates.json`](data/dates.json), press the pencil icon to edit, and GitHub will create a fork and pull request for you.

A pull request may change:

- In `data/people.json`: only `name`, `title`, `aka`, `bio`, `tags`, `sub` and `fate` of existing entries. Do not add, remove or reorder entries, or change `id`, `x`, `y`, `g`, `sex`, `king` or `sil`.
- In `data/dates.json`: any entry. Dates are written `born died`, with an age letter before each year (`Y` Years of the Trees, `F` First Age, `S` Second Age, `T` Third Age, `Q` Fourth Age), `~` for an estimate and `-` for unknown. For example, `"T2931 Q120"`.

An automatic check enforces this and runs the tests. If it fails, the message says what to change.

## Licence

By contributing, you agree that your contribution is released under the project's licences: [CC BY-SA 4.0](data/LICENSE.md) for the data in `data/`, and [MIT](LICENSE) for everything else.
