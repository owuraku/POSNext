/**
 * Close Shift stays locked until the end-of-day report has printed, so a second tap can't send the closing again.
 * @vitest-environment jsdom
 */
import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";

const mocks = vi.hoisted(() => {
	globalThis.__ = (s, args) => s.replace(/{(\d+)}/g, (_, n) => args?.[n] ?? _);
	return { submit: vi.fn(), print: vi.fn() };
});

vi.mock("frappe-ui", () => ({
	Button: {
		props: ["loading", "disabled"],
		template: "<button :disabled='loading || disabled'><slot /></button>",
	},
	Dialog: { template: "<div><slot name='actions' /></div>" },
	FeatherIcon: { template: "<i />" },
	Input: { template: "<input />" },
}));
vi.mock("pinia", async (original) => {
	const { ref } = await import("vue");
	return { ...(await original()), storeToRefs: () => ({ hideExpectedAmount: ref(false) }) };
});
vi.mock("@/composables/useShift", async () => {
	const { reactive } = await import("vue");
	return {
		shiftState: { value: {} },
		useShift: () => ({
			getClosingShiftData: reactive({ loading: false, submit: vi.fn() }),
			submitClosingShift: reactive({ loading: false, data: null, submit: mocks.submit }),
		}),
	};
});
vi.mock("@/composables/useFormatters", () => ({
	useFormatters: () => ({
		formatCurrency: String,
		formatQuantity: String,
		formatDateTime: String,
		formatTime: String,
	}),
}));
vi.mock("@/composables/useToast", () => ({
	useToast: () => ({ showSuccess: vi.fn(), showWarning: vi.fn() }),
}));
vi.mock("@/stores/posSettings", () => ({
	usePOSSettingsStore: () => ({ silentPrint: false, reloadSettings: vi.fn() }),
}));
vi.mock("@/stores/posShift", () => ({ usePOSShiftStore: () => ({ shiftTimerPaused: false }) }));
vi.mock("@/utils/printEod", () => ({ printEODReport: mocks.print }));
vi.mock("../ShiftPaymentsDialog.vue", () => ({ default: { template: "<div />" } }));

import ShiftClosingDialog from "../ShiftClosingDialog.vue";

const flush = () => new Promise((resolve) => setTimeout(resolve));

async function openDialog() {
	const wrapper = mount(ShiftClosingDialog, {
		props: { modelValue: false, openingShift: "OPEN-1" },
		global: { mocks: { __: globalThis.__ } },
	});
	wrapper.vm.$.setupState.closingData = {
		payment_reconciliation: [
			{ mode_of_payment: "Cash", closing_amount: 10, expected_amount: 10, _touched: true },
		],
	};
	await nextTick();
	const closeButton = () => wrapper.findAll("button").find((b) => /Clos(e|ing) Shift/.test(b.text()));
	return { wrapper, closeButton };
}

describe("closing a shift", () => {
	beforeEach(() => {
		mocks.submit.mockReset().mockResolvedValue({ name: "CLOSE-1" });
		mocks.print.mockReset();
	});

	it("sends the closing once when tapped again while the report prints", async () => {
		let printed;
		mocks.print.mockReturnValue(new Promise((resolve) => (printed = resolve)));
		const { wrapper, closeButton } = await openDialog();

		await closeButton().trigger("click");
		await flush();
		expect(mocks.print).toHaveBeenCalledTimes(1);
		expect(closeButton().element.disabled).toBe(true);
		wrapper.vm.$.setupState.submitClosing(); // a tap that got in before the button was redrawn
		await flush();
		expect(mocks.submit).toHaveBeenCalledTimes(1);

		printed("browser");
		await flush();
		expect(wrapper.emitted("shift-closed")).toHaveLength(1);
	});

	it("unlocks after the server refuses, so the cashier can try again", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		mocks.submit.mockRejectedValueOnce(new Error("offline"));
		mocks.print.mockResolvedValue("browser");
		const { wrapper, closeButton } = await openDialog();

		await closeButton().trigger("click");
		await flush();
		expect(closeButton().element.disabled).toBe(false);

		await closeButton().trigger("click");
		await flush();
		expect(mocks.submit).toHaveBeenCalledTimes(2);
		expect(wrapper.emitted("shift-closed")).toHaveLength(1);
	});
});
