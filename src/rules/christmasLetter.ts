// Reglas puras y validación de la Carta Navideña Militar (sin dependencias de Phaser)

/** Datos efímeros de la carta de Navidad guardados en `this.registry` durante el turno. */
export interface ChristmasLetterData {
  name: string;
  age: number;
  wish: string;
  /** Imagen PNG en Data URL de la firma dibujada por el visitante. */
  signatureDataUrl: string;
  /** Marca de tiempo ISO de creación dentro de la sesión activa. */
  createdAt: string;
}

/** Borrador editable proveniente del formulario antes de sellar la carta. */
export interface ChristmasLetterDraft {
  name: string;
  ageText: string;
  wish: string;
  hasSignature: boolean;
  signatureDataUrl: string;
}

/** Campos requeridos que pueden faltar al validar la carta. */
export type LetterFieldKey = 'name' | 'age' | 'wish' | 'signature';

/** Resultado determinístico de la validación de una carta. */
export interface LetterValidationResult {
  valid: boolean;
  missingFields: LetterFieldKey[];
  errorMessage: string;
  sanitizedAge: number | null;
}

/** Longitudes máximas permitidas en el formulario del kiosco. */
export const LETTER_LIMITS = {
  NAME_MAX: 48,
  WISH_MAX: 320,
  AGE_MIN: 1,
  AGE_MAX: 99,
} as const;

/** Genera un borrador vacío limpio para iniciar un turno nuevo. */
export function createEmptyLetterDraft(): ChristmasLetterDraft {
  return {
    name: '',
    ageText: '',
    wish: '',
    hasSignature: false,
    signatureDataUrl: '',
  };
}

/** Normaliza texto eliminando saltos/espacios sobrantes y respetando el límite de caracteres. */
export function sanitizeSingleLine(raw: string, maxLen: number): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

/** Normaliza el deseo navideño permitiendo saltos de línea limpios. */
export function sanitizeWishText(raw: string, maxLen = LETTER_LIMITS.WISH_MAX): string {
  return raw.replace(/\r\n/g, '\n').trim().slice(0, maxLen);
}

/** Interpreta la edad textual y la valida dentro del rango permitido (1–99). */
export function parseLetterAge(ageText: string): number | null {
  const cleaned = ageText.trim();
  if (!/^\d{1,2}$/.test(cleaned)) return null;
  const parsed = Number.parseInt(cleaned, 10);
  if (parsed < LETTER_LIMITS.AGE_MIN || parsed > LETTER_LIMITS.AGE_MAX) {
    return null;
  }
  return parsed;
}

/** Valida que nombre, edad, deseo y firma estén completos antes de sellar la carta. */
export function validateChristmasLetter(draft: ChristmasLetterDraft): LetterValidationResult {
  const missingFields: LetterFieldKey[] = [];
  const cleanName = sanitizeSingleLine(draft.name, LETTER_LIMITS.NAME_MAX);
  const parsedAge = parseLetterAge(draft.ageText);
  const cleanWish = sanitizeWishText(draft.wish, LETTER_LIMITS.WISH_MAX);

  if (cleanName.length === 0) {
    missingFields.push('name');
  }
  if (parsedAge === null) {
    missingFields.push('age');
  }
  if (cleanWish.length === 0) {
    missingFields.push('wish');
  }
  if (!draft.hasSignature || !draft.signatureDataUrl) {
    missingFields.push('signature');
  }

  if (missingFields.length === 0) {
    return {
      valid: true,
      missingFields: [],
      errorMessage: '',
      sanitizedAge: parsedAge,
    };
  }

  const labels: Record<LetterFieldKey, string> = {
    name: 'tu nombre',
    age: 'tu edad (1 a 99)',
    wish: 'qué quieres pedir esta Navidad',
    signature: 'tu firma dibujada',
  };

  const humanList = missingFields.map((field) => labels[field]).join(', ');
  return {
    valid: false,
    missingFields,
    errorMessage: `Falta completar: ${humanList}.`,
    sanitizedAge: parsedAge,
  };
}

/** Construye el objeto final inmutable de la carta listo para guardar en `this.registry`. */
export function buildChristmasLetterData(
  draft: ChristmasLetterDraft,
  now = new Date()
): ChristmasLetterData | null {
  const check = validateChristmasLetter(draft);
  if (!check.valid || check.sanitizedAge === null) {
    return null;
  }

  return {
    name: sanitizeSingleLine(draft.name, LETTER_LIMITS.NAME_MAX),
    age: check.sanitizedAge,
    wish: sanitizeWishText(draft.wish, LETTER_LIMITS.WISH_MAX),
    signatureDataUrl: draft.signatureDataUrl,
    createdAt: now.toISOString(),
  };
}
