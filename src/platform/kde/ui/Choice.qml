// One of a few things of which exactly one is picked, all of them in sight.
//
// For the keyboard they are one stop, as radio buttons are in a browser: Tab goes
// to the one that is picked, and the arrows pick another.
import QtQuick
import QtQuick.Controls as QQC
import QtQuick.Layouts
import QtQuick.Templates as T
import org.kde.kirigami as Kirigami

T.RadioButton {
	id: choice

	// The Repeater that makes all of them, and which of them this is.
	required property var group
	required property int index
	// The SettingsPopup and a look's key, for one with a picture.
	property var popup: null
	property string look: ""

	function tint(colour, alpha) {
		return Qt.rgba(colour.r, colour.g, colour.b, alpha)
	}

	// Also another cat's picture goes, at once.
	function renew() {
		picture.renew()
	}

	focusPolicy: checked ? Qt.StrongFocus : Qt.ClickFocus
	hoverEnabled: true
	padding: Kirigami.Units.smallSpacing
	leftPadding: Kirigami.Units.largeSpacing
	rightPadding: Kirigami.Units.largeSpacing
	implicitWidth: implicitContentWidth + leftPadding + rightPadding
	implicitHeight: implicitContentHeight + topPadding + bottomPadding

	Keys.onPressed: event => {
		const by = { [Qt.Key_Left]: -1, [Qt.Key_Up]: -1, [Qt.Key_Right]: 1, [Qt.Key_Down]: 1 }[event.key]
		if (!by) return
		event.accepted = true
		const next = group.itemAt((index + by + group.count) % group.count)
		next.click()
		next.forceActiveFocus(Qt.TabFocusReason)
	}

	contentItem: ColumnLayout {
		spacing: Kirigami.Units.smallSpacing

		Preview {
			id: picture

			visible: choice.popup !== null
			popup: choice.popup
			look: choice.look
			still: true
			Layout.preferredWidth: 48
			Layout.preferredHeight: 48
			Layout.alignment: Qt.AlignHCenter
		}
		QQC.Label {
			text: choice.text
			font: choice.popup ? Kirigami.Theme.smallFont : Kirigami.Theme.defaultFont
			horizontalAlignment: Text.AlignHCenter
			elide: Text.ElideRight
			Layout.fillWidth: true
		}
	}

	background: Rectangle {
		radius: Kirigami.Units.cornerRadius
		color: choice.checked ? choice.tint(Kirigami.Theme.highlightColor, 0.22)
			: choice.tint(Kirigami.Theme.textColor, choice.hovered ? 0.07 : 0)
		border.width: choice.visualFocus ? 2 : 1
		border.color: choice.checked ? Kirigami.Theme.highlightColor
			: Kirigami.ColorUtils.linearInterpolation(Kirigami.Theme.backgroundColor, Kirigami.Theme.textColor, Kirigami.Theme.frameContrast)
	}
}
