import { openLocalStore } from "./local-store.mjs";

const candidateId = process.argv[2];
if (!candidateId) throw new Error("Usage: npm run memory:confirm -- <candidate-id>");

const store = openLocalStore();
const userApprovalToken = store.issueApprovalToken(candidateId);
store.confirmMemory(candidateId, userApprovalToken);
store.close();
console.log(`Confirmed memory candidate ${candidateId}`);
