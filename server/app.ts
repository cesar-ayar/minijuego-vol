// Servidor HTTP ligero de Plan Navidad-III-E: API de ranking, correo SMTP, QR con S3 y archivos estáticos

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import path from 'node:path';
import type { ServerConfig } from './env.ts';
import {
  LetterEmailError,
  SmtpLetterEmailService,
  type LetterEmailProvider,
} from './emailService.ts';
import {
  buildSafeLetterFileName,
  decodeLetterPngDataUrl,
  sanitizeLetterFolio,
} from './imagePayload.ts';
import { generateLetterQrDataUrl, type QrCodeGenerator } from './qrService.ts';
import { RankingStore, RankingValidationError } from './rankingStore.ts';
import { S3LetterStorage, type LetterStorageProvider } from './s3LetterStorage.ts';

/** Límite de cuerpo JSON para solicitudes de ranking (32 KB). */
const RANKING_MAX_BODY_BYTES = 32 * 1024;

/** Mapa de tipos MIME necesarios para servir la SPA de Phaser 4 y videos del kiosco. */
const STATIC_MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.woff2': 'font/woff2',
};

/** Error interno de lectura de cuerpo JSON con código HTTP asociado. */
class BodyParseError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(code: string, message: string, statusCode: number) {
    super(message);
    this.name = 'BodyParseError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

/** Dependencias inyectables del backend para facilitar pruebas automatizadas. */
export interface BackendDependencies {
  rankingStore?: RankingStore;
  emailService?: LetterEmailProvider | null;
  letterStorage?: LetterStorageProvider | null;
  qrGenerator?: QrCodeGenerator;
}

/** Aplica encabezados básicos de seguridad y CORS opcional a las respuestas de la API. */
function applyApiHeaders(res: ServerResponse, config: ServerConfig): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  if (config.corsOrigin) {
    res.setHeader('Access-Control-Allow-Origin', config.corsOrigin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
  }
}

/** Envía una respuesta JSON con estatus HTTP y encabezados seguros. */
function sendJson(
  res: ServerResponse,
  config: ServerConfig,
  statusCode: number,
  payload: Record<string, unknown>
): void {
  applyApiHeaders(res, config);
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

/** Lee y parsea un cuerpo JSON respetando estrictamente un tope máximo en bytes. */
async function readJsonBody(
  req: IncomingMessage,
  maxBytes: number
): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const rawChunk of req) {
    const chunk = typeof rawChunk === 'string' ? Buffer.from(rawChunk) : (rawChunk as Buffer);
    totalBytes += chunk.length;
    if (totalBytes > maxBytes) {
      throw new BodyParseError(
        'PAYLOAD_TOO_LARGE',
        'La carga útil supera el tamaño máximo permitido por el servidor.',
        413
      );
    }
    chunks.push(chunk);
  }

  const rawText = Buffer.concat(chunks).toString('utf8').trim();
  if (!rawText) {
    throw new BodyParseError('EMPTY_BODY', 'El cuerpo JSON de la solicitud está vacío.', 400);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new BodyParseError('INVALID_JSON', 'El cuerpo de la solicitud no es un JSON válido.', 400);
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new BodyParseError('INVALID_JSON', 'Se esperaba un objeto JSON en la solicitud.', 400);
  }

  return parsed as Record<string, unknown>;
}

/** Sirve archivos estáticos construidos en `dist/` con soporte de rangos para videos MP4. */
async function tryServeStaticFile(
  req: IncomingMessage,
  res: ServerResponse,
  pathname: string,
  staticDir: string
): Promise<boolean> {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return false;
  }

  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    return false;
  }

  const normalizedRoot = path.resolve(staticDir);
  const requestedRelative = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
  let targetPath = path.resolve(normalizedRoot, requestedRelative);

  // Protección contra path traversal fuera de `dist/`
  if (targetPath !== normalizedRoot && !targetPath.startsWith(`${normalizedRoot}${path.sep}`)) {
    return false;
  }

  let stat = await fsp.stat(targetPath).catch(() => null);
  if (stat?.isDirectory()) {
    targetPath = path.join(targetPath, 'index.html');
    stat = await fsp.stat(targetPath).catch(() => null);
  }

  // Respaldo SPA a index.html para rutas sin extensión de archivo
  if (!stat && !path.extname(requestedRelative)) {
    targetPath = path.join(normalizedRoot, 'index.html');
    stat = await fsp.stat(targetPath).catch(() => null);
  }

  if (!stat || !stat.isFile()) {
    return false;
  }

  const ext = path.extname(targetPath).toLowerCase();
  const mimeType = STATIC_MIME_TYPES[ext] ?? 'application/octet-stream';
  const isHashedAsset = targetPath.includes(`${path.sep}assets${path.sep}`);
  const cacheControl =
    ext === '.html'
      ? 'no-cache'
      : isHashedAsset
        ? 'public, max-age=31536000, immutable'
        : 'public, max-age=3600';

  const rangeHeader = req.headers.range;
  if (rangeHeader && /^bytes=\d*-\d*$/.test(rangeHeader)) {
    const [rawStart, rawEnd] = rangeHeader.replace(/^bytes=/, '').split('-');
    const start = rawStart ? Number.parseInt(rawStart, 10) : 0;
    const end = rawEnd ? Math.min(stat.size - 1, Number.parseInt(rawEnd, 10)) : stat.size - 1;

    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= stat.size) {
      res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
      res.end();
      return true;
    }

    res.writeHead(206, {
      'Content-Type': mimeType,
      'Content-Length': end - start + 1,
      'Content-Range': `bytes ${start}-${end}/${stat.size}`,
      'Accept-Ranges': 'bytes',
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') {
      res.end();
      return true;
    }
    fs.createReadStream(targetPath, { start, end }).pipe(res);
    return true;
  }

  res.writeHead(200, {
    'Content-Type': mimeType,
    'Content-Length': stat.size,
    'Accept-Ranges': 'bytes',
    'Cache-Control': cacheControl,
    'X-Content-Type-Options': 'nosniff',
  });
  if (req.method === 'HEAD') {
    res.end();
    return true;
  }
  fs.createReadStream(targetPath).pipe(res);
  return true;
}

/**
 * Construye el manejador HTTP principal y el servidor Node de Plan Navidad-III-E.
 * Permite inyectar servicios simulados en pruebas unitarias sin depender de red externa.
 */
export function createBackendServer(
  config: ServerConfig,
  deps: BackendDependencies = {}
): {
  server: http.Server;
  handleRequest: (req: IncomingMessage, res: ServerResponse) => Promise<void>;
  rankingStore: RankingStore;
  capabilities: { ranking: boolean; email: boolean; qrS3: boolean };
} {
  const rankingStore = deps.rankingStore ?? new RankingStore(config.rankingFilePath);
  const emailService: LetterEmailProvider | null =
    deps.emailService !== undefined
      ? deps.emailService
      : config.smtp
        ? new SmtpLetterEmailService(config.smtp, config.letterMaxImageBytes)
        : null;
  const letterStorage: LetterStorageProvider | null =
    deps.letterStorage !== undefined
      ? deps.letterStorage
      : config.s3
        ? new S3LetterStorage(config.s3)
        : null;
  const qrGenerator: QrCodeGenerator = deps.qrGenerator ?? generateLetterQrDataUrl;

  // Base64 expande ~33% sobre el tamaño binario PNG; añade margen para metadatos JSON
  const letterMaxJsonBytes = Math.ceil(config.letterMaxImageBytes * 1.45) + 64 * 1024;
  const capabilities = {
    ranking: true,
    email: Boolean(emailService),
    qrS3: Boolean(letterStorage),
  };

  const handleRequest = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    try {
      const url = new URL(req.url ?? '/', `http://${req.headers.host || 'localhost'}`);
      const pathname = url.pathname;
      const method = (req.method ?? 'GET').toUpperCase();

      // Preflight CORS para endpoints `/api/*`
      if (pathname.startsWith('/api/') && method === 'OPTIONS') {
        applyApiHeaders(res, config);
        res.writeHead(204);
        res.end();
        return;
      }

      // 1) Diagnóstico de salud y capacidades activas del kiosco
      if (pathname === '/api/health') {
        if (method !== 'GET') {
          sendJson(res, config, 405, {
            ok: false,
            code: 'METHOD_NOT_ALLOWED',
            error: 'Usa GET para consultar /api/health.',
          });
          return;
        }
        sendJson(res, config, 200, {
          ok: true,
          status: 'ok',
          timestamp: new Date().toISOString(),
          capabilities,
        });
        return;
      }

      // 2) Ranking persistido en ranking.json (GET / POST)
      if (pathname === '/api/ranking') {
        if (method === 'GET') {
          const juegoParam = url.searchParams.get('juego') ?? undefined;
          const limitRaw = url.searchParams.get('limit');
          const limit = limitRaw ? Number.parseInt(limitRaw, 10) : undefined;
          const entries = await rankingStore.list({ juego: juegoParam, limit });
          sendJson(res, config, 200, {
            ok: true,
            entries,
            total: entries.length,
          });
          return;
        }

        if (method === 'POST') {
          const body = await readJsonBody(req, RANKING_MAX_BODY_BYTES);
          const inserted = await rankingStore.addScore({
            nombre: body.nombre,
            juego: body.juego,
            puntaje: body.puntaje,
          });
          sendJson(res, config, 201, {
            ok: true,
            created: inserted.created,
            entries: inserted.entries,
            rankPosition: inserted.rankPosition,
            gameRankPosition: inserted.gameRankPosition,
          });
          return;
        }

        sendJson(res, config, 405, {
          ok: false,
          code: 'METHOD_NOT_ALLOWED',
          error: 'Usa GET o POST en /api/ranking.',
        });
        return;
      }

      // 3) Envío de carta oficial PNG por correo electrónico vía SMTP
      if (pathname === '/api/letter-email') {
        if (method !== 'POST') {
          sendJson(res, config, 405, {
            ok: false,
            code: 'METHOD_NOT_ALLOWED',
            error: 'Usa POST en /api/letter-email.',
          });
          return;
        }

        if (!emailService) {
          sendJson(res, config, 503, {
            ok: false,
            code: 'SMTP_NOT_CONFIGURED',
            error: 'El servicio de correo SMTP no está configurado en este servidor.',
          });
          return;
        }

        const body = await readJsonBody(req, letterMaxJsonBytes);
        const letterObj =
          body.letter && typeof body.letter === 'object'
            ? (body.letter as Record<string, unknown>)
            : null;
        const result = await emailService.sendLetterEmail({
          to: body.to ?? body.email,
          subject: body.subject,
          textBody: body.textBody,
          folio: body.folio,
          childName: body.childName ?? letterObj?.name,
          imageDataUrl: body.imageDataUrl,
        });

        sendJson(res, config, 200, {
          ok: true,
          messageId: result.messageId,
          to: result.to,
          folio: result.folio,
          fileName: result.fileName,
        });
        return;
      }

      // 4) Subida de carta PNG a bucket compatible con S3 + generación de QR escaneable
      if (pathname === '/api/letter-qr') {
        if (method !== 'POST') {
          sendJson(res, config, 405, {
            ok: false,
            code: 'METHOD_NOT_ALLOWED',
            error: 'Usa POST en /api/letter-qr.',
          });
          return;
        }

        if (!letterStorage) {
          sendJson(res, config, 503, {
            ok: false,
            code: 'S3_NOT_CONFIGURED',
            error: 'El almacenamiento S3 para generar códigos QR no está configurado.',
          });
          return;
        }

        const body = await readJsonBody(req, letterMaxJsonBytes);
        const decoded = decodeLetterPngDataUrl(body.imageDataUrl, config.letterMaxImageBytes);
        if (!decoded.ok) {
          const status = decoded.code === 'IMAGE_TOO_LARGE' ? 413 : 400;
          sendJson(res, config, status, {
            ok: false,
            code: decoded.code,
            error: decoded.message,
          });
          return;
        }

        const folio = sanitizeLetterFolio(body.folio);
        const fileName = buildSafeLetterFileName(body.childName, folio);

        try {
          const uploaded = await letterStorage.uploadLetterPng({
            buffer: decoded.buffer,
            folio,
            fileName,
          });
          const qrDataUrl = await qrGenerator(uploaded.imageUrl);

          sendJson(res, config, 201, {
            ok: true,
            folio,
            fileName: uploaded.fileName,
            objectKey: uploaded.objectKey,
            imageUrl: uploaded.imageUrl,
            qrDataUrl,
            urlMode: uploaded.urlMode,
            expiresInSeconds: uploaded.expiresInSeconds,
            expiresAtIso: uploaded.expiresAtIso,
            sizeBytes: uploaded.sizeBytes,
          });
        } catch (error) {
          const detail = error instanceof Error ? error.message : 'Error al subir a S3';
          sendJson(res, config, 502, {
            ok: false,
            code: 'S3_UPLOAD_FAILED',
            error: `No se pudo almacenar la carta en el bucket S3: ${detail}`,
          });
        }
        return;
      }

      // Cualquier otra ruta bajo `/api/` devuelve 404 JSON
      if (pathname.startsWith('/api/')) {
        sendJson(res, config, 404, {
          ok: false,
          code: 'NOT_FOUND',
          error: 'Ruta API no encontrada.',
        });
        return;
      }

      // 5) Archivos estáticos del build de producción (`dist/`) cuando están habilitados
      if (config.serveStatic) {
        const served = await tryServeStaticFile(req, res, pathname, config.staticDir);
        if (served) return;
      }

      sendJson(res, config, 404, {
        ok: false,
        code: 'NOT_FOUND',
        error: 'Recurso no encontrado.',
      });
    } catch (error) {
      if (error instanceof BodyParseError) {
        sendJson(res, config, error.statusCode, {
          ok: false,
          code: error.code,
          error: error.message,
        });
        return;
      }
      if (error instanceof RankingValidationError) {
        sendJson(res, config, error.statusCode, {
          ok: false,
          code: 'INVALID_RANKING_PAYLOAD',
          error: error.message,
        });
        return;
      }
      if (error instanceof LetterEmailError) {
        sendJson(res, config, error.statusCode, {
          ok: false,
          code: error.code,
          error: error.message,
        });
        return;
      }

      const detail = error instanceof Error ? error.message : 'Error interno inesperado';
      sendJson(res, config, 500, {
        ok: false,
        code: 'INTERNAL_SERVER_ERROR',
        error: detail,
      });
    }
  };

  const server = http.createServer((req, res) => {
    void handleRequest(req, res);
  });

  return { server, handleRequest, rankingStore, capabilities };
}
