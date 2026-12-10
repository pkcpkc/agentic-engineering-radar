export const RING_RADII = [160, 250, 340, 440];
export const OUTER_RING_RADIUS = 440;
export const OUTER_LABEL_RADIUS = OUTER_RING_RADIUS + 15;
export const LOWER_STAGE_LABEL_INSET = 4;
export const FIRST_STAGE_START = -162;
export const RADAR_CORE_RADIUS = 38;
export const RADAR_SWEEP_DURATION_MS = 3200;
export const SWEEP_ANCHOR_STAGE_ID = "architecture-workflows";
export const LONG_LABEL_STAGE_CLEARANCE_DEGREES = 16;
export const INITIAL_VIEW_BOX = { x: 10, y: 10, size: 980 };
export const MIN_VIEW_BOX_SIZE = 140;
export const SECTOR_GRADIENTS = [
  ["#102715", "#24512a"],
  ["#10271a", "#214d31"],
  ["#0f2622", "#205041"],
  ["#142713", "#345321"],
  ["#172713", "#414d21"],
];
export const STAGE_MARKER_COLORS = {
  "token-efficiency": "#80ed63",
  "architecture-workflows": "#52d7b4",
  "agent-memory": "#45c7d7",
  "kmp-testing": "#56a8ed",
  "kmp-agent-skills": "#aa95f5",
  "android-testing": "#ef9e5e",
  "ios-testing": "#f07892",
  "ui-e2e-testing": "#e8c85a",
  "release-feedback": "#d98af0",
};
export const FALLBACK_MARKER_COLORS = [
  "#80ed63",
  "#52d7b4",
  "#45c7d7",
  "#56a8ed",
  "#aa95f5",
  "#ef9e5e",
  "#f07892",
  "#e8c85a",
];
export const RING_BOUNDS = {
  adopt: [55, 160],
  trial: [160, 250],
  assess: [250, 340],
  hold: [340, 440],
};
