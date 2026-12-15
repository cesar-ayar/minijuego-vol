// Generador de códigos QR de alto contraste listos para escanear en kiosco

import QRCode from 'qrcode';

/** Contrato de generación de QR en Data URL PNG. */
export type QrCodeGenerator = (url: string) => Promise<string>;

/**
 * Genera un código QR en formato Data URL PNG (`320×320`) con corrección de errores media (`M`)
 * y alto contraste para facilitar el escaneo con teléfonos móviles frente al kiosco.
 */
export async function generateLetterQrDataUrl(targetUrl: string): Promise<string> {
  const trimmed = targetUrl.trim();
  if (!trimmed) {
    throw new Error('La URL de destino para generar el código QR está vacía.');
  }

  return QRCode.toDataURL(trimmed, {
    type: 'image/png',
    errorCorrectionLevel: 'M',
    width: 320,
    margin: 2,
    color: {
      dark: '#0f1f14',
      light: '#ffffff',
    },
  });
}
