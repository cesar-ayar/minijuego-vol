import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { Readable, Writable } from 'node:stream';
import type { GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import type { Transporter } from 'nodemailer';
import { createBackendServer } from '../server/app.ts';
import { SmtpLetterEmailService } from '../server/emailService.ts';
import { parseServerConfig, PROJECT_ROOT_DIR } from '../server/env.ts';
import { generateLetterQrDataUrl } from '../server/qrService.ts';
import { RankingStore } from '../server/rankingStore.ts';
import { S3LetterStorage } from '../server/s3LetterStorage.ts';
import {
  formatQrExpirationLabel,
  generateLetterQr,
  sendLetterByEmail,
  type LetterDeliverySummary,
} from '../src/rules/letterDelivery.ts';
import {
  DEFAULT_RANKING_GAME_NAME,
  fetchRankingEntries,
  submitRankingScore,
} from '../src/rules/patrolRanking.ts';

/** PNG 1×1 transparente válido (firma binaria + chunks reales) para pruebas de API. */
const VALID_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

/** Crea un PNG sintético con firma binaria válida y tamaño específico en bytes. */
function buildSizedPngDataUrl(sizeBytes: number): string {
  const header = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const buf = Buffer.alloc(Math.max(header.length, sizeBytes), 0x42);
  header.copy(buf, 0);
  return `data:image/png;base64,${buf.toString('base64')}`;
}

/** Crea un directorio temporal aislado y asegura su limpieza al finalizar la prueba. */
async function withTempDir(run: (dir: string) => Promise<void>): Promise<void> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pn3e-api-test-'));
  try {
    await run(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

/** Resultado normalizado de invocar `handleRequest` en memoria. */
interface ApiResponseResult {
  status: number;
  headers: Record<string, string>;
  rawBuffer: Buffer;
  text: string;
  json: Record<string, unknown>;
}

/**
 * Invoca `handleRequest` en memoria soportando tanto respuestas JSON (`res.end`)
 * como flujos de archivos estáticos (`stream.pipe(res)`), sin abrir puertos TCP.
 */
async function invokeRequest(
  handleRequest: (req: IncomingMessage, res: ServerResponse) => Promise<void>,
  options: {
    method: string;
    url: string;
    jsonBody?: unknown;
    rawBody?: string | Buffer;
    headers?: Record<string, string>;
  }
): Promise<ApiResponseResult> {
  const payload =
    options.rawBody !== undefined
      ? Buffer.isBuffer(options.rawBody)
        ? options.rawBody
        : Buffer.from(options.rawBody, 'utf8')
      : options.jsonBody !== undefined
        ? Buffer.from(JSON.stringify(options.jsonBody), 'utf8')
        : null;

  const reqStream = Readable.from(payload ? [payload] : []);
  const req = Object.assign(reqStream, {
    method: options.method,
    url: options.url,
    headers: {
      host: 'localhost:3001',
      ...(options.jsonBody !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(options.headers ?? {}),
    },
  }) as unknown as IncomingMessage;

  let status = 200;
  const headers: Record<string, string> = {};
  const chunks: Buffer[] = [];

  // Writable real para soportar `fs.createReadStream(...).pipe(res)` y `res.end(...)`
  const resStream = new Writable({
    write(chunk, encoding, callback) {
      chunks.push(
        Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), encoding as BufferEncoding)
      );
      callback();
    },
  });

  const finished = new Promise<void>((resolve, reject) => {
    resStream.once('finish', () => resolve());
    resStream.once('error', reject);
  });

  const res = Object.assign(resStream, {
    setHeader(name: string, value: string | number | readonly string[]) {
      headers[name.toLowerCase()] = Array.isArray(value) ? value.join(', ') : String(value);
      return res;
    },
    writeHead(code: number, extraHeaders?: Record<string, string | number>) {
      status = code;
      if (extraHeaders) {
        for (const [key, val] of Object.entries(extraHeaders)) {
          headers[key.toLowerCase()] = String(val);
        }
      }
      return res;
    },
  }) as unknown as ServerResponse;

  await handleRequest(req, res);
  await finished;

  const rawBuffer = Buffer.concat(chunks);
  const text = rawBuffer.toString('utf8');
  let json: Record<string, unknown> = {};
  if (text && headers['content-type']?.includes('application/json')) {
    json = JSON.parse(text) as Record<string, unknown>;
  }

  return { status, headers, rawBuffer, text, json };
}

test('API aplica encabezados de seguridad, CORS opcional y preflight OPTIONS 204', async () => {
  await withTempDir(async (dir) => {
    // 1) Sin CORS configurado no expone Access-Control-Allow-Origin
    const noCorsConfig = parseServerConfig(
      {
        SERVE_STATIC: 'false',
        RANKING_FILE_PATH: path.join(dir, 'ranking-a.json'),
      },
      dir
    );
    const noCors = createBackendServer(noCorsConfig);
    const healthNoCors = await invokeRequest(noCors.handleRequest, {
      method: 'GET',
      url: '/api/health',
    });

    assert.equal(healthNoCors.status, 200);
    assert.equal(healthNoCors.headers['x-content-type-options'], 'nosniff');
    assert.equal(healthNoCors.headers['cache-control'], 'no-store');
    assert.equal(healthNoCors.headers['access-control-allow-origin'], undefined);
    assert.equal(healthNoCors.json.status, 'ok');
    assert.ok(!Number.isNaN(Date.parse(String(healthNoCors.json.timestamp))));
    assert.deepEqual(healthNoCors.json.capabilities, {
      ranking: true,
      email: false,
      qrS3: false,
    });

    // 2) Con CORS_ORIGIN activo responde preflight OPTIONS 204 y encabezados CORS
    const corsConfig = parseServerConfig(
      {
        SERVE_STATIC: 'false',
        CORS_ORIGIN: 'https://kiosco.navidad.mx',
        RANKING_FILE_PATH: path.join(dir, 'ranking-b.json'),
      },
      dir
    );
    const withCors = createBackendServer(corsConfig);

    const preflight = await invokeRequest(withCors.handleRequest, {
      method: 'OPTIONS',
      url: '/api/ranking',
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.text, '');
    assert.equal(preflight.headers['access-control-allow-origin'], 'https://kiosco.navidad.mx');
    assert.equal(preflight.headers['access-control-allow-methods'], 'GET, POST, OPTIONS');
    assert.equal(preflight.headers['access-control-allow-headers'], 'Content-Type, Accept');

    const healthCors = await invokeRequest(withCors.handleRequest, {
      method: 'GET',
      url: '/api/health',
    });
    assert.equal(healthCors.status, 200);
    assert.equal(healthCors.headers['access-control-allow-origin'], 'https://kiosco.navidad.mx');
  });
});

test('API devuelve 405 en métodos no permitidos y 404 en rutas desconocidas', async () => {
  await withTempDir(async (dir) => {
    const config = parseServerConfig(
      {
        SERVE_STATIC: 'false',
        RANKING_FILE_PATH: path.join(dir, 'ranking.json'),
      },
      dir
    );
    const { handleRequest } = createBackendServer(config);

    const wrongMethods = [
      { method: 'POST', url: '/api/health' },
      { method: 'DELETE', url: '/api/ranking' },
      { method: 'PUT', url: '/api/ranking' },
      { method: 'GET', url: '/api/letter-email' },
      { method: 'GET', url: '/api/letter-qr' },
    ];

    for (const reqCase of wrongMethods) {
      const res = await invokeRequest(handleRequest, reqCase);
      assert.equal(res.status, 405, `Esperaba 405 en ${reqCase.method} ${reqCase.url}`);
      assert.equal(res.json.ok, false);
      assert.equal(res.json.code, 'METHOD_NOT_ALLOWED');
    }

    const unknownApi = await invokeRequest(handleRequest, {
      method: 'GET',
      url: '/api/inexistente',
    });
    assert.equal(unknownApi.status, 404);
    assert.equal(unknownApi.json.ok, false);
    assert.equal(unknownApi.json.code, 'NOT_FOUND');

    const unknownRoot = await invokeRequest(handleRequest, {
      method: 'GET',
      url: '/recurso-que-no-existe',
    });
    assert.equal(unknownRoot.status, 404);
    assert.equal(unknownRoot.json.ok, false);
    assert.equal(unknownRoot.json.code, 'NOT_FOUND');
  });
});

test('API rechaza cuerpos vacíos, JSON inválido, arreglos raíz y cargas > 32 KB en /api/ranking', async () => {
  await withTempDir(async (dir) => {
    const config = parseServerConfig(
      {
        SERVE_STATIC: 'false',
        RANKING_FILE_PATH: path.join(dir, 'ranking.json'),
      },
      dir
    );
    const { handleRequest } = createBackendServer(config);

    // Cuerpo vacío
    const emptyRes = await invokeRequest(handleRequest, {
      method: 'POST',
      url: '/api/ranking',
      rawBody: '   ',
    });
    assert.equal(emptyRes.status, 400);
    assert.equal(emptyRes.json.code, 'EMPTY_BODY');

    // JSON mal formado
    const brokenJson = await invokeRequest(handleRequest, {
      method: 'POST',
      url: '/api/ranking',
      rawBody: '{"nombre": "Sofía",',
    });
    assert.equal(brokenJson.status, 400);
    assert.equal(brokenJson.json.code, 'INVALID_JSON');

    // JSON válido pero no es objeto (arreglo y primitivo)
    const arrayBody = await invokeRequest(handleRequest, {
      method: 'POST',
      url: '/api/ranking',
      rawBody: '[1, 2, 3]',
    });
    assert.equal(arrayBody.status, 400);
    assert.equal(arrayBody.json.code, 'INVALID_JSON');

    const primitiveBody = await invokeRequest(handleRequest, {
      method: 'POST',
      url: '/api/ranking',
      rawBody: '"solo texto"',
    });
    assert.equal(primitiveBody.status, 400);
    assert.equal(primitiveBody.json.code, 'INVALID_JSON');

    // Carga mayor al tope de 32 KB de /api/ranking
    const hugeBody = JSON.stringify({
      nombre: 'A'.repeat(40 * 1024),
      juego: 'patrol',
      puntaje: 100,
    });
    const tooLarge = await invokeRequest(handleRequest, {
      method: 'POST',
      url: '/api/ranking',
      rawBody: hugeBody,
    });
    assert.equal(tooLarge.status, 413);
    assert.equal(tooLarge.json.code, 'PAYLOAD_TOO_LARGE');
  });
});

test('GET y POST /api/ranking validan payloads, calculan posiciones, filtran con limit y recuperan JSON corrupto', async () => {
  await withTempDir(async (dir) => {
    const rankingPath = path.join(dir, 'ranking.json');
    const config = parseServerConfig(
      {
        SERVE_STATIC: 'false',
        RANKING_FILE_PATH: rankingPath,
      },
      dir
    );
    const { handleRequest } = createBackendServer(config);

    // 1) Consulta inicial vacía
    const initial = await invokeRequest(handleRequest, { method: 'GET', url: '/api/ranking' });
    assert.equal(initial.status, 200);
    assert.deepEqual(initial.json.entries, []);
    assert.equal(initial.json.total, 0);

    // 2) Validaciones 400
    const invalidCases = [
      { nombre: '   ', juego: 'patrol', puntaje: 500 },
      { nombre: 123, juego: 'patrol', puntaje: 500 },
      { nombre: 'Sofía', juego: 'patrol', puntaje: -1 },
      { nombre: 'Sofía', juego: 'patrol', puntaje: 10_000_001 },
      { nombre: 'Sofía', juego: 'patrol', puntaje: 'no-numero' },
      { nombre: 'Sofía', juego: 'patrol', puntaje: null },
    ];
    for (const payload of invalidCases) {
      const res = await invokeRequest(handleRequest, {
        method: 'POST',
        url: '/api/ranking',
        jsonBody: payload,
      });
      assert.equal(res.status, 400);
      assert.equal(res.json.code, 'INVALID_RANKING_PAYLOAD');
    }

    // 3) Inserción con puntaje numérico en texto decimal y juego por defecto
    const first = await invokeRequest(handleRequest, {
      method: 'POST',
      url: '/api/ranking',
      jsonBody: { nombre: 'Lucía', puntaje: '1499.6' },
    });
    assert.equal(first.status, 201);
    assert.equal(first.json.rankPosition, 1);
    assert.equal(first.json.gameRankPosition, 1);
    assert.equal((first.json.created as { puntaje: number }).puntaje, 1500);
    assert.equal((first.json.created as { juego: string }).juego, DEFAULT_RANKING_GAME_NAME);

    // 4) Inserciones en varios minijuegos para verificar posición global vs por minijuego
    await invokeRequest(handleRequest, {
      method: 'POST',
      url: '/api/ranking',
      jsonBody: { nombre: 'Mateo', juego: 'snowball', puntaje: 3200 },
    });
    const third = await invokeRequest(handleRequest, {
      method: 'POST',
      url: '/api/ranking',
      jsonBody: { nombre: 'Camila', juego: 'gifts', puntaje: 2400 },
    });
    assert.equal(third.status, 201);
    assert.equal(third.json.rankPosition, 2);
    assert.equal(third.json.gameRankPosition, 1);

    await invokeRequest(handleRequest, {
      method: 'POST',
      url: '/api/ranking',
      jsonBody: { nombre: 'Diego', juego: 'snowball', puntaje: 1900 },
    });

    // 5) Filtros y parámetro limit
    const top2 = await invokeRequest(handleRequest, {
      method: 'GET',
      url: '/api/ranking?limit=2',
    });
    assert.equal(top2.status, 200);
    assert.equal(top2.json.total, 2);
    assert.deepEqual(
      (top2.json.entries as Array<{ nombre: string }>).map((e) => e.nombre),
      ['Mateo', 'Camila']
    );

    const snowTop1 = await invokeRequest(handleRequest, {
      method: 'GET',
      url: '/api/ranking?juego=snowball&limit=1',
    });
    assert.equal(snowTop1.status, 200);
    assert.equal(snowTop1.json.total, 1);
    assert.equal((snowTop1.json.entries as Array<{ nombre: string }>)[0].nombre, 'Mateo');

    // limit inválido o negativo no recorta el listado
    const badLimit = await invokeRequest(handleRequest, {
      method: 'GET',
      url: '/api/ranking?limit=-5',
    });
    assert.equal(badLimit.status, 200);
    assert.equal(badLimit.json.total, 4);

    // 6) Recuperación automática ante archivo ranking.json corrupto
    await fs.writeFile(rankingPath, '{json-roto-por-apagon', 'utf8');
    const recovered = await invokeRequest(handleRequest, {
      method: 'GET',
      url: '/api/ranking',
    });
    assert.equal(recovered.status, 200);
    assert.deepEqual(recovered.json.entries, []);

    const dirFiles = await fs.readdir(dir);
    assert.ok(
      dirFiles.some((name) => name.startsWith('ranking.json.corrupt-')),
      'Debe crear respaldo del archivo corrupto'
    );

    // Tras recuperarse, el servidor sigue aceptando nuevos puntajes normalmente
    const afterRecovery = await invokeRequest(handleRequest, {
      method: 'POST',
      url: '/api/ranking',
      jsonBody: { nombre: 'Sofía', juego: 'lanterns', puntaje: 1800 },
    });
    assert.equal(afterRecovery.status, 201);
    assert.equal(afterRecovery.json.rankPosition, 1);
  });
});

test('POST /api/letter-email integrado con SmtpLetterEmailService valida campos, escapa HTML y maneja errores SMTP', async () => {
  await withTempDir(async (dir) => {
    const config = parseServerConfig(
      {
        SERVE_STATIC: 'false',
        RANKING_FILE_PATH: path.join(dir, 'ranking.json'),
        LETTER_MAX_IMAGE_BYTES: '65536', // 64 KB (límite mínimo permitido)
      },
      dir
    );

    const sentMailPayloads: Array<Record<string, unknown>> = [];
    let shouldFailTransport = false;

    const fakeTransporter = {
      async sendMail(mailOptions: Record<string, unknown>) {
        if (shouldFailTransport) {
          throw new Error('Conexión SMTP rechazada');
        }
        sentMailPayloads.push(mailOptions);
        return { messageId: '<smtp-ok-001@kiosco.local>' };
      },
    } as unknown as Transporter;

    const smtpService = new SmtpLetterEmailService(
      {
        host: 'smtp.kiosco.local',
        port: 587,
        secure: false,
        user: 'kiosco@navidad.mx',
        pass: 'secreto',
        from: 'Plan Navidad <kiosco@navidad.mx>',
        replyTo: 'soporte@navidad.mx',
        timeoutMs: 5000,
        tlsRejectUnauthorized: true,
      },
      config.letterMaxImageBytes,
      fakeTransporter
    );

    const { handleRequest } = createBackendServer(config, {
      emailService: smtpService,
    });

    // 1) Éxito usando alias `email` y `letter.name` con caracteres HTML que deben escaparse
    const okRes = await invokeRequest(handleRequest, {
      method: 'POST',
      url: '/api/letter-email',
      jsonBody: {
        email: '  FAMILIA@Correo.MX ',
        folio: 'pn3e-2026-9090',
        letter: { name: '<b>Sofía & Mateo</b>' },
        textBody: 'Querido Santa:\n<script>alert("x")</script>',
        imageDataUrl: VALID_PNG_DATA_URL,
      },
    });
    assert.equal(okRes.status, 200);
    assert.equal(okRes.json.ok, true);
    assert.equal(okRes.json.messageId, '<smtp-ok-001@kiosco.local>');
    assert.equal(okRes.json.to, 'familia@correo.mx');
    assert.equal(okRes.json.folio, 'PN3E-2026-9090');

    assert.equal(sentMailPayloads.length, 1);
    const mail = sentMailPayloads[0];
    assert.equal(mail.from, 'Plan Navidad <kiosco@navidad.mx>');
    assert.equal(mail.replyTo, 'soporte@navidad.mx');
    assert.equal(mail.to, 'familia@correo.mx');
    assert.ok(String(mail.html).includes('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;'));
    assert.ok(!String(mail.html).includes('<script>'));
    assert.ok(String(mail.html).includes('&lt;b&gt;Sofía &amp; Mateo&lt;/b&gt;'));
    const attachments = mail.attachments as Array<{
      filename: string;
      content: Buffer;
      contentType: string;
    }>;
    assert.equal(attachments.length, 1);
    assert.equal(attachments[0].contentType, 'image/png');
    assert.ok(attachments[0].filename.endsWith('.png'));
    assert.ok(Buffer.isBuffer(attachments[0].content));

    // 2) Correo inválido -> 400 INVALID_EMAIL
    const badEmail = await invokeRequest(handleRequest, {
      method: 'POST',
      url: '/api/letter-email',
      jsonBody: {
        to: 'correo-invalido',
        imageDataUrl: VALID_PNG_DATA_URL,
      },
    });
    assert.equal(badEmail.status, 400);
    assert.equal(badEmail.json.code, 'INVALID_EMAIL');

    // 3) Imagen faltante o no PNG -> 400 INVALID_IMAGE
    const badImage = await invokeRequest(handleRequest, {
      method: 'POST',
      url: '/api/letter-email',
      jsonBody: {
        to: 'familia@correo.mx',
        imageDataUrl: 'data:text/plain;base64,SG9sYQ==',
      },
    });
    assert.equal(badImage.status, 400);
    assert.equal(badImage.json.code, 'INVALID_IMAGE');

    // 4) Imagen PNG que rebasa el tope de 64 KB -> 413 IMAGE_TOO_LARGE
    const hugePng = buildSizedPngDataUrl(70 * 1024);
    const tooBigImage = await invokeRequest(handleRequest, {
      method: 'POST',
      url: '/api/letter-email',
      jsonBody: {
        to: 'familia@correo.mx',
        imageDataUrl: hugePng,
      },
    });
    assert.equal(tooBigImage.status, 413);
    assert.equal(tooBigImage.json.code, 'IMAGE_TOO_LARGE');

    // 5) Error de transporte SMTP -> 502 SMTP_SEND_FAILED
    shouldFailTransport = true;
    const smtpFail = await invokeRequest(handleRequest, {
      method: 'POST',
      url: '/api/letter-email',
      jsonBody: {
        to: 'familia@correo.mx',
        imageDataUrl: VALID_PNG_DATA_URL,
      },
    });
    assert.equal(smtpFail.status, 502);
    assert.equal(smtpFail.json.code, 'SMTP_SEND_FAILED');
    assert.match(String(smtpFail.json.error), /Conexión SMTP rechazada/);
  });
});

test('POST /api/letter-qr cubre modo presigned, límites de imagen y fallos 502 de S3/QR', async () => {
  await withTempDir(async (dir) => {
    const config = parseServerConfig(
      {
        SERVE_STATIC: 'false',
        RANKING_FILE_PATH: path.join(dir, 'ranking.json'),
        LETTER_MAX_IMAGE_BYTES: '65536',
      },
      dir
    );

    let failPutObject = false;
    const s3Storage = new S3LetterStorage(
      {
        endpoint: 'http://127.0.0.1:9000',
        region: 'us-east-1',
        bucket: 'cartas-privadas',
        accessKeyId: 'k',
        secretAccessKey: 's',
        keyPrefix: 'cartas/2026',
        forcePathStyle: true,
        publicBaseUrl: '',
        urlMode: 'presigned',
        presignedTtlSeconds: 1800,
        objectAcl: '',
      },
      {
        putObject: async () => {
          if (failPutObject) {
            throw new Error('Bucket no disponible');
          }
          return {};
        },
        signGetObject: async (cmd) =>
          `https://s3.kiosco.local/cartas-privadas/${cmd.input.Key}?X-Amz-Expires=1800`,
        now: () => new Date('2026-12-17T10:00:00.000Z'),
      }
    );

    let failQr = false;
    const { handleRequest } = createBackendServer(config, {
      letterStorage: s3Storage,
      qrGenerator: async (url) => {
        if (failQr) {
          throw new Error('Fallo al codificar QR');
        }
        return generateLetterQrDataUrl(url);
      },
    });

    // 1) Éxito en modo presigned con QR PNG real
    const okQr = await invokeRequest(handleRequest, {
      method: 'POST',
      url: '/api/letter-qr',
      jsonBody: {
        folio: 'pn3e-2026-5555',
        childName: 'Mateo',
        imageDataUrl: VALID_PNG_DATA_URL,
      },
    });
    assert.equal(okQr.status, 201);
    assert.equal(okQr.json.ok, true);
    assert.equal(okQr.json.folio, 'PN3E-2026-5555');
    assert.equal(okQr.json.urlMode, 'presigned');
    assert.equal(okQr.json.expiresInSeconds, 1800);
    assert.equal(okQr.json.expiresAtIso, '2026-12-17T10:30:00.000Z');
    assert.match(String(okQr.json.imageUrl), /X-Amz-Expires=1800/);
    assert.ok(String(okQr.json.qrDataUrl).startsWith('data:image/png;base64,'));

    // 2) Falta imageDataUrl -> 400 INVALID_IMAGE
    const missingImg = await invokeRequest(handleRequest, {
      method: 'POST',
      url: '/api/letter-qr',
      jsonBody: { folio: 'PN3E-2026-5555' },
    });
    assert.equal(missingImg.status, 400);
    assert.equal(missingImg.json.code, 'INVALID_IMAGE');

    // 3) PNG excede LETTER_MAX_IMAGE_BYTES -> 413 IMAGE_TOO_LARGE
    const bigPng = buildSizedPngDataUrl(70 * 1024);
    const oversized = await invokeRequest(handleRequest, {
      method: 'POST',
      url: '/api/letter-qr',
      jsonBody: { folio: 'PN3E-2026-5555', imageDataUrl: bigPng },
    });
    assert.equal(oversized.status, 413);
    assert.equal(oversized.json.code, 'IMAGE_TOO_LARGE');

    // 4) Error al subir a S3 -> 502 S3_UPLOAD_FAILED
    failPutObject = true;
    const s3Fail = await invokeRequest(handleRequest, {
      method: 'POST',
      url: '/api/letter-qr',
      jsonBody: { folio: 'PN3E-2026-5555', imageDataUrl: VALID_PNG_DATA_URL },
    });
    assert.equal(s3Fail.status, 502);
    assert.equal(s3Fail.json.code, 'S3_UPLOAD_FAILED');
    assert.match(String(s3Fail.json.error), /Bucket no disponible/);

    // 5) Error al generar QR tras subida -> 502 S3_UPLOAD_FAILED
    failPutObject = false;
    failQr = true;
    const qrFail = await invokeRequest(handleRequest, {
      method: 'POST',
      url: '/api/letter-qr',
      jsonBody: { folio: 'PN3E-2026-5555', imageDataUrl: VALID_PNG_DATA_URL },
    });
    assert.equal(qrFail.status, 502);
    assert.equal(qrFail.json.code, 'S3_UPLOAD_FAILED');

    // 6) generateLetterQrDataUrl rechaza URLs vacías
    await assert.rejects(() => generateLetterQrDataUrl('   '), /URL de destino/);
  });
});

test('Servidor captura excepciones inesperadas y responde 500 INTERNAL_SERVER_ERROR', async () => {
  await withTempDir(async (dir) => {
    const config = parseServerConfig(
      {
        SERVE_STATIC: 'false',
        RANKING_FILE_PATH: path.join(dir, 'ranking.json'),
      },
      dir
    );

    const brokenStore = new RankingStore(config.rankingFilePath);
    brokenStore.list = async () => {
      throw new Error('Fallo de E/S simulado');
    };

    const { handleRequest } = createBackendServer(config, {
      rankingStore: brokenStore,
    });

    const res = await invokeRequest(handleRequest, {
      method: 'GET',
      url: '/api/ranking',
    });
    assert.equal(res.status, 500);
    assert.equal(res.json.ok, false);
    assert.equal(res.json.code, 'INTERNAL_SERVER_ERROR');
    assert.equal(res.json.error, 'Fallo de E/S simulado');
  });
});

test('Servidor estático SPA sirve index.html, cache inmutable en assets, HEAD, Range 206/416 y bloquea path traversal', async () => {
  await withTempDir(async (dir) => {
    const distDir = path.join(dir, 'dist');
    const assetsDir = path.join(distDir, 'assets');
    await fs.mkdir(assetsDir, { recursive: true });

    await fs.writeFile(path.join(distDir, 'index.html'), '<!doctype html><html>OK</html>', 'utf8');
    await fs.writeFile(path.join(assetsDir, 'app.js'), 'console.log("pn3e");', 'utf8');
    await fs.writeFile(path.join(distDir, 'intro.mp4'), '0123456789', 'utf8');
    await fs.writeFile(path.join(dir, 'secreto.txt'), 'NO_EXPONER', 'utf8');

    const config = parseServerConfig(
      {
        SERVE_STATIC: 'true',
        STATIC_DIR: distDir,
        RANKING_FILE_PATH: path.join(dir, 'ranking.json'),
      },
      dir
    );
    const { handleRequest } = createBackendServer(config);

    // 1) Raíz sirve index.html con Cache-Control no-cache
    const rootRes = await invokeRequest(handleRequest, { method: 'GET', url: '/' });
    assert.equal(rootRes.status, 200);
    assert.equal(rootRes.headers['content-type'], 'text/html; charset=utf-8');
    assert.equal(rootRes.headers['cache-control'], 'no-cache');
    assert.equal(rootRes.text, '<!doctype html><html>OK</html>');

    // 2) Respaldo SPA para ruta sin extensión
    const spaRes = await invokeRequest(handleRequest, { method: 'GET', url: '/minijuegos' });
    assert.equal(spaRes.status, 200);
    assert.equal(spaRes.text, '<!doctype html><html>OK</html>');

    // 3) Asset con hash en /assets/ usa caché inmutable de 1 año
    const assetRes = await invokeRequest(handleRequest, { method: 'GET', url: '/assets/app.js' });
    assert.equal(assetRes.status, 200);
    assert.equal(assetRes.headers['content-type'], 'application/javascript; charset=utf-8');
    assert.equal(assetRes.headers['cache-control'], 'public, max-age=31536000, immutable');
    assert.equal(assetRes.text, 'console.log("pn3e");');

    // 4) HEAD devuelve encabezados sin cuerpo
    const headRes = await invokeRequest(handleRequest, { method: 'HEAD', url: '/intro.mp4' });
    assert.equal(headRes.status, 200);
    assert.equal(headRes.headers['content-type'], 'video/mp4');
    assert.equal(headRes.headers['content-length'], '10');
    assert.equal(headRes.rawBuffer.length, 0);

    // 5) Solicitud parcial Range válida -> 206 Partial Content
    const rangeOk = await invokeRequest(handleRequest, {
      method: 'GET',
      url: '/intro.mp4',
      headers: { range: 'bytes=2-5' },
    });
    assert.equal(rangeOk.status, 206);
    assert.equal(rangeOk.headers['content-range'], 'bytes 2-5/10');
    assert.equal(rangeOk.headers['content-length'], '4');
    assert.equal(rangeOk.text, '2345');

    // 6) Solicitud Range fuera de rango -> 416
    const rangeBad = await invokeRequest(handleRequest, {
      method: 'GET',
      url: '/intro.mp4',
      headers: { range: 'bytes=50-80' },
    });
    assert.equal(rangeBad.status, 416);
    assert.equal(rangeBad.headers['content-range'], 'bytes */10');

    // 7) Intento de path traversal fuera de dist/ es rechazado con 404
    const traversal = await invokeRequest(handleRequest, {
      method: 'GET',
      url: '/%2e%2e/secreto.txt',
    });
    assert.equal(traversal.status, 404);
    assert.equal(traversal.json.code, 'NOT_FOUND');
  });
});

/** Perfiles de navegador para simular experiencia de uso real en escritorio y móvil. */
type DeviceProfile = 'desktop' | 'mobile-ios' | 'mobile-android';

const DEVICE_HEADERS: Record<DeviceProfile, Record<string, string>> = {
  desktop: {
    'user-agent':
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'sec-ch-ua-mobile': '?0',
    'sec-ch-ua-platform': '"macOS"',
  },
  'mobile-ios': {
    'user-agent':
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
    'sec-ch-ua-mobile': '?1',
    'sec-ch-ua-platform': '"iOS"',
  },
  'mobile-android': {
    'user-agent':
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
    'sec-ch-ua-mobile': '?1',
    'sec-ch-ua-platform': '"Android"',
  },
};

/**
 * Construye un adaptador `fetch` en memoria que enruta llamadas del cliente hacia `handleRequest`
 * inyectando encabezados realistas de escritorio o dispositivo móvil.
 */
function createDeviceFetch(
  handleRequest: (req: IncomingMessage, res: ServerResponse) => Promise<void>,
  profile: DeviceProfile,
  auditLog?: Array<{ profile: DeviceProfile; method: string; url: string; status: number }>
): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const rawUrl =
      typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const parsedUrl = new URL(rawUrl, 'http://localhost:3001');
    const urlPath = `${parsedUrl.pathname}${parsedUrl.search}`;
    const method = (init?.method ?? 'GET').toUpperCase();

    const extraHeaders: Record<string, string> = { ...DEVICE_HEADERS[profile] };
    if (init?.headers) {
      const h = new Headers(init.headers);
      h.forEach((value, key) => {
        extraHeaders[key.toLowerCase()] = value;
      });
    }

    const rawBody =
      typeof init?.body === 'string'
        ? init.body
        : init?.body instanceof Uint8Array
          ? Buffer.from(init.body)
          : undefined;

    const apiRes = await invokeRequest(handleRequest, {
      method,
      url: urlPath,
      rawBody,
      headers: extraHeaders,
    });

    auditLog?.push({ profile, method, url: urlPath, status: apiRes.status });

    // `Response` prohíbe cuerpo en estatus 204/304
    const responseBody = apiRes.status === 204 ? null : new Uint8Array(apiRes.rawBuffer);
    return new Response(responseBody, {
      status: apiRes.status,
      headers: apiRes.headers,
    });
  }) as typeof fetch;
}

/** Ejecuta un bloque simulando un entorno de navegador (window.localStorage + globalThis.fetch) aislado. */
async function withBrowserClientEnv(
  fetchImpl: typeof fetch,
  run: (storage: Map<string, string>) => Promise<void>
): Promise<void> {
  const storage = new Map<string, string>();
  const originalFetch = globalThis.fetch;
  const originalWindow = (globalThis as { window?: unknown }).window;

  const mockWindow = {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storage.set(key, String(value));
      },
      removeItem: (key: string) => {
        storage.delete(key);
      },
      clear: () => {
        storage.clear();
      },
    },
  };

  globalThis.fetch = fetchImpl;
  (globalThis as { window?: unknown }).window = mockWindow;
  try {
    await run(storage);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = originalWindow;
    }
  }
}

/** Crea un resumen realista de entrega de carta navideña para pruebas de experiencia completa. */
function buildSampleDeliverySummary(overrides: Partial<LetterDeliverySummary> = {}): LetterDeliverySummary {
  return {
    folio: 'PN3E-2026-4821',
    letter: {
      name: 'Sofía Martínez',
      age: 8,
      wish: 'Quiero un telescopio para ver las estrellas con mi familia.',
      signatureDataUrl: VALID_PNG_DATA_URL,
      createdAt: '2026-12-17T10:00:00.000Z',
    },
    elapsedTimeLabel: '01:42',
    characterName: 'Teniente Victoria',
    vehicleName: 'Cheyenne Táctico 3308031',
    deliveredAtIso: '2026-12-17T10:05:00.000Z',
    ...overrides,
  };
}

test('Experiencia en escritorio (Kiosco): SPA, salud, envío de carta por correo/QR y ranking sincronizado', async () => {
  await withTempDir(async (dir) => {
    const distDir = path.join(dir, 'dist');
    await fs.mkdir(distDir, { recursive: true });
    await fs.writeFile(
      path.join(distDir, 'index.html'),
      '<!doctype html><html lang="es"><head><meta name="viewport" content="width=device-width, initial-scale=1.0" /></head><body><main id="game-shell"></main></body></html>',
      'utf8'
    );

    const rankingPath = path.join(dir, 'ranking.json');
    const config = parseServerConfig(
      {
        SERVE_STATIC: 'true',
        STATIC_DIR: distDir,
        RANKING_FILE_PATH: rankingPath,
      },
      dir
    );

    const sentMails: Array<Record<string, unknown>> = [];
    const smtpService = new SmtpLetterEmailService(
      {
        host: 'smtp.kiosco.local',
        port: 587,
        secure: false,
        user: 'kiosco@navidad.mx',
        pass: 'secret',
        from: 'Plan Navidad <kiosco@navidad.mx>',
        replyTo: '',
        timeoutMs: 5000,
        tlsRejectUnauthorized: true,
      },
      config.letterMaxImageBytes,
      {
        async sendMail(options: Record<string, unknown>) {
          sentMails.push(options);
          return { messageId: '<desktop-kiosk-01@navidad.mx>' };
        },
      } as unknown as Transporter
    );

    const s3Storage = new S3LetterStorage(
      {
        endpoint: 'https://r2.navidad.mx',
        region: 'auto',
        bucket: 'cartas-kiosco',
        accessKeyId: 'k',
        secretAccessKey: 's',
        keyPrefix: 'cartas/2026',
        forcePathStyle: false,
        publicBaseUrl: 'https://cdn.navidad.mx',
        urlMode: 'public',
        presignedTtlSeconds: 3600,
        objectAcl: '',
      },
      {
        putObject: async () => ({}),
        signGetObject: async () => {
          throw new Error('No debe firmar en modo CDN público');
        },
        now: () => new Date('2026-12-17T11:00:00.000Z'),
      }
    );

    const { handleRequest } = createBackendServer(config, {
      emailService: smtpService,
      letterStorage: s3Storage,
    });

    const auditLog: Array<{ profile: DeviceProfile; method: string; url: string; status: number }> = [];
    const desktopFetch = createDeviceFetch(handleRequest, 'desktop', auditLog);

    // 1) Navegador de escritorio carga SPA y consulta /api/health
    const pageRes = await desktopFetch('/');
    assert.equal(pageRes.status, 200);
    assert.match(await pageRes.text(), /id="game-shell"/);

    const healthRes = await desktopFetch('/api/health');
    const healthJson = (await healthRes.json()) as {
      ok: boolean;
      capabilities: { ranking: boolean; email: boolean; qrS3: boolean };
    };
    assert.equal(healthRes.status, 200);
    assert.deepEqual(healthJson.capabilities, { ranking: true, email: true, qrS3: true });

    // 2) Flujo Ruta Completa en kiosco: entrega de carta por correo + generación de QR para la familia
    const summary = buildSampleDeliverySummary();
    const emailResult = await sendLetterByEmail(
      {
        email: 'papa.kiosco@correo.mx',
        summary,
        imageDataUrl: VALID_PNG_DATA_URL,
      },
      desktopFetch
    );
    assert.equal(emailResult.ok, true);
    assert.equal(emailResult.mode, 'api');
    assert.equal(sentMails.length, 1);
    assert.equal(sentMails[0].to, 'papa.kiosco@correo.mx');

    const qrResult = await generateLetterQr(
      {
        summary,
        imageDataUrl: VALID_PNG_DATA_URL,
      },
      desktopFetch
    );
    assert.equal(qrResult.ok, true);
    if (qrResult.ok) {
      assert.ok(qrResult.qrDataUrl.startsWith('data:image/png;base64,'));
      assert.ok(qrResult.imageUrl.startsWith('https://cdn.navidad.mx/cartas/2026/'));
      assert.match(formatQrExpirationLabel(qrResult.expiresInSeconds), /cámara de tu celular/i);
    }

    // 3) Flujo Ruta Exprés en escritorio: enviar puntaje y consultar tabla global desde cliente
    await withBrowserClientEnv(desktopFetch, async () => {
      const submitted = await submitRankingScore({
        nombre: 'Sofía Escritorio',
        juego: 'snowball',
        puntaje: 2950,
      });
      assert.equal(submitted.syncedToApi, true);
      assert.equal(submitted.rankPosition, 1);
      assert.equal(submitted.gameRankPosition, 1);

      const list = await fetchRankingEntries();
      assert.equal(list.length, 1);
      assert.equal(list[0].nombre, 'Sofía Escritorio');
      assert.equal(list[0].juego, 'Patrulla de Bolas de Nieve');
      assert.equal(list[0].puntaje, 2950);
    });

    // Verifica que ranking.json no contiene datos privados de la carta
    const diskText = await fs.readFile(rankingPath, 'utf8');
    assert.equal(diskText.includes('telescopio'), false);
    assert.ok(auditLog.every((entry) => entry.profile === 'desktop'));
  });
});

test('Experiencia en móvil (iOS Safari y Android Chrome): Range 0-1 de video, descarga QR móvil, correo y ranking', async () => {
  await withTempDir(async (dir) => {
    const distDir = path.join(dir, 'dist');
    await fs.mkdir(distDir, { recursive: true });
    await fs.writeFile(path.join(distDir, 'index.html'), '<!doctype html><html>SPA Móvil</html>', 'utf8');
    await fs.writeFile(path.join(distDir, 'intro.mp4'), 'ABCDEFGHIJKLMNOP', 'utf8');

    const config = parseServerConfig(
      {
        SERVE_STATIC: 'true',
        STATIC_DIR: distDir,
        RANKING_FILE_PATH: path.join(dir, 'ranking.json'),
      },
      dir
    );

    const capturedPut: PutObjectCommand[] = [];
    const capturedGet: GetObjectCommand[] = [];

    const s3Storage = new S3LetterStorage(
      {
        endpoint: 'http://127.0.0.1:9000',
        region: 'us-east-1',
        bucket: 'cartas-movil',
        accessKeyId: 'k',
        secretAccessKey: 's',
        keyPrefix: 'cartas/2026',
        forcePathStyle: true,
        publicBaseUrl: '',
        urlMode: 'presigned',
        presignedTtlSeconds: 7200,
        objectAcl: '',
      },
      {
        putObject: async (cmd) => {
          capturedPut.push(cmd);
          return {};
        },
        signGetObject: async (cmd) => {
          capturedGet.push(cmd);
          return `https://s3.navidad.mx/cartas-movil/${cmd.input.Key}?X-Amz-Expires=7200`;
        },
        now: () => new Date('2026-12-17T12:00:00.000Z'),
      }
    );

    const smtpService = new SmtpLetterEmailService(
      {
        host: 'smtp.kiosco.local',
        port: 465,
        secure: true,
        user: 'kiosco@navidad.mx',
        pass: 'secret',
        from: 'Plan Navidad <kiosco@navidad.mx>',
        replyTo: '',
        timeoutMs: 5000,
        tlsRejectUnauthorized: true,
      },
      config.letterMaxImageBytes,
      {
        async sendMail() {
          return { messageId: '<mobile-mail-01@navidad.mx>' };
        },
      } as unknown as Transporter
    );

    const { handleRequest } = createBackendServer(config, {
      letterStorage: s3Storage,
      emailService: smtpService,
    });

    const iosFetch = createDeviceFetch(handleRequest, 'mobile-ios');
    const androidFetch = createDeviceFetch(handleRequest, 'mobile-android');
    const desktopFetch = createDeviceFetch(handleRequest, 'desktop');

    // 1) iOS Safari siempre sondea `Range: bytes=0-1` antes de reproducir video MP4 en móvil
    const iosProbe = await iosFetch('/intro.mp4', {
      headers: { Range: 'bytes=0-1' },
    });
    assert.equal(iosProbe.status, 206);
    assert.equal(iosProbe.headers.get('accept-ranges'), 'bytes');
    assert.equal(iosProbe.headers.get('content-type'), 'video/mp4');
    assert.equal(iosProbe.headers.get('content-range'), 'bytes 0-1/16');
    assert.equal(iosProbe.headers.get('content-length'), '2');
    assert.equal(await iosProbe.text(), 'AB');

    // Segundo fragmento de streaming móvil tras aceptar byte-ranges
    const iosChunk = await iosFetch('/intro.mp4', {
      headers: { Range: 'bytes=2-7' },
    });
    assert.equal(iosChunk.status, 206);
    assert.equal(iosChunk.headers.get('content-range'), 'bytes 2-7/16');
    assert.equal(await iosChunk.text(), 'CDEFGH');

    // 2) Puente Kiosco Escritorio -> Escaneo QR en celular: encabezados inline PNG para guardar en iOS/Android
    const summary = buildSampleDeliverySummary({ folio: 'PN3E-2026-7310' });
    const qrResult = await generateLetterQr(
      {
        summary,
        imageDataUrl: VALID_PNG_DATA_URL,
      },
      desktopFetch
    );
    assert.equal(qrResult.ok, true);
    if (qrResult.ok) {
      assert.equal(qrResult.expiresInSeconds, 7200);
      assert.equal(formatQrExpirationLabel(qrResult.expiresInSeconds), 'Enlace temporal disponible por 2 horas.');
      assert.equal(capturedPut.length, 1);
      assert.equal(capturedPut[0].input.ContentType, 'image/png');
      assert.match(
        String(capturedPut[0].input.ContentDisposition),
        /^inline; filename="carta-navidad-sofia-martinez-PN3E-2026-7310\.png"$/
      );
      assert.equal(capturedGet.length, 1);
      assert.equal(capturedGet[0].input.ResponseContentType, 'image/png');
      assert.match(String(capturedGet[0].input.ResponseContentDisposition), /^inline; filename="/);
    }

    // 3) Android Chrome navega SPA, registra puntaje táctil y envía carta por correo
    const mobileSpa = await androidFetch('/minijuegos');
    assert.equal(mobileSpa.status, 200);
    assert.equal(await mobileSpa.text(), '<!doctype html><html>SPA Móvil</html>');

    await withBrowserClientEnv(androidFetch, async () => {
      const mobileScore = await submitRankingScore({
        nombre: 'Mateo Móvil',
        juego: 'gifts',
        puntaje: 2180,
      });
      assert.equal(mobileScore.syncedToApi, true);
      assert.equal(mobileScore.rankPosition, 1);

      const mobileEmail = await sendLetterByEmail(
        {
          email: 'mama.movil@correo.mx',
          summary,
          imageDataUrl: VALID_PNG_DATA_URL,
        },
        androidFetch
      );
      assert.equal(mobileEmail.ok, true);
      assert.equal(mobileEmail.mode, 'api');
    });

    // Consulta filtrada desde iOS Safari refleja el puntaje registrado desde Android
    const filteredRes = await iosFetch('/api/ranking?juego=gifts&limit=5');
    assert.equal(filteredRes.status, 200);
    const filteredJson = (await filteredRes.json()) as {
      entries: Array<{ nombre: string; juego: string; puntaje: number }>;
    };
    assert.equal(filteredJson.entries.length, 1);
    assert.equal(filteredJson.entries[0].nombre, 'Mateo Móvil');
    assert.equal(filteredJson.entries[0].juego, 'Taller Exprés de Regalos');
  });
});

test('Degradación sin SMTP/S3 y concurrencia multi-dispositivo entre Escritorio y Móvil', async () => {
  await withTempDir(async (dir) => {
    const config = parseServerConfig(
      {
        SERVE_STATIC: 'false',
        RANKING_FILE_PATH: path.join(dir, 'ranking.json'),
      },
      dir
    );
    // Sin SMTP ni S3 configurados para comprobar respaldos amigables en kiosco y móvil
    const { handleRequest } = createBackendServer(config);

    const desktopFetch = createDeviceFetch(handleRequest, 'desktop');
    const mobileFetch = createDeviceFetch(handleRequest, 'mobile-ios');
    const summary = buildSampleDeliverySummary();

    // 1) Sin SMTP: tanto escritorio como móvil degradan a `mailto-fallback` sin bloquear el cierre
    const desktopMailFallback = await sendLetterByEmail(
      { email: 'familia@correo.mx', summary, imageDataUrl: VALID_PNG_DATA_URL },
      desktopFetch
    );
    assert.equal(desktopMailFallback.ok, false);
    assert.equal(desktopMailFallback.mode, 'mailto-fallback');
    assert.ok(desktopMailFallback.mailtoUrl?.startsWith('mailto:familia%40correo.mx?'));

    // 2) Sin S3: móvil recibe `unavailable` controlado con mensaje guía
    const mobileQrFallback = await generateLetterQr(
      { summary, imageDataUrl: VALID_PNG_DATA_URL },
      mobileFetch
    );
    assert.equal(mobileQrFallback.ok, false);
    if (!mobileQrFallback.ok) {
      assert.equal(mobileQrFallback.reason, 'unavailable');
    }

    // 3) Escrituras simultáneas al ranking desde 2 kioscos de escritorio y 2 teléfonos móviles
    const responses = await Promise.all([
      desktopFetch('/api/ranking', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nombre: 'Kiosco 1', juego: 'patrol', puntaje: 1750 }),
      }),
      mobileFetch('/api/ranking', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nombre: 'iPhone 1', juego: 'snowball', puntaje: 3100 }),
      }),
      desktopFetch('/api/ranking', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nombre: 'Kiosco 2', juego: 'lanterns', puntaje: 2600 }),
      }),
      mobileFetch('/api/ranking', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nombre: 'Android 1', juego: 'gifts', puntaje: 2250 }),
      }),
    ]);

    for (const res of responses) {
      assert.equal(res.status, 201);
    }

    const finalBoard = (await (await desktopFetch('/api/ranking')).json()) as {
      entries: Array<{ nombre: string; puntaje: number }>;
      total: number;
    };
    assert.equal(finalBoard.total, 4);
    assert.deepEqual(
      finalBoard.entries.map((e) => e.puntaje),
      [3100, 2600, 2250, 1750]
    );
  });
});

test('Contrato de experiencia Móvil y Escritorio: viewport, escalado FIT, firma táctil y monitor de inactividad', async () => {
  const [indexHtml, mainTs, styleCss, idleMonitorTs] = await Promise.all([
    fs.readFile(path.join(PROJECT_ROOT_DIR, 'index.html'), 'utf8'),
    fs.readFile(path.join(PROJECT_ROOT_DIR, 'src/main.ts'), 'utf8'),
    fs.readFile(path.join(PROJECT_ROOT_DIR, 'src/style.css'), 'utf8'),
    fs.readFile(path.join(PROJECT_ROOT_DIR, 'src/kiosk/idleMonitor.ts'), 'utf8'),
  ]);

  // Viewport móvil responsivo en index.html
  assert.match(indexHtml, /<meta\s+name="viewport"\s+content="width=device-width,\s*initial-scale=1\.0"\s*\/?>/);

  // Lienzo 1280x720 escalado con Phaser.Scale.FIT y centrado para monitores de escritorio y pantallas móviles
  assert.match(mainTs, /width:\s*1280/);
  assert.match(mainTs, /height:\s*720/);
  assert.match(mainTs, /Phaser\.Scale\.FIT/);
  assert.match(mainTs, /Phaser\.Scale\.CENTER_BOTH/);

  // Firma táctil en móvil bloquea scroll/zoom del navegador (`touch-action: none`)
  assert.match(styleCss, /\.letter-signature-canvas[\s\S]*?touch-action:\s*none;/);
  // Inputs editables habilitan selección de texto tanto en teclado de escritorio como teclado virtual móvil
  assert.match(styleCss, /\.letter-input[\s\S]*?user-select:\s*text;/);

  // Monitor de inactividad escucha eventos de escritorio (ratón/teclado/rueda) y táctiles de móvil (`touchstart`)
  assert.match(idleMonitorTs, /'pointerdown'/);
  assert.match(idleMonitorTs, /'keydown'/);
  assert.match(idleMonitorTs, /'wheel'/);
  assert.match(idleMonitorTs, /'touchstart'/);
});
