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

test('flujo automático selecciona el minijuego disponible y pasa por selector de vehículo si aplica', () => {
  const available = getAvailableMinigames();
  assert.ok(available.length >= 1);

  const chosen = selectAutomaticMinigame(0.5);
  assert.equal(chosen.id, 'patrol');
  assert.equal(chosen.targetScene, 'PatrolMissionScene');
  assert.equal(chosen.requiresVehicle, true);

  const nextAfterChar = resolveSceneWithVehicleGate({
    requiresVehicle: chosen.requiresVehicle,
    targetScene: chosen.targetScene ?? 'PatrolMissionScene',
  });
  assert.equal(nextAfterChar, VEHICLE_SELECT_SCENE_KEY);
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
