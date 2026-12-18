// One row of the settings: its words on the left and its control on the right.
import QtQuick
import QtQuick.Controls as QQC
import QtQuick.Layouts
import org.kde.kirigami as Kirigami
import "kde.mjs" as Kde

RowLayout {
	id: entry

	// The SettingsPopup it is in.
	required property var popup
	// As rows.ts describes it. Always the same one for this item.
	required property var row

	readonly property var value: { popup.revision; return popup.model.value(row) }
	readonly property bool isHeading: row.kind === "heading"

	function set(value) {
		popup.act("changing a setting", () => popup.model.set(row, value))
	}

	// What is changed while a slider is held is stored when it is let go.
	function hold(pressed) {
		popup.act("holding a slider", () => pressed ? popup.model.hold() : popup.model.release())
	}

	spacing: Kirigami.Units.largeSpacing
	Layout.fillWidth: true
	Layout.topMargin: isHeading ? Kirigami.Units.largeSpacing : 0

	ColumnLayout {
		spacing: 0

		Kirigami.Heading {
			visible: entry.isHeading
			text: entry.row.label.title
			level: 4
			Layout.fillWidth: true
		}
		QQC.Label {
			visible: !entry.isHeading
			// Not the hint, which says why.
			enabled: entry.row.kind !== "switch" || entry.row.enabled
			text: entry.row.label.title
			wrapMode: Text.Wrap
			Layout.fillWidth: true
		}
		Hint { text: entry.row.label.hint ?? "" }
	}

	Loader {
		sourceComponent: ({ slider, switch: toggle, season, position, arrange })[entry.row.kind] ?? null
		visible: sourceComponent !== null
	}

	// A number is as wide as the widest one, or the slider would move with it.
	component Readout: QQC.Label {
		horizontalAlignment: Text.AlignRight
		Layout.minimumWidth: widest.width

		TextMetrics { id: widest; text: "3600" }
	}

	Component {
		id: slider

		RowLayout {
			spacing: Kirigami.Units.smallSpacing

			Readout { text: entry.value }
			NumberSlider {
				from: entry.row.min
				to: entry.row.max
				value: entry.value
				Accessible.name: entry.row.label.title
				onMoved: entry.set(value)
				onPressedChanged: entry.hold(pressed)
			}
		}
	}

	Component {
		id: position

		RowLayout {
			id: place

			readonly property bool auto: entry.value < 0
			// Where it goes when Auto is switched off: to where it was before, or
			// else to the middle, where it is sure to be seen. Not read back from the
			// slider, which is somewhere else for a moment while Auto changes.
			property real last: 50

			function keep() {
				if (entry.value >= 0) last = entry.value
			}

			Component.onCompleted: keep()

			Connections {
				target: entry
				function onValueChanged() { place.keep() }
			}

			spacing: Kirigami.Units.smallSpacing

			Readout { text: place.auto ? "auto" : entry.value }
			NumberSlider {
				enabled: !place.auto
				from: 0
				to: 100
				value: place.auto ? place.last : entry.value
				Accessible.name: entry.row.label.title
				onMoved: {
					place.last = value
					entry.set(value)
				}
				onPressedChanged: entry.hold(pressed)
			}
			QQC.CheckBox {
				text: "Auto"
				checked: place.auto
				Accessible.name: entry.row.label.title + ": Auto"
				onToggled: entry.set(checked ? Kde.AUTO_POSITION : place.last)
			}
		}
	}

	Component {
		id: toggle

		QQC.Switch {
			enabled: entry.row.enabled
			checked: entry.value === true
			Accessible.name: entry.row.label.title
			onToggled: entry.set(checked)
		}
	}

	Component {
		id: season

		QQC.ComboBox {
			model: entry.row.choices
			textRole: "text"
			// As with the sliders, the wheel is for the page.
			wheelEnabled: false
			valueRole: "value"
			currentIndex: entry.row.choices.findIndex(choice => choice.value === entry.value)
			Accessible.name: entry.row.label.title
			onActivated: entry.set(currentValue)
		}
	}

	Component {
		id: arrange

		QQC.Button {
			text: "Arrange on screen…"
			enabled: false
		}
	}
}
