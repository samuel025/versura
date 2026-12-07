import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../js/app.js", import.meta.url), "utf8");

test("every form in the app is picked up by the submit handler", () => {
  const forms = new Set([...src.matchAll(/data-form="([a-z-]+)"/g)].map((m) => m[1]));
  const chain = JSON.parse(/const CHAIN_FORMS = (\[[^\]]*\])/.exec(src)[1]);
  for (const f of forms) {
    const direct = src.includes(`closest("[data-form=${f}]")`);
    assert.ok(chain.includes(f) || direct, `the form "${f}" is never handled`);
  }
});

test("true/false answers from the chain are read, so co-curators are recognised", async () => {
  globalThis.location ??= new URL("http://localhost/"); // config.js reads the page address
  const { parseGno } = await import("../js/chain.js");
  assert.equal(parseGno("(true bool)\n"), true);
  assert.equal(parseGno("(false bool)"), false);
});
