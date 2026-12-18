// A heading of the settings with the rows under it.
import QtQuick
import QtQuick.Layouts
import org.kde.kirigami as Kirigami
import "kde.mjs" as Kde

ColumnLayout {
	id: block

	// The SettingsPopup it is in.
	required property var popup
	// As rows.ts describes it. Null until it is to be made.
	required property var section

	// By key, for the rows that are made below. Filled in place, so that a row
	// that is on its way out does not find itself gone.
	readonly property var byKey: ({})

	function update() {
		if (!section) return
		for (const row of section.rows) byKey[Kde.keyOf(row)] = row
		Kde.updateKeys(keys, section.rows.map(row => Kde.keyOf(row)))
	}

	spacing: Kirigami.Units.largeSpacing
	Layout.fillWidth: true
	onSectionChanged: update()
	Component.onCompleted: update()

	ColumnLayout {
		spacing: 0

		Kirigami.Heading {
			text: block.section?.title ?? ""
			level: 3
			Layout.fillWidth: true
		}
		Hint { text: block.section?.hint ?? "" }
	}

	// Not the rows themselves: a new list of those would make every slider anew,
	// also the one that is being dragged.
	ListModel { id: keys }

	Repeater {
		model: keys

		SettingRow {
			required property string key

			popup: block.popup
			row: block.byKey[key]
		}
	}
}
