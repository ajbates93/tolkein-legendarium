// The dataset, loaded from data/*.json. Imported by the page, the server route and the tests.
import people from "../data/people.json";
import groups from "../data/groups.json";
import links from "../data/links.json";
import dates from "../data/dates.json";
import notes from "../data/notes.json";
import type { Dataset } from "./data";

export const dataset = { people, groups, links, dates, notes } as unknown as Dataset;
