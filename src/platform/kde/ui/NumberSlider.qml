// A slider for whole numbers. The wheel does not move it: see PageWheel.qml.
import QtQuick.Controls as QQC
import org.kde.kirigami as Kirigami

QQC.Slider {
	// The user takes hold of it, and lets go. Use these and not `pressed`: that also
	// counts while an arrow key is down, and Qt ends it only when this slider gets to
	// see the key come up. After Tab another control does.
	signal held()
	signal letGo()

	stepSize: 1
	implicitWidth: 150
	// Or KDE's style draws a line for every number there is.
	Kirigami.StyleHints.tickMarkStepSize: -1
	onPressedChanged: pressed ? held() : letGo()
	onActiveFocusChanged: if (!activeFocus) pressed = false
	onEnabledChanged: if (!enabled) pressed = false
	onVisibleChanged: if (!visible) pressed = false
	// The mouse still has it, though the keyboard has moved on.
	onMoved: if (!pressed) pressed = true
}
