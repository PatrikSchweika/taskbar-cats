/**
 * The one module QML imports.
 *
 * The polyfills come first and have to stay first: modules run in the order
 * they are imported, and src/core/ needs them. The build checks it.
 */
import "./polyfills.js";
// Nothing uses these two yet. Importing them makes the build put them through
// the same loading as the finished script.
import "../../core/colony.js";
import "./assets.js";

export { VERSION } from "./build.js";
