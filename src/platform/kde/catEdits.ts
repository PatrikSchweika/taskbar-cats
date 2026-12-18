/**
 * What can be changed on the page of the cat that is open in the settings popup,
 * as it is for {@link PopupModel}, which passes the user's clicks on.
 *
 * The rules are CatEditor's. This adds what only a page has: the cat it is about,
 * and what the user is in the middle of.
 */
import type { CatEditor } from "../../core/catEditor.js";
import { type CatRecord, customSize } from "../../core/cats.js";
import {
	type Coat,
	CUSTOM_PALETTE,
	DEFAULT_ACCESSORY_COLOUR,
	FURS,
	formatCoat,
	isColour,
	parseCoat,
} from "../../core/coat.js";
import {
	formatAccessory,
	parseAccessory,
	startingCoat,
} from "../../core/looks.js";
import type { ColourPart, SizeChoice } from "./page.js";
import type { SettingsStore } from "./store.js";

export class CatEdits {
	private readonly _editor: CatEditor;
	private readonly _store: Pick<SettingsStore, "hold" | "release">;
	private _openCat: string | null = null;
	/** What the cat's accessory has, or had when it last wore one. */
	private _accessoryColour = DEFAULT_ACCESSORY_COLOUR;
	/** A colour nobody wears yet: its slider is held, or its field typed in. */
	private _picked: { part: ColourPart; colour: string } | null = null;

	constructor(
		editor: CatEditor,
		store: Pick<SettingsStore, "hold" | "release">,
	) {
		this._editor = editor;
		this._store = store;
	}

	get openCat(): string | null {
		return this._openCat;
	}

	/** Null also when the open cat is gone. */
	get cat(): CatRecord | null {
		return this._openCat ? this._editor.get(this._openCat) : null;
	}

	get accessoryColour(): string {
		return this._accessoryColour;
	}

	open(id: string): void {
		this._openCat = id;
		this._accessoryColour = DEFAULT_ACCESSORY_COLOUR;
	}

	leave(): void {
		this.end();
		this._openCat = null;
		this._editor.leavePage();
	}

	/** Whatever is being dragged or typed counts as it is, and is stored. */
	end(): void {
		try {
			this.takeColour();
		} finally {
			// Also releases what a slider has changed.
			this.endName();
		}
	}

	/** The cats have changed, by whatever means. */
	changed(): void {
		const accessory = parseAccessory(this.cat?.accessory ?? "");
		if (accessory) this._accessoryColour = accessory.colour;
	}

	pickFur(fur: string): void {
		const { cat } = this;
		if (!cat) return;
		// Its own starts from the coat it is wearing. Another fur leaves that one
		// stored, for when it is picked again.
		if (fur === CUSTOM_PALETTE)
			this._editor.update(cat.id, { fur, coat: formatCoat(startingCoat(cat)) });
		else if (FURS.includes(fur)) this._editor.update(cat.id, { fur });
	}

	setCoat(patch: Partial<Coat>): void {
		const { cat } = this;
		if (!cat) return;
		const coat = parseCoat(formatCoat({ ...startingCoat(cat), ...patch }));
		if (coat) this._editor.update(cat.id, { coat: formatCoat(coat) });
	}

	setAccessory(name: string, colour = this._accessoryColour): void {
		const { cat } = this;
		if (!cat) return;
		const accessory = parseAccessory(`${name} ${colour}`);
		if (accessory || !name)
			this._editor.update(cat.id, {
				accessory: accessory ? formatAccessory(accessory) : "",
			});
	}

	setSize(size: SizeChoice | number): void {
		const { cat } = this;
		if (!cat) return;
		if (size === "custom")
			this._editor.update(cat.id, { size: customSize(cat.size) });
		else if (
			typeof size === "number"
				? Number.isFinite(size)
				: size === "small" || size === "normal" || size === "large"
		)
			this._editor.update(cat.id, { size });
	}

	pickColour(part: ColourPart, colour: string): void {
		// There is room for one, and the other part's is not to be lost.
		if (this._picked && this._picked.part !== part) this.takeColour();
		this._picked = { part, colour };
	}

	takeColour(): void {
		const picked = this._picked;
		this._picked = null;
		if (!picked || !isColour(picked.colour)) return;
		const { part, colour } = picked;
		if (part !== "accessory") this.setCoat({ [part]: colour });
		else {
			const worn = parseAccessory(this.cat?.accessory ?? "");
			if (worn) this.setAccessory(worn.name, colour);
		}
	}

	beginName(): void {
		if (this._openCat) this._editor.beginName(this._openCat);
	}

	typeName(text: string): void {
		if (!this._openCat) return;
		this._store.hold();
		this._editor.typeName(this._openCat, text);
	}

	endName(): void {
		if (this._openCat) this._editor.endName(this._openCat);
		this._store.release();
	}
}
