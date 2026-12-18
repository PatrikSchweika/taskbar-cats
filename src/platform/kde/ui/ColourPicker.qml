// A row with a colour. Its swatch unfolds what the colour is picked with, right
// under it: KDE's own window for that would close the popup.
//
// A colour is only handed on once the slider is let go or the field is left, as
// each one a cat wears has to be composed. Until then only the swatch shows it,
// and the model knows it, in case the popup closes.
import QtQuick
import QtQuick.Controls as QQC
import QtQuick.Layouts
import org.kde.kirigami as Kirigami
import "kde.mjs" as Kde

ColumnLayout {
	id: picker

	// The SettingsPopup it is in.
	required property var popup
	// A ColourPart, as in page.ts.
	required property string part
	required property string title
	property string hint: ""
	// What the cat wears.
	required property string colour

	// Where the sliders are. Not worked out from the colour each time, or a grey
	// would forget its hue.
	property var hsv: ({ h: 0, s: 0, v: 0 })
	readonly property string shown: Kde.toHex(hsv)
	property bool open: false
	// The user has a slider or the field, so nothing else may move them.
	property bool busy: false

	// Another cat's page. It starts folded, with nothing of the last cat's.
	function renew() {
		open = false
		hsv = Kde.toHsv(colour)
	}

	// Go to what the cat wears now.
	function settle() {
		if (!busy) hsv = Kde.follow(hsv, colour)
	}

	function pick(colour) {
		popup.act("picking a colour", () => popup.model.pickColour(part, colour))
	}

	function take() {
		popup.act("changing a colour", () => popup.model.takeColour())
		settle()
	}

	function slide(change) {
		hsv = Object.assign({}, hsv, change)
		pick(shown)
	}

	function hold(held) {
		busy = held
		if (!held) take()
	}

	spacing: Kirigami.Units.smallSpacing
	Layout.fillWidth: true
	onColourChanged: settle()
	// At the lower edge it would unfold out of sight.
	onHeightChanged: if (open) popup.act("scrolling to the colours", () => popup.scrollTo(picker))
	Component.onCompleted: settle()

	PageRow {
		title: picker.title
		hint: picker.hint

		QQC.Button {
			implicitWidth: 64
			Accessible.name: picker.title + ": " + picker.shown
			onClicked: picker.popup.act("unfolding a colour", () => {
				tools.active = true
				picker.open = !picker.open
			})

			Rectangle {
				anchors.fill: parent
				anchors.margins: 7
				radius: 2
				color: picker.shown
				border.color: Qt.rgba(Kirigami.Theme.textColor.r, Kirigami.Theme.textColor.g, Kirigami.Theme.textColor.b, 0.3)
			}
		}
	}

	// Made when first unfolded, and then kept.
	Loader {
		id: tools

		active: false
		visible: picker.open
		Layout.fillWidth: true
		Layout.leftMargin: Kirigami.Units.gridUnit
		Layout.bottomMargin: Kirigami.Units.smallSpacing

		sourceComponent: GridLayout {
			columns: 2
			columnSpacing: Kirigami.Units.largeSpacing
			rowSpacing: Kirigami.Units.smallSpacing

			Hint { text: "Hue"; Layout.fillWidth: false }
			ColourSlider {
				to: 360
				value: picker.hsv.h * 360
				Accessible.name: picker.title + ": hue"
				Layout.fillWidth: true
				onMoved: picker.slide({ h: value / 360 })
				onHeld: picker.hold(true)
				onLetGo: picker.hold(false)
				colours: Gradient {
					orientation: Gradient.Horizontal
					GradientStop { position: 0; color: "#ff0000" }
					GradientStop { position: 1 / 6; color: "#ffff00" }
					GradientStop { position: 2 / 6; color: "#00ff00" }
					GradientStop { position: 3 / 6; color: "#00ffff" }
					GradientStop { position: 4 / 6; color: "#0000ff" }
					GradientStop { position: 5 / 6; color: "#ff00ff" }
					GradientStop { position: 1; color: "#ff0000" }
				}
			}

			Hint { text: "Saturation"; Layout.fillWidth: false }
			ColourSlider {
				to: 100
				value: picker.hsv.s * 100
				Accessible.name: picker.title + ": saturation"
				Layout.fillWidth: true
				onMoved: picker.slide({ s: value / 100 })
				onHeld: picker.hold(true)
				onLetGo: picker.hold(false)
				colours: Gradient {
					orientation: Gradient.Horizontal
					GradientStop { position: 0; color: Kde.toHex({ h: picker.hsv.h, s: 0, v: picker.hsv.v }) }
					GradientStop { position: 1; color: Kde.toHex({ h: picker.hsv.h, s: 1, v: picker.hsv.v }) }
				}
			}

			Hint { text: "Brightness"; Layout.fillWidth: false }
			ColourSlider {
				to: 100
				value: picker.hsv.v * 100
				Accessible.name: picker.title + ": brightness"
				Layout.fillWidth: true
				onMoved: picker.slide({ v: value / 100 })
				onHeld: picker.hold(true)
				onLetGo: picker.hold(false)
				colours: Gradient {
					orientation: Gradient.Horizontal
					GradientStop { position: 0; color: "#000000" }
					GradientStop { position: 1; color: Kde.toHex({ h: picker.hsv.h, s: picker.hsv.s, v: 1 }) }
				}
			}

			Hint { text: "Code"; Layout.fillWidth: false }
			QQC.TextField {
				id: field

				readonly property bool editing: activeFocus && picker.popup.visible
				readonly property string shown: picker.shown

				// While it is being typed the field is the user's.
				function show() {
					if (!editing) text = shown
				}

				function leave() {
					picker.busy = false
					picker.take()
					// What is no colour goes, and the old one is back.
					text = shown
				}

				implicitWidth: 100
				maximumLength: 7
				Accessible.name: picker.title + ": code, like #ff8000"
				Component.onCompleted: show()
				onShownChanged: show()
				onTextEdited: {
					picker.busy = true
					if (Kde.isColour(text)) picker.hsv = Kde.follow(picker.hsv, text.toLowerCase())
					picker.pick(text)
				}
				onAccepted: leave()
				onEditingChanged: if (!editing) leave()
			}
		}
	}
}
