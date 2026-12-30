/**
 * Receipt paper: the width of the roll in this till's printer, chosen in POS Settings. Kept on the device, like its
 * QZ Tray printer, as tills in one shop can have different printers.
 */
const STORAGE_KEY = "pos_receipt_paper_width"

/** Paper width in mm → the width the printer can print on, centred on it */
const PRINTABLE_WIDTH_MM = { 58: 48, 80: 72 }
export const PAPER_WIDTHS_MM = Object.keys(PRINTABLE_WIDTH_MM).map(Number)
// The width receipts are designed for
const DEFAULT_WIDTH_MM = 80

export function getPaperWidth() {
	try {
		const width = Number(localStorage.getItem(STORAGE_KEY))
		return PRINTABLE_WIDTH_MM[width] ? width : DEFAULT_WIDTH_MM
	} catch {
		return DEFAULT_WIDTH_MM
	}
}

export function savePaperWidth(width) {
	try {
		localStorage.setItem(STORAGE_KEY, String(width))
	} catch {
		// Storage blocked: receipts print for an 80mm roll
	}
}

/**
 * CSS laying a receipt out for a roll narrower than the 80mm receipts are designed for ("" otherwise). QZ Tray
 * prints a picture of the page as on screen, so the formats' own "@media print" widths don't apply there: their
 * fixed 72mm would be shrunk, text and all, or cut off on a 58mm roll.
 */
export function paperCSS(paperWidth) {
	const printable = PRINTABLE_WIDTH_MM[paperWidth]
	if (!printable || paperWidth >= DEFAULT_WIDTH_MM) return ""
	return `
html { margin: 0 !important; padding: 0 !important; }
body { box-sizing: border-box !important; width: ${paperWidth}mm !important; min-width: 0 !important; margin: 0 !important; padding: 0 ${(paperWidth - printable) / 2}mm !important; }
.print-format, .receipt-container { box-sizing: border-box !important; width: 100% !important; min-width: 0 !important; max-width: 100% !important; min-height: 0 !important; margin: 0 !important; padding: 0 !important; }
`
}

/** An HTML document's text with paperCSS added, last in its head */
export function fitHTMLToPaper(html, paperWidth) {
	const css = paperCSS(paperWidth)
	if (!css) return html
	const style = `<style>${css}</style>`
	return html.includes("</head>")
		? html.replace("</head>", () => `${style}</head>`)
		: style + html
}
