import test from 'node:test';
import assert from 'node:assert/strict';
import { MINIGAME_CATALOG } from '../src/rules/minigameCatalog.ts';
import { GIFT_WORKSHOP_GAME_NAME } from '../src/rules/giftWorkshopGameplay.ts';
import { LANTERN_ROUTE_GAME_NAME } from '../src/rules/lanternConstellationGameplay.ts';
import { SNOWBALL_SHOOTER_GAME_NAME } from '../src/rules/snowballShooterGameplay.ts';
import {
  MAX_STORED_ENTRIES_PER_GAME,
  RANKING_FILTER_OPTIONS,
  filterRankingEntries,
  formatRankingGameTag,
  formatRankingRows,
  getRankingGameDisplayName,
  insertRankingEntry,
  resolveRankingGameId,
  sortRankingEntries,
  type RankingEntry,
} from '../src/rules/patrolRanking.ts';

const SAMPLE_ENTRIES: readonly RankingEntry[] = [
  { id: 'e1', nombre: 'Sofía', juego: 'Patrulla Invernal', puntaje: 1200 },
  { id: 'e2', nombre: 'Mateo', juego: GIFT_WORKSHOP_GAME_NAME, puntaje: 1850 },
  { id: 'e3', nombre: 'Valentina', juego: LANTERN_ROUTE_GAME_NAME, puntaje: 1500 },
  { id: 'e4', nombre: 'Diego', juego: SNOWBALL_SHOOTER_GAME_NAME, puntaje: 2400 },
  { id: 'e5', nombre: 'Camila', juego: 'Patrulla Invernal', puntaje: 950 },
  { id: 'e6', nombre: 'Lucas', juego: GIFT_WORKSHOP_GAME_NAME, puntaje: 1100 },
];

test('RANKING_FILTER_OPTIONS cubre vista global y los 4 minijuegos oficiales con sus nombres exactos', () => {
  assert.deepEqual(
    RANKING_FILTER_OPTIONS.map((o) => o.id),
    ['all', 'patrol', 'gifts', 'lanterns', 'snowball']
  );

  for (const spec of MINIGAME_CATALOG) {
    const option = RANKING_FILTER_OPTIONS.find((o) => o.id === spec.id);
    assert.ok(option, `falta opción de filtro para ${spec.id}`);
    assert.equal(option.gameName, spec.title);
  }
});

test('resolveRankingGameId y formatRankingGameTag distinguen sin ambigüedad los 4 minijuegos', () => {
  // Verifica que Patrulla de Bolas de Nieve no colisione con Patrulla Invernal
  assert.equal(resolveRankingGameId('Patrulla Invernal'), 'patrol');
  assert.equal(resolveRankingGameId(GIFT_WORKSHOP_GAME_NAME), 'gifts');
  assert.equal(resolveRankingGameId(LANTERN_ROUTE_GAME_NAME), 'lanterns');
  assert.equal(resolveRankingGameId(SNOWBALL_SHOOTER_GAME_NAME), 'snowball');

  // También acepta ids, nombres sin acentos y abreviaturas
  assert.equal(resolveRankingGameId('gifts'), 'gifts');
  assert.equal(resolveRankingGameId('taller expres de regalos'), 'gifts');
  assert.equal(resolveRankingGameId('niev'), 'snowball');
  assert.equal(resolveRankingGameId('Juego Desconocido'), null);

  assert.equal(formatRankingGameTag('Patrulla Invernal'), '[PATR]');
  assert.equal(formatRankingGameTag(GIFT_WORKSHOP_GAME_NAME), '[TALL]');
  assert.equal(formatRankingGameTag(LANTERN_ROUTE_GAME_NAME), '[FARO]');
  assert.equal(formatRankingGameTag(SNOWBALL_SHOOTER_GAME_NAME), '[NIEV]');
  assert.equal(formatRankingGameTag('Clasificador Exprés de Cartas'), '[CART]');
  assert.equal(formatRankingGameTag('Otro Reto'), '[OTRO]');

  assert.equal(getRankingGameDisplayName('snowball'), SNOWBALL_SHOOTER_GAME_NAME);
  assert.equal(getRankingGameDisplayName('patrol'), 'Patrulla Invernal');
});

test('filterRankingEntries filtra correctamente por vista global, id o nombre oficial y mantiene orden descendente', () => {
  const all = filterRankingEntries(SAMPLE_ENTRIES, 'all');
  assert.equal(all.length, 6);
  assert.deepEqual(
    all.map((e) => e.id),
    ['e4', 'e2', 'e3', 'e1', 'e6', 'e5']
  );

  const onlyPatrol = filterRankingEntries(SAMPLE_ENTRIES, 'patrol');
  assert.deepEqual(
    onlyPatrol.map((e) => e.id),
    ['e1', 'e5']
  );

  const onlyGifts = filterRankingEntries(SAMPLE_ENTRIES, GIFT_WORKSHOP_GAME_NAME);
  assert.deepEqual(
    onlyGifts.map((e) => e.id),
    ['e2', 'e6']
  );

  const onlyLanterns = filterRankingEntries(SAMPLE_ENTRIES, 'lanterns');
  assert.deepEqual(
    onlyLanterns.map((e) => e.id),
    ['e3']
  );

  const onlySnowball = filterRankingEntries(SAMPLE_ENTRIES, 'snowball');
  assert.deepEqual(
    onlySnowball.map((e) => e.id),
    ['e4']
  );
});

test('sortRankingEntries conserva hasta 20 puntajes por minijuego para evitar que un juego desplace a los demás', () => {
  const flooded: RankingEntry[] = [];
  for (let i = 0; i < MAX_STORED_ENTRIES_PER_GAME + 10; i += 1) {
    flooded.push({
      id: `sn-${i}`,
      nombre: `Tirador ${i}`,
      juego: SNOWBALL_SHOOTER_GAME_NAME,
      puntaje: 5000 + i * 10,
    });
  }
  flooded.push(
    { id: 'p-1', nombre: 'Piloto', juego: 'Patrulla Invernal', puntaje: 300 },
    { id: 'g-1', nombre: 'Duende', juego: GIFT_WORKSHOP_GAME_NAME, puntaje: 250 },
    { id: 'l-1', nombre: 'Guía', juego: LANTERN_ROUTE_GAME_NAME, puntaje: 200 }
  );

  const sorted = sortRankingEntries(flooded);
  assert.equal(filterRankingEntries(sorted, 'snowball').length, MAX_STORED_ENTRIES_PER_GAME);
  assert.equal(filterRankingEntries(sorted, 'patrol').length, 1);
  assert.equal(filterRankingEntries(sorted, 'gifts').length, 1);
  assert.equal(filterRankingEntries(sorted, 'lanterns').length, 1);
});

test('formatRankingRows muestra el tag de juego en vista global y lo omite cuando está filtrado por un juego', () => {
  const globalRows = formatRankingRows(filterRankingEntries(SAMPLE_ENTRIES, 'all'), {
    limit: 4,
    includeGameTag: true,
    scoreSuffix: ' pts',
  });
  assert.equal(globalRows.length, 4);
  assert.match(globalRows[0], /\[NIEV\]/);
  assert.match(globalRows[1], /\[TALL\]/);
  assert.match(globalRows[2], /\[FARO\]/);
  assert.match(globalRows[3], /\[PATR\]/);

  const giftRows = formatRankingRows(filterRankingEntries(SAMPLE_ENTRIES, 'gifts'), {
    limit: 4,
    includeGameTag: false,
    scoreSuffix: ' pts',
  });
  assert.equal(giftRows.length, 2);
  assert.doesNotMatch(giftRows[0], /\[TALL\]/);
  assert.match(giftRows[0], /Mateo/);
  assert.match(giftRows[0], /1850 pts/);
});

test('insertRankingEntry calcula posición global y posición específica dentro del minijuego', () => {
  const result = insertRankingEntry(SAMPLE_ENTRIES, {
    nombre: '  Renata  ',
    juego: 'Patrulla Invernal',
    puntaje: 1600,
  });

  assert.equal(result.created.nombre, 'Renata');
  assert.equal(result.created.juego, 'Patrulla Invernal');
  // En global: Diego (2400) #1, Mateo (1850) #2, Renata (1600) #3
  assert.equal(result.rankPosition, 3);
  // En Patrulla Invernal: Renata (1600) supera a Sofía (1200) -> #1 en su juego
  assert.equal(result.gameRankPosition, 1);
});
