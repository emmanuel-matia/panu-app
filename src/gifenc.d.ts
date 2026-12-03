declare module "gifenc" {
  type GifFrameOptions = { palette?: number[][]; delay?: number; transparent?: boolean; repeat?: number };
  type Encoder = {
    writeFrame: (index: Uint8Array, width: number, height: number, options?: GifFrameOptions) => void;
    finish: () => void;
    bytes: () => number[];
    bytesView: () => Uint8Array;
    reset: () => void;
  };
  export function GIFEncoder(options?: { auto?: boolean; initialCapacity?: number }): Encoder;
  export function quantize(data: Uint8Array | Uint8ClampedArray, maxColors: number, options?: { format?: string; oneBitAlpha?: boolean; clearAlpha?: boolean }): number[][];
  export function applyPalette(data: Uint8Array | Uint8ClampedArray, palette: number[][], format?: string): Uint8Array;
}
