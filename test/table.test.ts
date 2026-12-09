import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCsv, parseTabular, toMarkdownTable } from "../src/lib/table";

test("CSV with quoted commas and escaped quotes", () => {
  const rows = parseCsv('name,quote\n"Smith, Ada","She said ""hi"""\n');
  assert.deepEqual(rows, [["name", "quote"], ["Smith, Ada", 'She said "hi"']]);
});

test("tab-separated is auto-detected", () => {
  assert.deepEqual(parseCsv("a\tb\n1\t2"), [["a", "b"], ["1", "2"]]);
});

test("unclosed quote throws", () => {
  assert.throws(() => parseCsv('a,b\n"oops,2'), /never closed/);
});

test("JSON array with nested + missing keys", () => {
  const t = parseTabular('[{"id":1,"meta":{"x":1}},{"id":2,"name":"Bo"}]');
  assert.deepEqual(t.headers, ["id", "meta", "name"]);
  assert.deepEqual(t.rows, [["1", '{"x":1}', ""], ["2", "", "Bo"]]);
});

test("invalid JSON reports error", () => {
  assert.throws(() => parseTabular("[{bad json}]"), /Invalid JSON/);
});

test("markdown table is padded and escapes pipes", () => {
  const md = toMarkdownTable({ headers: ["a", "long header"], rows: [["x|y", ""]] });
  assert.equal(md, ["| a    | long header |", "| ---- | ----------- |", "| x\\|y |             |"].join("\n"));
});
