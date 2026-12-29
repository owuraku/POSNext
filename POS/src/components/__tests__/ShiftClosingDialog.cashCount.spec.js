/**
 * The cash drawer starts blank and has to be counted before the shift can close; 0 is a valid count.
 * @vitest-environment jsdom
 */
import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";

const mocks = vi.hoisted(() => {
	globalThis.__ = (s, args) => s.replace(/{(\d+)}/g, (_, n) => args?.[n] ?? _);
	return { load: vi.fn(), submit: vi.fn() };
});

vi.mock("frappe-ui", () => ({
	Button: {
		props: ["loading", "disabled"],
		template: "<button :disabled='loading || disabled'><slot /></button>",
	},
	Dialog: { template: "<div><slot name='body-content' /><slot name='actions' /></div>" },
	FeatherIcon: { template: "<i />" },
	Input: {
		props: ["modelValue"],
		emits: ["update:modelValue"],
		template: "<input :value='modelValue' @input=\"$emit('update:modelValue', $event.target.value)\" />",
	},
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
			getClosingShiftData: reactive({ loading: false, submit: mocks.load }),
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
vi.mock("@/utils/printEod", () => ({ printEODReport: vi.fn().mockResolvedValue("browser") }));
vi.mock("../ShiftPaymentsDialog.vue", () => ({ default: { template: "<div />" } }));

import ShiftClosingDialog from "../ShiftClosingDialog.vue";

const flush = () => new Promise((resolve) => setTimeout(resolve));

async function openDialog() {
	const wrapper = mount(ShiftClosingDialog, {
		props: { modelValue: false, openingShift: "OPEN-1" },
		global: { mocks: { __: globalThis.__ } },
	});
	const state = wrapper.vm.$.setupState;
	await state.loadClosingData();
	await nextTick();
	return {
		wrapper,
		payments: () => state.closingData.payment_reconciliation,
		cash: wrapper.findAll("input")[0],
		closeButton: () => wrapper.findAll("button").find((b) => b.text() === "Close Shift"),
	};
}

describe("counting the drawer", () => {
	beforeEach(() => {
		mocks.submit.mockReset().mockResolvedValue({ name: "CLOSE-1" });
		mocks.load.mockReset().mockResolvedValue({
			payment_reconciliation: [
				{ mode_of_payment: "Cash", mode_type: "Cash", opening_amount: 0, expected_amount: 3800 },
				{ mode_of_payment: "MoMo", mode_type: "Phone", opening_amount: 0, expected_amount: 500 },
			],
		});
	});

	it("starts cash blank, not short, and keeps the shift open until it is counted", async () => {
		const { wrapper, payments, cash, closeButton } = await openDialog();

		expect(cash.element.value).toBe("");
		expect(payments()[0].difference).toBeNull();
		expect(wrapper.text()).not.toContain("Cash Short");
		expect(wrapper.text()).toContain("Please enter all closing amounts");
		expect(closeButton().element.disabled).toBe(true);
	});

	it("still fills in non-cash payments", async () => {
		const { payments } = await openDialog();
		expect(payments()[1]).toMatchObject({ closing_amount: 500, difference: 0, _autofilled: true });
	});

	it("closes with the counted amount", async () => {
		const { cash, closeButton } = await openDialog();
		await cash.setValue("3750");
		expect(closeButton().element.disabled).toBe(false);

		await closeButton().trigger("click");
		await flush();
		const sent = mocks.submit.mock.calls[0][0].closing_shift.payment_reconciliation[0];
		expect(sent).toMatchObject({ closing_amount: "3750", difference: -50 });
	});

	it("accepts a typed 0, and locks again when the amount is cleared", async () => {
		const { wrapper, cash, closeButton } = await openDialog();
		await cash.setValue("0");
		expect(closeButton().element.disabled).toBe(false);
		expect(wrapper.text()).toContain("Cash Short");

		await cash.setValue("");
		expect(closeButton().element.disabled).toBe(true);
	});
});
