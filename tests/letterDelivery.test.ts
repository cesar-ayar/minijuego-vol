import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLetterEmailDraft,
  buildLetterFileName,
  escapeHtml,
  formatQrExpirationLabel,
  generateLetterQr,
  sendLetterByEmail,
  validateRecipientEmail,
  type LetterDeliverySummary,
} from '../src/rules/letterDelivery.ts';

const SAMPLE_SUMMARY: LetterDeliverySummary = {
  folio: 'PN3E-2026-4821',
  letter: {
    name: 'Sofía Martínez',
    age: 8,
    wish: 'Quiero una bicicleta roja y salud para mi familia.',
    signatureDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    createdAt: '2026-12-09T16:30:00.000Z',
  },
  elapsedTimeLabel: '01:42',
  characterName: 'Sargento Victoria',
  vehicleName: 'Pick-up Cheyenne',
  deliveredAtIso: '2026-12-09T16:40:00.000Z',
};

test('validateRecipientEmail acepta correos válidos y rechaza vacíos o mal formados', () => {
  const valid = validateRecipientEmail('  Familia.Navidad@Correo.MX  ');
  assert.equal(valid.valid, true);
  assert.equal(valid.normalizedEmail, 'familia.navidad@correo.mx');
  assert.equal(valid.errorMessage, '');

  const empty = validateRecipientEmail('   ');
  assert.equal(empty.valid, false);
  assert.match(empty.errorMessage, /correo/i);

  const broken = validateRecipientEmail('sin-arroba.com');
  assert.equal(broken.valid, false);
  assert.match(broken.errorMessage, /correo/i);
});

test('buildLetterFileName normaliza acentos y genera un nombre PNG seguro con folio', () => {
  assert.equal(
    buildLetterFileName('Sofía Ñ. Martínez!', 'PN3E-2026-4821'),
    'carta-navidad-sofia-n-martinez-PN3E-2026-4821.png'
  );
  assert.equal(
    buildLetterFileName(null, 'PN3E-2026-0001'),
    'carta-navidad-recluta-PN3E-2026-0001.png'
  );
});

test('escapeHtml neutraliza etiquetas HTML en nombre y deseo del niño', () => {
  assert.equal(
    escapeHtml('<script>"hola" & \'adios\'</script>'),
    '&lt;script&gt;&quot;hola&quot; &amp; &#39;adios&#39;&lt;/script&gt;'
  );
});

test('buildLetterEmailDraft incluye folio, datos del niño y enlace mailto válido', () => {
  const draft = buildLetterEmailDraft('familia@correo.com', SAMPLE_SUMMARY);
  assert.equal(draft.to, 'familia@correo.com');
  assert.match(draft.subject, /PN3E-2026-4821/);
  assert.match(draft.textBody, /Sofía Martínez \(8 años\)/);
  assert.match(draft.textBody, /bicicleta roja/);
  assert.match(draft.textBody, /Pick-up Cheyenne/);
  assert.ok(draft.mailtoUrl.startsWith('mailto:familia%40correo.com?subject='));
});

test('sendLetterByEmail usa API cuando responde 200 y activa respaldo mailto si la API no existe', async () => {
  // Caso 1: API responde correctamente
  let receivedBody = '';
  const okFetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
    receivedBody = String(init?.body ?? '');
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }) as typeof fetch;

  const apiResult = await sendLetterByEmail(
    {
      email: 'familia@correo.com',
      summary: SAMPLE_SUMMARY,
      imageDataUrl: 'data:image/png;base64,AAA',
    },
    okFetch
  );
  assert.equal(apiResult.ok, true);
  assert.equal(apiResult.mode, 'api');
  assert.match(receivedBody, /PN3E-2026-4821/);

  // Caso 2: API devuelve 404 -> activa respaldo mailto sin lanzar error
  const notFoundFetch = (async () => new Response('Not Found', { status: 404 })) as typeof fetch;
  const fallbackResult = await sendLetterByEmail(
    {
      email: 'familia@correo.com',
      summary: SAMPLE_SUMMARY,
      imageDataUrl: 'data:image/png;base64,AAA',
    },
    notFoundFetch
  );
  assert.equal(fallbackResult.ok, false);
  assert.equal(fallbackResult.mode, 'mailto-fallback');
  assert.ok(fallbackResult.mailtoUrl?.startsWith('mailto:'));
});

test('formatQrExpirationLabel formatea vigencias en minutos, horas, días o enlace permanente', () => {
  assert.match(formatQrExpirationLabel(null), /cámara/i);
  assert.match(formatQrExpirationLabel(900), /15 min/i);
  assert.match(formatQrExpirationLabel(7200), /2 horas/i);
  assert.match(formatQrExpirationLabel(86_400), /1 día/i);
  assert.match(formatQrExpirationLabel(259_200), /3 días/i);
});

test('generateLetterQr devuelve QR válido cuando responde la API y degrada limpiamente ante 503', async () => {
  const okFetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
    const parsed = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    assert.equal(parsed.folio, 'PN3E-2026-4821');
    assert.equal(parsed.childName, 'Sofía Martínez');
    return new Response(
      JSON.stringify({
        ok: true,
        qrDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
        imageUrl: 'https://cdn.ejemplo.com/cartas/2026/PN3E-2026-4821.png',
        fileName: 'carta-navidad-sofia-martinez-PN3E-2026-4821.png',
        expiresInSeconds: 86_400,
        expiresAtIso: '2026-12-16T16:40:00.000Z',
      }),
      { status: 201 }
    );
  }) as typeof fetch;

  const qrOk = await generateLetterQr(
    { summary: SAMPLE_SUMMARY, imageDataUrl: 'data:image/png;base64,iVBORw0KGgo=' },
    okFetch
  );
  assert.equal(qrOk.ok, true);
  if (qrOk.ok) {
    assert.ok(qrOk.qrDataUrl.startsWith('data:image/png;base64,'));
    assert.match(qrOk.imageUrl, /PN3E-2026-4821/);
    assert.equal(qrOk.expiresInSeconds, 86_400);
  }

  const unavailableFetch = (async () =>
    new Response(JSON.stringify({ ok: false, code: 'S3_NOT_CONFIGURED' }), {
      status: 503,
    })) as typeof fetch;

  const qrDisabled = await generateLetterQr(
    { summary: SAMPLE_SUMMARY, imageDataUrl: 'data:image/png;base64,iVBORw0KGgo=' },
    unavailableFetch
  );
  assert.equal(qrDisabled.ok, false);
  if (!qrDisabled.ok) {
    assert.equal(qrDisabled.reason, 'unavailable');
  }
});
