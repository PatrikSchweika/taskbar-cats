// The settings: the cats, and everything else there is to change.
//
// A popup, because KWin gives the keyboard to no other window a script opens. It
// closes by itself when something else is clicked. It is then only hidden, so
// that it comes back scrolled to where it was.
import QtQuick
import QtQuick.Controls as QQC
import QtQuick.Layouts
import QtQuick.Window as QW
import org.kde.kirigami as Kirigami
import "kde.mjs" as Kde

QW.Window {
	id: window

	// The PopupModel, which knows and decides everything.
	required property var model
	required property var guard

	// Everything shown reads this, and so is read again whenever it changes.
	property int revision: 0
	// Which picture the previews are at.
	property int step: 0
	property var sections: []
	property var cats: []
	// The page that is open, instead of the list. While none is, that of the last.
	property bool pageOpen: false
	property var page: Kde.anyPage()

	// What a click does.
	function act(what, job) {
		guard.once(what, job)
	}

	// How many parts of it are made: the list of cats, and then each section. Those
	// of a cat's page come after that, and it counts them itself.
	property int made: 0

	// The model has changed.
	function refresh() {
		read()
		made = sections.length + 1
	}

	// Make one more part of it, ahead of time: all at once takes KWin more than a
	// frame. @returns whether there is more.
	function prepare() {
		if (made === 0) read()
		if (made <= sections.length) made++
		else if (catPage.made < catPage.parts) catPage.made++
		return made <= sections.length || catPage.made < catPage.parts
	}

	function read() {
		const keys = byKeys()
		const left = focusedEntry()
		cats = model.cats
		Kde.updateKeys(catIds, cats.map(cat => cat.id))
		// Only when they are others, as this goes through all of the rows.
		const now = model.sections
		if (now !== sections) sections = now
		const open = model.page
		const last = pageOpen ? page.cat.id : null
		if (open) page = open
		pageOpen = open !== null
		revision = model.revision
		if (open && open.cat.id !== last) {
			catPage.turn()
			focusOn(back, keys)
		} else if (last && !open) {
			focusOn(entries.itemAt(cats.findIndex(cat => cat.id === last)), keys)
		} else if (left && !cats.some(cat => cat.id === left.id)) {
			// That cat is gone, and the next one has its place.
			focusOn(entries.itemAt(Math.min(left.at, entries.count - 1)), keys)
		}
	}

	// Where the keyboard goes on from. Shown only to those who use it.
	function focusOn(item, keys) {
		item?.forceActiveFocus(keys ? Qt.TabFocusReason : Qt.MouseFocusReason)
	}

	function byKeys() {
		return activeFocusItem?.visualFocus === true
	}

	// The cat in the list whose row, or a button in it, has the focus.
	function focusedEntry() {
		for (let item = activeFocusItem; item; item = item.parent)
			for (let at = 0; at < entries.count; at++)
				if (entries.itemAt(at) === item) return { at, id: item.key }
		return null
	}

	// Scroll to something on the page that is open.
	function scrollTo(item) {
		for (const wheel of [homeWheel, pageWheel]) wheel.scrollTo(item)
	}

	// A Rect. @see PopupModel.place
	function moveTo(place) {
		x = place.x
		y = place.y
		width = place.w
		height = place.h
	}

	flags: Qt.Popup | Qt.FramelessWindowHint
	title: "Taskbar Cats"
	color: "transparent"
	onVisibleChanged: if (!visible) act("closing the settings", () => model.closed())

	// A click beside everything does so, as everywhere.
	function leaveField() {
		act("leaving a field", () => sheet.forceActiveFocus(Qt.MouseFocusReason))
	}

	onActiveFocusItemChanged: act("scrolling to what has the focus", () => {
		for (const wheel of [homeWheel, pageWheel]) wheel.reveal(activeFocusItem)
	})

	// Opened before all of its page was made. The rest follows a part per frame.
	Timer {
		interval: 16
		repeat: true
		running: window.visible && window.pageOpen && catPage.made < catPage.parts
		onTriggered: window.act("making a cat's page", () => catPage.made++)
	}

	Shortcut {
		sequence: "Escape"
		onActivated: window.close()
	}

	Timer {
		interval: Kde.PREVIEW_FRAME_MS
		repeat: true
		running: window.visible
		onTriggered: window.guard.run(() => window.step++, "showing the previews")
	}

	ListModel { id: catIds }

	PageWheel {
		id: homeWheel

		popup: window
		view: home
	}
	PageWheel {
		id: pageWheel

		popup: window
		view: catPage
	}

	Rectangle {
		id: sheet

		anchors.fill: parent
		radius: Kirigami.Units.cornerRadius
		color: Kirigami.Theme.backgroundColor
		border.color: Kirigami.ColorUtils.linearInterpolation(Kirigami.Theme.backgroundColor, Kirigami.Theme.textColor, Kirigami.Theme.frameContrast)

		TapHandler { onTapped: window.leaveField() }

		ColumnLayout {
			anchors.fill: parent
			anchors.margins: 1
			spacing: 0

			RowLayout {
				spacing: Kirigami.Units.smallSpacing
				Layout.margins: Kirigami.Units.largeSpacing
				Layout.leftMargin: window.pageOpen ? Kirigami.Units.largeSpacing : Kirigami.Units.gridUnit

				QQC.ToolButton {
					id: back

					visible: window.pageOpen
					icon.name: "go-previous-symbolic"
					Accessible.name: "Back to your cats"
					onClicked: window.act("leaving a cat's page", () => window.model.back())
				}
				Kirigami.Heading {
					text: window.pageOpen ? window.page.cat.name : "Taskbar Cats"
					textFormat: Text.PlainText
					elide: Text.ElideRight
					level: 2
					Layout.fillWidth: true
				}
				QQC.ToolButton {
					icon.name: "window-close-symbolic"
					Accessible.name: "Close"
					onClicked: window.close()
				}
			}

			Kirigami.Separator { Layout.fillWidth: true }

			QQC.ScrollView {
				id: home

				visible: !window.pageOpen
				contentWidth: availableWidth
				Layout.fillWidth: true
				Layout.fillHeight: true

				ColumnLayout {
					width: home.availableWidth
					spacing: Kirigami.Units.gridUnit

					ColumnLayout {
						spacing: 0
						Layout.topMargin: Kirigami.Units.largeSpacing
						Layout.leftMargin: Kirigami.Units.gridUnit
						Layout.rightMargin: Kirigami.Units.gridUnit

						RowLayout {
							Layout.bottomMargin: Kirigami.Units.smallSpacing

							Kirigami.Heading {
								text: "Your cats"
								level: 3
								Layout.fillWidth: true
							}
							// Around the button, as a disabled one does not notice the pointer.
							Item {
								implicitWidth: adopt.implicitWidth
								implicitHeight: adopt.implicitHeight

								QQC.Button {
									id: adopt

									enabled: { window.revision; return window.model.canAdopt }
									text: "Adopt"
									icon.name: "list-add-symbolic"
									onClicked: window.act("adopting a cat", () => window.model.adopt())
								}
								HoverHandler { id: overAdopt }
								QQC.ToolTip.visible: overAdopt.hovered && !adopt.enabled
								QQC.ToolTip.delay: Kirigami.Units.toolTipDelay
								QQC.ToolTip.text: Kde.FULL_HOUSE
							}
						}

						Repeater {
							id: entries

							model: catIds

							CatEntry {
								required property string key

								popup: window
								cat: window.cats.find(cat => cat.id === key) ?? null
								Layout.fillWidth: true
								// So that what is in it lines up with the rest.
								Layout.leftMargin: -padding
								Layout.rightMargin: -padding
							}
						}
					}

					Repeater {
						// How many there are never changes, only what is in them.
						model: window.made > 1 ? window.sections.length : 0

						SettingsSection {
							required property int index

							popup: window
							section: index < window.made - 1 ? window.sections[index] : null
							Layout.leftMargin: Kirigami.Units.gridUnit
							Layout.rightMargin: Kirigami.Units.gridUnit
						}
					}

					Item { implicitHeight: 1 }
				}
			}

			CatPage {
				id: catPage

				visible: window.pageOpen
				popup: window
				values: window.page
				Layout.fillWidth: true
				Layout.fillHeight: true
			}

			Kirigami.Separator {
				visible: farewell.visible
				Layout.fillWidth: true
			}
			RowLayout {
				id: farewell

				visible: message.text !== ""
				Layout.margins: Kirigami.Units.largeSpacing
				Layout.leftMargin: Kirigami.Units.gridUnit
				Layout.rightMargin: Kirigami.Units.gridUnit

				QQC.Label {
					id: message

					text: { window.revision; return window.model.notice ?? "" }
					textFormat: Text.PlainText
					wrapMode: Text.Wrap
					Layout.fillWidth: true
				}
				QQC.Button {
					text: "Undo"
					icon.name: "edit-undo-symbolic"
					onClicked: window.act("bringing a cat back", () => window.model.undo())
				}
			}
		}
	}
}
