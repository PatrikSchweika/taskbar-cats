// A list to pick one thing from, by what is stored for it.
import QtQuick
import QtQuick.Controls as QQC

QQC.ComboBox {
	// Each with its value and its text.
	required property var choices
	required property string picked
	required property string name

	signal pick(string value)

	model: choices
	textRole: "text"
	valueRole: "value"
	// As with the sliders, the wheel is for the page.
	wheelEnabled: false
	currentIndex: choices.findIndex(choice => choice.value === picked)
	Accessible.name: name
	onActivated: pick(currentValue)
}
