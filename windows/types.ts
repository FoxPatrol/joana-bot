export interface Download {
  name: string;
  url: string;
  sha256?: string;
  /** Path relative to the data folder that proves the download is present. */
  file: string;
  unpack?: { folder: string; strip: number; patterns: string[] };
  /** Only needed with INTENT on, so setup skips it otherwise. */
  intent?: boolean;
}
