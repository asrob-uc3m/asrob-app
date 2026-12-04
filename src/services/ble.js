import { Capacitor } from '@capacitor/core';
import { BleClient } from '@capacitor-community/bluetooth-le';

export const TIMBRE_DEVICE_PREFIX = 'asrobtimbre';
export const TIMBRE_SERVICE_UUID = '19b10000-e8f2-537e-4f6c-d104768a1214';
export const BUZZER_CHAR_UUID = '19b10001-e8f2-537e-4f6c-d104768a1214';
export const STATUS_CHAR_UUID = '19b10002-e8f2-537e-4f6c-d104768a1214';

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

    // Give the Arduino loop ~120 ms to check the RTC and update statusCharacteristic
    await new Promise((resolve) => setTimeout(resolve, 120));

    const resultView = await BleClient.read(
      device.deviceId,
      TIMBRE_SERVICE_UUID,
      STATUS_CHAR_UUID
    );
    const resultCode = resultView.getUint8(0);

    if (resultCode === 2) {
      throw new Error('Ignorado: Fuera del horario de reuniones configurado.');
    }
  } finally {
    await BleClient.disconnect(device.deviceId).catch(() => {});
  }
}
