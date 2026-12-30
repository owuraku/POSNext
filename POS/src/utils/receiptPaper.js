/**
 * Receipt paper: the width of the roll in this till's printer, chosen in POS Settings. Kept on the device, like its
 * QZ Tray printer, as tills in one shop can have different printers.
 */
const STORAGE_KEY = "pos_receipt_paper_width"

/** Paper width in mm → the page width receipts are printed on (getPageWidth) */
const PAGE_WIDTH_MM = { 58: 48, 80: 80 }
export const PAPER_WIDTHS_MM = Object.keys(PAGE_WIDTH_MM).map(Number)
// The width receipts are designed for
const DEFAULT_WIDTH_MM = 80

export function getPaperWidth() {
	try {
		const width = Number(localStorage.getItem(STORAGE_KEY))
		return PAGE_WIDTH_MM[width] ? width : DEFAULT_WIDTH_MM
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
 * The page width in mm to lay out and print this till's receipts on. For a 58mm roll it is the 48mm the printer can
 * print on: its drivers' paper is that wide ("58(48) x 210mm"), and a wider page is shrunk onto it, text and all.
 */
export function getPageWidth() {
	return PAGE_WIDTH_MM[getPaperWidth()]
}

/**
 * CSS laying a receipt out for a page narrower than the 80mm receipts are designed for ("" otherwise). QZ Tray
 * prints a picture of the page as on screen, so the formats' own "@media print" widths don't apply there: their
 * fixed 72mm would be cut off on a 58mm roll.
 */
export function paperCSS(pageWidth) {
	if (pageWidth >= DEFAULT_WIDTH_MM) return ""
	return `
html { margin: 0 !important; padding: 0 !important; }
body { box-sizing: border-box !important; width: ${pageWidth}mm !important; min-width: 0 !important; max-width: none !important; margin: 0 !important; padding: 0 !important; overflow-wrap: break-word; }
.print-format, .receipt-container { box-sizing: border-box !important; width: 100% !important; min-width: 0 !important; max-width: 100% !important; min-height: 0 !important; margin: 0 !important; padding: 0 !important; }
/* What fits one line on 80mm wraps rather than being cut off: the line beside the QR code, long emails */
.shop-receipt-footer td:last-child * { white-space: normal !important; }
.eod-row > .value { min-width: 0; }
`
}

/** An HTML document's text with paperCSS added, last in its head */
export function fitHTMLToPaper(html, pageWidth) {
	const css = paperCSS(pageWidth)
	if (!css) return html
	const style = `<style>${css}</style>`
	return html.includes("</head>")
		? html.replace("</head>", () => `${style}</head>`)
		: style + html
}
