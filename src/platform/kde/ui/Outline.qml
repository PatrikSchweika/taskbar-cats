// Around a piece of furniture while it is being arranged. Thicker, and in the
// accent colour, when it stands where the user put it.
import QtQuick
import org.kde.kirigami as Kirigami

Rectangle {
	// One of Arranging.outlines. Null for a moment when it is gone.
	property var outline: null
	readonly property bool pinned: outline?.pinned ?? false
	readonly property int thickness: pinned ? 3 : 2
	readonly property color tone: pinned ? Kirigami.Theme.highlightColor : Kirigami.Theme.textColor

	// All around the piece, which keeps its place on the floor.
	x: (outline?.rect.x ?? 0) - thickness
	y: (outline?.rect.y ?? 0) - thickness
	width: (outline?.rect.w ?? 0) + 2 * thickness
	height: (outline?.rect.h ?? 0) + 2 * thickness
	radius: 6
	color: Qt.alpha(tone, pinned ? 0.2 : 0.12)
	border.width: thickness
	border.color: Qt.alpha(tone, pinned ? 0.95 : 0.7)
}
