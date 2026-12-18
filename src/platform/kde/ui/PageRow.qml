// One row of a cat's page: its words on the left, and what is put in it on the
// right. It looks like a SettingRow, which is made from the settings table.
import QtQuick
import QtQuick.Layouts
import org.kde.kirigami as Kirigami

RowLayout {
	id: entry

	required property string title
	property string hint: ""
	default property alias control: place.data

	spacing: Kirigami.Units.largeSpacing
	Layout.fillWidth: true

	RowText {
		title: entry.title
		hint: entry.hint
	}

	RowLayout {
		id: place

		spacing: Kirigami.Units.smallSpacing
	}
}
