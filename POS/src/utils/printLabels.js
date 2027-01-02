import { browserPrintDoc } from "./printEod"

const JOB = "Label Print Job"

/**
 * Print a label job (the POS Barcode Labels app) in the browser's print dialog, where the label printer is chosen.
 * Not through QZ Tray, nor on a receipt-sized page: those are set up for this till's receipt printer, and the
 * labels carry their own page size.
 */
export function printLabelJob(name, printFormat) {
	return browserPrintDoc(JOB, name, printFormat, {
		print(win) {
			win.focus()
			win.print()
		},
	})
}
