import { NativeModule, requireNativeModule } from 'expo';

export type TasbihOverlayState = {
  count: number;
  baseline: number;
  dhikr: string;
  running: boolean;
};

declare class TasbihOverlayModule extends NativeModule<{}> {
  hasPermission(): boolean;
  requestPermission(): void;
  start(dhikr: string, count: number, target: number, colorHex: string, haptics: boolean): void;
  update(dhikr: string, count: number, target: number, colorHex: string, haptics: boolean): void;
  stop(): void;
  isRunning(): boolean;
  getState(): TasbihOverlayState;
  markSynced(count: number): void;
}

export default requireNativeModule<TasbihOverlayModule>('TasbihOverlay');
