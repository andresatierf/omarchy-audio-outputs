#!/bin/bash

# Tests for `omarchy-audio-outputs` against a fake audio server.
#
#   test/helper.test.sh
#
# A stand-in `pactl` keeps sinks, mutes, modules and the default output in a
# temporary folder, so every verb can be run end to end with no PipeWire and no
# sound — and so nothing here can change the real outputs.

set -uo pipefail

HERE=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
HELPER="$HERE/../bin/omarchy-audio-outputs"

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

export FAKE="$TMP/server" XDG_RUNTIME_DIR="$TMP/run"
mkdir -p "$FAKE" "$XDG_RUNTIME_DIR" "$TMP/bin"
export PATH="$TMP/bin:$PATH"

printf '#!/bin/sh\nexit 0\n' > "$TMP/bin/notify-send"

cat > "$TMP/bin/pactl" <<'PACTL'
#!/bin/bash
# Just enough of pactl for the helper. State lives in $FAKE:
#   sinks      one "name<TAB>description" per line
#   muted/     a file per muted sink
#   default    the default sink
#   module     "id<TAB>args" of the one combine module, if loaded
#   moves      every move-sink-input target, one per line
f=$FAKE
case "$*" in
  "-f json list sinks")
    {
      while IFS=$'\t' read -r n d; do
        m=false; [[ -e $f/muted/$n ]] && m=true
        jq -nc --arg n "$n" --arg d "$d" --argjson m $m '{name: $n, description: $d, mute: $m}'
      done < "$f/sinks"
      if [[ -s $f/module ]]; then
        jq -nc '{name: "combined_output", description: "Combined output", mute: false}'
      fi
    } | jq -sc . ;;
  "list short modules")
    [[ -s $f/module ]] && { IFS=$'\t' read -r id args < "$f/module"; printf '%s\tmodule-combine-sink\t%s\n' "$id" "$args"; }
    printf '1\tmodule-native-protocol-unix\t\n' ;;
  "list short sink-inputs") printf '7\t1\t2\tPipeWire\tfloat32le 2ch 48000Hz\n' ;;
  "get-default-sink") cat "$f/default" ;;
  get-sink-mute*) [[ -e $f/muted/$2 ]] && echo "Mute: yes" || echo "Mute: no" ;;
  set-sink-mute*) mkdir -p "$f/muted"; if [[ $3 == 1 ]]; then touch "$f/muted/$2"; else rm -f "$f/muted/$2"; fi ;;
  set-default-sink*) printf '%s' "$2" > "$f/default" ;;
  move-sink-input*) echo "$3" >> "$f/moves" ;;
  load-module*) shift 2; printf '42\t%s\n' "$*" > "$f/module"; echo 42 ;;
  unload-module*) rm -f "$f/module" ;;
  *) echo "fake pactl: unhandled: $*" >&2; exit 1 ;;
esac
PACTL
chmod +x "$TMP/bin/notify-send" "$TMP/bin/pactl"

PASS=0
FAIL=0
ok() { PASS=$((PASS + 1)); printf '  ok   %s\n' "$1"; }
no() { FAIL=$((FAIL + 1)); printf '  FAIL %s\n     %s\n' "$1" "${2-}"; }
check_eq() {
  local what="$1" got="$2" want="$3"
  [[ $got == "$want" ]] && ok "$what" || no "$what" "got [$got] want [$want]"
}
muted() { [[ -e $FAKE/muted/$1 ]] && echo yes || echo no; }
field() { printf '%s' "$OUT" | jq -r --arg s "$1" ".rows[] | select(.sink == \$s) | .$2"; }

printf 'alsa_output.analog\tBuilt-in speakers\nalsa_output.hdmi-stereo\tMonitor\nbluez_output.AA_BB.1\tHeadphones\n' > "$FAKE/sinks"
printf 'alsa_output.analog' > "$FAKE/default"
mkdir -p "$FAKE/muted"
touch "$FAKE/muted/bluez_output.AA_BB.1"

echo "list"
OUT=$(timeout 5 "$HELPER" list)
check_eq "three outputs"                 "$(printf '%s' "$OUT" | jq '.rows | length')" "3"
check_eq "nothing is combined yet"       "$(printf '%s' "$OUT" | jq .combined)" "false"
check_eq "bluetooth is recognised"       "$(field bluez_output.AA_BB.1 kind)" "bluetooth"
check_eq "hdmi is a monitor"             "$(field alsa_output.hdmi-stereo kind)" "monitor"
check_eq "the default is marked"         "$(field alsa_output.analog default)" "true"
check_eq "mute is reported"              "$(field bluez_output.AA_BB.1 muted)" "true"

echo
echo "apply: two outputs"
timeout 5 "$HELPER" apply alsa_output.analog bluez_output.AA_BB.1
check_eq "exits cleanly"                 "$?" "0"
check_eq "the combined output is default" "$(cat "$FAKE/default")" "combined_output"
check_eq "both are its members"          "$(grep -o 'slaves=[^ ]*' "$FAKE/module")" "slaves=alsa_output.analog,bluez_output.AA_BB.1"
check_eq "its name survives the space"   "$(grep -o "sink_properties='device.description=\"Combined output\"'" "$FAKE/module")" "sink_properties='device.description=\"Combined output\"'"
check_eq "a muted member is unmuted"     "$(muted bluez_output.AA_BB.1)" "no"
check_eq "playing audio follows"         "$(tail -n 1 "$FAKE/moves")" "combined_output"

OUT=$(timeout 5 "$HELPER" list)
check_eq "list reports it combined"      "$(printf '%s' "$OUT" | jq .combined)" "true"
check_eq "and its members"               "$(printf '%s' "$OUT" | jq -r '[.rows[] | select(.member) | .sink] | join(",")')" "alsa_output.analog,bluez_output.AA_BB.1"
check_eq "never lists itself"            "$(printf '%s' "$OUT" | jq '[.rows[] | select(.sink == "combined_output")] | length')" "0"

echo
echo "apply: one output"
timeout 5 "$HELPER" apply alsa_output.analog
check_eq "the combined output is gone"   "$([[ -s $FAKE/module ]] && echo yes || echo no)" "no"
check_eq "that output is default"        "$(cat "$FAKE/default")" "alsa_output.analog"
check_eq "a dropped output we unmuted is muted again" "$(muted bluez_output.AA_BB.1)" "yes"

echo
echo "apply: an output unmuted by hand stays unmuted"
rm -f "$FAKE/muted/alsa_output.hdmi-stereo"
timeout 5 "$HELPER" apply alsa_output.analog alsa_output.hdmi-stereo
timeout 5 "$HELPER" off
check_eq "off removes the combined output" "$([[ -s $FAKE/module ]] && echo yes || echo no)" "no"
check_eq "and leaves its mute alone"     "$(muted alsa_output.hdmi-stereo)" "no"

echo
echo "apply: only real outputs"
timeout 5 "$HELPER" apply alsa_output.analog 'x slaves=evil'
check_eq "an unknown output is refused"  "$?" "1"
check_eq "and nothing was loaded"        "$([[ -s $FAKE/module ]] && echo yes || echo no)" "no"
timeout 5 "$HELPER" apply combined_output alsa_output.analog
check_eq "the combined output cannot join itself" "$?" "1"

echo
echo "$PASS passed, $FAIL failed"
(( FAIL == 0 )) || exit 1
