import { FaceLandmarks, RawImage } from './types';

/**
 * Landmark producers implement this. The MediaPipe adapter (dev-build spike,
 * see README §risks) and the template landmarker are interchangeable to every
 * consumer in the pipeline.
 */
export interface Landmarker {
  detect(image: RawImage): Promise<FaceLandmarks | null>;
}

/**
 * Template landmarker: assumes a centred, frontal face filling ~70% of the
 * frame (which the capture overlay enforces) and places anchors at standard
 * facial-thirds proportions. Good enough to drive the M1 pipeline end-to-end;
 * replaced by MediaPipe FaceLandmarker in the dev-build spike.
 */
export class TemplateLandmarker implements Landmarker {
  async detect(image: RawImage): Promise<FaceLandmarks> {
    return templateLandmarks(image.width, image.height);
  }
}

export function templateLandmarks(width: number, height: number): FaceLandmarks {
  const cx = width / 2;
  const faceW = width * 0.62;
  const top = height * 0.12;
  const faceH = height * 0.76;
  const y = (t: number) => top + faceH * t;
  const x = (t: number) => cx + faceW * t;
  return {
    foreheadCenter: { x: cx, y: y(0.12) },
    leftEyeOuter: { x: x(-0.36), y: y(0.38) },
    leftEyeInner: { x: x(-0.14), y: y(0.38) },
    rightEyeInner: { x: x(0.14), y: y(0.38) },
    rightEyeOuter: { x: x(0.36), y: y(0.38) },
    noseBridge: { x: cx, y: y(0.42) },
    noseTip: { x: cx, y: y(0.58) },
    leftCheek: { x: x(-0.32), y: y(0.58) },
    rightCheek: { x: x(0.32), y: y(0.58) },
    mouthLeft: { x: x(-0.18), y: y(0.74) },
    mouthRight: { x: x(0.18), y: y(0.74) },
    chin: { x: cx, y: y(0.97) },
    faceLeft: { x: x(-0.5), y: y(0.5) },
    faceRight: { x: x(0.5), y: y(0.5) },
  };
}
