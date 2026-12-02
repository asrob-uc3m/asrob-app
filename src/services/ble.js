import { Capacitor } from '@capacitor/core';
import { BleClient } from '@capacitor-community/bluetooth-le';

// Keep these UUIDs identical to the ones in your ArduinoBLE sketch
export const TIMBRE_DEVICE_PREFIX = 'asrobtimbre';
export const TIMBRE_SERVICE_UUID = '19b10000-e8f2-537e-4f6c-d104768a1214';
export const BUZZER_CHAR_UUID = '19b10001-e8f2-537e-4f6c-d104768a1214';

let initialized = false;

async function ensureBleReady() {
  if (!Capacitor.isNativePlatform()) {
    throw new Error('Bluetooth solo está disponible en la app móvil.');
  }
  if (!initialized) {
    await BleClient.initialize({ androidNeverForLocation: true });
    initialized = true;
  }
}

export async function ringTimbre(onProgress) {
  await ensureBleReady();

  onProgress?.('Buscando timbre Bluetooth...');
  let device;
  try {
    device = await BleClient.requestDevice({
      namePrefix: TIMBRE_DEVICE_PREFIX,
      optionalServices: [TIMBRE_SERVICE_UUID],
    });
  } catch (err) {
    const msg = String(err?.message || err || '').toLowerCase();
    if (msg.includes('cancel')) {
      throw new Error('Selección cancelada.');
    }
    throw err;
  }

  onProgress?.(`Conectando a ${device.name || TIMBRE_DEVICE_PREFIX}...`);
  await BleClient.connect(device.deviceId);

  try {
    onProgress?.('Activando timbre...');
    const payload = new DataView(new Uint8Array([1]).buffer);
    await BleClient.write(
      device.deviceId,
      TIMBRE_SERVICE_UUID,
      BUZZER_CHAR_UUID,
      payload
    );
  } finally {
    // Always disconnect so other members can connect right after
    await BleClient.disconnect(device.deviceId).catch(() => {});
  }
}
