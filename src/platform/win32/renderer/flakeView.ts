/**
 * A snowflake in the overlay window: a small square, moved with a transform for
 * the same reason the cats are.
 */
import type { FlakeView } from "../../../core/types.js";

export class DomFlakeView implements FlakeView {
	readonly element: HTMLElement;

	/** Put behind everything on the stage, so it falls behind the cats. */
	constructor(parent: HTMLElement, size: number) {
		const element = document.createElement("div");
		element.className = "flake";
		element.style.width = `${size}px`;
		element.style.height = `${size}px`;
		element.style.opacity = "0";
		parent.insertBefore(element, parent.firstChild);
		this.element = element;
	}

	place(x: number, y: number, opacity: number): void {
		this.element.style.transform = `translate(${x}px, ${y}px)`;
		this.element.style.opacity = opacity.toFixed(2);
	}

	destroy(): void {
		this.element.remove();
	}
}
