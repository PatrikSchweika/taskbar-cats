// The cats. It tells the App what is on the desktop and draws what comes back.
// Everything there is to decide is decided in TypeScript.
//
// Whatever calls into it from here, be it a timer, a shortcut or a click, goes
// through the guard: guard.run() for what repeats, guard.once() for the rest.
// guard.start() is for making the App, without which there is nothing to run.
import QtCore
import QtQuick
import org.kde.kwin
import "kde.mjs" as Kde

Item {
	id: root

	property var strip: null
	property var app: null
	property var guard: null
	property var alarms: null
	property var meter: null
	// Made a little after the cats, or when it is first opened.
	property var popup: null
	// What arranging the furniture takes. Made a little after the cats as well.
	property var toolbar: null
	property var handle: null
	// What window() has loaded, by file.
	readonly property var types: ({})
	// What prepare() has yet to do. Each returns whether it has more to make.
	readonly property var ahead: [
		["making the toolbar", () => reading("Toolbar.qml") || makeToolbar()],
		["making the handle", () => reading("Handle.qml") || makeHandle()],
		["making the settings", () => reading("SettingsPopup.qml") || prepareSettings()]
	]
	// App.hidden and App.arranging, for the tray's menu.
	property bool catsHidden: false
	property bool arranging: false

	readonly property string file: StandardPaths.writableLocation(StandardPaths.ConfigLocation) + "/taskbar-cats.conf"

	function log(text) {
		console.warn("taskbar-cats: " + text)
	}

	// What was stored. Null for settings that are missing from a file there is, as
	// then the file is damaged and not new.
	function load() {
		const found = String(StandardPaths.locate(StandardPaths.ConfigLocation, "taskbar-cats.conf")) === file
		return {
			settings: stored.value("settings") ?? (found ? null : ""),
			buttons: stored.value("buttons") ?? ""
		}
	}

	function save(key, text) {
		stored.setValue(key, text)
	}

	function rect(g) {
		return { x: g.x, y: g.y, w: g.width, h: g.height }
	}

	// A DesktopFacts, as desktop.ts describes it.
	function facts() {
		const desktop = Workspace.currentDesktop
		const activity = Workspace.currentActivity
		const windows = []
		const popups = []
		for (const w of Workspace.stackingOrder) {
			// Menus and our settings; the launcher, calendar and the like; messages.
			if (w.popupWindow || w.appletPopup || w.notification || w.criticalNotification) {
				popups.push(rect(w.frameGeometry))
				continue
			}
			// An app without a button says nothing, and none of our own has one.
			const icon = w.iconGeometry
			if (!w.dock && !w.fullScreen && !(w.normalWindow && icon?.width > 0)) continue
			const desktops = w.desktops
			const activities = w.activities
			windows.push({
				id: String(w.internalId),
				screen: w.output ? w.output.name : "",
				dock: w.dock,
				normal: w.normalWindow,
				hidden: w.hidden,
				minimized: w.minimized,
				fullScreen: w.fullScreen,
				// Being on none of them in particular means being on all.
				here: (!desktops.length || desktops.includes(desktop)) && (!activities.length || activities.includes(activity)),
				frame: rect(w.frameGeometry),
				icon: icon ? rect(icon) : null
			})
		}
		const pointer = Workspace.cursorPos
		return {
			screens: Workspace.screenOrder.map(o => ({ name: o.name, rect: rect(o.geometry) })),
			windows,
			pointer: { x: pointer.x, y: pointer.y },
			popups,
			mirrored: Application.layoutDirection === Qt.RightToLeft
		}
	}

	function draw(scene) {
		ticker.interval = scene.interval
		strip.x = scene.strip.x
		strip.y = scene.strip.y
		strip.width = scene.strip.w
		strip.height = scene.strip.h
		strip.visible = scene.visible
		drawArranging(scene)
		if (app.dressing) dresser.start()
		if (!popup?.visible) return
		const { place } = app.popup
		if (place) popup.moveTo(place)
		else popup.close()
	}

	function drawArranging({ arranging: now, strip: around }) {
		if (!now && !arranging) return
		if (now && !guard.once("arranging the furniture", () => { makeToolbar(); makeHandle(); return true })) {
			// Going on without one of them would fail on every tick, and cost the cats.
			log("cannot arrange the furniture without the toolbar and the handle")
			app.setArranging(false)
			now = null
		}
		if (now) arranging = true
		strip.outlines = now ? now.outlines : []
		if (toolbar) toolbar.show(now, around)
		if (handle) coverWithHandle(now && now.handle)
		// Last, so that the next tick tries again when one of them did not go away.
		if (!now) arranging = false
	}

	function coverWithHandle(place) {
		handle.cover(place)
		// Hidden with the button down, it never hears of the release, and Qt then
		// keeps the next press from it. The next one made knows nothing of that.
		if (place || !handle.down) return
		const old = handle
		handle = null
		old.destroy()
	}

	function tick() {
		draw(app.tick(facts()))
	}

	function toggle() {
		app.hidden = !app.hidden
		catsHidden = app.hidden
		// Now, and not when the timer gets to it: it is slow while they sleep.
		tick()
	}

	function arrange(on) {
		app.setArranging(on)
		tick()
	}

	// The mouse went down on the handle.
	function takeHold() {
		const pointer = Workspace.cursorPos
		app.press(pointer.x, pointer.y)
	}

	function letGo() {
		try {
			// The pointer may have moved since the last one.
			tick()
		} finally {
			app.release()
		}
	}

	// The mouse was taken away from the handle.
	function loseHold() {
		app.cancelPress()
	}

	// Make one of the windows the cats can do without. Were they named in here as
	// types, nothing at all would load when Plasma lacks something one of them
	// uses. Without a parent, as Qt does not show a window that has one.
	function window(file, properties) {
		// Also when it is still being read: then somebody is waiting for it.
		if (types[file]?.status !== Component.Ready) types[file] = Qt.createComponent(file)
		const type = types[file]
		const made = type.status === Component.Ready ? type.createObject(null, properties) : null
		if (!made) throw new Error(type.errorString() || file + " cannot be made")
		return made
	}

	// Have the file of such a window read, which takes KWin more than a frame if it
	// has to wait for it. @returns whether that still goes on.
	function reading(file) {
		if (!types[file]) types[file] = Qt.createComponent(file, Component.Asynchronous)
		return types[file].status === Component.Loading
	}

	// These make their window unless it is there, and throw if they cannot.
	function makeToolbar() {
		if (!toolbar) toolbar = window("Toolbar.qml", { cats: root })
	}

	function makeHandle() {
		if (!handle) handle = window("Handle.qml", { cats: root })
	}

	// Make a little of what is only needed later. Each window is apart from the
	// others, so that one that cannot be made does not keep the rest from it.
	// @returns whether there is more.
	function prepare() {
		const [what, make] = ahead[0]
		if (!guard.once(what, make)) ahead.shift()
		return ahead.length > 0
	}

	// @returns whether there is more of it to make.
	function prepareSettings() {
		if (popup) return popup.prepare()
		popup = window("SettingsPopup.qml", { model: app.popup, guard })
		return true
	}

	function showSettings() {
		// For where the panel is now.
		tick()
		const { place } = app.popup
		if (!place) return
		if (!popup) prepareSettings()
		popup.moveTo(place)
		app.popup.opened(() => {
			popup.refresh()
			popup.show()
		})
	}

	function toggleSettings() {
		if (popup?.visible) popup.close()
		else showSettings()
	}

	// Called whenever something in the settings is another.
	function settingsChanged() {
		// The cats show it at once, also when they sleep and ticks are slow.
		ticker.interval = Math.min(ticker.interval, Kde.ACTIVE_INTERVAL_MS)
		if (popup?.visible) popup.refresh()
	}

	// Called by the guard, once it has had enough. Without the cats, the tray icon
	// and the settings would do nothing, so they go as well.
	function leave() {
		try {
			// First, so that nothing can keep a slider that is held from being stored.
			// The popup cannot say so itself: the guard lets nothing through any more.
			if (app) app.popup.closed()
		} finally {
			for (const window of [strip, toolbar, handle]) if (window) window.visible = false
			ticker.stop()
			dresser.stop()
			beats.stop()
			alarms.clear()
			tray.active = false
			if (popup) popup.close()
		}
	}

	// For Alarms, which says what it may count on.
	function startTimer(ms, fn) {
		const timer = delay.createObject(root, { interval: ms })
		timer.triggered.connect(() => {
			timer.destroy()
			fn()
		})
		return () => timer.destroy()
	}

	Component { id: delay; Timer { running: true } }

	// Without properties of its own: with them it writes to the file as soon as it
	// finds that one is not in there, and a damaged file has to stay as it is. This
	// way it only writes what save() gives it. It is here from the start, because
	// the first save may come as late as when all this is being destroyed.
	Settings { id: stored; location: root.file }

	ShortcutHandler {
		name: "Taskbar Cats: hide"
		text: "Taskbar Cats: hide or show"
		sequence: "Ctrl+Alt+C"

		readonly property var key: new Kde.ShortcutKey()

		onActivated: root.guard.once("hiding or showing the cats", () => key.counts(Date.now()) && root.toggle())
	}

	// For those without a tray. KDE has the user pick the keys.
	ShortcutHandler {
		name: "Taskbar Cats: settings"
		text: "Taskbar Cats: settings"
		sequence: ""

		readonly property var key: new Kde.ShortcutKey()

		onActivated: root.guard.once("opening the settings", () => key.counts(Date.now()) && root.toggleSettings())
	}

	// Beside everything else. At a login its module takes 30 ms to load, and this
	// way that is not added to what the cats take.
	Loader { id: tray; asynchronous: true }

	// Without a parent, as window() says.
	Component { id: stripWindow; Strip {} }

	Timer {
		id: ticker
		interval: 33
		repeat: true
		onTriggered: root.guard.run(() => root.meter ? root.meter.time(root.tick) : root.tick())
	}

	Timer {
		id: dresser
		interval: 16
		repeat: true
		// After a failure the next tick starts it again, if there is more to do.
		onTriggered: if (!root.guard.run(() => root.app.compose(), "dressing the cats")) stop()
	}

	// So that opening the settings, or arranging the furniture, does not hold up
	// KWin for longer than it must.
	Timer {
		interval: 500
		repeat: true
		running: root.app !== null
		onTriggered: if (!root.prepare()) stop()
	}

	Timer {
		id: beats
		interval: Kde.Meter.BEAT_MS
		repeat: true
		onTriggered: root.guard.run(() => root.meter.beat(dresser.running), "measuring")
	}

	Component.onCompleted: {
		strip = stripWindow.createObject(null)
		guard = new Kde.TickGuard(log, Date.now, leave)
		alarms = new Kde.Alarms(startTimer, guard)
		if (Kde.DEBUG) {
			meter = new Kde.Meter(log, Date.now)
			beats.start()
		}
		const host = {
			make: strip.make,
			log,
			now: Date.now,
			after: alarms.after,
			saveSettings: text => save("settings", text),
			saveButtons: text => save("buttons", text)
		}
		app = guard.start(() => Kde.createApp(host, load()))
		if (!app) return
		app.popup.onChange = settingsChanged
		ticker.start()
		tray.setSource("Tray.qml", { cats: root })
	}

	Component.onDestruction: {
		try {
			if (alarms) alarms.clear()
			if (app) app.destroy()
		} finally {
			// Whatever fails, the strip must not stay on the screen.
			try {
				stored.sync()
			} finally {
				for (const window of [popup, toolbar, handle, strip]) if (window) window.destroy()
			}
		}
	}
}
