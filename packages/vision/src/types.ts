/** RGBA pixel buffer, 4 bytes per pixel, row-major. */
export interface RawImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface Point {
  x: number;
  y: number;
}

/**
 * Named anchor points in image pixel coordinates. Producers: MediaPipe adapter
 * (dense mesh reduced to these anchors) or the template landmarker used until
 * the MediaPipe spike lands. Consumers only ever see this interface.
 */
export interface FaceLandmarks {
  leftEyeOuter: Point;
  leftEyeInner: Point;
  rightEyeInner: Point;
  rightEyeOuter: Point;
  noseTip: Point;
  noseBridge: Point;
  leftCheek: Point;
  rightCheek: Point;
  mouthLeft: Point;
  mouthRight: Point;
  chin: Point;
  foreheadCenter: Point;
  faceLeft: Point;
  faceRight: Point;
}

export type Region =
  | 'tzone'
  | 'leftCheek'
  | 'rightCheek'
  | 'nose'
  | 'forehead'
  | 'perioral'
  | 'periorbital'
  | 'fullFace';

export type Concern =
  | 'oiliness'
  | 'dryness'
  | 'redness'
  | 'hyperpigmentation'
  | 'pores'
  | 'fineLines'
  | 'acne';

export interface ConcernScore {
  /** 0–100 severity. */
  score: number;
  /** 0–1. Derived from capture quality and region pixel support. */
  confidence: number;
  /** Raw metric before the 0–100 mapping, for calibration work. */
  raw: number;
}

export interface AttributeVector {
  oiliness: ConcernScore;
  dryness: ConcernScore;
  redness: ConcernScore;
  hyperpigmentation: ConcernScore;
  pores: ConcernScore;
  fineLines: ConcernScore;
  acne: ConcernScore;
  /** Individual typology angle in degrees, from the calibrated cheek patch. */
  itaDegrees: number;
  timestamp: string;
}

export interface CaptureMetadata {
  deviceModel: string;
  flashOn: boolean;
  timeOfDayHour: number;
  /** Proxy for illuminance: mean face luma 0–255 before normalisation. */
  meanFaceLuma: number;
  yawProxy: number;
  rollDegrees: number;
}

export interface QualityIssue {
  code:
    | 'too_dark'
    | 'too_bright'
    | 'clipped_highlights'
    | 'blurry'
    | 'face_turned'
    | 'face_tilted'
    | 'face_too_small';
  message: string;
}

export interface QualityReport {
  ok: boolean;
  issues: QualityIssue[];
  metadata: CaptureMetadata;
}

export interface ScanResult {
  attributes: AttributeVector;
  quality: QualityReport;
}
