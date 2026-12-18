// The window the cats are drawn in, along the bottom of a screen. It lies over
// the panel and never takes the mouse: KWin reads that flag once, when the
// window is made.
import QtQuick
import QtQuick.Window as QW
import "kde.mjs" as Kde

QW.Window {
	id: strip

	// Around the furniture, while it is being arranged. @see Arranging
	property var outlines: []
	readonly property int drawnSize: Kde.drawnSize(stage.Screen.devicePixelRatio)

	// Read by KWin, by this name. Before Plasma 6.7 it is all that lets clicks
	// through to the panel: the flag below for it is not looked at.
	readonly property bool outputOnly: true

	flags: Qt.FramelessWindowHint | Qt.BypassWindowManagerHint | Qt.WindowTransparentForInput | Qt.WindowDoesNotAcceptFocus
	color: "transparent"

	function make(kind, layer) {
		const kinds = { sprite, label, flake }
		const layers = { snow, stage, tags }
		return kinds[kind].createObject(layers[layer])
	}

	// For the first picture that is not a file, Qt sets up its network code, which
	// takes a whole frame. Better now, while the script loads, than when the cats
	// turn up.
	Image {
		visible: false
		source: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1' height='1'/%3E"
	}

	// Back to front.
	Item { id: snow; anchors.fill: parent }
	Repeater {
		// Only how many there are. So none is made again when one is dragged.
		model: strip.outlines.length

		Outline {
			required property int index

			outline: strip.outlines[index] ?? null
		}
	}
	Item { id: stage; anchors.fill: parent }
	Item { id: tags; anchors.fill: parent }

	Component {
		id: sprite

		Image {
			property real facing: 1

			// Pixel art: drawn small, and enlarged without blurring it.
			smooth: false
			sourceSize: Qt.size(strip.drawnSize, strip.drawnSize)
			// A new frame loads in the background. Show the last one until then.
			retainWhileLoading: true
			transform: Scale {
				origin.x: width / 2
				xScale: facing
			}
		}
	}

	Component {
		id: label

		Rectangle {
			property alias text: name.text

			width: name.implicitWidth + 12
			height: name.implicitHeight + 2
			radius: 4
			color: "#cc141414"
			visible: false

			Text {
				id: name
				anchors.centerIn: parent
				// Names are the user's own words, never markup.
				textFormat: Text.PlainText
				color: "white"
				font.pixelSize: 12
			}
		}
	}

	Component {
		id: flake

		Rectangle {}
	}
}
