import json
from http.server import BaseHTTPRequestHandler, HTTPServer

import torch
from gliner2 import AutoExtractor

MODEL_DIR = "/model"
HOST = "0.0.0.0"
PORT = 8000
TORCH_THREADS = 2
MAX_BODY_BYTES = 10_000
SOCKET_TIMEOUT_SECONDS = 10
WARM_UP_TEXT = "Joana, stop the music."
WARM_UP_LABELS = ["play a different song", "stop the music"]
HTTP_OK = 200
HTTP_BAD_REQUEST = 400
HTTP_TOO_LARGE = 413

torch.set_num_threads(TORCH_THREADS)
model = AutoExtractor.from_pretrained(MODEL_DIR)


def classify(text, labels):
    result = model.classify_text(text, {"intent": {"labels": labels}}, include_confidence=True)["intent"]
    return {"label": result["label"], "confidence": float(result["confidence"])}


class Handler(BaseHTTPRequestHandler):
    timeout = SOCKET_TIMEOUT_SECONDS

    def do_POST(self):
        try:
            length = int(self.headers.get("Content-Length", 0))
            if length < 0:
                raise ValueError
        except ValueError:
            return self.reply(HTTP_BAD_REQUEST, {"error": "bad length"})
        if length > MAX_BODY_BYTES:
            self.close_connection = True
            return self.reply(HTTP_TOO_LARGE, {"error": "body too large"})
        try:
            body = json.loads(self.rfile.read(length))
            text, labels = body["text"], body["labels"]
            if not isinstance(text, str) or not isinstance(labels, list) or not labels or not all(isinstance(x, str) for x in labels):
                raise ValueError
        except (ValueError, KeyError, TypeError):
            return self.reply(HTTP_BAD_REQUEST, {"error": "bad body"})
        self.reply(HTTP_OK, classify(text, labels))

    def reply(self, status, payload):
        data = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


if __name__ == "__main__":
    classify(WARM_UP_TEXT, WARM_UP_LABELS)
    print("intent ready", flush=True)
    # Single-threaded on purpose: requests take turns, the model is shared.
    HTTPServer((HOST, PORT), Handler).serve_forever()
