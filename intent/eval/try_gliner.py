# Tries the GLiNER model in a running intent container on phrases.json. How to run it: MODELS.md.
import json
import re
import statistics
import subprocess
import sys
from pathlib import Path

# Copy of INTENT_COMMANDS in src/consts.ts, with the play label named "play" here.
LABELS = {
    "play a specific song or artist": "play", "play a different song": "other", "skip to the next song": "skip",
    "pause the music": "pause", "resume the music": "resume", "stop the music": "stop",
    "everyday conversation": "none",
}
BOT_LIMIT = 0.25
LIMITS = (BOT_LIMIT, 0.4, 0.5, 0.6, 0.7)
REPEATS = 3
FIVE = [
    ("other", "Joana, this one sucks."),
    ("pause", "Joana, stop the music for a second, my mom is calling."),
    ("stop", "Joana, não quero ouvir mais música."),
    ("none", "Joana, this game is so bad."),
    ("none", "Joana, vou buscar água."),
]
# shortcut: a rough guess that puts 4 of the 89 phrases in the wrong language, add a field to phrases.json if it matters.
PORTUGUESE = re.compile(
    r"[ãõáéíóúâêôç]|\b(que|esta|isto|uma|um|muda|põe|tira|cala|boa|quem|segura|faz|acaba|chega|podes|mata|odeio|siga"
    r"|por|ainda|estou|outra|mete|tens|vou|não|da|do)\b", re.I)
# Runs inside the container, because its network is closed to this machine.
CLIENT = """
import json, sys, time, urllib.request
answers = []
for text, labels in json.load(sys.stdin):
    start = time.perf_counter()
    body = json.dumps({"text": text, "labels": labels}).encode()
    answer = json.load(urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:8000", body)))
    answers.append([answer["label"], answer["confidence"], (time.perf_counter() - start) * 1000])
print(json.dumps(answers))
"""


def labels_for(paused):
    return [label for label, command in LABELS.items() if command != ("pause" if paused else "resume")]


def ask(container, requests):
    command = ["docker", "exec", "-i", container, "python", "-c", CLIENT]
    return json.loads(subprocess.run(command, input=json.dumps(requests), stdout=subprocess.PIPE, text=True, check=True).stdout)


def command_for(label, confidence, limit):
    return LABELS[label] if confidence >= limit else "none"


container = sys.argv[1]

answers = ask(container, [[text, labels_for(False)] for _, text in FIVE for _ in range(REPEATS)])
for i, (expected, text) in enumerate(FIVE):
    runs = answers[i * REPEATS:(i + 1) * REPEATS]
    label, confidence, _ = runs[0]
    got = command_for(label, confidence, BOT_LIMIT)
    print("OK " if got == expected else "BAD", f"{expected} -> {got} | {label} {confidence:.2f}", [round(run[2]) for run in runs], "ms", text)

phrases = [
    phrase for phrase in json.loads(Path(__file__).with_name("phrases.json").read_text(encoding="utf-8"))
    if phrase["set"] in ("dev", "test", "fresh") and phrase["text"].startswith("Joana,")
]
answers = ask(container, [[phrase["text"], labels_for(phrase.get("paused"))] for phrase in phrases])
for limit in LIMITS:
    scores = {}
    for phrase, (label, confidence, _) in zip(phrases, answers):
        right = command_for(label, confidence, limit) == phrase["expected"]
        for group in ("all", "PT" if PORTUGUESE.search(phrase["text"].removeprefix("Joana,")) else "EN"):
            score = scores.setdefault(group, {"right": 0, "total": 0, "false": 0, "talk": 0})
            score["right"] += right
            score["total"] += 1
            if phrase["expected"] == "none":
                score["talk"] += 1
                score["false"] += not right
    print(f"limit {limit}:", ", ".join(f"{group} {s['right']}/{s['total']} (false {s['false']}/{s['talk']})" for group, s in sorted(scores.items())))
times = [answer[2] for answer in answers]
print(f"median {statistics.median(times):.0f} ms, max {max(times):.0f} ms")
