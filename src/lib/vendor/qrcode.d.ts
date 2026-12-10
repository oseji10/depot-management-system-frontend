// Types for the vendored QR code generator (qrcode-generator 1.4.4, MIT, Kazuhiko Arase).
type QRCode = {
  addData(data: string, mode?: "Numeric" | "Alphanumeric" | "Byte" | "Kanji"): void;
  make(): void;
  getModuleCount(): number;
  isDark(row: number, col: number): boolean;
};
declare const qrcode: (typeNumber: 0, errorCorrectionLevel: "L" | "M" | "Q" | "H") => QRCode;
export default qrcode;
