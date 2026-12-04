// The package ships no types. Only what the speech code uses is declared.
declare module 'sherpa-onnx-node' {
  export interface OfflineStream {
    acceptWaveform(input: { samples: Float32Array; sampleRate: number }): void;
  }

  export class OfflineRecognizer {
    constructor(config: object);
    createStream(hotwords?: string): OfflineStream;
    decodeAsync(stream: OfflineStream): Promise<{ text: string }>;
  }

  // CommonJS package, so named ESM imports fail at runtime. Only the default export works.
  const sherpa: { OfflineRecognizer: typeof OfflineRecognizer };
  export default sherpa;
}
