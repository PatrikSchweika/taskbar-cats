/**
 * The seasons the cats can dress up for.
 *
 * A new one takes a choice in `CHOICE_SETTINGS.season`, an entry here with its
 * own settings, and whatever it puts on the cats. Both settings windows list
 * what is here, so they need no more than names for the new switches. No two
 * run on the same day, so it never matters which is listed first.
 */
import type { BOOL_SETTINGS, SeasonChoice } from "./config.js";

export type Season = Exclude<SeasonChoice, "auto" | "off">;

interface SeasonInfo {
	title: string;
	/** When it runs, in words. */
	dates: string;
	/** When it runs, by the user's own calendar. */
	runs(now: Date): boolean;
	/** The settings that belong to it alone. */
	settings: readonly (keyof typeof BOOL_SETTINGS)[];
}

function isNewYear(now: Date): boolean {
	const month = now.getMonth();
	const day = now.getDate();
	return (month === 11 && day === 31) || (month === 0 && day === 1);
}

export const SEASONS: Record<Season, SeasonInfo> = {
	christmas: {
		title: "Christmas",
		dates: "1 December to 6 January, except New Year",
		runs: (now) =>
			!isNewYear(now) &&
			(now.getMonth() === 11 || (now.getMonth() === 0 && now.getDate() <= 6)),
		settings: ["christmasHats", "christmasSnow"],
	},
	"new-year": {
		title: "New Year",
		dates: "31 December and 1 January",
		runs: isNewYear,
		settings: ["newYearHats", "newYearConfetti"],
	},
};

export const SEASON_NAMES = Object.keys(SEASONS) as Season[];

/** The season to dress for: the one picked, or else whichever is on today. */
export function currentSeason(choice: SeasonChoice, now: Date): Season | null {
	if (choice === "off") return null;
	if (choice !== "auto") return choice;
	return SEASON_NAMES.find((name) => SEASONS[name].runs(now)) ?? null;
}
