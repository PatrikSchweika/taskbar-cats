/**
 * A snowflake or a piece of confetti in the overlay window: a small rectangle,
 * moved with a transform for the same reason the cats are.
 */
import type { FlakeLook, FlakeView } from "../../../core/types.js";

export class DomFlakeView implements FlakeView {
	readonly element: HTMLElement;

	/** @param parent the layer behind the stage, so it falls behind the cats. */
	constructor(parent: HTMLElement, { width, height, colour }: FlakeLook) {
		const element = document.createElement("div");
		element.className = "flake";
		element.style.width = `${width}px`;
		element.style.height = `${height}px`;
		element.style.background = colour;
		element.style.opacity = "0";
		parent.appendChild(element);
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
