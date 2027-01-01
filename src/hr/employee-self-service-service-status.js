const LABELS = Object.freeze(["Attendance","Payslips","Assigned assets","Leave balances","Daily payments","Assigned work","Workplace requests"]);
const KEYS = Object.freeze(["attendance","payslips","assets","leaveBalance","dailyPayments","workItems","workplaceRequests"]);
export function summarizeSelfServiceServices(results) {
  if (!Array.isArray(results) || results.length !== LABELS.length) throw new TypeError("Expected the seven employee self-service service results.");
  return results.map((result,index) => {
    const available = result?.status === "fulfilled";
    const reason = result?.reason;
    return Object.freeze({
      key: KEYS[index],
      label: LABELS[index],
      available,
      message: available ? "Connected" : (typeof reason?.message === "string" && reason.message.trim() ? reason.message : "Service did not respond.")
    });
  });
}
