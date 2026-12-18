// What KWin loads, by this name and no other. It tells the App what is on the
// desktop and draws what comes back. Everything there is to decide is decided
// in TypeScript.
//
// Whatever calls into it from here, be it a timer, a shortcut or a click, goes
// through the guard: guard.run() for what repeats, guard.once() for the rest.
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

	function log(text) {
		console.warn("taskbar-cats: " + text)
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
			// Nothing is stored yet.
			saveSettings: () => {},
			saveButtons: () => {}
		}
		app = guard.start(() => Kde.createApp(host, { settings: "", buttons: "" }))
		if (app) ticker.start()
	}

	Component.onDestruction: {
		try {
			if (alarms) alarms.clear()
			if (app) app.destroy()
		} finally {
			if (strip) strip.destroy()
		}
	}
}
