import { describe, expect, it } from "vitest";
import { resolvePayoutOperator, type AccountOperator } from "./pawapay-rules";

const account: AccountOperator[] = [
  { country: "CD", prefix: "243", code: "AIRTEL_COD", currency: "USD" }, { country: "CD", prefix: "243", code: "AIRTEL_COD", currency: "CDF" },
  { country: "CD", prefix: "243", code: "ORANGE_COD", currency: "USD" }, { country: "CD", prefix: "243", code: "VODACOM_MPESA_COD", currency: "USD" },
  { country: "KE", prefix: "254", code: "MPESA_KEN", currency: "KES" },
];
const req = { method: "mobile_money", provider: "Airtel Money", country: "CD", currency: "USD", account: "+243991234567" };

describe("pawaPay operator of a withdrawal request", () => {
  it("matches the service name to the account's operator for the country and currency", () => {
    expect(resolvePayoutOperator(req, account)).toEqual({ ok: true, code: "AIRTEL_COD" });
    expect(resolvePayoutOperator({ ...req, provider: "M-Pesa" }, account)).toEqual({ ok: true, code: "VODACOM_MPESA_COD" });
    expect(resolvePayoutOperator({ ...req, provider: "ORANGE_COD" }, account)).toEqual({ ok: true, code: "ORANGE_COD" });
  });
  it("never sends a request pawaPay cannot carry", () => {
    expect(resolvePayoutOperator({ ...req, method: "bank_transfer" }, account).ok).toBe(false);
    expect(resolvePayoutOperator({ ...req, provider: "Afrimoney" }, account).ok).toBe(false);
    expect(resolvePayoutOperator({ ...req, currency: "EUR" }, account).ok).toBe(false);
    expect(resolvePayoutOperator({ ...req, account: "+254712345678" }, account).ok).toBe(false);
    expect(resolvePayoutOperator(req, []).ok).toBe(false);
  });
});
