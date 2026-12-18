// One cat in the list: what it looks like, who it is, and a way to let it go.
import QtQuick
import QtQuick.Controls as QQC
import QtQuick.Layouts
import org.kde.kirigami as Kirigami
import "kde.mjs" as Kde

QQC.ItemDelegate {
	id: entry

	// The SettingsPopup it is in.
	required property var popup
	// A CatRow. Null for a moment when the cat has just left.
	property var cat: null
	readonly property string name: cat?.name ?? ""

	padding: Kirigami.Units.smallSpacing
	// KDE's list items leave the Tab key to their list, and this is in none.
	focusPolicy: Qt.StrongFocus
	Keys.onReturnPressed: click()
	Keys.onEnterPressed: click()
	Accessible.name: name
	onClicked: popup.act("opening a cat's page", () => popup.model.open(cat.id))

	contentItem: RowLayout {
		spacing: Kirigami.Units.largeSpacing

		Preview {
			popup: entry.popup
			look: entry.cat?.look ?? ""
			Layout.preferredWidth: 48
			Layout.preferredHeight: 48
		}

		ColumnLayout {
			spacing: 0
			Layout.fillWidth: true

			QQC.Label {
				text: entry.name
				// Names are the user's own words, never markup.
				textFormat: Text.PlainText
				elide: Text.ElideRight
				Layout.fillWidth: true
			}
			Hint { text: entry.cat?.about ?? "" }
		}

		// Around the button, as a disabled one does not notice the pointer.
		Item {
			implicitWidth: rehome.implicitWidth
			implicitHeight: rehome.implicitHeight

			// A disabled button lets clicks through, and the row would open.
			TapHandler {
				enabled: !rehome.enabled
				gesturePolicy: TapHandler.WithinBounds
			}

			QQC.ToolButton {
				id: rehome

				enabled: { entry.popup.revision; return entry.popup.model.canRehome }
				icon.name: "window-close-symbolic"
				Accessible.name: "Rehome " + entry.name
				onClicked: entry.popup.act("rehoming a cat", () => entry.popup.model.rehome(entry.cat.id))
			}
			HoverHandler { id: overRehome }
			QQC.ToolTip.visible: overRehome.hovered
			QQC.ToolTip.delay: Kirigami.Units.toolTipDelay
			QQC.ToolTip.text: rehome.enabled ? "Rehome " + entry.name : Kde.LAST_CAT
		}

		Kirigami.Icon {
			source: "go-next-symbolic"
			implicitWidth: Kirigami.Units.iconSizes.small
			implicitHeight: Kirigami.Units.iconSizes.small
		}
	}
}
