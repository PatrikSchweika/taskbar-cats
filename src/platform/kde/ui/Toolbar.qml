// What to do while the furniture is being arranged, and the way out of it. A
// window of its own, as the strip never takes the mouse.
import QtQuick
import QtQuick.Controls as QQC
import QtQuick.Layouts
import QtQuick.Window as QW
import org.kde.kirigami as Kirigami
import "kde.mjs" as Kde

QW.Window {
	id: toolbar

	// Cats.qml's root.
	required property var cats
	// An Arranging, and the Rect the strip has. Those of the last time while there
	// is nothing to arrange.
	property var arranging: null
	property var strip: null
	readonly property var place: arranging ? Kde.toolbarPlace(arranging.toolbar, { w: width, h: height }, strip) : { x: 0, y: 0 }

	// @param now null to go away.
	function show(now, around) {
		if (now) {
			strip = around
			arranging = now
		}
		visible = now !== null
	}

	flags: Qt.FramelessWindowHint | Qt.BypassWindowManagerHint | Qt.WindowDoesNotAcceptFocus
	color: "transparent"
	x: place.x
	y: place.y
	width: Math.ceil(Math.min(strip?.w ?? Infinity, content.implicitWidth + 2 * content.anchors.margins))
	height: Math.ceil(content.implicitHeight + 2 * content.anchors.margins)

	Rectangle {
		anchors.fill: parent
		radius: Kirigami.Units.cornerRadius
		color: Kirigami.Theme.backgroundColor
		border.color: Kirigami.ColorUtils.linearInterpolation(Kirigami.Theme.backgroundColor, Kirigami.Theme.textColor, Kirigami.Theme.frameContrast)

		RowLayout {
			id: content

			anchors.fill: parent
			anchors.margins: Kirigami.Units.largeSpacing
			spacing: Kirigami.Units.smallSpacing

			QQC.Label {
				// Already there when this is made, so that it has its size from the start.
				text: toolbar.arranging?.hint ?? Kde.ARRANGE_HINT
				// On a narrow screen.
				wrapMode: Text.Wrap
				Layout.fillWidth: true
				Layout.leftMargin: Kirigami.Units.gridUnit - Kirigami.Units.largeSpacing
				Layout.rightMargin: Kirigami.Units.largeSpacing
			}
			QQC.Button {
				text: "Reset all"
				onClicked: toolbar.cats.guard.once("resetting the furniture", () => toolbar.cats.app.resetAll())
			}
			QQC.Button {
				text: "Done"
				onClicked: toolbar.cats.guard.once("ending to arrange", () => toolbar.cats.arrange(false))
			}
		}
	}
}
