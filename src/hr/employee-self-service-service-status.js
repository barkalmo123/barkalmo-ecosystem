const LABELS = Object.freeze(["Attendance","Payslips","Assigned assets","Leave balances","Assigned work","Workplace requests"]);
export function summarizeSelfServiceServices(results) {
  if (!Array.isArray(results) || results.length !== LABELS.length) throw new TypeError("Expected the seven employee self-service service results.");
  return results.map((result,index) => {
    const available = result?.status === "fulfilled";
    const reason = result?.reason;
    return Object.freeze({
      key: ["attendance","payslips","assets","leaveBalance","workItems","workplaceRequests","dailyPayments"][index],
      label: LABELS[index] || "Daily payments",
      available,
      message: available ? "Connected" : (typeof reason?.message === "string" && reason.message.trim() ? reason.message : "Service did not respond.")
    });
  });
}
