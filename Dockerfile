ARG SPEECH_MODEL=parakeet

# One stage for each speech model, named model-<SPEECH_MODEL>, with its files in /model. Only the chosen one is built.
# 25 European languages, including English and Portuguese.
FROM node:22-slim AS model-parakeet
RUN apt-get update && apt-get install -y --no-install-recommends bzip2
ADD --checksum=sha256:1495e91b59d7fc53ddca91f3431758ec99f8fa253fdb0e1e851be0f72b14b0f9 https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2 /tmp/speech.tar.bz2
RUN mkdir /model && tar -xjf /tmp/speech.tar.bz2 -C /model --strip-components=1 --wildcards '*.int8.onnx' '*/tokens.txt' && chmod -R a+rX /model

# 13 languages, including English and Portuguese.
FROM scratch AS model-voxtral
ADD --chmod=644 --checksum=sha256:39dc1f65539373a406edea7490505822d77c12edff521744678717eef4da4723 https://huggingface.co/handy-computer/Voxtral-Mini-4B-Realtime-2602-gguf/resolve/main/Voxtral-Mini-4B-Realtime-2602-Q4_K_M.gguf /model/voxtral.gguf

FROM model-${SPEECH_MODEL} AS model

FROM node:22-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg python3 ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=model /model models/speech
ARG SPEECH_MODEL
# Another name, so SPEECH_MODEL in .env cannot make the bot look for a model this image lacks.
ENV IMAGE_SPEECH_MODEL=$SPEECH_MODEL
COPY package.json package-lock.json ./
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
