<template>
	<!-- Barcode labels printed from the till (the POS Barcode Labels app): find or scan products, how many of each, print -->
	<Dialog v-model="show" :options="{ title: __('Print Labels'), size: '2xl' }">
		<template #body-content>
			<div class="flex flex-col gap-4 text-start">
				<div>
					<input
						ref="searchInput"
						v-model="search"
						type="text"
						autocomplete="off"
						:placeholder="__('Scan a barcode, or type a product name or code')"
						:aria-label="__('Find a product')"
						class="w-full h-11 rounded-lg border border-gray-300 px-4 text-sm focus:ring-2 focus:ring-teal-500 focus:border-transparent"
						@input="searchSoon"
						@keydown.enter.prevent="searchNow"
					/>
					<div v-if="search.trim()" class="mt-1 max-h-56 overflow-y-auto rounded-lg border border-gray-200 divide-y divide-gray-100">
						<p v-if="searching" class="px-4 py-3 text-sm text-gray-500">{{ __("Searching…") }}</p>
						<p v-else-if="!results.length" class="px-4 py-3 text-sm text-gray-500">{{ __("No products found.") }}</p>
						<button
							v-for="p in searching ? [] : results"
							:key="p.item_code"
							type="button"
							:disabled="!p.printable"
							class="w-full flex items-center justify-between gap-3 px-4 py-2.5 text-start text-sm enabled:hover:bg-teal-50 disabled:cursor-not-allowed"
							@click="add(p)"
						>
							<span class="min-w-0" :class="{ 'opacity-50': !p.printable }">
								<span class="block truncate font-medium text-gray-900" dir="auto">{{ p.item_name }}</span>
								<span class="block truncate text-xs text-gray-500">{{ p.item_code }}</span>
							</span>
							<span v-if="p.barcode" class="flex-shrink-0 font-mono text-xs text-gray-600">{{ p.barcode }}</span>
							<span v-else-if="p.printable" class="flex-shrink-0 text-xs text-gray-500">{{ __("Gets a new barcode") }}</span>
							<span v-else class="flex-shrink-0 text-xs text-amber-700">{{ __("No barcode: ask a manager") }}</span>
						</button>
					</div>
				</div>

				<p v-if="!rows.length" class="rounded-lg border border-dashed border-gray-300 py-8 text-center text-sm text-gray-500">
					{{ __("Add the products to print labels for.") }}
				</p>
				<div v-else class="max-h-64 overflow-y-auto divide-y divide-gray-100 rounded-lg border border-gray-200">
					<div v-for="row in rows" :key="row.item_code" class="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
						<div class="min-w-0 flex-1">
							<div class="truncate font-medium text-gray-900" dir="auto">{{ row.item_name }}</div>
							<div class="truncate font-mono text-xs text-gray-500">{{ row.barcode || row.item_code }}</div>
						</div>
						<select
							v-if="row.batches.length"
							v-model="row.batch_no"
							:aria-label="__('Batch')"
							class="h-10 max-w-[12rem] rounded-md border-gray-300 text-sm"
						>
							<option value="">{{ __("No batch") }}</option>
							<option v-for="b in row.batches" :key="b.batch_no" :value="b.batch_no">
								{{ b.expiry_date ? `${b.batch_no} · ${b.expiry_date}` : b.batch_no }}
							</option>
						</select>
						<input
							v-model.number="row.qty"
							type="number"
							min="1"
							step="1"
							inputmode="numeric"
							:aria-label="__('Labels')"
							class="h-10 w-20 rounded-md border-gray-300 text-center text-sm tabular-nums"
							@focus="$event.target.select()"
						/>
						<button
							type="button"
							class="h-10 w-10 flex items-center justify-center rounded-md text-gray-500 hover:bg-red-50 hover:text-red-600"
							:aria-label="__('Remove')"
							@click="remove(row)"
						>
							<FeatherIcon name="x" class="w-4 h-4" />
						</button>
					</div>
				</div>

				<!-- Labels sent to the receipt printer, or on other paper, are wasted: confirmed before each print -->
				<div v-if="rows.length && settings" class="flex flex-col gap-2 rounded-lg bg-gray-50 px-4 py-3 text-sm text-gray-700">
					<label class="flex items-start gap-2">
						<input v-model="paperOk" type="checkbox" class="mt-0.5 rounded" />
						<span>{{ __("The label paper is {0} mm wide and {1} mm long", [settings.label_width, settings.label_height]) }}</span>
					</label>
					<label class="flex items-start gap-2">
						<input v-model="printerOk" type="checkbox" class="mt-0.5 rounded" />
						<span>{{
							settings.printer
								? __("I will choose the label printer {0} in the print dialog", [settings.printer])
								: __("I will choose the label printer in the print dialog, not the receipt printer")
						}}</span>
					</label>
					<p class="text-xs text-gray-500">
						{{ __("In the print dialog, set Margins to None and untick Headers and footers.") }}
					</p>
				</div>
			</div>
		</template>
		<template #actions>
			<Button class="w-full" variant="solid" :disabled="!canPrint" :loading="printing" @click="print">
				{{ total ? __("Print {0} labels", [total]) : __("Print") }}
			</Button>
		</template>
	</Dialog>
</template>

<script setup>
import { useToast } from "@/composables/useToast"
import { call } from "@/utils/apiWrapper"
import { printLabelJob } from "@/utils/printLabels"
import { Button, Dialog, FeatherIcon } from "frappe-ui"
import { computed, nextTick, onUnmounted, ref, watch } from "vue"

const API = "pos_barcode_labels.pos"

const show = defineModel({ type: Boolean, default: false })
const { showSuccess, showError, showWarning } = useToast()

const searchInput = ref(null)
const search = ref("")
const results = ref([])
const searching = ref(false)
const rows = ref([])
const settings = ref(null)
const paperOk = ref(false)
const printerOk = ref(false)
const printing = ref(false)

const validQty = (row) => Number.isInteger(row.qty) && row.qty > 0
const total = computed(() => rows.value.reduce((sum, row) => sum + (validQty(row) ? row.qty : 0), 0))
const canPrint = computed(
	() => rows.value.length > 0 && rows.value.every(validQty) && settings.value && paperOk.value && printerOk.value,
)
const messageOf = (error, fallback) => error?.messages?.[0] || error?.message || fallback

// Searches overlap while typing: only the latest one's products are shown
let latest = 0
let timer = null
function clearSearch() {
	clearTimeout(timer)
	latest++
	search.value = ""
	results.value = []
	searching.value = false
}
onUnmounted(() => clearTimeout(timer))

function searchSoon() {
	clearTimeout(timer)
	latest++
	searching.value = Boolean(search.value.trim())
	if (searching.value) timer = setTimeout(find, 250)
}

async function find() {
	clearTimeout(timer)
	const run = ++latest
	searching.value = true
	try {
		const found = await call(`${API}.search_products`, { search: search.value.trim() })
		if (run !== latest) return null
		results.value = found || []
		return results.value
	} catch (error) {
		if (run !== latest) return null
		results.value = []
		showError(messageOf(error, __("The products couldn't be loaded.")))
		return null
	} finally {
		if (run === latest) searching.value = false
	}
}

// Enter, which a scanner sends after the barcode: a scanned product, or the only one found, is added
async function searchNow() {
	if (!search.value.trim()) return
	const found = await find()
	if (found?.length !== 1) return
	if (found[0].printable) add(found[0])
	else showWarning(__("{0} has no barcode. Ask a stock manager to give it one.", [found[0].item_name]))
}

// A product added again (scanned twice) gets one more label
async function add(product) {
	clearSearch()
	searchInput.value?.focus()
	const existing = rows.value.find((row) => row.item_code === product.item_code)
	if (existing) {
		existing.qty = (validQty(existing) ? existing.qty : 0) + 1
		return
	}
	rows.value.push({ ...product, qty: 1, batch_no: "", batches: [] })
	if (!product.has_batch_no) return
	const row = rows.value[rows.value.length - 1]
	try {
		row.batches = (await call(`${API}.get_batches`, { item_code: product.item_code })) || []
		if (row.batches.length === 1) row.batch_no = row.batches[0].batch_no
	} catch (error) {
		showError(messageOf(error, __("The batches couldn't be loaded.")))
	}
}

function remove(row) {
	rows.value = rows.value.filter((r) => r !== row)
}

async function print() {
	if (printing.value || !canPrint.value) return
	printing.value = true
	try {
		const job = await call(`${API}.create_job`, {
			items: rows.value.map(({ item_code, qty, batch_no }) => ({ item_code, qty, batch_no: batch_no || null })),
		})
		await printLabelJob(job, settings.value.print_format)
		show.value = false
		showSuccess(__("Labels sent to the print dialog."))
	} catch (error) {
		showError(messageOf(error, __("The labels couldn't be printed.")))
	} finally {
		printing.value = false
	}
}

watch(
	show,
	async (open) => {
		clearSearch()
		if (!open) return
		rows.value = []
		paperOk.value = false
		printerOk.value = false
		settings.value = null
		nextTick(() => searchInput.value?.focus())
		try {
			settings.value = await call(`${API}.get_print_settings`)
		} catch (error) {
			show.value = false
			showError(messageOf(error, __("Labels can't be printed right now. Check your connection.")))
		}
	},
	{ immediate: true },
)
</script>
