FROM node:22-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg python3 ca-certificates bzip2 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
# Speech-to-text model. Only the small int8 files are used.
ADD --checksum=sha256:f628312e9fdf8686374cb01a69425c41732529d540860311f16f37cbc32cfe9b https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-nemo-parakeet_tdt_transducer_110m-en-36000-int8.tar.bz2 /tmp/speech.tar.bz2
RUN mkdir -p models/speech && tar -xjf /tmp/speech.tar.bz2 -C models/speech --strip-components=2 --wildcards '*.int8.onnx' '*/tokens.txt' && chmod -R a+rX models/speech
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
# Checked on every build, because YouTube changes often break older versions. Needs python3.
ADD --chmod=755 https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp /usr/local/bin/yt-dlp
RUN mkdir cache && chown node:node cache
# Watch mode writes edits as this user.
COPY --chown=node:node src src
USER node
CMD ["node", "--import", "tsx", "src/index.ts"]
