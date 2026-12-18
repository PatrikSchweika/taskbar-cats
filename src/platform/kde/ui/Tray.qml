// The icon in the system tray, and its menu.
//
// By itself, because Qt calls this module experimental: main.qml loads it with a
// Loader, so that without it only the icon is missing.
import QtQuick
import Qt.labs.platform as Platform
import "kde.mjs" as Kde

Platform.SystemTrayIcon {
	id: tray

	// main.qml's root.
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
			text: "Arrange furniture"
			checkable: true
			enabled: false
		}
		Platform.MenuSeparator {}
		Platform.MenuItem {
			text: "Version " + Kde.VERSION
			enabled: false
		}
	}
}
