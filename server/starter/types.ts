export type GarmentCategory =
  | 'top'
  | 'bottom'
  | 'dress'
  | 'outerwear'
  | 'shoes'
  | 'accessory';

export type GarmentFit = 'fitted' | 'regular' | 'oversized';
export type GarmentPattern = 'solid' | 'subtle' | 'bold';

export interface HsvColor {
  h: number; // 0 - 360
  s: number; // 0 - 100
  v: number; // 0 - 100
}

export interface WardrobeItem {
  id: string;
  name: string;
  category: GarmentCategory;
  dominantHex: string;
  hsv: HsvColor;
  isNeutral: boolean;
  fit: GarmentFit;
  formality: 1 | 2 | 3 | 4 | 5; // 1: home, 2: casual, 3: smart casual, 4: office, 5: formal
  pattern: GarmentPattern;
  warmth: 1 | 2 | 3; // 1: cool/summer, 2: mild/AC, 3: warm/winter
  lastWornAt?: string;
}

export interface WeatherSnapshot {
  city?: string;
  temperatureC: number;
  rainProbability?: number; // 0 - 100
  fetchedAt?: string;
}

export type ScoreBand =
  | 'lech-tong'
  | 'an-toan'
  | 'hai-hoa'
  | 'noi-bat'
  | 'editorial';

export interface OutfitScoreBreakdown {
  score: number; // 0.00 - 100.00 (2 decimal places)
  formattedScore: string; // e.g. "96,67" or "69,69"
  vetoed: boolean;
  vetoReason?: string;
  band: ScoreBand;
  bandLabel: string;
  reason: string;
  axes: {
    color: number;      // max 30
    silhouette: number; // max 25
    formality: number;  // max 20
    weather: number;    // max 15
    contrast: number;   // max 10
  };
}
