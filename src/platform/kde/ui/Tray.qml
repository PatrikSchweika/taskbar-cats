// The icon in the system tray, and its menu.
//
// By itself, because Qt calls this module experimental: Cats.qml loads it with a
// Loader, so that without it only the icon is missing.
import QtQuick
import Qt.labs.platform as Platform
import "kde.mjs" as Kde

Platform.SystemTrayIcon {
	id: tray

	// Cats.qml's root.
	required property var cats

	visible: true
	icon.source: Qt.resolvedUrl("tray.png")
	tooltip: "Taskbar Cats"
	onActivated: reason => {
		if (reason === Platform.SystemTrayIcon.Trigger)
			tray.cats.guard.once("opening the settings", tray.cats.toggleSettings)
	}

	menu: Platform.Menu {
		// Or it opens by itself, as soon as it is made.
		visible: false

		Platform.MenuItem {
			text: "Settings…"
			onTriggered: tray.cats.guard.once("opening the settings", tray.cats.showSettings)
		}
		Platform.MenuItem {
			text: "Hide cats"
			checkable: true
			checked: tray.cats.catsHidden
			onTriggered: tray.cats.guard.once("hiding or showing the cats", tray.cats.toggle)
		}
		Platform.MenuItem {
			id: arrange

			text: "Arrange furniture"
			checkable: true
			checked: tray.cats.arranging
			onTriggered: tray.cats.guard.once("arranging the furniture", () => {
				// The click has ticked it, though it may not start, or fail to. Not at
				// once: Plasma has a menu of its own, and Qt tells it of no change that
				// is undone in the same go.
				Qt.callLater(arrange.follow)
				tray.cats.arrange(!tray.cats.arranging)
			})

			function follow() {
				checked = Qt.binding(() => tray.cats.arranging)
			}
		}
		Platform.MenuSeparator {}
		Platform.MenuItem {
			text: "Version " + Kde.VERSION
			enabled: false
		}
	}
}
