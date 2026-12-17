export const state = {
  route: "",
  repo: null,
  data: null,
  table: { query: "", sortKey: null, sortAsc: true, filters: {} },
  granularity: "1h",
  subview: null,
};

export function resetTableState() {
  state.table.query = "";
  state.table.sortKey = null;
  state.table.sortAsc = true;
  state.table.filters = {};
}

export function resetRepoState() {
  resetTableState();
  state.granularity = "1h";
  state.subview = null;
}