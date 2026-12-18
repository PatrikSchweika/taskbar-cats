// The small print under a title.
import QtQuick
import QtQuick.Controls as QQC
import QtQuick.Layouts
import org.kde.kirigami as Kirigami

QQC.Label {
	visible: text !== ""
	// Some hold what the user typed, which is never markup.
	textFormat: Text.PlainText
	wrapMode: Text.Wrap
	// As KDE's own small print. Its colour for what is disabled is too pale.
	opacity: 0.75
	font: Kirigami.Theme.smallFont
	Layout.fillWidth: true
}
