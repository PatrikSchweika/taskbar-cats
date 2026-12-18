/**
 * One cat's own page in the settings window: a large preview, and everything
 * that can be changed about it.
 *
 * The page keeps no state of its own. Controls hand the user's changes to the
 * {@link CatEditor}, and {@link CatPage.refresh} shows what is stored.
 */
import type { CatEditor } from "../../../core/catEditor.js";
import {
	CAT_SIZE_MAX,
	CAT_SIZE_MIN,
	customSize,
	NAME_MAX,
} from "../../../core/cats.js";
import {
	ACCESSORY_LABELS,
	FUR_LABELS,
	PATTERN_LABELS,
	SIZE_LABELS,
	TAIL_LABELS,
	TEMPERAMENT_LABELS,
	TEMPERAMENT_LINES,
} from "../../../core/catText.js";
import {
	type Coat,
	CUSTOM_PALETTE,
	DEFAULT_ACCESSORY_COLOUR,
	FURS,
	formatCoat,
	PATTERNS,
	TAILS,
} from "../../../core/coat.js";
import type { Settings } from "../../../core/config.js";
import {
	ACCESSORIES,
	formatAccessory,
	type Look,
	parseAccessory,
	resolveCatLook,
	startingCoat,
} from "../../../core/looks.js";
import { LAST_CAT } from "../../../core/rehoming.js";
import type { Season } from "../../../core/season.js";
import { labelOf } from "../../../core/settingsText.js";
import { TEMPERAMENTS } from "../../../core/temperament.js";
import { colourInput, dropDown, element, row } from "./dom.js";
import type { SpritePreview } from "./preview.js";
import { WINDOWS_WORDS } from "./words.js";

export type MakePreview = (size: number, still?: boolean) => SpritePreview;

/** What every cat wears on top of its own things right now. */
export interface Hats {
	settings: Pick<Settings, "christmasHats" | "newYearHats">;
	season: Season | null;
}

interface CatPageOptions {
	editor: CatEditor;
	id: string;
	makePreview: MakePreview;
	hats: () => Hats;
	onBack: () => void;
	onRehome: () => void;
}

const NO_HATS = { christmasHats: false, newYearHats: false };
const SIZE_CHOICES = ["small", "normal", "large", "custom"] as const;

/** One of a set of choices of which exactly one is picked. */
interface Choice {
	label: HTMLLabelElement;
	input: HTMLInputElement;
}

function choice(group: string, text: string, onPick: () => void): Choice {
	const label = element("label", "choice");
	const input = element("input");
	input.type = "radio";
	input.name = group;
	input.addEventListener("change", () => {
		if (input.checked) onPick();
	});
	label.append(input, element("span", undefined, text));
	return { label, input };
}

export class CatPage {
	readonly element = element("div", "cat-page");
	readonly id: string;
	private readonly _editor: CatEditor;
	private readonly _hats: () => Hats;
	private readonly _back = element("button", "back");
	private readonly _title = element("h1");
	private readonly _preview: SpritePreview;
	private readonly _surprise = element("button", undefined, "Surprise me");
	private readonly _undo = element("button", undefined, "Undo");
	private readonly _name = element("input");
	private readonly _temperament = dropDown(
		TEMPERAMENTS,
		(t) => TEMPERAMENT_LABELS[t],
	);
	private readonly _temperamentLine = element("div", "hint");
	private readonly _furs = new Map<
		string,
		{ input: HTMLInputElement; preview: SpritePreview; look: Look | null }
	>();
	private readonly _coatRows: HTMLElement[];
	private readonly _markingsRow: HTMLElement;
	private readonly _pattern = dropDown(PATTERNS, (p) => PATTERN_LABELS[p]);
	private readonly _fur = colourInput();
	private readonly _markings = colourInput();
	private readonly _eyes = colourInput();
	private readonly _tail = dropDown(["", ...TAILS], (t) => TAIL_LABELS[t]);
	private readonly _accessory = dropDown(
		["", ...ACCESSORIES],
		(a) => ACCESSORY_LABELS[a],
	);
	private readonly _colour = colourInput();
	private readonly _colourRow: HTMLElement;
	private readonly _sizes = new Map<string, HTMLInputElement>();
	private readonly _pixels = element("input");
	private readonly _pixelsReadout = element("span", "value");
	private readonly _pixelsRow: HTMLElement;
	private readonly _rehome = element("button", "danger");
	private readonly _rehomeBox = element("div", "rehome-box");
	private _look: Look | null = null;

	constructor(options: CatPageOptions) {
		const { editor, id, makePreview, hats, onBack, onRehome } = options;
		this._editor = editor;
		this.id = id;
		this._hats = hats;

		// -- heading and preview --------------------------------------------
		this._back.setAttribute("aria-label", "Back to your cats");
		this._back.textContent = "‹";
		this._back.addEventListener("click", onBack);
		const heading = element("div", "heading");
		heading.append(this._back, this._title);
		this._preview = makePreview(128);
		this._surprise.title = "Try on random looks";
		this._surprise.addEventListener("click", () => editor.surprise(id));
		this._undo.addEventListener("click", () => {
			editor.undoRoll(id);
			// A disabled button loses the focus, and the keyboard its place.
			if (this._undo.disabled) this._surprise.focus();
		});
		// Undo is always there, so that Surprise me stays put under the pointer.
		const rolls = element("div", "rolls");
		rolls.append(this._surprise, this._undo);
		const top = element("div", "top");
		top.append(this._preview.element, rolls);

		// -- name -----------------------------------------------------------
		this._name.type = "text";
		this._name.maxLength = NAME_MAX;
		this._name.setAttribute("aria-label", "Name");
		this._name.addEventListener("focus", () => editor.beginName(id));
		this._name.addEventListener("input", () =>
			editor.typeName(id, this._name.value),
		);
		this._name.addEventListener("blur", () => {
			this._name.value = editor.endName(id);
		});
		const random = element("button", undefined, "🎲");
		random.title = "Random name";
		random.setAttribute("aria-label", "Random name");
		random.addEventListener("click", () => editor.randomName(id));
		const naming = element("div", "naming");
		naming.append(this._name, random);

		// -- temperament ----------------------------------------------------
		this._temperament.setAttribute("aria-label", "Temperament");
		this._temperament.addEventListener("change", () => {
			const picked = TEMPERAMENTS.find((t) => t === this._temperament.value);
			if (picked) editor.update(id, { temperament: picked });
		});
		const temperamentRow = row("Temperament", undefined, this._temperament);
		// Its hint is about the one picked, so it changes with it.
		temperamentRow.querySelector(".text")?.append(this._temperamentLine);

		// -- fur ------------------------------------------------------------
		const furs = element("fieldset", "furs");
		furs.appendChild(element("legend", "title", "Fur"));
		for (const fur of [...FURS, CUSTOM_PALETTE]) {
			const { label, input } = choice("fur", FUR_LABELS[fur] ?? fur, () =>
				this._pickFur(fur),
			);
			const preview = makePreview(48, true);
			label.insertBefore(preview.element, label.lastChild);
			furs.appendChild(label);
			this._furs.set(fur, { input, preview, look: null });
		}
		this._markingsRow = row("Markings", undefined, this._markings);
		this._coatRows = [
			row("Pattern", undefined, this._pattern),
			row("Fur", "the belly and outline are shades of it", this._fur),
			this._markingsRow,
			row("Eyes", undefined, this._eyes),
		];
		// "change", not "input": the colour picker fires that on every move, and
		// each colour passed over would be composed.
		for (const control of [
			this._pattern,
			this._fur,
			this._markings,
			this._eyes,
		])
			control.addEventListener("change", () =>
				editor.update(id, { coat: formatCoat(this._coat) }),
			);

		// -- the rest of its looks ------------------------------------------
		this._tail.addEventListener("change", () =>
			editor.update(id, { tail: this._tail.value }),
		);
		this._colour.value = DEFAULT_ACCESSORY_COLOUR;
		this._colourRow = row("Accessory colour", undefined, this._colour);
		for (const control of [this._accessory, this._colour])
			control.addEventListener("change", () => this._wear());

		const sizeLabel = labelOf("size", WINDOWS_WORDS);
		const sizes = element("div", "sizes");
		sizes.setAttribute("role", "radiogroup");
		sizes.setAttribute("aria-label", "Size");
		for (const size of SIZE_CHOICES) {
			const { label, input } = choice("size", SIZE_LABELS[size], () => {
				const cat = editor.get(id);
				if (!cat) return;
				editor.update(id, {
					size: size === "custom" ? customSize(cat.size) : size,
				});
			});
			sizes.appendChild(label);
			this._sizes.set(size, input);
		}
		this._pixels.type = "range";
		this._pixels.min = String(CAT_SIZE_MIN);
		this._pixels.max = String(CAT_SIZE_MAX);
		this._pixels.setAttribute("aria-label", "Custom size in pixels");
		this._pixels.addEventListener("input", () =>
			editor.update(id, { size: Number(this._pixels.value) }),
		);
		this._pixelsRow = row(
			"Custom size",
			undefined,
			this._pixels,
			this._pixelsReadout,
		);

		// -- goodbye --------------------------------------------------------
		this._rehome.addEventListener("click", onRehome);
		this._rehomeBox.appendChild(this._rehome);

		this.element.append(
			heading,
			top,
			row("Name", undefined, naming),
			temperamentRow,
			furs,
			...this._coatRows,
			row("Tail", undefined, this._tail),
			row("Accessory", undefined, this._accessory),
			this._colourRow,
			row(sizeLabel.title, sizeLabel.hint, sizes),
			this._pixelsRow,
			this._rehomeBox,
		);
		this.refresh();
	}

	/** Everything the pictures on this page show, for the sprites to wear. */
	get looks(): Look[] {
		return [this._look, ...[...this._furs.values()].map((f) => f.look)].filter(
			(look) => look !== null,
		);
	}

	/** Call once {@link looks} are being worn. */
	dress(): void {
		if (this._look) this._preview.setLook(this._look.key);
		for (const { preview, look } of this._furs.values())
			if (look) preview.setLook(look.key);
	}

	focus(): void {
		this._back.focus();
	}

	destroy(): void {
		this._preview.destroy();
		for (const { preview } of this._furs.values()) preview.destroy();
		this.element.remove();
	}

	/** Show the cat as it is stored now. */
	refresh(): void {
		const cat = this._editor.get(this.id);
		if (!cat) return;
		this._title.textContent = cat.name;
		const { settings, season } = this._hats();
		this._look = resolveCatLook(cat, settings, season);
		this._undo.disabled = !this._editor.canUndoRoll(this.id);
		// While it is being typed the field is the user's.
		if (document.activeElement !== this._name) this._name.value = cat.name;
		this._temperament.value = cat.temperament;
		this._temperamentLine.textContent = TEMPERAMENT_LINES[cat.temperament];

		const coat = startingCoat(cat);
		for (const [fur, shown] of this._furs) {
			shown.input.checked = fur === cat.fur;
			shown.look = resolveCatLook(
				{
					fur,
					coat: fur === CUSTOM_PALETTE ? formatCoat(coat) : "",
					tail: "",
					accessory: "",
				},
				NO_HATS,
				null,
			);
		}
		this._pattern.value = coat.pattern;
		this._fur.value = coat.fur;
		this._markings.value = coat.markings;
		this._eyes.value = coat.eyes;
		for (const coatRow of this._coatRows)
			coatRow.hidden = cat.fur !== CUSTOM_PALETTE;
		// A plain cat has no markings to colour.
		if (coat.pattern === "plain") this._markingsRow.hidden = true;

		this._tail.value = cat.tail;
		const accessory = parseAccessory(cat.accessory);
		this._accessory.value = accessory?.name ?? "";
		this._colourRow.hidden = !accessory;
		if (accessory) this._colour.value = accessory.colour;

		const custom = typeof cat.size === "number";
		const size = custom ? "custom" : cat.size;
		for (const [name, input] of this._sizes) input.checked = name === size;
		this._pixelsRow.hidden = !custom;
		this._pixels.value = String(customSize(cat.size));
		this._pixelsReadout.textContent = `${this._pixels.value} px`;

		const { canRehome } = this._editor;
		this._rehome.textContent = `Rehome ${cat.name}`;
		this._rehome.disabled = !canRehome;
		this._rehomeBox.title = canRehome ? "" : LAST_CAT;
	}

	private get _coat(): Coat {
		return {
			pattern: this._pattern.value as Coat["pattern"],
			fur: this._fur.value,
			markings: this._markings.value,
			eyes: this._eyes.value,
		};
	}

	private _pickFur(fur: string): void {
		const cat = this._editor.get(this.id);
		if (!cat) return;
		// Custom starts from the coat the cat is wearing. Another fur leaves the
		// custom one stored, for when it is picked again.
		this._editor.update(
			this.id,
			fur === CUSTOM_PALETTE
				? { fur, coat: formatCoat(startingCoat(cat)) }
				: { fur },
		);
	}

	/** Put on the accessory that is picked, in the colour that is picked. */
	private _wear(): void {
		const name = ACCESSORIES.find((a) => a === this._accessory.value);
		this._editor.update(this.id, {
			accessory: name
				? formatAccessory({ name, colour: this._colour.value })
				: "",
		});
	}
}
