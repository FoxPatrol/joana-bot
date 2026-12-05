# Exports the trained intent model to one ONNX graph, and checks it against the original model on phrases.json.
# Run it with `npm run intent:export`, which writes models/intent/ for the bot to load.
import json
import os
import shutil
import sys

import onnxruntime as ort
import torch
import torch.nn as nn
from gliner2 import AutoExtractor

from onnx_patches import exportable_attention, patch_for_export

MODEL_DIR = "/model"
PHRASES_PATH = "/phrases.json"
OUT_DIR = "/out"
ONNX_NAME = "intent.onnx"
TOKENIZER_FILES = ["tokenizer.json", "tokenizer_config.json"]
TORCH_THREADS = 4
ONNX_OPSET = 17
CONFIDENCE_TOLERANCE = 0.001
PAIR_MIN_SCORE = 0.5
# Must be a copy of the keys of INTENT_COMMANDS in src/consts.ts, in the same order.
LABELS = ["play a specific song or artist", "play a different song", "skip to the next song",
          "pause the music", "resume the music", "stop the music", "everyday conversation"]
SONG = {"song": "song title or artist name to play"}
INPUTS = ["input_ids", "attention_mask", "text_word_indices", "text_word_mask",
          "query_marker_indices", "query_marker_mask", "cls_marker_indices", "cls_marker_mask"]
OUTPUTS = ["cls_logits", "pair_indices", "pair_logits", "pair_valid", "null_logits"]

torch.set_num_threads(TORCH_THREADS)
model = AutoExtractor.from_pretrained(MODEL_DIR, map_location="cpu")
model.eval()
settings = model.boundary_settings
print("temperatures: classification", settings.classification_temperature, "pair", settings.pair_temperature)


def labels_for(phrase):
    unwanted = "pause the music" if phrase.get("paused") else "resume the music"
    return [label for label in LABELS if label != unwanted]


# 1. Reference answers from the original model, and the exact inputs it built.
captured = []
original_encode_core = model._encode_core


def spy(batch, hidden_states=None):
    captured.append(batch)
    return original_encode_core(batch, hidden_states)


model._encode_core = spy
with open(PHRASES_PATH) as file:
    phrases = json.load(file)
reference, fixtures = [], []
for phrase in phrases:
    labels = labels_for(phrase)
    schema = model.create_schema().classification("intent", labels).entities(SONG)
    captured.clear()
    result = model.extract(phrase["text"], schema, include_confidence=True)
    assert len(captured) == 1, "expected one encoder batch per phrase"
    batch = captured[0]
    best = max(result["entities"]["song"], key=lambda s: s["confidence"], default=None)
    reference.append({"label": result["intent"]["label"], "confidence": float(result["intent"]["confidence"]),
                      "song": best["text"] if best else None})
    feeds = {name: getattr(batch, name).cpu() for name in INPUTS}
    fixtures.append({
        "text": phrase["text"], "labels": labels,
        **{name: feeds[name].tolist() for name in INPUTS},
        "start_mappings": batch.start_mappings[0], "end_mappings": batch.end_mappings[0],
        "text_word_count": int(batch.text_word_counts[0]),
    })
model._encode_core = original_encode_core
print("reference done:", len(reference))


# 2. One graph: encoder, the three gathers, classifier, span head. Masks go in as float.
patch_for_export()
proposer = model.boundary_head.boundary_proposer
proposer.settings = proposer.settings.__class__(**{**proposer.settings.__dict__, "export_mode": "vectorized"})
for block in model.boundary_head.boundary_encoder.attention_blocks:
    block.forward = lambda states, mask, _b=block: exportable_attention(_b, states, mask)


class Wrapper(nn.Module):
    def __init__(self, extractor):
        super().__init__()
        self.encoder = extractor.encoder
        self.classifier = extractor.classifier
        self.boundary_head = extractor.boundary_head
        self.temperature = float(settings.classification_temperature)

    @staticmethod
    def gather(hidden, indices, mask):
        safe = indices.clamp(0, hidden.shape[1] - 1)
        states = hidden.gather(1, safe.unsqueeze(-1).expand(-1, -1, hidden.shape[-1]))
        return states * mask.unsqueeze(-1).to(states.dtype)

    def forward(self, input_ids, attention_mask, text_word_indices, text_word_mask,
                query_marker_indices, query_marker_mask, cls_marker_indices, cls_marker_mask):
        hidden = self.encoder(input_ids=input_ids, attention_mask=attention_mask).last_hidden_state
        text_states = self.gather(hidden, text_word_indices, text_word_mask)
        query_states = self.gather(hidden, query_marker_indices, query_marker_mask)
        cls_states = self.gather(hidden, cls_marker_indices, cls_marker_mask)
        cls_logits = self.classifier(cls_states).squeeze(-1) / self.temperature
        out = self.boundary_head(text_states, text_word_mask.bool(), query_states, query_marker_mask.bool(),
                                 return_candidates=True)
        c = out.candidates
        return cls_logits, c.indices.to(torch.int64), c.pair_logits, c.valid_mask.to(torch.uint8), out.null_logits


wrapper = Wrapper(model).eval()


def feeds_of(fixture):
    feeds = {}
    for name in INPUTS:
        value = torch.tensor(fixture[name])
        feeds[name] = value.float() if name.endswith("_mask") and name != "attention_mask" else value.long()
    return feeds


def decode(fixture, cls_logits, pair_indices, pair_logits, pair_valid, null_logits):
    probs = torch.softmax(torch.as_tensor(cls_logits[0]), -1)
    best = int(probs.argmax())
    song = None
    scores = torch.sigmoid(torch.as_tensor(pair_logits[0, 0]) / settings.pair_temperature)
    valid = torch.as_tensor(pair_valid[0, 0]).bool() & (scores >= PAIR_MIN_SCORE)
    abstained = float(torch.sigmoid(torch.as_tensor(null_logits[0, 0]))) > settings.abstention_threshold
    if valid.any() and not abstained:
        c = int(torch.where(valid, scores, torch.zeros_like(scores)).argmax())
        s, e = (int(x) for x in pair_indices[0, 0, c])
        offset = fixture["text_word_count"] - len(fixture["start_mappings"])
        start, end = fixture["start_mappings"][s - offset], fixture["end_mappings"][e - 1 - offset]
        song = fixture["text"][start:end].strip()
    return {"label": fixture["labels"][best], "confidence": float(probs[best]), "song": song}


def compare(answers):
    same_label = sum(a["label"] == r["label"] for a, r in zip(answers, reference))
    same_song = sum(a["song"] == r["song"] for a, r in zip(answers, reference))
    close = [abs(a["confidence"] - r["confidence"]) <= CONFIDENCE_TOLERANCE for a, r in zip(answers, reference)]
    max_diff = max(abs(a["confidence"] - r["confidence"]) for a, r in zip(answers, reference))
    print(f"onnxruntime: label {same_label}/{len(reference)}, song {same_song}/{len(reference)}, "
          f"confidence diff max {max_diff:.5f}")
    for a, r, p, ok in zip(answers, reference, phrases, close):
        if a["label"] != r["label"] or a["song"] != r["song"] or not ok:
            print("   ", p["text"], "| ref", r, "| got", a)
    # Checked per phrase, since a NaN fails each comparison but max() can skip it.
    return same_label == len(reference) and same_song == len(reference) and all(close)


# 3. Export, then check onnxruntime against the reference.
example = feeds_of(fixtures[0])
axes = {"input_ids": {1: "tokens"}, "attention_mask": {1: "tokens"},
        "text_word_indices": {1: "words"}, "text_word_mask": {1: "words"},
        "query_marker_indices": {1: "queries"}, "query_marker_mask": {1: "queries"},
        "cls_marker_indices": {1: "choices"}, "cls_marker_mask": {1: "choices"},
        "cls_logits": {1: "choices"}, "pair_indices": {1: "queries"}, "pair_logits": {1: "queries"},
        "pair_valid": {1: "queries"}, "null_logits": {1: "queries"}}
# Written under a temporary name and renamed only after the check, so a failed run keeps the last good graph.
candidate = f"{OUT_DIR}/{ONNX_NAME}.tmp"
torch.onnx.export(wrapper, tuple(example.values()), candidate, input_names=INPUTS,
                  output_names=OUTPUTS, dynamic_axes=axes, opset_version=ONNX_OPSET, do_constant_folding=True,
                  dynamo=False)

session = ort.InferenceSession(candidate, providers=["CPUExecutionProvider"])
answers = []
for fixture in fixtures:
    feeds = {name: value.numpy() for name, value in feeds_of(fixture).items()}
    answers.append(decode(fixture, *session.run(OUTPUTS, feeds)))
if not compare(answers):
    print("export differs from the original model", file=sys.stderr)
    os.remove(candidate)
    sys.exit(1)
os.replace(candidate, f"{OUT_DIR}/{ONNX_NAME}")

for name in TOKENIZER_FILES:
    shutil.copy(f"{MODEL_DIR}/{name}", f"{OUT_DIR}/{name}")
with open(f"{OUT_DIR}/settings.json", "w") as file:
    json.dump({"classification_temperature": settings.classification_temperature,
               "pair_temperature": settings.pair_temperature,
               "abstention_threshold": settings.abstention_threshold}, file)
print("wrote", f"{OUT_DIR}/{ONNX_NAME}")
