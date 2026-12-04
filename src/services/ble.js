import { Capacitor } from '@capacitor/core';
import { BleClient } from '@capacitor-community/bluetooth-le';

export const TIMBRE_DEVICE_PREFIX = 'asrobtimbre';
export const TIMBRE_SERVICE_UUID = '19b10000-e8f2-537e-4f6c-d104768a1214';
export const BUZZER_CHAR_UUID = '19b10001-e8f2-537e-4f6c-d104768a1214';
export const STATUS_CHAR_UUID = '19b10002-e8f2-537e-4f6c-d104768a1214';
export const TIME_CHAR_UUID = '19b10003-e8f2-537e-4f6c-d104768a1214';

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

async function selectTimbreDevice(onProgress) {
  onProgress?.('Buscando timbre Bluetooth...');
  try {
    return await BleClient.requestDevice({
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
}

async function readArduinoTimeFromDevice(deviceId) {
  try {
    const timeView = await BleClient.read(
      deviceId,
      TIMBRE_SERVICE_UUID,
      TIME_CHAR_UUID
    );
    return new TextDecoder('utf-8')
      .decode(timeView)
      .replace(/\0/g, '')
      .trim();
  } catch {
    return null;
  }
}

export async function ringTimbre(onProgress) {
  await ensureBleReady();
  const device = await selectTimbreDevice(onProgress);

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

    // Esperar ~120 ms para que el Arduino evalúe el RTC y actualice estado y hora
    await new Promise((resolve) => setTimeout(resolve, 120));

    const [resultView, arduinoTime] = await Promise.all([
      BleClient.read(device.deviceId, TIMBRE_SERVICE_UUID, STATUS_CHAR_UUID),
      readArduinoTimeFromDevice(device.deviceId),
    ]);

    const resultCode = resultView.getUint8(0);

    if (resultCode === 2) {
      const error = new Error(
        'Ignorado: Fuera del horario de reuniones configurado.'
      );
      error.arduinoTime = arduinoTime;
      throw error;
    }

    return { arduinoTime };
  } finally {
    await BleClient.disconnect(device.deviceId).catch(() => {});
  }
}

export async function fetchArduinoTime(onProgress) {
  await ensureBleReady();
  const device = await selectTimbreDevice(onProgress);

  onProgress?.(`Leyendo hora de ${device.name || TIMBRE_DEVICE_PREFIX}...`);
  await BleClient.connect(device.deviceId);

  try {
    const arduinoTime = await readArduinoTimeFromDevice(device.deviceId);
    if (!arduinoTime) {
      throw new Error('No se pudo leer la hora interna del Arduino.');
    }
    return arduinoTime;
  } finally {
    await BleClient.disconnect(device.deviceId).catch(() => {});
  }
}
