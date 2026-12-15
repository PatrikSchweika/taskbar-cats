/** Which season the cats dress for. Christmas is the only one so far. */
import type { SeasonChoice } from "./config.js";

/** Whether it is Christmas for the cats: 1 December to 6 January, or forced. */
export function isChristmas(season: SeasonChoice, now: Date): boolean {
	if (season !== "auto") return season === "christmas";
	const month = now.getMonth();
	return month === 11 || (month === 0 && now.getDate() <= 6);
}
