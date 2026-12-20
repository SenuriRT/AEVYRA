// The scanner line is drawn from SCAN_START to SCAN_START + SCAN_SPAN of the frame width (see useTimeline).
export const SCAN_START = 0.04
export const SCAN_SPAN = 0.92
export const SWEEP_WIDTH = 0.85

// Stereo position (-1 left .. +1 right) that matches where the scanner line is on screen.
// progress 0 -> the line is at the left edge, 1 -> the right edge. Width < 1 never hard-pans.
export const sweepPan = (progress, width = SWEEP_WIDTH) => {
  const p = Math.min(1, Math.max(0, progress))
  return width * (2 * (SCAN_START + SCAN_SPAN * p) - 1)
}
