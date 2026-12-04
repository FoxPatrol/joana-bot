FROM node:22-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg python3 ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
# Checked on every build, because YouTube changes often break older versions. Needs python3.
ADD --chmod=755 https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp /usr/local/bin/yt-dlp
RUN mkdir cache && chown node:node cache
# Watch mode writes edits as this user.
COPY --chown=node:node src src
USER node
CMD ["node", "--import", "tsx", "src/index.ts"]
