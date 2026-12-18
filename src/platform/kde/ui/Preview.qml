// A cat that walks on the spot, or sits still, as it looks in the settings.
import QtQuick
import "kde.mjs" as Kde

Image {
	id: preview

	// The SettingsPopup it is in.
	required property var popup
	// A look's key, as in CatRow.
	required property string look
	// Only its first picture. One of the furs on a cat's page, which are made so.
	property bool still: false

	// It is of another cat from now on, so the last one's picture must not stay.
	function renew() {
		source = ""
		show()
	}

	function show() {
		// Behind a cat's page. It catches up once it is back.
		if (!visible) return
		const picture = still ? popup.model.still(look) : popup.model.frame(look, popup.step)
		// Without one the last one stays, so that new fur arrives all at once.
		if (picture) source = picture
	}

	// Pixel art, as in Strip.qml.
	smooth: false
	sourceSize: Qt.size(drawnSize, drawnSize)
	retainWhileLoading: true

	readonly property int drawnSize: Kde.drawnSize(Screen.devicePixelRatio)

	onLookChanged: show()
	onVisibleChanged: show()
	Component.onCompleted: show()

	Connections {
		target: preview.popup
		function onStepChanged() { preview.show() }
	}
}
