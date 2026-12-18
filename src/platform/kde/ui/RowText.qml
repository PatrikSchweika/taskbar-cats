// The words on the left of a row: what it is, with the small print under it.
import QtQuick
import QtQuick.Controls as QQC
import QtQuick.Layouts
import org.kde.kirigami as Kirigami

ColumnLayout {
	id: words

	required property string title
	property string hint: ""
	// For the rows that follow it.
	property bool isHeading: false
	// Not the small print, which says why.
	property bool dimmed: false

	spacing: 0

	Kirigami.Heading {
		visible: words.isHeading
		text: words.title
		level: 4
		Layout.fillWidth: true
	}
	QQC.Label {
		visible: !words.isHeading
		enabled: !words.dimmed
		text: words.title
		wrapMode: Text.Wrap
		Layout.fillWidth: true
	}
	Hint { text: words.hint }
}
