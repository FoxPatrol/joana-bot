ARG SPEECH_MODEL=parakeet
# Set by INTENT in .env. With false, the image has no intent model and the bot runs without it.
ARG INTENT=true

# One stage for each speech model, named model-<SPEECH_MODEL>, with its files in /model. Only the chosen one is built.
# 25 European languages, including English and Portuguese.
FROM node:22-slim AS model-parakeet
RUN apt-get update && apt-get install -y --no-install-recommends bzip2
ADD --checksum=sha256:1495e91b59d7fc53ddca91f3431758ec99f8fa253fdb0e1e851be0f72b14b0f9 https://github.com/FoxPatrol/joana-bot/releases/download/models-v1/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2 /tmp/speech.tar.bz2
RUN mkdir /model && tar -xjf /tmp/speech.tar.bz2 -C /model --strip-components=1 --wildcards '*.int8.onnx' '*/tokens.txt' && chmod -R a+rX /model

# 13 languages, including English and Portuguese.
FROM scratch AS model-voxtral
ADD --chmod=644 --checksum=sha256:39dc1f65539373a406edea7490505822d77c12edff521744678717eef4da4723 https://huggingface.co/handy-computer/Voxtral-Mini-4B-Realtime-2602-gguf/resolve/main/Voxtral-Mini-4B-Realtime-2602-Q4_K_M.gguf /model/voxtral.gguf

FROM model-${SPEECH_MODEL} AS model

# The intent model's files, in the root of the stage, copied to models/intent. Only the chosen one is built.
FROM scratch AS intent-true
ADD --chmod=644 --checksum=sha256:cc03062ea1f068d7c777e7fc1872681bc3c3dd85ee467313d51a715aa9b8ef21 https://github.com/FoxPatrol/joana-bot/releases/download/models-v1/intent.onnx /intent.onnx
ADD --chmod=644 --checksum=sha256:c62446df87ae18ec98b133f8f84fc449a07cc89bbf8ef192a4cb5f9c53777a7a https://github.com/FoxPatrol/joana-bot/releases/download/models-v1/intent-tokenizer.json /tokenizer.json
ADD --chmod=644 --checksum=sha256:8b3c1969bb7eb4be436b91fd5231b1136d8c89a210f3505dd5f7dc9126319032 https://github.com/FoxPatrol/joana-bot/releases/download/models-v1/intent-tokenizer_config.json /tokenizer_config.json
ADD --chmod=644 --checksum=sha256:506e6ba6ee76b5b2a339ca8e7c132a00f6ba0e04132c6ebf21a9dad6343ab0e5 https://github.com/FoxPatrol/joana-bot/releases/download/models-v1/intent-settings.json /settings.json

# INTENT=false: an empty stage, so the bot finds no intent model.
FROM scratch AS intent-false

FROM intent-${INTENT} AS intent

FROM node:22-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg python3 ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=model /model models/speech
COPY --from=intent / models/intent/
ARG SPEECH_MODEL
# Another name, so SPEECH_MODEL in .env cannot make the bot look for a model this image lacks.
ENV IMAGE_SPEECH_MODEL=$SPEECH_MODEL
# .npmrc stops onnxruntime-node from downloading CUDA binaries.
COPY package.json package-lock.json .npmrc ./
RUN npm ci --omit=dev
# Checked on every build, because YouTube changes often break older versions. Needs python3.
ADD https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp /tmp/yt-dlp
# Unpacked and precompiled, so Python does not recompile the zip on every start.
RUN python3 -m zipfile -e /tmp/yt-dlp /opt/yt-dlp && python3 -m compileall -q /opt/yt-dlp && chmod 755 /opt/yt-dlp/__main__.py && ln -s /opt/yt-dlp/__main__.py /usr/local/bin/yt-dlp
RUN mkdir cache && chown node:node cache
# Watch mode writes edits as this user.
COPY --chown=node:node src src
USER node
CMD ["node", "--import", "tsx", "src/index.ts"]
