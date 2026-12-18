// Lies over a piece of furniture while it is being arranged, and takes the press.
//
// The strip it is drawn in never takes the mouse, so that the rest of the panel
// can be clicked. There is nothing to see of this, and no hand for a pointer
// either: over windows of its own, KWin only ever shows the arrow.
import QtQuick
import QtQuick.Window as QW

QW.Window {
	id: handle

	// Cats.qml's root.
	required property var cats
	// The button went down here and has not been seen to come up, also when the
	// press was cancelled since.
	property bool down: false

	// A Rect, or null to be out of the way.
	function cover(place) {
		if (place) {
			x = place.x
			y = place.y
			width = place.w
			height = place.h
		}
		visible = place !== null
	}

	flags: Qt.FramelessWindowHint | Qt.BypassWindowManagerHint | Qt.WindowDoesNotAcceptFocus
	color: "transparent"

	MouseArea {
		anchors.fill: parent
		onPressed: {
			handle.down = true
			handle.cats.guard.once("taking hold of the furniture", handle.cats.takeHold)
		}
		onReleased: {
			handle.down = false
			handle.cats.guard.once("letting go of the furniture", handle.cats.letGo)
		}
		// Then there is no release.
		onCanceled: handle.cats.guard.once("losing hold of the furniture", handle.cats.loseHold)
	}
}
