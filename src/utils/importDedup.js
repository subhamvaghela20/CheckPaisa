// Keep explicit Excel IDs authoritative, but also deduplicate generated IDs by
// their source row identity so choosing another fallback wallet cannot double-count.
export function dedupeImportedTransactions(existing, imported) {
  const byId = new Map(existing.map((entry) => [entry.id, entry]));
  const seenSourceIds = new Set(existing.map((entry) => entry.importSourceId).filter(Boolean));
  const unique = [];

  for (const entry of imported) {
    const sourceId = entry.importSourceId;
    if (sourceId && seenSourceIds.has(sourceId)) continue;
    const match = byId.get(entry.id);
    if (match && (!sourceId || !match.importSourceId || sourceId === match.importSourceId)) continue;

    // Two distinct source records can share a legacy generated ID (e.g. two
    // unknown source wallets mapped to the same local wallet). Keep both data rows.
    let transaction = entry;
    if (match) {
      let id = `import_row_${sourceId}`;
      let suffix = 2;
      while (byId.has(id)) id = `import_row_${sourceId}_${suffix++}`;
      transaction = { ...entry, id };
    }

    byId.set(transaction.id, transaction);
    if (sourceId) seenSourceIds.add(sourceId);
    unique.push(transaction);
  }
  return unique;
}
