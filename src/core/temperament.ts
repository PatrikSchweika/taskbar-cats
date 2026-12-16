/**
 * The temperaments: what makes one cat act unlike another.
 *
 * Every cat runs the same logic (`core/cat.ts`) on numbers of its own, which
 * are the row of its temperament in {@link TRAITS}. All but the easygoing also
 * have one habit that no other cat has (`core/habits.ts`).
 */

export const TEMPERAMENTS = [
	"easygoing",
	"lazy",
	"playful",
	"hunter",
	"aloof",
	"glutton",
] as const;

export type Temperament = (typeof TEMPERAMENTS)[number];

export type HabitKind = "nap" | "zoomies" | "stalk" | "distance" | "food";

export interface Traits {
	/** Logical pixels per second at a full run. */
	topSpeed: number;
	/** How fast it wanders, as a share of top speed. Below half, it walks. */
	pace: number;
	/** How strongly the pointer draws it, 0 (not at all) to 100. */
	interest: number;
	/** How far above the floor, in logical pixels, it notices the pointer. */
	noticeRadius: number;
	/**
	 * Seconds the pointer is still before it naps. Never 0 and at most 60: the
	 * app slows down only once every cat is asleep.
	 */
	napAfter: number;
	/** Seconds after a meal before it is hungry again. */
	hungerAfter: number;
	/** How likely it is to start a game, next to the others. 0: never plays. */
	playfulness: number;
	/** Seconds it rests from play after a game. */
	playRest: number;
	/** What only this temperament does. */
	habit: HabitKind | null;
}

/** How every cat was before there were temperaments. */
const EASYGOING: Traits = {
	topSpeed: 160,
	pace: 0.55,
	interest: 60,
	noticeRadius: 260,
	napAfter: 20,
	hungerAfter: 1800,
	playfulness: 1,
	playRest: 8,
	habit: null,
};

export const TRAITS: Readonly<Record<Temperament, Readonly<Traits>>> = {
	easygoing: EASYGOING,
	lazy: {
		...EASYGOING,
		topSpeed: 110,
		pace: 0.4,
		interest: 30,
		noticeRadius: 160,
		napAfter: 10,
		playfulness: 0.3,
		habit: "nap",
	},
	playful: {
		...EASYGOING,
		topSpeed: 200,
		napAfter: 40,
		playfulness: 3,
		playRest: 4,
		habit: "zoomies",
	},
	hunter: {
		...EASYGOING,
		topSpeed: 240,
		interest: 100,
		noticeRadius: 500,
		napAfter: 30,
		habit: "stalk",
	},
	aloof: {
		...EASYGOING,
		topSpeed: 150,
		interest: 0,
		noticeRadius: 0,
		playfulness: 0,
		habit: "distance",
	},
	glutton: {
		...EASYGOING,
		topSpeed: 130,
		pace: 0.45,
		interest: 40,
		hungerAfter: 900,
		playfulness: 0.5,
		habit: "food",
	},
};

/** Those with a habit: whom a newly adopted cat can turn out to be. */
export const CHARACTERS: readonly Temperament[] = TEMPERAMENTS.filter(
	(name) => TRAITS[name].habit !== null,
);

/** A stored temperament. Anything unknown is a cat from before they existed. */
export function readTemperament(raw: unknown): Temperament {
	return TEMPERAMENTS.find((name) => name === raw) ?? "easygoing";
}
