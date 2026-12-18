// What KWin loads, by this name and no other. It tells the App what is on the
// desktop and draws what comes back. Everything there is to decide is decided
// in TypeScript.
//
// Whatever calls into it from here, be it a timer, a shortcut or a click, goes
// through the guard: guard.run() for what repeats, guard.once() for the rest.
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

	// Made by the first save.
	property var saved: null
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
		if (!saved) saved = writer.createObject(root)
		saved[key] = text
	}

	function rect(g) {
		return { x: g.x, y: g.y, w: g.width, h: g.height }
	}

	// A DesktopFacts, as desktop.ts describes it.
	function facts() {
		const desktop = Workspace.currentDesktop
		const activity = Workspace.currentActivity
		const windows = []
		for (const w of Workspace.stackingOrder) {
			// Tooltips, menus and the like say nothing.
			if (!w.dock && !w.normalWindow && !w.fullScreen) continue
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
				icon: w.iconGeometry ? rect(w.iconGeometry) : null
			})
		}
		const pointer = Workspace.cursorPos
		return {
			screens: Workspace.screenOrder.map(o => ({ name: o.name, rect: rect(o.geometry) })),
			windows,
			pointer: { x: pointer.x, y: pointer.y },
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
		if (app.dressing) dresser.start()
	}

	function tick() {
		draw(app.tick(facts()))
	}

	function toggle() {
		app.hidden = !app.hidden
		// Now, and not when the timer gets to it: it is slow while they sleep.
		tick()
	}

	// Called by the guard, once it has had enough.
	function leave() {
		strip.visible = false
		ticker.stop()
		dresser.stop()
		beats.stop()
		alarms.clear()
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

	// Only for reading. One with properties writes to the file as soon as it finds
	// that one of them is not in there, and a damaged file has to stay as it is.
	Settings { id: stored; location: root.file }

	// For writing, which Qt does by itself a moment after a change, and when this
	// is destroyed.
	Component {
		id: writer

		Settings {
			property string settings
			property string buttons

			location: root.file
		}
	}

	ShortcutHandler {
		name: "Taskbar Cats: hide"
		text: "Taskbar Cats: hide or show"
		sequence: "Ctrl+Alt+C"
		onActivated: root.guard.once("hiding or showing the cats", root.toggle)
	}

	// Without a parent, as Qt does not show a window that has one.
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
		if (app) ticker.start()
	}

	Component.onDestruction: {
		try {
			if (alarms) alarms.clear()
			if (app) app.destroy()
		} finally {
			// Whatever fails, the strip must not stay on the screen.
			try {
				if (saved) saved.sync()
			} finally {
				if (strip) strip.destroy()
			}
		}
	}
}
