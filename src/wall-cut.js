/** Camera-side wall cutaway so the hero stays visible in tight corridors.
 *  Only the column between camera and player is lowered. A radius half-disk
 *  bitten a hole in long plaza walls when walking past. */
export const WALL_FULL = 1.15;
export const WALL_CUT = 0.36;

/** Whether a wall `dx, dz` tiles from a point stands between it and the camera. */
export const hidesFocus = (dx, dz, towardX, towardZ) => {
  const along = dx * towardX + dz * towardZ;
  const sideways = Math.abs(dx * towardZ - dz * towardX);
  return along > 0.2 && along < 1.55 && sideways < 0.7;
};

export const wallHeight = (dx, dz, towardX, towardZ, town = false) =>
  !town && hidesFocus(dx, dz, towardX, towardZ) ? WALL_CUT : WALL_FULL;

/** How far from the hero a known creature or object still lowers the wall hiding it. */
export const FOCUS_REACH = 10;
