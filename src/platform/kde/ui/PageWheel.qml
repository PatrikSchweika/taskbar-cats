// Scrolls a page with the wheel, whatever the pointer is on.
//
// KDE's style lets the wheel move a slider. Somebody who scrolls the page past
// one means the page. So this lies over the page and takes all of the wheel,
// and nothing else: clicks and hovering go through it.
import QtQuick
import org.kde.kirigami as Kirigami

MouseArea {
	id: area

	// The SettingsPopup it is in.
	required property var popup
	// The ScrollView it scrolls.
	required property var view

	readonly property var page: view.contentItem
	// As far as KDE's own pages go with one notch.
	readonly property real notch: 20 * Qt.styleHints.wheelScrollLines

	function scroll(wheel) {
		const { pixelDelta, angleDelta } = wheel
		// From where it is on its way to, or quick notches would get lost.
		const from = glide.running ? glide.to : page.contentY
		const by = pixelDelta.y || angleDelta.y / 120 * notch
		const to = Math.max(0, Math.min(from - by, page.contentHeight - page.height))
		glide.stop()
		if (pixelDelta.y) {
			// A touchpad, which is smooth by itself.
			page.contentY = to
		} else {
			glide.to = to
			glide.start()
		}
	}

	parent: view
	anchors.fill: parent
	z: 2
	acceptedButtons: Qt.NoButton
	onWheel: wheel => popup.act("scrolling the settings", () => scroll(wheel))

	NumberAnimation {
		id: glide

		target: area.page
		property: "contentY"
		duration: Kirigami.Units.longDuration
		easing.type: Easing.OutCubic
	}
}
