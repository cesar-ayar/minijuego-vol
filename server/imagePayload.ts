// Validación y decodificación segura de imágenes PNG de cartas y generación de llaves S3

import crypto from 'node:crypto';
import { buildLetterFileName } from '../src/rules/letterDelivery.ts';

/** Firma binaria obligatoria (magic bytes) al inicio de todo archivo PNG válido. */
const PNG_MAGIC_HEADER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Prefijo esperado para las tarjetas PNG generadas por Canvas 2D en el navegador. */
const PNG_DATA_URL_PREFIX = /^data:image\/png;base64,([A-Za-z0-9+/=\s]+)$/;

/** Resultado de decodificar y validar un `imageDataUrl` PNG. */
export type DecodedPngResult =
  | {
      ok: true;
      buffer: Buffer;
      sizeBytes: number;
    }
  | {
      ok: false;
      code: 'INVALID_IMAGE' | 'IMAGE_TOO_LARGE';
      message: string;
    };

/**
 * Decodifica y valida estrictamente un `imageDataUrl` en formato PNG.
 * Verifica prefijo base64, firma binaria PNG y límite máximo de tamaño en bytes.
 */
export function decodeLetterPngDataUrl(
  rawDataUrl: unknown,
  maxBytes: number
): DecodedPngResult {
  if (typeof rawDataUrl !== 'string' || !rawDataUrl.trim()) {
    return {
      ok: false,
      code: 'INVALID_IMAGE',
      message: 'Falta la imagen PNG de la carta.',
    };
  }

  const trimmed = rawDataUrl.trim();
  const match = PNG_DATA_URL_PREFIX.exec(trimmed);
  if (!match) {
    return {
      ok: false,
      code: 'INVALID_IMAGE',
      message: 'La imagen debe enviarse en formato Data URL PNG (data:image/png;base64,...).',
    };
  }

  const base64Body = match[1].replace(/\s+/g, '');
  if (!base64Body) {
    return {
      ok: false,
      code: 'INVALID_IMAGE',
      message: 'El contenido base64 de la imagen PNG está vacío.',
    };
  }

  // Comprobación previa aproximada de tamaño antes de asignar el buffer completo
  const estimatedBytes = Math.ceil((base64Body.length * 3) / 4);
  if (estimatedBytes > maxBytes + 64) {
    return {
      ok: false,
      code: 'IMAGE_TOO_LARGE',
      message: `La imagen supera el límite permitido de ${Math.round(maxBytes / (1024 * 1024))} MB.`,
    };
  }

  const buffer = Buffer.from(base64Body, 'base64');
  if (buffer.length < PNG_MAGIC_HEADER.length) {
    return {
      ok: false,
      code: 'INVALID_IMAGE',
      message: 'La imagen PNG es demasiado pequeña o está dañada.',
    };
  }

  if (buffer.length > maxBytes) {
    return {
      ok: false,
      code: 'IMAGE_TOO_LARGE',
      message: `La imagen supera el límite permitido de ${Math.round(maxBytes / (1024 * 1024))} MB.`,
    };
  }

  if (!buffer.subarray(0, PNG_MAGIC_HEADER.length).equals(PNG_MAGIC_HEADER)) {
    return {
      ok: false,
      code: 'INVALID_IMAGE',
      message: 'El archivo recibido no tiene una firma binaria PNG válida.',
    };
  }

  return {
    ok: true,
    buffer,
    sizeBytes: buffer.length,
  };
}

/** Sanitiza un folio oficial para uso seguro en metadatos, asuntos y llaves de objeto S3. */
export function sanitizeLetterFolio(rawFolio: unknown): string {
  if (typeof rawFolio !== 'string') {
    return 'PN3E-2026-0000';
  }
  const cleaned = rawFolio
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]+/g, '')
    .slice(0, 32);
  return cleaned || 'PN3E-2026-0000';
}

/** Construye un nombre de archivo PNG seguro reutilizando la convención oficial del proyecto. */
export function buildSafeLetterFileName(childName: unknown, folio: string): string {
  const safeName = typeof childName === 'string' ? childName : null;
  return buildLetterFileName(safeName, folio);
}

/**
 * Genera una llave compacta e impredecible para almacenar la carta en el bucket S3.
 * Una llave corta produce un código QR más limpio y rápido de escanear en kiosco.
 */
export function buildLetterS3ObjectKey(options: {
  keyPrefix: string;
  folio: string;
  now?: Date;
  randomHex?: string;
}): string {
  const safePrefix = options.keyPrefix
    .split('/')
    .map((segment) => segment.replace(/[^a-zA-Z0-9._-]+/g, '').trim())
    .filter((segment) => segment.length > 0 && segment !== '.' && segment !== '..')
    .join('/');

  const now = options.now ?? new Date();
  const dateSegment = now.toISOString().slice(0, 10);
  const safeFolio = sanitizeLetterFolio(options.folio);
  const randomSuffix = (options.randomHex ?? crypto.randomBytes(6).toString('hex'))
    .replace(/[^a-zA-Z0-9]+/g, '')
    .slice(0, 12);

  const fileSegment = `${safeFolio}-${randomSuffix || '000000'}.png`;
  return safePrefix ? `${safePrefix}/${dateSegment}/${fileSegment}` : `${dateSegment}/${fileSegment}`;
}
