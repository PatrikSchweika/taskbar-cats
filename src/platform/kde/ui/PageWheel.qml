// Scrolls a page with the wheel, whatever the pointer is on.
//
// KDE's style lets the wheel move a slider. Somebody who scrolls the page past
// one means the page. So this lies over the page and takes all of the wheel,
// and nothing else: clicks and hovering go through it. It also scrolls to what
// the Tab key gets to.
import QtQuick
import org.kde.kirigami as Kirigami
import "kde.mjs" as Kde

MouseArea {
	id: area

	// The SettingsPopup it is in.
	required property var popup
	// The ScrollView it scrolls.
	required property var view

	readonly property var page: view.contentItem
	// As far as KDE's own pages go with one notch.
	readonly property real notch: 20 * Qt.styleHints.wheelScrollLines

	// Inside KWin, this is KWin's version.
	readonly property real notchDelta: Kde.notchDelta(Application.version)

	// Adds up where to go.
	readonly property var sums: new Kde.PageScroll()
	readonly property real end: page.contentHeight - page.height

	function scroll(wheel) {
		// Nothing but angleDelta, also for a touchpad: KWin never fills pixelDelta
		// for its own windows.
		const by = -wheel.angleDelta.y / notchDelta * notch
		glideTo(sums.by(by, page.contentY, glide.running, end, Screen.devicePixelRatio))
	}

	function glideTo(y) {
		glide.stop()
		if (y === page.contentY) return
		glide.to = y
		glide.start()
	}

	// Scroll to what the keyboard has moved to. What was clicked is in sight.
	function reveal(item) {
		if ([Qt.TabFocusReason, Qt.BacktabFocusReason].includes(item?.focusReason)) scrollTo(item)
	}

	// Scroll as little as it takes to have all of it in sight, or else its top.
	function scrollTo(item) {
		if (!view.visible) return
		// It may be elsewhere, as in a drop-down.
		let parent = item
		while (parent && parent !== page.contentItem) parent = parent.parent
		if (!parent) return
		const top = item.mapToItem(parent, 0, 0).y - Kirigami.Units.gridUnit
		const bottom = top + item.height + 2 * Kirigami.Units.gridUnit
		const to = Math.min(top, Math.max(page.contentY, bottom - page.height))
		if (to !== page.contentY) glideTo(sums.to(to, end, Screen.devicePixelRatio))
	}

	parent: view
	anchors.fill: parent
	z: 2
	acceptedButtons: Qt.NoButton
	onWheel: wheel => popup.act("scrolling the settings", () => scroll(wheel))

	// Or the page rounds to pixels of its own, which at 150 % are not the screen's.
	Binding {
		target: area.page
		property: "pixelAligned"
		value: false
		when: glide.running
	}

	NumberAnimation {
		id: glide

		target: area.page
		property: "contentY"
		duration: Kirigami.Units.longDuration
		easing.type: Easing.OutCubic
	}
}
