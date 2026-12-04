# Parakeet v3 and Voxtral Mini 4B Realtime, 2026-12-04

**Keep Parakeet.** On this machine Voxtral takes about 5 s to answer a command, where Parakeet takes 0.7 s, and it recognizes fewer commands. Voxtral is better at ordinary Portuguese sentences.

## Setup

- Machine: i5-12400F (6 cores), 15 GB of memory, CPU only, in the bot's Docker image. Other services were running but nearly idle.
- Parakeet TDT 0.6B v3, int8, 2 threads, with the "Joana" hint: the bot's normal settings.
- Voxtral Mini 4B Realtime 2602, 4-bit (Q4_K_M), 8 threads, through `transcribe-cpp` 0.5.2. On six clips 8 threads ran at 0.59 times real time, 6 at 0.53, 4 at 0.42 and 2 at 0.26. Its streaming mode was no faster (0.46 with 6 threads).
- Both ran the same 260 clips: for each language 60 commands, 30 traps that sound like "Joana" and 40 ordinary sentences read by people, from [FLEURS](https://huggingface.co/datasets/google/fleurs) (CC BY 4.0). Only seven of them were kept afterwards, see [docs/speech-models.md](../../docs/speech-models.md#what-the-benchmark-measures). The numbers come from `parakeet.json` and `voxtral.json` in this folder.

## Speed and cost

| | Parakeet | Voxtral |
|---|---|---|
| Response, one speaker, median | 0.74 s | 5.15 s |
| Response, one speaker, 95% under | 0.89 s | 9.27 s |
| Response, two speakers, median | 0.80 s | 10.59 s |
| Response, two speakers, 95% under | 0.92 s | 15.65 s |
| Finished command to text, median | 0.24 s | 4.00 s |
| Seconds of audio transcribed per second | 8.2 | 0.7 |
| CPU seconds per second of audio | 0.43 | 11.60 |
| Peak memory | 1.31 GB | 3.62 GB |
| Model on disk | 0.67 GB | 2.83 GB |

Response counts from the last sound to the final text, and includes the 0.5 s of silence that ends an utterance.

## Errors

Voxtral has no word hint, and writes the name as "Joanna" or "Jonah" in English. The bot looks for "Joana", so as built it never woke in English. The last column shows the same texts scored with both spellings accepted, which the bot does not do today.

| | Parakeet | Voxtral | Voxtral, "Joanna" and "Jonah" accepted |
|---|---|---|---|
| Name heard, English | 54 of 60 | 0 of 60 | 51 of 60 |
| Name heard, Portuguese | 58 of 60 | 51 of 60 | 51 of 60 |
| False wakes, English | 1 of 30 | 0 of 30 | 2 of 30 |
| False wakes, Portuguese | 1 of 30 | 0 of 30 | 0 of 30 |
| Right command, English | 50 of 60 | 0 of 60 | 47 of 60 |
| Right command, Portuguese | 52 of 60 | 39 of 60 | 39 of 60 |
| Right song name, English | 13 of 27 | 0 of 27 | 17 of 27 |
| Right song name, Portuguese | 4 of 24 | 1 of 24 | 1 of 24 |
| Word errors, commands, English | 19.0% | 38.5% | 18.3% |
| Word errors, commands, Portuguese | 27.4% | 35.9% | 35.9% |
| Word errors, human speech, English | 3.2% | 11.9% | 11.9% |
| Word errors, human speech, Portuguese | 5.3% | 2.0% | 2.0% |

Voxtral returned no text for three English sentences, which are very quiet recordings. It transcribed all three when they were made louder. Without them its English human speech errors are 6.2%.

## Against the swap rules

These are the pass marks for the 260 clips.

| Pass mark | Voxtral | Result |
|---|---|---|
| Response, one speaker, median: 1 s or less | 5.15 s | Fails |
| Response, two speakers, 95% under: 2 s or less | 15.65 s | Fails |
| Peak memory: 4 GB or less | 3.62 GB | Passes |
| False wakes: 2 of 30 or fewer | 2 at most | Passes |
| Name heard and right command: at most 2 clips below the model in use | 3 to 13 below, with both spellings accepted | Fails |

## Limits

- The command clips are computer-generated. Real voices in a call will score differently.
- The bot's command patterns were written from what Parakeet writes, which favours Parakeet in "right command".
- The Portuguese human speech is Brazilian. One of the three Portuguese command voices is European.
- Each group is small, so a difference of two or three clips may be chance. The speed difference is not.
- Voxtral was not tried on a graphics card. This machine has an AMD RX 6750 XT, which needs Vulkan instead of CUDA.
