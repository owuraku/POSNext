<template>
	<!-- Barcode labels printed from the till (the POS Barcode Labels app): find or scan products, how many of each, print -->
	<Dialog v-model="visible" :options="{ title: __('Print Labels'), size: '2xl' }">
		<template #body-content>
			<div class="flex flex-col gap-4 text-start">
				<!-- A job made in the Desk: its products and counts are not the cashier's to change -->
				<div v-if="job" class="rounded-lg border border-gray-200">
					<div class="flex items-center justify-between gap-3 border-b border-gray-100 px-4 py-2.5 text-sm">
						<span class="min-w-0 truncate font-medium text-gray-900">{{ job.name }} · {{ job.made_by }}</span>
						<button type="button" class="h-9 flex-shrink-0 px-2 text-teal-700 hover:underline disabled:opacity-50" :disabled="printing" @click="pick(null)">{{ __("Back") }}</button>
					</div>
					<div class="max-h-64 overflow-y-auto divide-y divide-gray-100">
						<div v-for="(item, idx) in job.items" :key="idx" class="flex justify-between gap-3 px-4 py-2 text-sm">
							<span class="min-w-0 truncate" dir="auto">
								{{ item.item_name || item.item_code }}<span v-if="item.batch_no" class="text-gray-500"> · {{ item.batch_no }}</span>
							</span>
							<span class="flex-shrink-0 tabular-nums">{{ item.qty }}</span>
						</div>
					</div>
				</div>

				<div v-if="!job && jobs.length && !rows.length && !search.trim()">
					<h4 class="mb-1 text-sm font-medium text-gray-900">{{ __("Ready to print") }}</h4>
					<div class="max-h-48 overflow-y-auto divide-y divide-gray-100 rounded-lg border border-gray-200">
						<button
							v-for="j in jobs"
							:key="j.name"
							type="button"
							class="w-full flex items-center justify-between gap-3 px-4 py-2.5 text-start text-sm hover:bg-teal-50"
							@click="pick(j)"
						>
							<span class="min-w-0">
								<span class="block truncate font-medium text-gray-900" dir="auto">{{ j.items.map((i) => i.item_name || i.item_code).join(", ") }}</span>
								<span class="block truncate text-xs text-gray-500">{{ j.name }} · {{ j.made_by }}</span>
							</span>
							<span class="flex-shrink-0 text-end text-xs text-gray-600">
								{{ __("{0} labels", [j.total_labels]) }}
								<span v-if="j.till_printed_on" class="block text-amber-700">{{ __("Already printed") }}</span>
							</span>
						</button>
					</div>
				</div>

				<div v-if="!job">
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
							@click="choose(p)"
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

				<p v-if="!job && !rows.length" class="rounded-lg border border-dashed border-gray-300 py-8 text-center text-sm text-gray-500">
					{{ __("Add the products to print labels for.") }}
				</p>
				<div v-else-if="!job" class="max-h-64 overflow-y-auto divide-y divide-gray-100 rounded-lg border border-gray-200">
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
				<div v-if="size && (job || rows.length)" class="flex flex-col gap-2 rounded-lg bg-gray-50 px-4 py-3 text-sm text-gray-700">
					<label class="flex items-start gap-2">
						<input v-model="paperOk" type="checkbox" class="mt-0.5 rounded" />
						<span>{{ __("The label paper is {0} mm wide and {1} mm long", [size.label_width, size.label_height]) }}</span>
					</label>
					<label class="flex items-start gap-2">
						<input v-model="printerOk" type="checkbox" class="mt-0.5 rounded" />
						<span>{{
							size.printer
								? __("I will choose the label printer {0} in the print dialog", [size.printer])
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
// Jobs made in the Desk that cashiers may print, and the one picked
const jobs = ref([])
const job = ref(null)
const paperOk = ref(false)
const printerOk = ref(false)
const printing = ref(false)

// Stays open while its labels load: closing it wouldn't stop them
const visible = computed({
	get: () => show.value,
	set: (value) => {
		if (value || !printing.value) show.value = value
	},
})

const validQty = (row) => Number.isInteger(row.qty) && row.qty > 0
const total = computed(() =>
	job.value ? job.value.total_labels : rows.value.reduce((sum, row) => sum + (validQty(row) ? row.qty : 0), 0),
)
// The label size and printer to confirm: the picked job's own, which can differ from the settings'
const size = computed(
	() => settings.value && (job.value ? { ...job.value, printer: job.value.printer || settings.value.printer } : settings.value),
)
const canPrint = computed(
	() =>
		(job.value || (rows.value.length > 0 && rows.value.every(validQty))) &&
		settings.value &&
		paperOk.value &&
		printerOk.value,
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

// Enter, which a scanner sends after the barcode: a scanned product, or the only one found, is added. The box is
// cleared at once and each code looked up on its own, so the next scan can start before this one is found
let opening = 0
async function searchNow() {
	const text = search.value.trim()
	if (!text) return
	const opened = opening
	clearSearch()
	let found
	try {
		found = (await call(`${API}.search_products`, { search: text })) || []
	} catch (error) {
		if (opened === opening) showError(messageOf(error, __("The products couldn't be loaded.")))
		return
	}
	if (opened !== opening) return
	if (found.length === 1) {
		if (found[0].printable) add(found[0])
		else showWarning(__("{0} has no barcode. Ask a stock manager to give it one.", [found[0].item_name]))
	} else if (!search.value) {
		// To pick from, or to correct
		search.value = text
		results.value = found
	} else {
		showWarning(__("«{0}» wasn't added. Scan or search for it again.", [text]))
	}
}

function choose(product) {
	clearSearch()
	searchInput.value?.focus()
	add(product)
}

// A product added again (scanned twice) gets one more label
async function add(product) {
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

// Another job can be on other paper or another printer: confirmed again
function pick(picked) {
	job.value = picked
	paperOk.value = false
	printerOk.value = false
}

function remove(row) {
	rows.value = rows.value.filter((r) => r !== row)
}

// The job prints as it is now, which may not be what was confirmed: changed, or printed at another till, meanwhile
async function unchanged(picked) {
	const [now] = (await call(`${API}.get_jobs`, { job: picked.name })) || []
	if (now && JSON.stringify(now) === JSON.stringify(picked)) return true
	jobs.value = jobs.value.flatMap((j) => (j.name !== picked.name ? [j] : now ? [now] : []))
	pick(now || null)
	showWarning(
		now
			? __("This job was changed or printed meanwhile. Check it and confirm again.")
			: __("Cashiers can't print this job anymore."),
	)
	return false
}

async function print() {
	if (printing.value || !canPrint.value) return
	printing.value = true
	try {
		const picked = job.value
		if (picked && !(await unchanged(picked))) return
		const name =
			picked?.name ||
			(await call(`${API}.create_job`, {
				items: rows.value.map(({ item_code, qty, batch_no }) => ({ item_code, qty, batch_no: batch_no || null })),
			}))
		await printLabelJob(name, settings.value.print_format)
		// Only a note for the others: the labels are in the print dialog already
		if (picked) call(`${API}.mark_printed`, { job: name }).catch(() => {})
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
		opening++
		clearSearch()
		if (!open) return
		rows.value = []
		jobs.value = []
		pick(null)
		settings.value = null
		nextTick(() => searchInput.value?.focus())
		try {
			const [printSettings, printable] = await Promise.all([
				call(`${API}.get_print_settings`),
				call(`${API}.get_jobs`),
			])
			settings.value = printSettings
			jobs.value = printable || []
		} catch (error) {
			show.value = false
			showError(messageOf(error, __("Labels can't be printed right now. Check your connection.")))
		}
	},
	{ immediate: true },
)
</script>
