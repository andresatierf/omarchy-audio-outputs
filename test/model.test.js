// Tests for Model.js, the plugin's display model.
//
//   node --test
//
// Model.js is pure by design, so it needs no QML, no shell and no audio server:
// what opens ticked and what Enter plays on are exercised here rather than by
// opening the picker and squinting at it.

const test = require("node:test")
const assert = require("node:assert/strict")

const Model = require("../Model.js")

// A row as `omarchy-audio-outputs list` emits one.
function row(sink, extra) {
  return Object.assign({
    name: sink, sink: sink, kind: "speaker", glyph: "",
    muted: false, member: false, default: false
  }, extra || {})
}

function sinks(rows) {
  return rows.map(function (r) { return r.sink })
}

test("parseList reads a well-formed payload", function () {
  const parsed = Model.parseList(JSON.stringify({ combined: true, rows: [row("a")] }))
  assert.equal(parsed.rows.length, 1)
  assert.equal(parsed.combined, true)
})

test("parseList treats unusable input as no outputs rather than throwing", function () {
  for (const raw of ["", null, undefined, "not json", "{", "[]", "null"]) {
    const parsed = Model.parseList(raw)
    assert.deepEqual(parsed.rows, [], "rows for " + JSON.stringify(raw))
    assert.equal(parsed.combined, false)
  }
})

test("parseList drops rows without a sink name", function () {
  const parsed = Model.parseList(JSON.stringify({ rows: [row("a"), { name: "ghost" }, null] }))
  assert.deepEqual(sinks(parsed.rows), ["a"])
})

test("with a combined output, its members open ticked", function () {
  const parsed = { combined: true, rows: [row("a", { member: true }), row("b"), row("c", { member: true })] }
  assert.deepEqual(Model.initialTicks(parsed), ["a", "c"])
})

test("without one, the output playing now opens ticked", function () {
  const parsed = { combined: false, rows: [row("a"), row("b", { default: true })] }
  assert.deepEqual(Model.initialTicks(parsed), ["b"])
})

test("toggled adds and removes without touching the original", function () {
  const ticks = ["a"]
  assert.deepEqual(Model.toggled(ticks, "b"), ["a", "b"])
  assert.deepEqual(Model.toggled(ticks, "a"), [])
  assert.deepEqual(ticks, ["a"])
})

test("Enter plays on the ticked outputs in list order", function () {
  const rows = [row("a"), row("b"), row("c")]
  assert.deepEqual(Model.applyTargets(rows, ["c", "a"], "b"), ["a", "c"])
})

test("with nothing ticked, Enter plays on the output under the cursor", function () {
  assert.deepEqual(Model.applyTargets([row("a"), row("b")], [], "b"), ["b"])
})

test("ticks for outputs that have gone are dropped", function () {
  assert.deepEqual(Model.applyTargets([row("a")], ["a", "gone"], "a"), ["a"])
  assert.deepEqual(Model.applyTargets([row("a")], ["gone"], ""), [])
})

test("the subtext names the kind and the state", function () {
  const shown = Model.displayRows([
    row("bt", { kind: "bluetooth", member: true, muted: true }),
    row("hdmi", { kind: "monitor", default: true })
  ], "", [])
  assert.equal(shown[0].sub, "Bluetooth · in combined output · muted")
  assert.equal(shown[1].sub, "Monitor · playing now")
})

test("a name match beats a match on kind or sink", function () {
  const rows = [
    row("bluez_output.AA", { name: "Desk speaker", kind: "bluetooth" }),
    row("alsa_output.x", { name: "Bluetooth adapter test" })
  ]
  assert.deepEqual(sinks(Model.displayRows(rows, "bluetooth", [])), ["alsa_output.x", "bluez_output.AA"])
})

test("rows carry whether they are ticked", function () {
  const shown = Model.displayRows([row("a"), row("b")], "", ["b"])
  assert.deepEqual(shown.map(function (r) { return r.ticked }), [false, true])
})

test("clampIndex keeps the cursor in range", function () {
  assert.equal(Model.clampIndex(5, 3), 2)
  assert.equal(Model.clampIndex(-1, 3), 0)
  assert.equal(Model.clampIndex(4, 0), 0)
})
