// Reglas puras de validación, formateo y envío/descarga para la carta final (sin dependencias de Phaser)

import type { ChristmasLetterData } from './christmasLetter.ts';

/** Resumen consolidado de la carta del niño y la misión completada para el momento final. */
export interface LetterDeliverySummary {
  folio: string;
  letter: ChristmasLetterData | null;
  elapsedTimeLabel?: string;
  characterName?: string;
  vehicleName?: string;
  deliveredAtIso: string;
}

/** Resultado determinístico de la validación de correo electrónico. */
export interface EmailValidationResult {
  valid: boolean;
  normalizedEmail: string;
  errorMessage: string;
}

/** Borrador listo para envío por API o respaldo `mailto:`. */
export interface LetterEmailDraft {
  to: string;
  subject: string;
  textBody: string;
  mailtoUrl: string;
}

/** Carga útil enviada a `POST /api/letter-email` cuando existe un servidor configurado. */
export interface LetterEmailRequest {
  email: string;
  summary: LetterDeliverySummary;
  imageDataUrl: string;
}

/** Resultado resiliente del intento de envío por correo electrónico. */
export interface LetterEmailResult {
  ok: boolean;
  mode: 'api' | 'mailto-fallback' | 'invalid';
  message: string;
  mailtoUrl?: string;
}

/** Longitud máxima razonable para una dirección de correo electrónico (RFC 5321). */
export const MAX_EMAIL_LENGTH = 120;

/** Tiempo máximo de espera antes de activar el respaldo local de correo. */
const EMAIL_API_TIMEOUT_MS = 3200;

/** Expresión regular práctica para validar correos electrónicos de padres o tutores en kiosco. */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Escapa caracteres HTML peligrosos antes de renderizar datos escritos por el visitante. */
export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Normaliza y valida una dirección de correo electrónico ingresada en el kiosco. */
export function validateRecipientEmail(rawEmail: string): EmailValidationResult {
  const normalizedEmail = rawEmail.trim().toLowerCase();
  if (!normalizedEmail) {
    return {
      valid: false,
      normalizedEmail: '',
      errorMessage: 'Escribe un correo electrónico para enviar la carta.',
    };
  }
  if (normalizedEmail.length > MAX_EMAIL_LENGTH || !EMAIL_PATTERN.test(normalizedEmail)) {
    return {
      valid: false,
      normalizedEmail,
      errorMessage: 'Revisa el correo electrónico (ejemplo: familia@correo.com).',
    };
  }
  return {
    valid: true,
    normalizedEmail,
    errorMessage: '',
  };
}

/** Genera un nombre de archivo seguro y legible para guardar la carta como imagen PNG. */
export function buildLetterFileName(name: string | null | undefined, folio: string): string {
  const cleanName = (name ?? 'recluta')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);

  const cleanFolio = folio
    .trim()
    .replace(/[^a-zA-Z0-9-]+/g, '')
    .slice(0, 24);

  const slugName = cleanName || 'recluta';
  const slugFolio = cleanFolio || 'PN3E-2026';
  return `carta-navidad-${slugName}-${slugFolio}.png`;
}

/** Formatea una fecha ISO en español legible para el encabezado del comprobante. */
export function formatDeliveryDate(isoString: string): string {
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) {
    return 'Diciembre 2026';
  }
  try {
    return new Intl.DateTimeFormat('es-MX', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    }).format(parsed);
  } catch {
    return parsed.toISOString().slice(0, 10);
  }
}

/** Construye asunto, cuerpo en texto plano y enlace `mailto:` para la carta oficial. */
export function buildLetterEmailDraft(
  recipientEmail: string,
  summary: LetterDeliverySummary
): LetterEmailDraft {
  const { letter, folio, elapsedTimeLabel, characterName, vehicleName, deliveredAtIso } = summary;
  const senderLabel = letter ? `${letter.name} (${letter.age} años)` : 'Recluta Navideño';
  const subject = `★ Carta Navideña Plan Navidad-III-E — Folio ${folio}`;

  const bodyLines: string[] = [
    'OPERACIÓN PLAN NAVIDAD-III-E — CUARTEL GENERAL DEL POLO NORTE',
    '==============================================================',
    `Folio oficial: ${folio}`,
    `Fecha de entrega: ${formatDeliveryDate(deliveredAtIso)}`,
    `Recluta: ${senderLabel}`,
  ];

  if (characterName || vehicleName || elapsedTimeLabel) {
    const escortBits = [
      characterName ? `Escolta: ${characterName}` : '',
      vehicleName ? `Vehículo: ${vehicleName}` : '',
      elapsedTimeLabel ? `Tiempo de misión: ${elapsedTimeLabel}` : '',
    ].filter(Boolean);
    bodyLines.push(escortBits.join(' • '));
  }

  bodyLines.push('');

  if (letter) {
    bodyLines.push('CARTA PARA COMANDANTE SANTA:');
    bodyLines.push(`"${letter.wish}"`);
    bodyLines.push('');
    bodyLines.push(`Firmada oficialmente por: ${letter.name}`);
  } else {
    bodyLines.push('COMPROBANTE OFICIAL DE MISIÓN CUMPLIDA:');
    bodyLines.push(
      '¡Misión completada con éxito en el Cuartel Militar del Polo Norte junto a Comandante Santa!'
    );
  }

  bodyLines.push('');
  bodyLines.push('Estado: ★ ENTREGADA A COMANDANTE SANTA ★');
  bodyLines.push('Plan Navidad-III-E');

  const textBody = bodyLines.join('\n');
  const mailtoUrl =
    `mailto:${encodeURIComponent(recipientEmail)}` +
    `?subject=${encodeURIComponent(subject)}` +
    `&body=${encodeURIComponent(textBody)}`;

  return {
    to: recipientEmail,
    subject,
    textBody,
    mailtoUrl,
  };
}

/**
 * Envía la carta al correo indicado intentando primero `POST /api/letter-email`.
 * Si no hay backend SMTP activo o falla la red, devuelve un respaldo `mailto:` sin bloquear el kiosco.
 */
export async function sendLetterByEmail(
  request: LetterEmailRequest,
  fetchImpl: typeof fetch | undefined = typeof fetch === 'function' ? fetch : undefined
): Promise<LetterEmailResult> {
  const check = validateRecipientEmail(request.email);
  if (!check.valid) {
    return {
      ok: false,
      mode: 'invalid',
      message: check.errorMessage,
    };
  }

  const draft = buildLetterEmailDraft(check.normalizedEmail, request.summary);

  if (!fetchImpl) {
    return {
      ok: false,
      mode: 'mailto-fallback',
      mailtoUrl: draft.mailtoUrl,
      message: `Carta lista para enviarse desde tu app de correo a ${check.normalizedEmail}.`,
    };
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timerId = controller
    ? globalThis.setTimeout(() => controller.abort(), EMAIL_API_TIMEOUT_MS)
    : undefined;

  try {
    const response = await fetchImpl('/api/letter-email', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        to: draft.to,
        subject: draft.subject,
        textBody: draft.textBody,
        folio: request.summary.folio,
        letter: request.summary.letter,
        imageDataUrl: request.imageDataUrl,
        missionSummary: {
          elapsedTimeLabel: request.summary.elapsedTimeLabel ?? null,
          characterName: request.summary.characterName ?? null,
          vehicleName: request.summary.vehicleName ?? null,
          deliveredAtIso: request.summary.deliveredAtIso,
        },
      }),
      signal: controller?.signal,
    });

    if (response.ok) {
      return {
        ok: true,
        mode: 'api',
        message: `★ ¡Carta enviada por correo a ${check.normalizedEmail}!`,
      };
    }

    return {
      ok: false,
      mode: 'mailto-fallback',
      mailtoUrl: draft.mailtoUrl,
      message: `Se abrió tu app de correo con la carta lista para ${check.normalizedEmail}.`,
    };
  } catch {
    return {
      ok: false,
      mode: 'mailto-fallback',
      mailtoUrl: draft.mailtoUrl,
      message: `Se abrió tu app de correo con la carta lista para ${check.normalizedEmail}.`,
    };
  } finally {
    if (timerId !== undefined) {
      globalThis.clearTimeout(timerId);
    }
  }
}
