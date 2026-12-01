import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createFitMindStore } from "./store.mjs";

export function openLocalStore() {
  const here = dirname(fileURLToPath(import.meta.url));
  const dataDirectory = join(here, "..", "data");
  mkdirSync(dataDirectory, { recursive: true });
  return createFitMindStore({
    filename: process.env.FITMIND_DB_PATH || join(dataDirectory, "fitmind.sqlite"),
  });
}
