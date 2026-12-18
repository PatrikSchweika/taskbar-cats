/**
 * The core's views, drawn with QML items.
 *
 * QML makes the items and knows what they look like. All that happens here is
 * setting their properties. Everything is in logical pixels, as KWin scales the
 * finished window itself.
 */
import type {
	CatView,
	FlakeLook,
	FlakeView,
	FrameHandle,
	LabelView,
} from "../../core/types.js";

/** A QML item. Colours, sources and the like are set on it directly. */
export interface Item {
	x: number;
	y: number;
	z: number;
	width: number;
	height: number;
	visible: boolean;
	opacity: number;
	destroy(): void;
	[property: string]: unknown;
}

/** Hands out places in front of everything that already has one. */
export class Stack {
	private _top = 0;

	next(): number {
		return ++this._top;
	}
}

/** A cat, a piece of furniture or the mouse. */
export class SpriteView implements CatView {
	private readonly _item: Item;
	private readonly _stack: Stack;
	private _size = 0;
	private _shown: FrameHandle = null;

	/** Furniture and the mouse stay behind the cats until they are raised. */
	constructor(item: Item, stack: Stack) {
		this._item = item;
		this._stack = stack;
	}

	setSize(logical: number): void {
		this._size = logical;
		this._item.width = logical;
		this._item.height = logical;
	}

	pixelSize(): number {
		return this._size;
	}

	setFrame(frame: FrameHandle): void {
		// Without a frame the last one stays: an empty source is a blank cat.
		if (!frame || frame === this._shown) return;
		this._shown = frame;
		this._item.source = frame;
	}

	place(x: number, y: number, facing: number): void {
		this._item.x = x;
		this._item.y = y;
		this._item.facing = facing;
	}

	raise(): void {
		this._item.z = this._stack.next();
	}

	destroy(): void {
		this._item.destroy();
	}
}

/** A name tag. */
export class TagView implements LabelView {
	private readonly _item: Item;

	constructor(item: Item) {
		this._item = item;
	}

	setText(text: string): void {
		this._item.text = text;
	}

	place(centreX: number, bottomY: number): void {
		const item = this._item;
		item.x = Math.round(centreX - item.width / 2);
		item.y = Math.round(bottomY - item.height);
	}

	setVisible(visible: boolean): void {
		this._item.visible = visible;
	}

	destroy(): void {
		this._item.destroy();
	}
}

/** A snowflake or a piece of confetti. */
export class SpeckView implements FlakeView {
	private readonly _item: Item;

	constructor(item: Item, { width, height, colour }: FlakeLook) {
		this._item = item;
		item.width = width;
		item.height = height;
		item.color = colour;
		// Placed on the next tick; until then it is in the corner.
		item.opacity = 0;
	}

	place(x: number, y: number, opacity: number): void {
		this._item.x = x;
		this._item.y = y;
		this._item.opacity = opacity;
	}

	destroy(): void {
		this._item.destroy();
	}
}
