/** Copied only into the throwaway web fault-fixture export, never app/index.ts.
 * Preserve real Expo encoding but hold its returned promise until the browser
 * test explicitly releases it. This simulates late delivery, not a real stall.
 */
import { registerRootComponent } from 'expo';
import { CameraView } from 'expo-camera';
import App from '../App';

type Fault = {
  hold: boolean;
  calls: number;
  release?: (reject: boolean) => void;
};
const fault: Fault = { hold: false, calls: 0 };
Object.assign(window, { captureFault: fault });
const original = CameraView.prototype.takePictureAsync;
CameraView.prototype.takePictureAsync = (async function (this: CameraView, ...args: unknown[]) {
  fault.calls++;
  const hold = fault.hold;
  const photo = await Reflect.apply(original, this, args);
  if (hold) {
    await new Promise<void>((resolve, reject) => {
      fault.release = fail => {
        delete fault.release;
        if (fail) reject(new Error('Synthetic late camera response'));
        else resolve();
      };
    });
  }
  return photo;
}) as typeof original;

registerRootComponent(App);
