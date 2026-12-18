declare module 'qrcode' {
  export interface QRCodeBitMatrix {
    size: number;
    data: Uint8Array;
  }

  export interface QRCodeObject {
    modules: QRCodeBitMatrix;
  }

  export function create(
    text: string,
    options?: { errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H' }
  ): QRCodeObject;
}
