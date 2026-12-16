// Forge function entry point.
//
// Every `handler` referenced from manifest.yml resolves to an export of this file:
//   index.handler          → the UI resolver used by the project page
//   index.getBillingSummary, index.listUnbilledWork, index.draftClientUpdate,
//   index.explainBudgetVariance → the four Rovo actions behind the MCP tools
export { handler } from './backend/resolver';
export {
  getBillingSummary,
  listUnbilledWork,
  draftClientUpdate,
  explainBudgetVariance,
} from './backend/actions';
