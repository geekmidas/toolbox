import {
	createAdapterFactory,
	type DBAdapterDebugLogOption,
	type Where,
} from 'better-auth/adapters';

interface MemoryAdapterConfig {
	debugLogs?: DBAdapterDebugLogOption;
	usePlural?: boolean;
	initialData?: Record<string, any[]>;
}

class MemoryStore {
	constructor(
		initialData?: Record<string, any[]>,
		private readonly data: Map<string, any> = new Map(),
	) {
		if (initialData) {
			for (const [model, records] of Object.entries(initialData)) {
				const modelData = new Map();
				for (const record of records) {
					modelData.set(record.id, { ...record });
				}
				this.data.set(model, modelData);
			}
		}
	}

	getModel(modelName: string): Map<string, any> {
		if (!this.data.has(modelName)) {
			this.data.set(modelName, new Map());
		}
		return this.data.get(modelName)!;
	}

	clear() {
		this.data.clear();
	}

	getAllData() {
		const result: Record<string, any[]> = {};
		for (const [model, records] of this.data.entries()) {
			result[model] = Array.from(records.values());
		}
		return result;
	}
}

function matchesWhere(record: any, where?: Where[]): boolean {
	if (!where || where.length === 0) return true;

	let result: boolean | null = null;

	for (const condition of where) {
		const { field, operator = 'eq', connector = 'AND', mode } = condition;
		// `mode: 'insensitive'` compares strings case-folded on both sides — in
		// `in`/`not_in` lists too — the way the SQL adapters use ILIKE/LOWER().
		const fold =
			mode === 'insensitive'
				? (v: unknown) => (typeof v === 'string' ? v.toLowerCase() : v)
				: (v: unknown) => v;
		// A field never set reads as null, as an unset SQL column does.
		const recordValue = fold(record[field] ?? null) as any;
		const value = (
			Array.isArray(condition.value)
				? (condition.value as unknown[]).map(fold)
				: fold(condition.value)
		) as any;

		let matches = false;

		switch (operator) {
			case 'eq':
				matches = recordValue === value;
				break;
			case 'ne':
				matches = recordValue !== value;
				break;
			case 'lt':
				matches = value != null && recordValue < value;
				break;
			case 'lte':
				matches = value != null && recordValue <= value;
				break;
			case 'gt':
				matches = value != null && recordValue > value;
				break;
			case 'gte':
				matches = value != null && recordValue >= value;
				break;
			case 'in':
				matches =
					Array.isArray(value) && (value as unknown[]).includes(recordValue);
				break;
			case 'not_in':
				matches =
					Array.isArray(value) && !(value as unknown[]).includes(recordValue);
				break;
			case 'contains':
				matches =
					typeof recordValue === 'string' &&
					typeof value === 'string' &&
					recordValue.includes(value);
				break;
			case 'starts_with':
				matches =
					typeof recordValue === 'string' &&
					typeof value === 'string' &&
					recordValue.startsWith(value);
				break;
			case 'ends_with':
				matches =
					typeof recordValue === 'string' &&
					typeof value === 'string' &&
					recordValue.endsWith(value);
				break;
			default:
				matches = recordValue === value;
		}

		// Apply connector logic
		if (result === null) {
			result = matches;
		} else if (connector === 'OR') {
			result = result || matches;
		} else {
			// Default: AND
			result = result && matches;
		}
	}

	return result ?? true;
}
type SortBy = {
	field: string;
	direction: 'asc' | 'desc';
};

function applySorting(records: any[], sortBy?: SortBy): any[] {
	if (!sortBy) return records;

	const { field, direction } = sortBy;

	return records.sort((a, b) => {
		const aVal = a[field];
		const bVal = b[field];

		if (aVal === bVal) return 0;
		if (aVal == null) return direction === 'asc' ? -1 : 1;
		if (bVal == null) return direction === 'asc' ? 1 : -1;

		const comparison = aVal < bVal ? -1 : 1;
		return direction === 'asc' ? comparison : -comparison;
	});
}

export const memoryAdapter = (
	config: MemoryAdapterConfig = {},
	store = new Map(),
) => {
	const storeInstance = new MemoryStore(config.initialData, store);

	const adapterInstance = createAdapterFactory({
		config: {
			adapterId: 'memory-adapter',
			adapterName: 'Memory Adapter',
			usePlural: config.usePlural ?? false,
			debugLogs: config.debugLogs ?? false,
			supportsJSON: true,
			supportsDates: true,
			supportsBooleans: true,
			supportsNumericIds: false,
		},

		// Note: The framework automatically transforms field names in both directions:
		// - Input data is already transformed before reaching the adapter (e.g., email -> email_address)
		// - Output data is automatically transformed after the adapter returns (e.g., email_address -> email)
		// Therefore, we should NOT call transformInput or transformOutput ourselves.
		adapter: ({
			debugLog,
			getModelName,
			getFieldName,
			transformWhereClause,
		}) => ({
			create: async ({ data, model }) => {
				debugLog('CREATE', { model, data });
				const modelName = getModelName(model);
				const modelData = storeInstance.getModel(modelName);

				// Data is already transformed by the framework - store directly
				const record = data as Record<string, unknown>;
				if (!record.id) {
					record.id = crypto.randomUUID();
				}

				const id = record.id as string;
				modelData.set(id, { ...record });
				return modelData.get(id);
			},

			findOne: async ({ where, model }) => {
				debugLog('FIND_ONE', { model, where });
				const modelName = getModelName(model);
				const modelData = storeInstance.getModel(modelName);
				const transformedWhere = transformWhereClause({
					model,
					where,
					action: 'findOne',
				});

				for (const record of modelData.values()) {
					if (matchesWhere(record, transformedWhere)) {
						return record;
					}
				}
				return null;
			},

			findMany: async ({ where, model, limit, offset, sortBy, select }) => {
				debugLog('FIND_MANY', { model, where });

				const modelName = getModelName(model);
				const modelData = storeInstance.getModel(modelName);
				const transformedWhere = transformWhereClause({
					model,
					where,
					action: 'findMany',
				});

				let results = Array.from(modelData.values()).filter((record) =>
					matchesWhere(record, transformedWhere),
				);

				if (sortBy) {
					results = applySorting(results, sortBy);
				}

				if (offset) {
					results = results.slice(offset);
				}
				if (limit) {
					results = results.slice(0, limit);
				}

				// Only the fields asked for, as a SELECT list would return — under
				// their stored names, which differ when the schema renames a field
				// (`fields: { email: 'email_address' }`).
				if (select?.length) {
					const columns = select.map((field) => getFieldName({ model, field }));
					return results.map((record) =>
						Object.fromEntries(
							columns.map((column) => [column, record[column]]),
						),
					);
				}

				return results;
			},

			update: async ({ where, update, model }) => {
				debugLog('UPDATE', { model, where });

				const modelName = getModelName(model);
				const modelData = storeInstance.getModel(modelName);
				const transformedWhere = transformWhereClause({
					model,
					where,
					action: 'update',
				});

				for (const [id, record] of modelData.entries()) {
					if (matchesWhere(record, transformedWhere)) {
						// Update data is already transformed by the framework
						const updated = { ...record, ...update };
						modelData.set(id, updated);
						return updated;
					}
				}
				return null;
			},

			updateMany: async ({ where, update, model }) => {
				debugLog('UPDATE_MANY', { model, where });
				const modelName = getModelName(model);
				const modelData = storeInstance.getModel(modelName);
				const transformedWhere = transformWhereClause({
					model,
					where,
					action: 'updateMany',
				});

				let count = 0;

				for (const [id, record] of modelData.entries()) {
					if (matchesWhere(record, transformedWhere)) {
						// Update data is already transformed by the framework
						modelData.set(id, { ...record, ...update });
						count++;
					}
				}
				return count;
			},

			delete: async ({ where, model }) => {
				debugLog('DELETE', { model, where });
				const modelName = getModelName(model);
				const modelData = storeInstance.getModel(modelName);
				const transformedWhere = transformWhereClause({
					model,
					where,
					action: 'delete',
				});

				for (const [id, record] of modelData.entries()) {
					if (matchesWhere(record, transformedWhere)) {
						modelData.delete(id);
						return;
					}
				}
			},

			deleteMany: async ({ where, model }) => {
				debugLog('DELETE_MANY', { model, where });
				const modelName = getModelName(model);
				const modelData = storeInstance.getModel(modelName);
				const transformedWhere = transformWhereClause({
					model,
					where,
					action: 'deleteMany',
				});

				const toDelete: string[] = [];
				for (const [id, record] of modelData.entries()) {
					if (matchesWhere(record, transformedWhere)) {
						toDelete.push(id);
					}
				}

				for (const id of toDelete) {
					modelData.delete(id);
				}
				return toDelete.length;
			},

			count: async ({ where, model }) => {
				const modelName = getModelName(model);
				const modelData = storeInstance.getModel(modelName);
				const transformedWhere = transformWhereClause({
					model,
					where,
					action: 'count',
				});

				return Array.from(modelData.values()).filter((record) =>
					matchesWhere(record, transformedWhere),
				).length;
			},
		}),
	});

	// Add utility methods to the adapter
	return Object.assign(adapterInstance, {
		clear: () => store.clear(),
		getAllData: () => storeInstance.getAllData(),
		getStore: () => store,
	});
};
