#!/bin/bash
# Records each line of lines.txt as 01.wav, 02.wav... Keeping a take replaces the line's old file.
cd "$(dirname "$0")" || exit 1
mapfile -t lines < lines.txt
rec=
trap '[ -n "$rec" ] && kill "$rec" 2>/dev/null; rm -f take.wav' EXIT

# ffmpeg drops about the last 2 seconds of sound when it exits, so the added silence is lost instead of the voice.
play() { ffmpeg -nostdin -v error -i take.wav -af apad=pad_dur=3 -f pulse joana-voice; }

for i in "${!lines[@]}"; do
  file=$(printf '%02d.wav' $((i + 1)))
  recorded=; [ -e "$file" ] && recorded=' (already recorded)'
  while true; do
    printf '\n%s  %s%s\n' "$file" "${lines[i]}" "$recorded"
    read -rp 'Enter = start, q = skip ' answer || exit
    [ "$answer" = q ] && continue 2
    rm -f take.wav # Stops a failed take from passing the check below with the last one.
    ffmpeg -nostdin -v error -y -f pulse -i default -ac 1 -ar 16000 take.wav & rec=$!
    sleep 0.7 # The microphone needs a moment to open.
    read -rp 'TALK NOW. Enter = stop ' || exit
    sleep 0.3 # Keeps the last word.
    kill -INT "$rec" 2>/dev/null
    wait "$rec"; rec=
    [ -s take.wav ] || { echo 'Recording failed, see the error above.'; exit 1; }
    echo "Loudest: $(ffmpeg -nostdin -i take.wav -af volumedetect -f null - 2>&1 | sed -n 's/.*max_volume: //p') (below -40 dB = mic too quiet or off)"
    play
    while read -rp 'Enter = keep, r = redo, p = play again, q = skip without keeping ' answer || exit; [[ $answer != [rq] && -n $answer ]]; do
      [ "$answer" = p ] && play
    done
    [ "$answer" = q ] && continue 2
    [ "$answer" = r ] || break
  done
  mv take.wav "$file"
done
echo "Done. Files are in $PWD"
