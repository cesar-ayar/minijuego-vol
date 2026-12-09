// Renderizador de tarjeta PNG conmemorativa de la carta final del niño (Canvas 2D)

import { formatDeliveryDate, type LetterDeliverySummary } from './letterDelivery.ts';

/** Dimensiones de exportación en alta nitidez para guardar o imprimir la carta oficial. */
const CARD_WIDTH = 1200;
const CARD_HEIGHT = 900;

/** Traza un rectángulo con esquinas redondeadas en Canvas 2D. */
function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/** Divide un texto con saltos de línea respetando el ancho máximo en píxeles. */
function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    const trimmed = paragraph.trim();
    if (!trimmed) {
      if (lines.length > 0 && lines.length < maxLines) {
        lines.push('');
      }
      continue;
    }

    const words = trimmed.split(/\s+/);
    let currentLine = '';

    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        currentLine = candidate;
      } else {
        if (currentLine) {
          lines.push(currentLine);
          if (lines.length >= maxLines) return lines;
        }
        // Si una sola palabra supera el ancho máximo, la recorta limpiamente
        let remaining = word;
        while (ctx.measureText(remaining).width > maxWidth && remaining.length > 1) {
          let cut = remaining.length - 1;
          while (cut > 1 && ctx.measureText(remaining.slice(0, cut)).width > maxWidth) {
            cut -= 1;
          }
          lines.push(remaining.slice(0, cut));
          if (lines.length >= maxLines) return lines;
          remaining = remaining.slice(cut);
        }
        currentLine = remaining;
      }
    }

    if (currentLine) {
      lines.push(currentLine);
      if (lines.length >= maxLines) return lines;
    }
  }

  return lines.slice(0, maxLines);
}

/** Carga una imagen desde Data URL de forma segura con resolución nula si falla. */
function loadImageFromDataUrl(dataUrl: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!dataUrl) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

/** Dibuja el sello circular oficial "ENTREGADA A SANTA" rotado sobre la hoja. */
function drawOfficialDeliveredStamp(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.22);

  // Base translúcida del sello
  ctx.fillStyle = 'rgba(252, 244, 224, 0.92)';
  ctx.beginPath();
  ctx.arc(0, 0, 88, 0, Math.PI * 2);
  ctx.fill();

  // Doble aro rojo oficial
  ctx.strokeStyle = 'rgba(178, 28, 25, 0.9)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, 86, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 76, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#a91e1b';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.font = '900 13px system-ui, -apple-system, sans-serif';
  ctx.fillText('★ POLO NORTE ★', 0, -40);

  // Líneas de la banda central
  ctx.strokeStyle = 'rgba(178, 28, 25, 0.78)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-64, -20);
  ctx.lineTo(64, -20);
  ctx.moveTo(-64, 20);
  ctx.lineTo(64, 20);
  ctx.stroke();

  ctx.font = '900 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('ENTREGADA', 0, 1);

  ctx.font = '800 12px system-ui, -apple-system, sans-serif';
  ctx.fillText('COMANDANTE SANTA', 0, 38);
  ctx.font = '700 10px ui-monospace, Menlo, monospace';
  ctx.fillText('PLAN NAVIDAD-III-E', 0, 56);

  ctx.restore();
}

/**
 * Genera una imagen PNG conmemorativa en Data URL (`1200×900`) lista para guardarse
 * en el dispositivo o enviarse adjunta por correo electrónico.
 */
export async function renderLetterCardToDataUrl(
  summary: LetterDeliverySummary
): Promise<string> {
  if (typeof document === 'undefined') {
    return '';
  }

  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return '';
  }

  // Fondo nocturno de cuartel exterior
  const bgGrad = ctx.createLinearGradient(0, 0, 0, CARD_HEIGHT);
  bgGrad.addColorStop(0, '#0f2035');
  bgGrad.addColorStop(1, '#08111d');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // Carpeta militar navideña exterior
  const folderX = 44;
  const folderY = 44;
  const folderW = CARD_WIDTH - 88;
  const folderH = CARD_HEIGHT - 88;

  const folderGrad = ctx.createLinearGradient(0, folderY, 0, folderY + folderH);
  folderGrad.addColorStop(0, '#33452d');
  folderGrad.addColorStop(0.55, '#24331f');
  folderGrad.addColorStop(1, '#1b2717');
  drawRoundedRect(ctx, folderX, folderY, folderW, folderH, 26);
  ctx.fillStyle = folderGrad;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#d8a33a';
  ctx.stroke();

  // Banda superior festiva (rojo / crema / verde / dorado)
  const stripeX = folderX + 26;
  const stripeY = folderY + 26;
  const stripeW = folderW - 52;
  const stripeH = 14;
  ctx.save();
  drawRoundedRect(ctx, stripeX, stripeY, stripeW, stripeH, 7);
  ctx.clip();
  const stripeColors = ['#b92b27', '#f6e5b8', '#2d6a3e', '#d8a33a'];
  for (let i = -2; i < 40; i += 1) {
    ctx.fillStyle = stripeColors[((i % 4) + 4) % 4];
    ctx.beginPath();
    ctx.moveTo(stripeX + i * 32, stripeY);
    ctx.lineTo(stripeX + i * 32 + 24, stripeY);
    ctx.lineTo(stripeX + i * 32 + 10, stripeY + stripeH);
    ctx.lineTo(stripeX + i * 32 - 14, stripeY + stripeH);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Hoja interior de pergamino oficial
  const paperX = folderX + 26;
  const paperY = stripeY + stripeH + 18;
  const paperW = folderW - 52;
  const paperH = folderH - 84;

  const paperGrad = ctx.createLinearGradient(0, paperY, 0, paperY + paperH);
  paperGrad.addColorStop(0, '#fcf7ea');
  paperGrad.addColorStop(1, '#f4e8cd');
  drawRoundedRect(ctx, paperX, paperY, paperW, paperH, 16);
  ctx.fillStyle = paperGrad;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#8a774b';
  ctx.stroke();

  // Marco interior dorado sutil
  drawRoundedRect(ctx, paperX + 10, paperY + 10, paperW - 20, paperH - 20, 11);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(216, 163, 58, 0.45)';
  ctx.stroke();

  // Encabezado oficial
  const contentX = paperX + 42;
  const contentW = paperW - 84;
  let cursorY = paperY + 46;

  ctx.fillStyle = '#9f2522';
  ctx.font = '800 15px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('CUARTEL GENERAL DEL POLO NORTE • CORREO PRIORITARIO OFICIAL', contentX, cursorY);

  cursorY += 24;
  ctx.fillStyle = '#1f331d';
  ctx.font = '900 34px system-ui, -apple-system, sans-serif';
  ctx.fillText('CARTA PARA COMANDANTE SANTA', contentX, cursorY);

  // Etiqueta de Folio oficial en la esquina superior derecha
  const badgeW = 264;
  const badgeH = 66;
  const badgeX = paperX + paperW - 42 - badgeW;
  const badgeY = paperY + 40;
  drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, 12);
  ctx.fillStyle = '#233520';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#d8a33a';
  ctx.stroke();

  ctx.fillStyle = '#ffe28a';
  ctx.textAlign = 'right';
  ctx.font = '700 15px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(`FOLIO: ${summary.folio}`, badgeX + badgeW - 16, badgeY + 14);
  ctx.fillStyle = '#d8ead0';
  ctx.font = '600 13px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(formatDeliveryDate(summary.deliveredAtIso), badgeX + badgeW - 16, badgeY + 38);

  // Línea divisoria punteada
  cursorY += 54;
  ctx.save();
  ctx.strokeStyle = '#9d8b63';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(contentX, cursorY);
  ctx.lineTo(contentX + contentW, cursorY);
  ctx.stroke();
  ctx.restore();

  // Fila de datos del niño y misión
  cursorY += 20;
  const letter = summary.letter;
  const childName = letter ? letter.name : 'Recluta Navideño';
  const ageLabel = letter ? `${letter.age} años` : 'Misión Especial';

  // Tarjeta izquierda: Nombre y edad
  const infoBoxH = 68;
  drawRoundedRect(ctx, contentX, cursorY, contentW * 0.56, infoBoxH, 10);
  ctx.fillStyle = 'rgba(255, 253, 247, 0.9)';
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = '#a79b79';
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#5c6950';
  ctx.font = '800 12px system-ui, -apple-system, sans-serif';
  ctx.fillText('REMITENTE OFICIAL', contentX + 16, cursorY + 11);
  ctx.fillStyle = '#172116';
  ctx.font = '900 24px system-ui, -apple-system, sans-serif';
  ctx.fillText(`${childName}  •  ${ageLabel}`, contentX + 16, cursorY + 31);

  // Tarjeta derecha: Datos de escolta y recorrido
  const missionX = contentX + contentW * 0.58;
  const missionW = contentW * 0.42;
  drawRoundedRect(ctx, missionX, cursorY, missionW, infoBoxH, 10);
  ctx.fillStyle = 'rgba(35, 53, 32, 0.08)';
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = '#8b997c';
  ctx.stroke();

  ctx.fillStyle = '#5c6950';
  ctx.font = '800 12px system-ui, -apple-system, sans-serif';
  ctx.fillText('ESCOLTA DE ENTREGA', missionX + 16, cursorY + 11);

  const escortSummary = [
    summary.characterName ?? 'Escuadrón Polo Norte',
    summary.vehicleName ?? 'Convoy Navideño',
  ].join(' • ');
  ctx.fillStyle = '#20311d';
  ctx.font = '700 15px system-ui, -apple-system, sans-serif';
  ctx.fillText(escortSummary, missionX + 16, cursorY + 30);

  if (summary.elapsedTimeLabel) {
    ctx.fillStyle = '#7b5f24';
    ctx.font = '700 13px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(`Tiempo en ruta: ${summary.elapsedTimeLabel}`, missionX + 16, cursorY + 49);
  }

  // Caja principal del deseo navideño con renglones suaves
  cursorY += infoBoxH + 22;
  const wishBoxH = 274;
  drawRoundedRect(ctx, contentX, cursorY, contentW, wishBoxH, 12);
  ctx.fillStyle = '#fffdf8';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#798769';
  ctx.stroke();

  ctx.fillStyle = '#2b3f26';
  ctx.font = '800 13px system-ui, -apple-system, sans-serif';
  ctx.fillText('MI DESEO DE NAVIDAD PARA COMANDANTE SANTA:', contentX + 20, cursorY + 14);

  // Renglones horizontales suaves
  ctx.strokeStyle = 'rgba(121, 135, 105, 0.24)';
  ctx.lineWidth = 1.5;
  for (let row = 0; row < 6; row += 1) {
    const lineY = cursorY + 72 + row * 34;
    ctx.beginPath();
    ctx.moveTo(contentX + 20, lineY);
    ctx.lineTo(contentX + contentW - 20, lineY);
    ctx.stroke();
  }

  const wishBody = letter
    ? letter.wish
    : '¡Misión completada con éxito! El convoy navideño llegó hasta el Cuartel Militar del Polo Norte para celebrar la Navidad junto a Comandante Santa.';

  ctx.fillStyle = '#182417';
  ctx.font = '600 22px system-ui, -apple-system, sans-serif';
  const wrappedLines = wrapTextLines(ctx, wishBody, contentW - 44, 6);
  wrappedLines.forEach((line, idx) => {
    ctx.fillText(line, contentX + 22, cursorY + 44 + idx * 34);
  });

  // Área inferior: Firma dibujada a la izquierda y sello oficial a la derecha
  cursorY += wishBoxH + 22;
  const sigBoxW = 630;
  const sigBoxH = 152;
  drawRoundedRect(ctx, contentX, cursorY, sigBoxW, sigBoxH, 12);
  ctx.fillStyle = '#fffefb';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#2d6a3e';
  ctx.stroke();

  ctx.fillStyle = '#2b3f26';
  ctx.font = '800 12px system-ui, -apple-system, sans-serif';
  ctx.fillText('FIRMA OFICIAL DEL RECLUTA', contentX + 18, cursorY + 12);

  // Línea de firma
  ctx.strokeStyle = 'rgba(93, 115, 83, 0.5)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(contentX + 24, cursorY + sigBoxH - 28);
  ctx.lineTo(contentX + sigBoxW - 24, cursorY + sigBoxH - 28);
  ctx.stroke();

  ctx.fillStyle = 'rgba(93, 115, 83, 0.7)';
  ctx.font = '900 14px system-ui, -apple-system, sans-serif';
  ctx.fillText('X', contentX + 24, cursorY + sigBoxH - 46);

  if (letter?.signatureDataUrl) {
    const signatureImg = await loadImageFromDataUrl(letter.signatureDataUrl);
    if (signatureImg) {
      const targetW = sigBoxW - 72;
      const targetH = sigBoxH - 44;
      const scale = Math.min(
        targetW / Math.max(signatureImg.width, 1),
        targetH / Math.max(signatureImg.height, 1)
      );
      const drawW = signatureImg.width * scale;
      const drawH = signatureImg.height * scale;
      const drawX = contentX + (sigBoxW - drawW) / 2;
      const drawY = cursorY + 26 + (targetH - drawH) / 2;
      ctx.drawImage(signatureImg, drawX, drawY, drawW, drawH);
    }
  } else {
    ctx.fillStyle = '#6c7a64';
    ctx.font = 'italic 600 18px system-ui, -apple-system, sans-serif';
    ctx.fillText('Verificado en el Cuartel General del Polo Norte', contentX + 48, cursorY + 74);
  }

  // Sello oficial "ENTREGADA" en el costado derecho
  drawOfficialDeliveredStamp(ctx, contentX + contentW - 134, cursorY + sigBoxH / 2 - 4);

  // Pie de página oficial
  ctx.textAlign = 'center';
  ctx.fillStyle = '#5e5641';
  ctx.font = '700 13px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    'Comandante Santa, Sgto. Victoria y Sgto. Bravo certifican la entrega de esta carta en el Polo Norte • Plan Navidad-III-E',
    CARD_WIDTH / 2,
    paperY + paperH - 34
  );

  return canvas.toDataURL('image/png');
}

/** Dispara la descarga local del archivo PNG generado sin abandonar la escena del kiosco. */
export function triggerPngDownload(dataUrl: string, fileName: string): boolean {
  if (!dataUrl || typeof document === 'undefined') {
    return false;
  }
  const anchor = document.createElement('a');
  anchor.href = dataUrl;
  anchor.download = fileName;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  return true;
}
