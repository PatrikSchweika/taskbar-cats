// A cat that walks on the spot, as it looks in the settings.
import QtQuick
import "kde.mjs" as Kde

Image {
	id: preview

	// The SettingsPopup it is in.
	required property var popup
	// A look's key, as in CatRow.
	required property string look

	function show() {
		// Behind a cat's page. It catches up once it is back.
		if (!visible) return
		const picture = popup.model.frame(look, popup.step)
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
