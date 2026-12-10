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
