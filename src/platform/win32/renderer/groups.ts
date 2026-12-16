/** The headings of the settings window, the same and in the same order as GNOME's. */
export const GROUPS = [
	"Behaviour",
	"Mischief",
	"Furniture and toys",
	"Technical",
] as const;

type Group = (typeof GROUPS)[number];

const PLACES = new Map<string, Group>([
	["attraction", "Behaviour"],
	["attractRadius", "Behaviour"],
	["maxSpeed", "Behaviour"],
	["sleepAfter", "Behaviour"],
	["social", "Behaviour"],
	["playFrequency", "Behaviour"],
	["nameTags", "Behaviour"],
	["scratchIcons", "Mischief"],
	["wiggleIcons", "Mischief"],
	["beds", "Furniture and toys"],
	["scratchers", "Furniture and toys"],
	["bowls", "Furniture and toys"],
	["hungerAfter", "Furniture and toys"],
	["mouseInterval", "Furniture and toys"],
	["fps", "Technical"],
]);

/**
 * The heading a setting goes under. One that nobody has placed still shows up,
 * under Technical, so a new setting can never go missing.
 */
export function groupOf(setting: string): Group {
	return PLACES.get(setting) ?? "Technical";
}
