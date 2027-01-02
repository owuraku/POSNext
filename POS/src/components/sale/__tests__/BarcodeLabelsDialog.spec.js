/** @vitest-environment jsdom */
import { flushPromises, mount } from "@vue/test-utils"
import { beforeEach, describe, expect, it, vi } from "vitest"

const { call, printLabelJob, toast } = vi.hoisted(() => {
	globalThis.__ = (text, args = []) => text.replace(/\{(\d+)\}/g, (_, i) => args[i])
	return {
		call: vi.fn(),
		printLabelJob: vi.fn(),
		toast: { showSuccess: vi.fn(), showError: vi.fn(), showWarning: vi.fn() },
	}
})
vi.mock("@/utils/apiWrapper", () => ({ call }))
vi.mock("@/utils/printLabels", () => ({ printLabelJob }))
vi.mock("@/composables/useToast", () => ({ useToast: () => toast }))
vi.mock("frappe-ui", () => ({
	Button: { props: ["disabled", "loading"], template: '<button class="print" :disabled="disabled"><slot /></button>' },
	Dialog: { name: "Dialog", emits: ["update:modelValue"], template: '<div><slot name="body-content" /><slot name="actions" /></div>' },
	FeatherIcon: { template: "<i />" },
}))

import BarcodeLabelsDialog from "../BarcodeLabelsDialog.vue"

const SOAP = { item_code: "SOAP", item_name: "Soap", barcode: "2000000000015", has_batch_no: 0, printable: true }
const BARE = { item_code: "BARE", item_name: "Bare", barcode: null, has_batch_no: 0, printable: false }
const SETTINGS = { label_width: 50, label_height: 25, printer: "XP-365B", print_format: "Shop Labels" }
const JOB = {
	name: "LBL-2027-00009", made_by: "Ama", total_labels: 7, label_width: 40, label_height: 30, printer: "",
	items: [{ item_code: "SOAP", item_name: "Soap", qty: 7 }],
}
let found
let jobs

async function open() {
	const wrapper = mount(BarcodeLabelsDialog, { props: { modelValue: true }, global: { mocks: { __: globalThis.__ } } })
	await flushPromises()
	return wrapper
}
async function scan(wrapper, text) {
	const input = wrapper.find("input[type=text]")
	await input.setValue(text)
	await input.trigger("keydown", { key: "Enter" })
	await flushPromises()
}
const printButton = (wrapper) => wrapper.find("button.print")

describe("BarcodeLabelsDialog", () => {
	beforeEach(() => {
		vi.clearAllMocks()
		found = [SOAP]
		jobs = []
		call.mockImplementation(async (method) => {
			if (method.endsWith("get_print_settings")) return SETTINGS
			if (method.endsWith("search_products")) return found
			if (method.endsWith("get_jobs")) return jobs
			if (method.endsWith("create_job")) return "LBL-2027-00001"
		})
	})

	it("adds a scanned product, one more label per scan, and prints once confirmed", async () => {
		const wrapper = await open()
		await scan(wrapper, SOAP.barcode)
		await scan(wrapper, SOAP.barcode)
		expect(wrapper.find("input[type=number]").element.value).toBe("2")
		expect(printButton(wrapper).element.disabled).toBe(true)

		const [paper, printer] = wrapper.findAll("input[type=checkbox]")
		await paper.setValue(true)
		expect(printButton(wrapper).element.disabled).toBe(true)
		await printer.setValue(true)
		expect(printButton(wrapper).element.disabled).toBe(false)

		await printButton(wrapper).trigger("click")
		await flushPromises()
		expect(call).toHaveBeenCalledWith("pos_barcode_labels.pos.create_job", {
			items: [{ item_code: "SOAP", qty: 2, batch_no: null }],
		})
		expect(printLabelJob).toHaveBeenCalledWith("LBL-2027-00001", "Shop Labels")
	})

	it("doesn't add a product the cashier can't label", async () => {
		found = [BARE]
		const wrapper = await open()
		await scan(wrapper, "bare")
		expect(wrapper.find("input[type=number]").exists()).toBe(false)
		expect(toast.showWarning).toHaveBeenCalledTimes(1)
	})

	it("leaves the choice to the cashier when several products match", async () => {
		found = [SOAP, { ...SOAP, item_code: "SOAP-2", item_name: "Soap 2" }]
		const wrapper = await open()
		await scan(wrapper, "soap")
		expect(wrapper.find("input[type=number]").exists()).toBe(false)
		expect(wrapper.text()).toContain("Soap 2")
	})

	it("can't print an empty or part label count", async () => {
		const wrapper = await open()
		await scan(wrapper, SOAP.barcode)
		for (const box of wrapper.findAll("input[type=checkbox]")) await box.setValue(true)
		for (const qty of ["", "0", "1.5"]) {
			await wrapper.find("input[type=number]").setValue(qty)
			expect(printButton(wrapper).element.disabled).toBe(true)
		}
	})

	it("prints a job made in the Desk as it is, on its own label size", async () => {
		jobs = [JOB]
		const wrapper = await open()
		await wrapper.findAll("button").find((b) => b.text().includes("LBL-2027-00009")).trigger("click")
		expect(wrapper.text()).toContain("40 mm wide and 30 mm long")
		expect(wrapper.find("input[type=text]").exists()).toBe(false)
		for (const box of wrapper.findAll("input[type=checkbox]")) await box.setValue(true)
		await printButton(wrapper).trigger("click")
		await flushPromises()
		expect(printLabelJob).toHaveBeenCalledWith("LBL-2027-00009", "Shop Labels")
		expect(call).toHaveBeenCalledWith("pos_barcode_labels.pos.mark_printed", { job: "LBL-2027-00009" })
		expect(call.mock.calls.some(([method]) => method.endsWith("create_job"))).toBe(false)
	})

	it("confirms the paper again for another job", async () => {
		jobs = [JOB]
		const wrapper = await open()
		const pickJob = () => wrapper.findAll("button").find((b) => b.text().includes("LBL-2027-00009")).trigger("click")
		await pickJob()
		for (const box of wrapper.findAll("input[type=checkbox]")) await box.setValue(true)
		await wrapper.findAll("button").find((b) => b.text() === "Back").trigger("click")
		await pickJob()
		expect(printButton(wrapper).element.disabled).toBe(true)
	})

	it("keeps both of two scans made before the first is found", async () => {
		const wrapper = await open()
		const answers = []
		call.mockImplementation(() => new Promise((resolve) => answers.push(resolve)))
		const input = wrapper.find("input[type=text]")
		for (const code of ["2000000000015", "2000000000022"]) {
			expect(input.element.value).toBe("")
			await input.setValue(code)
			await input.trigger("keydown", { key: "Enter" })
		}
		answers[1]([{ ...SOAP, item_code: "MILK", item_name: "Milk" }])
		answers[0]([SOAP])
		await flushPromises()
		expect(wrapper.findAll("input[type=number]")).toHaveLength(2)
	})

	it("asks again when the picked job changed, and doesn't print", async () => {
		jobs = [JOB]
		const wrapper = await open()
		await wrapper.findAll("button").find((b) => b.text().includes("LBL-2027-00009")).trigger("click")
		for (const box of wrapper.findAll("input[type=checkbox]")) await box.setValue(true)
		jobs = [{ ...JOB, label_width: 60 }]
		await printButton(wrapper).trigger("click")
		await flushPromises()
		expect(printLabelJob).not.toHaveBeenCalled()
		expect(wrapper.text()).toContain("60 mm wide")
		expect(printButton(wrapper).element.disabled).toBe(true)
	})

	it("can't be closed while the labels load", async () => {
		const wrapper = await open()
		await scan(wrapper, SOAP.barcode)
		for (const box of wrapper.findAll("input[type=checkbox]")) await box.setValue(true)
		let printed
		printLabelJob.mockImplementationOnce(() => new Promise((resolve) => (printed = resolve)))
		await printButton(wrapper).trigger("click")
		await flushPromises()
		wrapper.findComponent({ name: "Dialog" }).vm.$emit("update:modelValue", false)
		expect(wrapper.emitted("update:modelValue")).toBeUndefined()
		printed()
		await flushPromises()
		expect(wrapper.emitted("update:modelValue")).toEqual([[false]])
	})
})
