export async function postLedger(payload: unknown) {
  async function post(body: unknown) {
    const response = await fetch("/api/ledger", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Request failed");
    return result;
  }
  if (typeof payload === "object" && payload && "action" in payload && ["entry", "payment", "correction"].includes(String(payload.action))) {
    const draft = await post({ action: "prepare_financial", payload });
    return post({ action: "confirm_financial", draftId: draft.draftId });
  }
  return post(payload);
}
