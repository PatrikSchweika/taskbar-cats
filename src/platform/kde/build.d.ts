/**
 * What this build is.
 *
 * There is no build.ts. tools/kde.ts writes the real module while building, so
 * only kde.ts may import it, as with assets.d.ts.
 */

/** The release this is, from package.json. */
export const VERSION: string;

/** Log how long ticks take, and how long KWin was held. */
export const DEBUG: boolean;

/** Start with eight cats, and save nothing. */
export const CROWD: boolean;

/** Make every tick fail, or take 60 ms, to see that the cats then stop. */
export const FAULT: "throw" | "slow" | null;
