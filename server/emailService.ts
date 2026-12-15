// Servicio de envío de cartas navideñas por correo electrónico vía SMTP (nodemailer)

import nodemailer, { type Transporter } from 'nodemailer';
import { escapeHtml, validateRecipientEmail } from '../src/rules/letterDelivery.ts';
import type { SmtpConfig } from './env.ts';
import { buildSafeLetterFileName, decodeLetterPngDataUrl, sanitizeLetterFolio } from './imagePayload.ts';

/** Carga útil aceptada por el servicio de correo de cartas. */
export interface SendLetterEmailInput {
  to: unknown;
  subject?: unknown;
  textBody?: unknown;
  folio?: unknown;
  childName?: unknown;
  imageDataUrl: unknown;
}

/** Resultado exitoso del envío por SMTP. */
export interface SendLetterEmailSuccess {
  messageId: string;
  to: string;
  folio: string;
  fileName: string;
}

/** Error controlado del servicio de correo con código HTTP y clave diagnóstica. */
export class LetterEmailError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(code: string, message: string, statusCode: number) {
    super(message);
    this.name = 'LetterEmailError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

/** Contrato del servicio de correo para desacoplar la ruta HTTP y facilitar pruebas. */
export interface LetterEmailProvider {
  sendLetterEmail(input: SendLetterEmailInput): Promise<SendLetterEmailSuccess>;
}

/** Construye una versión HTML limpia y segura del correo navideño que acompaña el PNG adjunto. */
function buildLetterEmailHtml(options: {
  folio: string;
  childName: string;
  textBody: string;
}): string {
  const safeFolio = escapeHtml(options.folio);
  const safeChild = escapeHtml(options.childName || 'Recluta Navideño');
  const safeParagraphs = escapeHtml(options.textBody).replace(/\r?\n/g, '<br />');

  return `<!doctype html>
<html lang="es">
  <body style="margin:0;padding:24px;background:#0b1628;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1b2618;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;margin:0 auto;background:#fcf7ea;border:3px solid #d8a33a;border-radius:14px;overflow:hidden;">
      <tr>
        <td style="background:#1e301b;color:#ffe28a;padding:16px 22px;text-align:center;font-weight:800;letter-spacing:0.08em;font-size:13px;">
          ★ PLAN NAVIDAD-III-E • CUARTEL GENERAL DEL POLO NORTE ★
        </td>
      </tr>
      <tr>
        <td style="padding:22px;">
          <div style="font-size:12px;font-weight:700;color:#9f2522;text-transform:uppercase;letter-spacing:0.08em;">
            Entrega confirmada • Folio ${safeFolio}
          </div>
          <h1 style="margin:6px 0 14px;font-size:22px;color:#1b2f19;">
            Carta Oficial de ${safeChild}
          </h1>
          <div style="background:#fffdf8;border:1.5px solid #9c8c67;border-radius:10px;padding:16px;font-size:14px;line-height:1.55;color:#1d281b;">
            ${safeParagraphs}
          </div>
          <p style="margin:16px 0 0;font-size:13px;color:#4a5844;">
            Encontrarás adjunta la tarjeta conmemorativa sellada en formato PNG lista para guardar o imprimir.
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

/** Implementación SMTP mediante `nodemailer` con validación estricta y adjunto PNG. */
export class SmtpLetterEmailService implements LetterEmailProvider {
  private readonly config: SmtpConfig;
  private readonly maxImageBytes: number;
  private readonly transporter: Transporter;

  constructor(config: SmtpConfig, maxImageBytes: number, transporter?: Transporter) {
    this.config = config;
    this.maxImageBytes = maxImageBytes;
    this.transporter =
      transporter ??
      nodemailer.createTransport({
        host: config.host,
        port: config.port,
        secure: config.secure,
        connectionTimeout: config.timeoutMs,
        greetingTimeout: config.timeoutMs,
        socketTimeout: config.timeoutMs,
        tls: {
          rejectUnauthorized: config.tlsRejectUnauthorized,
        },
        ...(config.user
          ? {
              auth: {
                user: config.user,
                pass: config.pass,
              },
            }
          : {}),
      });
  }

  /** Valida destinatario e imagen PNG, adjunta la tarjeta y envía el correo vía SMTP. */
  public async sendLetterEmail(input: SendLetterEmailInput): Promise<SendLetterEmailSuccess> {
    const emailRaw = typeof input.to === 'string' ? input.to : '';
    const check = validateRecipientEmail(emailRaw);
    if (!check.valid) {
      throw new LetterEmailError('INVALID_EMAIL', check.errorMessage, 400);
    }

    const decoded = decodeLetterPngDataUrl(input.imageDataUrl, this.maxImageBytes);
    if (!decoded.ok) {
      const status = decoded.code === 'IMAGE_TOO_LARGE' ? 413 : 400;
      throw new LetterEmailError(decoded.code, decoded.message, status);
    }

    const folio = sanitizeLetterFolio(input.folio);
    const childName = typeof input.childName === 'string' ? input.childName.trim().slice(0, 60) : '';
    const fileName = buildSafeLetterFileName(childName || null, folio);

    const subject =
      typeof input.subject === 'string' && input.subject.trim()
        ? input.subject.trim().slice(0, 180)
        : `★ Carta Navideña Plan Navidad-III-E — Folio ${folio}`;

    const textBody =
      typeof input.textBody === 'string' && input.textBody.trim()
        ? input.textBody.trim().slice(0, 4000)
        : `Carta oficial entregada a Comandante Santa en el Polo Norte.\nFolio oficial: ${folio}\nPlan Navidad-III-E`;

    const html = buildLetterEmailHtml({ folio, childName, textBody });

    try {
      const info = await this.transporter.sendMail({
        from: this.config.from,
        to: check.normalizedEmail,
        ...(this.config.replyTo ? { replyTo: this.config.replyTo } : {}),
        subject,
        text: textBody,
        html,
        attachments: [
          {
            filename: fileName,
            content: decoded.buffer,
            contentType: 'image/png',
          },
        ],
      });

      return {
        messageId: String(info.messageId || `smtp-${Date.now()}`),
        to: check.normalizedEmail,
        folio,
        fileName,
      };
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'Error desconocido de transporte SMTP';
      throw new LetterEmailError(
        'SMTP_SEND_FAILED',
        `No se pudo entregar el correo vía SMTP: ${detail}`,
        502
      );
    }
  }
}
