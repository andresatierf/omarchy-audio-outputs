// Display model for the audio output picker: everything between
// `omarchy-audio-outputs list` and the rows on screen, plus which outputs are
// ticked. Pure functions only — no Process, no Quickshell, no filesystem. The
// overlay owns all I/O and hands the results in, which is what lets this file
// be required from node and tested on its own.

var KIND_LABELS = {
  bluetooth: "Bluetooth",
  monitor: "Monitor",
  headset: "USB",
  speaker: "Speakers"
}

// One list payload from the helper, normalized so the caller never has to think
// about a truncated read or a missing key. A parse failure arrives here as "no
// rows", which is exactly how the overlay wants to draw it.
function parseList(raw) {
  var parsed = null
  try {
    parsed = JSON.parse(raw || "null")
  } catch (e) {
    parsed = null
  }

  var rows = (parsed && Array.isArray(parsed.rows)) ? parsed.rows : []
  return {
    rows: rows.filter(function(row) { return row && row.sink }),
    combined: !!(parsed && parsed.combined === true)
  }
}

// What opens ticked: the outputs already playing together, or else the one
// playing now, so a single Space on another output and Enter adds it.
function initialTicks(parsed) {
  var rows = (parsed && parsed.rows) || []
  var members = rows.filter(function(row) { return row.member === true })
  var source = parsed && parsed.combined && members.length > 0
    ? members
    : rows.filter(function(row) { return row.default === true })
  return source.map(function(row) { return String(row.sink) })
}

function toggled(ticks, sink) {
  var list = Array.isArray(ticks) ? ticks.slice() : []
  var at = list.indexOf(sink)
  if (at >= 0) list.splice(at, 1)
  else list.push(sink)
  return list
}

// What Enter plays on: the ticked outputs, in the order they appear in the
// list; with nothing ticked, the output under the cursor alone. Ticks for
// outputs that have since disappeared are dropped.
function applyTargets(rows, ticks, cursorSink) {
  var list = Array.isArray(ticks) ? ticks : []
  var chosen = (Array.isArray(rows) ? rows : [])
    .map(function(row) { return String(row.sink) })
    .filter(function(sink) { return list.indexOf(sink) >= 0 })
  if (chosen.length === 0 && cursorSink) return [String(cursorSink)]
  return chosen
}

function subText(row) {
  var parts = [KIND_LABELS[row.kind] || KIND_LABELS.speaker]
  if (row.member === true) parts.push("in combined output")
  else if (row.default === true) parts.push("playing now")
  if (row.muted === true) parts.push("muted")
  return parts.join(" · ")
}

// The shape the overlay's ListModel wants. Kept flat and typed the same on
// every row: a ListModel infers its roles from the first row it is given, so a
// missing or differently-typed key on a later row would be silently dropped.
function displayRow(row, ticks) {
  var sink = String(row.sink || "")
  return {
    name: String(row.name || sink),
    sub: subText(row),
    glyph: String(row.glyph || ""),
    sink: sink,
    ticked: Array.isArray(ticks) && ticks.indexOf(sink) >= 0
  }
}

// The rows to draw, in the order the helper sent them (the system's order).
// A query matches the name first, then the kind label or sink name.
function displayRows(rows, query, ticks) {
  var values = (Array.isArray(rows) ? rows : []).filter(function(row) { return row && row.sink })
  var needle = String(query || "").trim().toLowerCase()

  var primary = []
  var secondary = []

  for (var i = 0; i < values.length; i++) {
    var row = values[i]
    var name = String(row.name || row.sink).toLowerCase()
    var rest = (subText(row) + " " + row.sink).toLowerCase()

    if (needle.length === 0 || name.indexOf(needle) >= 0)
      primary.push(displayRow(row, ticks))
    else if (rest.indexOf(needle) >= 0)
      secondary.push(displayRow(row, ticks))
  }

  return primary.concat(secondary)
}

// Where the cursor lands once the list underneath it has changed size. Clamps
// into range rather than resetting to the top, so narrowing a filter keeps the
// selection near whatever the user was looking at.
function clampIndex(index, count) {
  if (count <= 0) return 0
  if (index >= count) return count - 1
  if (index < 0) return 0
  return index
}

if (typeof module !== "undefined") {
  module.exports = {
    parseList: parseList,
    initialTicks: initialTicks,
    toggled: toggled,
    applyTargets: applyTargets,
    displayRow: displayRow,
    displayRows: displayRows,
    clampIndex: clampIndex
  }
}
