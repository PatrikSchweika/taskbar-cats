// A slider for whole numbers. The wheel does not move it: see PageWheel.qml.
import QtQuick.Controls as QQC
import org.kde.kirigami as Kirigami

QQC.Slider {
	stepSize: 1
	implicitWidth: 150
	// Or KDE's style draws a line for every number there is.
	Kirigami.StyleHints.tickMarkStepSize: -1
}
