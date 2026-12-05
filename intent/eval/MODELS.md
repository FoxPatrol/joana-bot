# Other models tried for the intent

Measured on 2026-12-05 on the i5-12400F, without a GPU. **Result: keep GLiNER2.5-multi-Decide.** Mica is too slow. GLiNER2.5-Decide-1B is slower, needs more memory, and gets the same total right.

## Results

With 2 CPUs, as the `intent` container has now:

| | multi-Decide (in use) | Decide-1B | Mica v0.5 4B (IQ4_XS) |
|---|---|---|---|
| Right, of the 5 phrases below | 3 | 2 | 4 |
| Time per phrase | 0.19 s | 0.82 s, at most 0.93 s | 7.8 to 8.4 s |
| Memory in use | 1.6 GB | 4.8 GB, about 6 GB while loading | about 2 GB |
| File size | not measured | 4.5 GB | 2.4 GB |

The bot gives up after 3 s (`INTENT_TIMEOUT_MS`). With 6 CPUs, Mica still took 3.6 to 4.1 s.

| Phrase, with music playing | Expected | multi-Decide | Decide-1B | Mica |
|---|---|---|---|---|
| "this one sucks" | other | other | other | other |
| "stop the music for a second, my mom is calling" | pause | **stop** | **stop** | pause |
| "não quero ouvir mais música" | stop | stop | **other** | stop |
| "this game is so bad" | none | **other** | **other** | **other** |
| "vou buscar água" | none | none | none | none |

Bold answers are wrong. Both GLiNER models also ran on the 89 phrases of dev, test and fresh that start with "Joana,". Mica did not.

| | multi-Decide | Decide-1B |
|---|---|---|
| All right, at the bot's limit of 0.25 | 68 of 89 | 68 of 89 |
| English, roughly | 38 of 48 | 42 of 48 |
| Portuguese, roughly | 30 of 41 | 26 of 41 |
| Ordinary talk taken as a command | 4 of 34 | 4 of 34 |
| All right, at a limit of 0.7 | 48 of 89 | 57 of 89 |
| Ordinary talk taken as a command, at 0.7 | 2 of 34 | 0 of 34 |

## How far to trust this

- Five phrases say little about which model is smarter. Two were picked because multi-Decide was known to get them wrong, which favors Mica.
- Mica got a description of each choice. The GLiNER models got the bot's labels, which were tuned for multi-Decide.
- This is each model alone, without the word list, so the totals differ from those of `npm run compare`.
- The language split is a rough guess that puts 4 of the 89 phrases in the wrong row.
- Decide-1B is made for English. Its model card recommends multi-Decide for other languages.
- Other Mica files and shorter prompts were not tried.

## Run it again

The model in use, with the bot running:

```sh
python3 intent/eval/try_gliner.py joana-bot-intent-1
```

The other two were deleted after the test. Each needs a download first. Run the commands from the repo folder.

**Decide-1B:** download `fastino/GLiNER2.5-Decide-1B` at revision `da610f69e987dcba7f3df3085c1e47c3c8888d58` into a folder outside the repo, and put its full path in `MODEL`.

```sh
docker run -d --name g1b --network none --cpus 2 --memory 6g --memory-swap 6g -v "$MODEL":/model:ro joana-bot-intent
docker logs -f g1b   # wait for "intent ready", about a minute, then press Ctrl+C
python3 intent/eval/try_gliner.py g1b
docker rm -f g1b
```

**Mica:** download `mica-v0.5-4b-IQ4_XS.gguf` from `sky7350/Mica-v0.5-4B` at revision `f87da85ba6f53c0a67c8b9407a03d2b18274c24a` into a folder outside the repo, and put its full path in `MODEL`.

```sh
docker run -d --name mica --cpus 2 --memory 4g -p 127.0.0.1:8011:8080 -v "$MODEL":/m:ro ghcr.io/ggml-org/llama.cpp:server -m /m/mica-v0.5-4b-IQ4_XS.gguf -c 2048 -np 1 -t 2 -tb 2
docker logs -f mica   # wait until the server is listening, then press Ctrl+C
python3 intent/eval/try_mica.py
docker rm -f mica
```
