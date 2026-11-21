export interface GenericSensorErrorEvent extends Event {
  readonly error: DOMException;
}

export interface AbsoluteOrientationSensorOptions {
  frequency?: number;
  referenceFrame?: 'device' | 'screen';
}

export interface AbsoluteOrientationSensorInstance extends EventTarget {
  readonly quaternion: readonly [number, number, number, number] | null;
  readonly activated: boolean;
  readonly hasReading: boolean;
  readonly timestamp: number | null;
  start(): void;
  stop(): void;
  addEventListener(type: 'reading' | 'activate', listener: EventListener): void;
  addEventListener(type: 'error', listener: (ev: GenericSensorErrorEvent) => void): void;
  removeEventListener(type: 'reading' | 'activate', listener: EventListener): void;
  removeEventListener(type: 'error', listener: (ev: GenericSensorErrorEvent) => void): void;
}

export interface AbsoluteOrientationSensorConstructor {
  new (options?: AbsoluteOrientationSensorOptions): AbsoluteOrientationSensorInstance;
}

export interface MagnetometerSensorInstance extends EventTarget {
  readonly x: number | null;
  readonly y: number | null;
  readonly z: number | null;
  readonly activated: boolean;
  readonly hasReading: boolean;
  start(): void;
  stop(): void;
  addEventListener(type: 'reading' | 'activate', listener: EventListener): void;
  addEventListener(type: 'error', listener: (ev: GenericSensorErrorEvent) => void): void;
  removeEventListener(type: 'reading' | 'activate', listener: EventListener): void;
  removeEventListener(type: 'error', listener: (ev: GenericSensorErrorEvent) => void): void;
}

export interface MagnetometerSensorConstructor {
  new (options?: { frequency?: number; referenceFrame?: 'device' | 'screen' }): MagnetometerSensorInstance;
}

export interface DeviceOrientationEventWithWebKit extends DeviceOrientationEvent {
  readonly webkitCompassHeading?: number;
  readonly webkitCompassAccuracy?: number;
}

export interface DeviceOrientationEventConstructorWithPermission {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

declare global {
  interface Window {
    AbsoluteOrientationSensor?: AbsoluteOrientationSensorConstructor;
    Magnetometer?: MagnetometerSensorConstructor;
  }
}
