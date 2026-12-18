// What KWin loads, by this name and no other.
//
// KWin waits until it has read all of what it loads. Right after an install
// that takes it over 100 ms, in which nothing on the screen moves. So here is
// only this, and the cats are read beside everything else.
import QtQuick

Loader {
	asynchronous: true
	source: "Cats.qml"
}
