// A cat's own page: what it looks like, large, and everything that can be changed
// about it. The rows are those of the Windows window, in the same order.
//
// There is one page for all cats. It is made ahead of time and in parts, as all
// at once takes KWin more than a frame.
import QtQuick
import QtQuick.Controls as QQC
import QtQuick.Layouts
import org.kde.kirigami as Kirigami
import "kde.mjs" as Kde

QQC.ScrollView {
	id: page

	// The SettingsPopup it is in.
	required property var popup
	// A CatPageValues. Once the page has been left, those of the cat it was about.
	required property var values
	readonly property var model: popup.model
	readonly property string cat: values.cat.id

	// How many of its parts are made, of how many.
	property int made: 0
	readonly property int parts: 4

	// It is about another cat from now on.
	signal turned()

	function turn() {
		contentItem.contentY = 0
		turned()
	}

	function act(what, job) {
		popup.act(what, job)
	}

	function update(patch) {
		act("changing a cat", () => model.editor.update(cat, patch))
	}

	// Never shorter than down to where it is scrolled. When the last rows go, it
	// would otherwise move what is under the pointer.
	function fit() {
		contentHeight = Math.max(column.implicitHeight, contentItem.contentY + contentItem.height)
	}

	contentWidth: availableWidth
	// Past its end a finger would pull the page longer and longer, see fit().
	Component.onCompleted: contentItem.boundsBehavior = Flickable.StopAtBounds

	Connections {
		target: page.contentItem
		function onContentYChanged() { page.fit() }
		function onHeightChanged() { page.fit() }
	}

	component Part: Loader {
		required property int number

		active: page.made > number
		Layout.fillWidth: true
	}

	ColumnLayout {
		id: column

		width: page.availableWidth
		spacing: Kirigami.Units.largeSpacing
		onImplicitHeightChanged: page.fit()

		// Here too, as the page lets no click through to what is behind it.
		TapHandler { onTapped: page.popup.leaveField() }

		Part {
			number: 0
			Layout.topMargin: Kirigami.Units.largeSpacing
			sourceComponent: top
		}
		Part { number: 1; sourceComponent: furs }
		Part {
			number: 2
			visible: page.values.showCoat
			sourceComponent: coat
		}
		Part { number: 3; sourceComponent: rest }
		Item { implicitHeight: 1 }
	}

	component Rows: ColumnLayout {
		spacing: Kirigami.Units.largeSpacing
		// Its Loader is as wide as the page.
		anchors { left: parent?.left; right: parent?.right; leftMargin: Kirigami.Units.gridUnit; rightMargin: Kirigami.Units.gridUnit }
	}

	Component {
		id: top

		Rows {
			Preview {
				id: portrait

				popup: page.popup
				look: page.values.look
				Layout.preferredWidth: 128
				Layout.preferredHeight: 128
				Layout.alignment: Qt.AlignHCenter

				Connections {
					target: page
					function onTurned() { portrait.renew() }
				}
			}

			// Undo is always there, so that Surprise me stays put under the pointer.
			RowLayout {
				spacing: Kirigami.Units.smallSpacing
				Layout.alignment: Qt.AlignHCenter

				QQC.Button {
					id: surprise

					text: "Surprise me"
					icon.name: "randomize-symbolic"
					QQC.ToolTip.visible: hovered
					QQC.ToolTip.delay: Kirigami.Units.toolTipDelay
					QQC.ToolTip.text: "Try on random looks"
					onClicked: page.act("surprising a cat", () => page.model.editor.surprise(page.cat))
				}
				QQC.Button {
					id: undo

					enabled: page.values.canUndoRoll
					text: "Undo"
					icon.name: "edit-undo-symbolic"
					onClicked: page.act("taking a surprise back", () => {
						const reason = focusReason
						page.model.editor.undoRoll(page.cat)
						// A disabled button loses the focus, and the keyboard its place.
						if (!enabled) surprise.forceActiveFocus(reason)
					})
				}
			}

			PageRow {
				title: "Name"
				Layout.topMargin: Kirigami.Units.largeSpacing

				QQC.TextField {
					id: field

					readonly property bool editing: activeFocus && page.popup.visible
					readonly property string name: page.values.cat.name

					// While it is being typed the field is the user's.
					function show() {
						if (!editing) text = name
					}

					maximumLength: Kde.NAME_MAX
					Accessible.name: "Name"
					Component.onCompleted: show()
					onNameChanged: show()
					onTextEdited: page.act("naming a cat", () => page.model.typeName(text))
					onEditingChanged: {
						page.act("naming a cat", () => editing ? page.model.beginName() : page.model.endName())
						show()
					}
					// As if it was left and entered again.
					onAccepted: {
						page.act("naming a cat", () => {
							page.model.endName()
							page.model.beginName()
						})
						text = name
					}
				}
				QQC.Button {
					icon.name: "roll-symbolic"
					Accessible.name: "Random name"
					QQC.ToolTip.visible: hovered
					QQC.ToolTip.delay: Kirigami.Units.toolTipDelay
					QQC.ToolTip.text: "Random name"
					onClicked: page.act("naming a cat", () => page.model.editor.randomName(page.cat))
				}
			}

			PageRow {
				title: "Temperament"
				hint: page.values.line

				DropDown {
					choices: Kde.CHOICES.temperament
					picked: page.values.cat.temperament
					name: "Temperament"
					onPick: value => page.update({ temperament: value })
				}
			}
		}
	}

	Component {
		id: furs

		Rows {
			spacing: Kirigami.Units.smallSpacing

			QQC.Label { text: "Fur" }
			GridLayout {
				columns: 4
				columnSpacing: Kirigami.Units.smallSpacing
				rowSpacing: Kirigami.Units.smallSpacing
				uniformCellWidths: true
				Layout.fillWidth: true

				Repeater {
					id: allFurs

					// How many there are never changes, only what they show.
					model: page.values.furs.length

					Choice {
						id: one

						readonly property var fur: page.values.furs[index]

						group: allFurs
						popup: page.popup
						look: fur.look
						text: fur.label
						checked: fur.fur === page.values.cat.fur
						Layout.fillWidth: true
						onClicked: page.act("changing a cat's fur", () => page.model.pickFur(fur.fur))

						Connections {
							target: page
							function onTurned() { one.renew() }
						}
					}
				}
			}
		}
	}

	component Colour: ColourPicker {
		id: colour

		popup: page.popup

		Connections {
			target: page
			function onTurned() { colour.renew() }
		}
	}

	Component {
		id: coat

		Rows {
			PageRow {
				title: "Pattern"

				DropDown {
					choices: Kde.CHOICES.pattern
					picked: page.values.coat.pattern
					name: "Pattern"
					onPick: value => page.act("changing a cat's coat", () => page.model.setCoat({ pattern: value }))
				}
			}
			Colour {
				title: "Fur"
				hint: "the belly and outline are shades of it"
				part: "fur"
				colour: page.values.coat.fur
			}
			Colour {
				visible: page.values.showMarkings
				title: "Markings"
				part: "markings"
				colour: page.values.coat.markings
			}
			Colour {
				title: "Eyes"
				part: "eyes"
				colour: page.values.coat.eyes
			}
		}
	}

	Component {
		id: rest

		Rows {
			PageRow {
				title: "Tail"

				DropDown {
					choices: Kde.CHOICES.tail
					picked: page.values.cat.tail
					name: "Tail"
					onPick: value => page.update({ tail: value })
				}
			}
			PageRow {
				title: "Accessory"

				DropDown {
					choices: Kde.CHOICES.accessory
					picked: page.values.accessory
					name: "Accessory"
					onPick: value => page.act("changing an accessory", () => page.model.setAccessory(value))
				}
			}
			Colour {
				visible: page.values.showColour
				title: "Accessory colour"
				part: "accessory"
				colour: page.values.accessoryColour
			}
			PageRow {
				title: Kde.SIZE_ROW.title
				hint: Kde.SIZE_ROW.hint

				Repeater {
					id: sizes

					model: Kde.CHOICES.size.length

					Choice {
						readonly property var size: Kde.CHOICES.size[index]

						group: sizes
						text: size.text
						checked: size.value === page.values.size
						onClicked: page.act("changing a cat's size", () => page.model.setSize(size.value))
					}
				}
			}
			PageRow {
				visible: page.values.size === "custom"
				title: "Custom size"

				QQC.Label { text: page.values.pixels + " px" }
				NumberSlider {
					from: Kde.CAT_SIZE_MIN
					to: Kde.CAT_SIZE_MAX
					value: page.values.pixels
					Accessible.name: "Custom size in pixels"
					onMoved: page.act("changing a cat's size", () => page.model.setSize(value))
					onHeld: page.act("holding a slider", () => page.model.hold())
					onLetGo: page.act("holding a slider", () => page.model.release())
				}
			}

			// Around the button, as a disabled one does not notice the pointer.
			Item {
				implicitWidth: rehome.implicitWidth
				implicitHeight: rehome.implicitHeight
				Layout.topMargin: Kirigami.Units.largeSpacing
				Layout.bottomMargin: Kirigami.Units.largeSpacing
				Layout.maximumWidth: parent.width
				Layout.alignment: Qt.AlignHCenter

				QQC.Button {
					id: rehome

					anchors.fill: parent
					enabled: { page.popup.revision; return page.model.canRehome }
					// A lone & would underline the letter after it.
					text: "Rehome " + page.values.cat.name.replace(/&/g, "&&")
					icon.name: "window-close-symbolic"
					icon.color: Kirigami.Theme.negativeTextColor
					onClicked: page.act("rehoming a cat", () => page.model.rehome(page.cat))
				}
				HoverHandler { id: overRehome }
				QQC.ToolTip.visible: overRehome.hovered && !rehome.enabled
				QQC.ToolTip.delay: Kirigami.Units.toolTipDelay
				QQC.ToolTip.text: Kde.LAST_CAT
			}
		}
	}
}
