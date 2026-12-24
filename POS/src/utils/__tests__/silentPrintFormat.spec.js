/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from "vitest"

const call = vi.fn()
const qzPrintHTML = vi.fn()
vi.mock("@/utils/apiWrapper", () => ({ call }))
vi.mock("@/utils/qzTray", () => ({ printHTML: qzPrintHTML }))
vi.mock("@/utils/offline/offlineReceiptCache", () => ({ getOfflineReceiptPayload: vi.fn() }))
vi.mock("@/utils/offline/sync", () => ({ getOfflineInvoiceByOfflineId: vi.fn() }))
vi.mock("@/utils/offline/workerClient", () => ({ offlineWorker: {} }))

// The server: the invoice's POS Profile, its print format, and the page Frappe renders
function server({ profileFormat = "Default POS Receipt" } = {}) {
	call.mockImplementation(async (method, args) => {
		if (method === "frappe.client.get_value" && args.doctype === "Sales Invoice") return { pos_profile: "Main Till" }
		if (method === "frappe.client.get_value" && args.doctype === "POS Profile")
			return { print_format: profileFormat, letter_head: null }
		if (method === "frappe.www.printview.get_html_and_style") return { html: "<div>receipt</div>", style: "" }
		throw new Error(`unexpected ${method}`)
	})
}
const printedFormat = () =>
	call.mock.calls.find(([method]) => method === "frappe.www.printview.get_html_and_style")?.[1].print_format

describe("silent (QZ Tray) receipts", () => {
	beforeEach(() => {
		vi.resetModules()
		call.mockReset()
		qzPrintHTML.mockReset()
	})

	it("print in the POS Profile's print format, as the browser does", async () => {
		server()
		const { silentPrintInvoice } = await import("@/utils/printInvoice")
		await silentPrintInvoice("ACC-SINV-0001")
		expect(printedFormat()).toBe("Default POS Receipt")
		expect(qzPrintHTML).toHaveBeenCalledTimes(1)
	})

	it("use the profile it is given without asking for the invoice's", async () => {
		server({ profileFormat: "Shop Receipt" })
		const { printWithSilentFallback } = await import("@/utils/printInvoice")
		const result = await printWithSilentFallback({ name: "ACC-SINV-0002", pos_profile: "Main Till" })
		expect(result).toEqual({ method: "silent", success: true })
		expect(printedFormat()).toBe("Shop Receipt")
		expect(call.mock.calls.some(([, a]) => a?.doctype === "Sales Invoice")).toBe(false)
	})

	it("keep a print format asked for", async () => {
		server()
		const { silentPrintInvoice } = await import("@/utils/printInvoice")
		await silentPrintInvoice("ACC-SINV-0003", "Gift Receipt")
		expect(printedFormat()).toBe("Gift Receipt")
	})

	it("fall back to the built-in receipt when the profile has none", async () => {
		server({ profileFormat: null })
		const { silentPrintInvoice } = await import("@/utils/printInvoice")
		await silentPrintInvoice("ACC-SINV-0004")
		expect(printedFormat()).toBe("POS Next Receipt")
	})
})
