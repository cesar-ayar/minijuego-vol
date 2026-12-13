import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MINIGAME_CATALOG,
  getAvailableMinigames,
  getMinigameById,
  selectAutomaticMinigame,
  type MinigameSpec,
} from '../src/rules/minigameCatalog.ts';
import {
  VEHICLE_SELECT_SCENE_KEY,
  resolveSceneWithVehicleGate,
} from '../src/rules/vehicleSelection.ts';

test('flujo automático selecciona uniformemente entre los minijuegos habilitados y respeta selector de vehículo', () => {
  const available = getAvailableMinigames();
  assert.equal(available.length, 4);
  assert.deepEqual(
    available.map((item) => item.id),
    ['patrol', 'gifts', 'lanterns', 'snowball']
  );

  const chosenPatrol = selectAutomaticMinigame(0.1);
  assert.equal(chosenPatrol.id, 'patrol');
  assert.equal(chosenPatrol.targetScene, 'PatrolMissionScene');
  assert.equal(chosenPatrol.requiresVehicle, true);

  const chosenGifts = selectAutomaticMinigame(0.35);
  assert.equal(chosenGifts.id, 'gifts');
  assert.equal(chosenGifts.targetScene, 'GiftWorkshopScene');
  assert.equal(chosenGifts.requiresVehicle, true);

  const chosenLanterns = selectAutomaticMinigame(0.62);
  assert.equal(chosenLanterns.id, 'lanterns');
  assert.equal(chosenLanterns.targetScene, 'LanternConstellationScene');
  assert.equal(chosenLanterns.requiresVehicle, false);

  const chosenSnowball = selectAutomaticMinigame(0.9);
  assert.equal(chosenSnowball.id, 'snowball');
  assert.equal(chosenSnowball.targetScene, 'SnowballShooterScene');
  assert.equal(chosenSnowball.requiresVehicle, true);

  const nextAfterCharGifts = resolveSceneWithVehicleGate({
    requiresVehicle: chosenGifts.requiresVehicle,
    targetScene: chosenGifts.targetScene ?? 'GiftWorkshopScene',
  });
  assert.equal(nextAfterCharGifts, VEHICLE_SELECT_SCENE_KEY);

  const nextAfterCharLanterns = resolveSceneWithVehicleGate({
    requiresVehicle: chosenLanterns.requiresVehicle,
    targetScene: chosenLanterns.targetScene ?? 'LanternConstellationScene',
  });
  assert.equal(nextAfterCharLanterns, 'LanternConstellationScene');

  const nextAfterCharSnowball = resolveSceneWithVehicleGate({
    requiresVehicle: chosenSnowball.requiresVehicle,
    targetScene: chosenSnowball.targetScene ?? 'SnowballShooterScene',
  });
  assert.equal(nextAfterCharSnowball, VEHICLE_SELECT_SCENE_KEY);
});

test('selectAutomaticMinigame elige uniformemente entre varios minijuegos habilitados y respeta requiresVehicle', () => {
  const multiCatalog: readonly MinigameSpec[] = [
    ...MINIGAME_CATALOG.slice(0, 1),
    {
      id: 'lanterns',
      title: 'Ruta de Faroles',
      subtitle: 'Prueba sin vehículo',
      badge: 'ACTIVO',
      accentColor: 0x6ea8fe,
      available: true,
      targetScene: 'LanternsScene',
      requiresVehicle: false,
    },
  ];

  const first = selectAutomaticMinigame(0.1, multiCatalog);
  const second = selectAutomaticMinigame(0.9, multiCatalog);

  assert.equal(first.id, 'patrol');
  assert.equal(second.id, 'lanterns');
  assert.equal(
    resolveSceneWithVehicleGate({
      requiresVehicle: second.requiresVehicle,
      targetScene: second.targetScene ?? '',
    }),
    'LanternsScene'
  );
});

test('getMinigameById recupera entradas válidas e ignora valores desconocidos', () => {
  assert.equal(getMinigameById('patrol')?.title, 'Patrulla Invernal');
  assert.equal(getMinigameById('inexistente'), undefined);
  assert.equal(getMinigameById(null), undefined);
});

test('selectAutomaticMinigame distribuye exactamente 25% por juego en muestreo uniforme y tolera bordes', () => {
  const totalSamples = 4000;
  const counts = new Map<string, number>();

  for (let i = 0; i < totalSamples; i += 1) {
    const r = i / totalSamples;
    const chosen = selectAutomaticMinigame(r);
    counts.set(chosen.id, (counts.get(chosen.id) ?? 0) + 1);
  }

  assert.equal(counts.get('patrol'), 1000);
  assert.equal(counts.get('gifts'), 1000);
  assert.equal(counts.get('lanterns'), 1000);
  assert.equal(counts.get('snowball'), 1000);

  // Fronteras exactas y valores fuera de rango
  assert.equal(selectAutomaticMinigame(0).id, 'patrol');
  assert.equal(selectAutomaticMinigame(0.249999).id, 'patrol');
  assert.equal(selectAutomaticMinigame(0.25).id, 'gifts');
  assert.equal(selectAutomaticMinigame(0.5).id, 'lanterns');
  assert.equal(selectAutomaticMinigame(0.75).id, 'snowball');
  assert.equal(selectAutomaticMinigame(0.999999999).id, 'snowball');
  assert.equal(selectAutomaticMinigame(1).id, 'snowball');
  assert.equal(selectAutomaticMinigame(-0.2).id, 'patrol');
  assert.equal(selectAutomaticMinigame(Number.NaN).id, 'patrol');
  assert.equal(selectAutomaticMinigame(Number.POSITIVE_INFINITY).id, 'patrol');

  // Ignora entradas no disponibles y lanza error si el catálogo queda vacío
  const partialCatalog: readonly MinigameSpec[] = MINIGAME_CATALOG.map((item) => ({
    ...item,
    available: item.id === 'gifts' || item.id === 'snowball',
  }));
  const partialCounts = new Map<string, number>();
  for (let i = 0; i < 200; i += 1) {
    const chosen = selectAutomaticMinigame(i / 200, partialCatalog);
    partialCounts.set(chosen.id, (partialCounts.get(chosen.id) ?? 0) + 1);
  }
  assert.equal(partialCounts.get('gifts'), 100);
  assert.equal(partialCounts.get('snowball'), 100);
  assert.equal(partialCounts.size, 2);

  assert.throws(() =>
    selectAutomaticMinigame(
      0.5,
      MINIGAME_CATALOG.map((item) => ({ ...item, available: false }))
    )
  );
});
