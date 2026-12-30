/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from "vitest"

const create = vi.fn()
const print = vi.fn()
const call = vi.fn()
vi.mock("qz-tray", () => ({
	default: { websocket: { isActive: () => true }, configs: { create }, print },
}))
vi.mock("@/utils/apiWrapper", () => ({ call }))
vi.mock("@/utils/offline/offlineReceiptCache", () => ({ getOfflineReceiptPayload: vi.fn() }))
vi.mock("@/utils/offline/sync", () => ({ getOfflineInvoiceByOfflineId: vi.fn() }))
vi.mock("@/utils/offline/workerClient", () => ({ offlineWorker: {} }))

const { getPaperWidth, savePaperWidth } = await import("@/utils/receiptPaper")
const { printOnReceiptPage, silentPrintDoc } = await import("@/utils/printInvoice")
const { savePrinterName } = await import("@/utils/qzTray")

const receiptWindow = () => {
	const doc = document.implementation.createHTMLDocument("receipt")
	doc.body.innerHTML = '<div class="receipt-container"><div>x</div></div>'
	return { document: doc, focus: vi.fn(), print: vi.fn() }
}

describe("receipt paper size", () => {
	beforeEach(() => {
		const store = {}
		vi.stubGlobal("localStorage", {
			getItem: (k) => store[k] ?? null,
			setItem: (k, v) => {
				store[k] = String(v)
			},
		})
		create.mockClear()
		print.mockClear()
		call.mockResolvedValue({
			html: '<div class="receipt-container">x</div>',
			style: ".receipt-container { width: 72mm; }",
		})
		savePrinterName("Till")
	})

	it("is 80mm, with the receipt unchanged, when nothing is chosen", async () => {
		await silentPrintDoc("Sales Invoice", "INV-1", "Shop Receipt")
		expect(create.mock.calls[0][1].size.width).toBe(80)
		expect(print.mock.calls[0][1][0].data).not.toContain("!important")
	})

	it("is the one saved on the till, and never one it doesn't know", () => {
		savePaperWidth("58") // as the select gives it
		expect(getPaperWidth()).toBe(58)
		savePaperWidth("999")
		expect(getPaperWidth()).toBe(80)
	})

	it("lays the receipt out on the 48mm a 58mm roll can print, through QZ Tray", async () => {
		savePaperWidth(58)
		await silentPrintDoc("Sales Invoice", "INV-1", "Small")
		expect(create.mock.calls[0][1].size.width).toBe(48)
		const { data } = print.mock.calls[0][1][0]
		expect(data).toContain("width: 48mm !important")
		expect(data.indexOf("48mm")).toBeGreaterThan(data.indexOf("72mm"))
	})

	it("prints on a 58mm roll's 48mm page in the browser", () => {
		savePaperWidth(58)
		const small = receiptWindow()
		printOnReceiptPage(small)
		expect(small.document.getElementById("pos-receipt-page").textContent).toContain("size: 48mm ")
		expect(small.document.getElementById("pos-receipt-fit").textContent).toContain("width: 48mm")
		expect(small.print).toHaveBeenCalledTimes(1)
		savePaperWidth(80)
		const wide = receiptWindow()
		printOnReceiptPage(wide)
		expect(wide.document.getElementById("pos-receipt-page").textContent).toContain("size: 80mm ")
		expect(wide.document.getElementById("pos-receipt-fit").textContent).toBe("")
	})

	it("leaves a full-page format to the printer's paper", () => {
		savePaperWidth(58)
		const page = receiptWindow()
		page.document.querySelector(".receipt-container").getBoundingClientRect = () => ({ width: 794 })
		printOnReceiptPage(page)
		expect(page.document.querySelector("style")).toBeNull()
		expect(page.print).toHaveBeenCalledTimes(1)
	})
})
