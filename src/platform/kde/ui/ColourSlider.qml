// A slider that shows the colours it goes through. KDE's own cannot: its groove
// and its handle are one picture.
import QtQuick
import QtQuick.Controls as QQC
import org.kde.kirigami as Kirigami

NumberSlider {
	id: slider

	property alias colours: groove.gradient

	// A colour's hue is seldom a whole number, and must not become one by a click.
	snapMode: QQC.Slider.NoSnap
	implicitHeight: handle.implicitHeight

	background: Rectangle {
		id: groove

		x: slider.handle.width / 2
		y: (slider.height - height) / 2
		width: slider.width - slider.handle.width
		height: 8
		radius: height / 2
		border.color: Kirigami.ColorUtils.linearInterpolation(Kirigami.Theme.backgroundColor, Kirigami.Theme.textColor, Kirigami.Theme.frameContrast)
	}

	handle: Rectangle {
		readonly property bool lit: slider.hovered || slider.pressed || slider.visualFocus

		x: slider.visualPosition * (slider.width - width)
		y: (slider.height - height) / 2
		implicitWidth: 20
		implicitHeight: 20
		radius: height / 2
		color: Kirigami.Theme.backgroundColor
		border.width: slider.visualFocus ? 2 : 1
		border.color: lit ? Kirigami.Theme.highlightColor
			: Kirigami.ColorUtils.linearInterpolation(Kirigami.Theme.backgroundColor, Kirigami.Theme.textColor, 0.5)
	}
}
