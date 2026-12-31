"use client";

import { useCallback, useEffect, useState } from "react";
import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
} from "@simplewebauthn/browser";

export interface CustomerWalletProfile {
  phone_number: string;
  full_name: string;
  email: string | null;
  has_google: boolean;
  balance_pesewas: number;
  total_deposited_pesewas: number;
  total_spent_pesewas: number;
  security_question: string | null;
  has_security_question: boolean;
  is_registered: boolean;
  created_at: string;
}

export interface CustomerWalletTx {
  id: string;
  phone_number: string;
  reference: string;
  type: "deposit" | "spend" | "refund" | "adjustment";
  amount_pesewas: number;
  balance_after_pesewas: number;
  description: string;
  status: string;
  created_at: string;
}

interface PasskeyItem {
  id: string;
  device_name: string;
  created_at: string;
}

interface CustomerWalletModalProps {
  open: boolean;
  onClose: () => void;
  wallet: CustomerWalletProfile | null;
  transactions: CustomerWalletTx[];
  onWalletUpdated: (
    wallet: CustomerWalletProfile | null,
    transactions: CustomerWalletTx[]
  ) => void;
  confettiDeposit?: {
    creditedPesewas: number;
    newBalancePesewas: number;
  } | null;
  onDismissConfetti?: () => void;
}

export function CustomerWalletModal({
  open,
  onClose,
  wallet,
  transactions,
  onWalletUpdated,
  confettiDeposit,
  onDismissConfetti,
}: CustomerWalletModalProps) {
  const [tab, setTab] = useState<"wallet" | "security">("wallet");
  const [authView, setAuthView] = useState<"login" | "register" | "forgot">("login");

  const [phoneInput, setPhoneInput] = useState("");
  const [pinInput, setPinInput] = useState("");
  const [nameInput, setNameInput] = useState("");
  const [emailInput, setEmailInput] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSuccess, setAuthSuccess] = useState<string | null>(null);

  const [recoveryQuestion, setRecoveryQuestion] = useState<string | null>(null);
  const [recoveryAnswer, setRecoveryAnswer] = useState("");
  const [recoveryNewPin, setRecoveryNewPin] = useState("");

  const [hideBalance, setHideBalance] = useState(false);
  const [depositGhs, setDepositGhs] = useState("20");
  const [depositBusy, setDepositBusy] = useState(false);
  const [walletMsg, setWalletMsg] = useState<{
    type: "error" | "warn";
    text: string;
  } | null>(null);

  const [passkeys, setPasskeys] = useState<PasskeyItem[]>([]);
  const [passkeyLabel, setPasskeyLabel] = useState("");
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [secQuestion, setSecQuestion] = useState("");
  const [secAnswer, setSecAnswer] = useState("");
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [secBusy, setSecBusy] = useState(false);
  const [secMsg, setSecMsg] = useState<{
    type: "error" | "warn";
    text: string;
  } | null>(null);

  const webAuthnSupported =
    typeof window !== "undefined" && browserSupportsWebAuthn();

  const loadPasskeys = useCallback(async () => {
    try {
      const res = await fetch("/api/wallet/passkeys");
      if (res.ok) {
        const json = (await res.json()) as { passkeys?: PasskeyItem[] };
        setPasskeys(json.passkeys || []);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (!open || !wallet) return;
    let cancelled = false;
    fetch("/api/wallet/passkeys")
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { passkeys?: PasskeyItem[] } | null) => {
        if (!cancelled && json?.passkeys) {
          setPasskeys(json.passkeys);
        }
      })
      .catch(() => null);
    return () => {
      cancelled = true;
    };
  }, [open, wallet]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open && !confettiDeposit) return null;

  async function handleLoginOrRegister(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setAuthSuccess(null);
    setAuthBusy(true);
    try {
      const endpoint =
        authView === "login" ? "/api/wallet/login" : "/api/wallet/register";
      const payload =
        authView === "login"
          ? { phoneNumber: phoneInput, pin: pinInput }
          : {
              phoneNumber: phoneInput,
              fullName: nameInput,
              email: emailInput,
              pin: pinInput,
            };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        wallet?: CustomerWalletProfile;
        transactions?: CustomerWalletTx[];
        error?: string;
      };
      if (!res.ok || !json.wallet) {
        setAuthError(json.error || "Authentication failed.");
        return;
      }
      setPinInput("");
      onWalletUpdated(json.wallet, json.transactions || []);
    } catch {
      setAuthError("Network error. Please try again.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handlePasskeySignIn() {
    setAuthError(null);
    if (!webAuthnSupported) {
      setAuthError("Passkeys are not supported on this browser.");
      return;
    }
    setAuthBusy(true);
    try {
      const optRes = await fetch("/api/wallet/passkey/login/options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phoneNumber: phoneInput }),
      });
      const optJson = (await optRes.json()) as {
        options?: Parameters<typeof startAuthentication>[0]["optionsJSON"];
        error?: string;
      };
      if (!optRes.ok || !optJson.options) {
        setAuthError(optJson.error || "Could not start passkey sign-in.");
        return;
      }

      const authResponse = await startAuthentication({
        optionsJSON: optJson.options,
      });

      const verifyRes = await fetch("/api/wallet/passkey/login/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ response: authResponse }),
      });
      const verifyJson = (await verifyRes.json()) as {
        wallet?: CustomerWalletProfile;
        transactions?: CustomerWalletTx[];
        error?: string;
      };
      if (!verifyRes.ok || !verifyJson.wallet) {
        setAuthError(verifyJson.error || "Passkey verification failed.");
        return;
      }
      onWalletUpdated(verifyJson.wallet, verifyJson.transactions || []);
    } catch (err) {
      if (err instanceof Error && err.name === "NotAllowedError") {
        setAuthError("Passkey prompt was cancelled.");
      } else {
        setAuthError("Could not sign in with passkey.");
      }
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleFetchQuestion() {
    setAuthError(null);
    setAuthBusy(true);
    try {
      const res = await fetch("/api/wallet/reset-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phoneNumber: phoneInput, fetchQuestionOnly: true }),
      });
      const json = (await res.json()) as {
        securityQuestion?: string;
        error?: string;
      };
      if (!res.ok || !json.securityQuestion) {
        setAuthError(json.error || "No recovery question found for that number.");
        return;
      }
      setRecoveryQuestion(json.securityQuestion);
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleResetPin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const res = await fetch("/api/wallet/reset-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phoneNumber: phoneInput,
          securityAnswer: recoveryAnswer,
          newPin: recoveryNewPin,
        }),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        setAuthError(json.error || "Could not reset PIN.");
        return;
      }
      setAuthSuccess(json.message || "PIN reset! Please sign in.");
      setRecoveryQuestion(null);
      setRecoveryAnswer("");
      setRecoveryNewPin("");
      setAuthView("login");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleDepositSubmit(e: React.FormEvent) {
    e.preventDefault();
    setWalletMsg(null);
    const amt = Number(depositGhs);
    if (!Number.isFinite(amt) || amt < 5 || amt > 5000) {
      setWalletMsg({
        type: "error",
        text: "Enter a deposit amount between GHS 5.00 and GHS 5,000.00.",
      });
      return;
    }
    setDepositBusy(true);
    try {
      const res = await fetch("/api/wallet/deposit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amountGhs: amt }),
      });
      const json = (await res.json()) as {
        authorization_url?: string;
        error?: string;
      };
      if (!res.ok || !json.authorization_url) {
        setWalletMsg({
          type: "error",
          text: json.error || "Could not start Paystack deposit.",
        });
        return;
      }
      window.location.href = json.authorization_url;
    } catch {
      setWalletMsg({ type: "error", text: "Network error starting deposit." });
    } finally {
      setDepositBusy(false);
    }
  }

  async function handleAddPasskey() {
    setSecMsg(null);
    if (!webAuthnSupported) {
      setSecMsg({
        type: "error",
        text: "This browser does not support WebAuthn Passkeys.",
      });
      return;
    }
    setPasskeyBusy(true);
    try {
      const optRes = await fetch("/api/wallet/passkey/register/options", {
        method: "POST",
      });
      const optJson = (await optRes.json()) as {
        options?: Parameters<typeof startRegistration>[0]["optionsJSON"];
        error?: string;
      };
      if (!optRes.ok || !optJson.options) {
        setSecMsg({
          type: "error",
          text: optJson.error || "Failed to initialize passkey.",
        });
        return;
      }

      const regResponse = await startRegistration({
        optionsJSON: optJson.options,
      });

      const verifyRes = await fetch("/api/wallet/passkey/register/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          response: regResponse,
          deviceName: passkeyLabel.trim() || "My Device",
        }),
      });
      const verifyJson = (await verifyRes.json()) as { error?: string };
      if (!verifyRes.ok) {
        setSecMsg({
          type: "error",
          text: verifyJson.error || "Could not save passkey.",
        });
        return;
      }

      setPasskeyLabel("");
      setSecMsg({
        type: "warn",
        text: "Passkey saved! You can now sign in with Face ID / Touch ID.",
      });
      await loadPasskeys();
    } catch (err) {
      if (err instanceof Error && err.name === "NotAllowedError") {
        setSecMsg({ type: "error", text: "Passkey setup was cancelled." });
      } else {
        setSecMsg({ type: "error", text: "Could not register passkey." });
      }
    } finally {
      setPasskeyBusy(false);
    }
  }

  async function handleDeletePasskey(id: string) {
    const res = await fetch(`/api/wallet/passkeys/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      await loadPasskeys();
    }
  }

  async function handleSaveSecuritySettings(e: React.FormEvent) {
    e.preventDefault();
    setSecMsg(null);
    setSecBusy(true);
    try {
      const res = await fetch("/api/wallet/security-question", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          securityQuestion: secQuestion,
          securityAnswer: secAnswer,
          currentPin: newPin ? currentPin : undefined,
          newPin: newPin || undefined,
        }),
      });
      const json = (await res.json()) as {
        wallet?: CustomerWalletProfile;
        error?: string;
      };
      if (!res.ok || !json.wallet) {
        setSecMsg({
          type: "error",
          text: json.error || "Could not update security settings.",
        });
        return;
      }
      setSecAnswer("");
      setCurrentPin("");
      setNewPin("");
      setSecMsg({ type: "warn", text: "Security settings updated!" });
      onWalletUpdated(json.wallet, transactions);
    } finally {
      setSecBusy(false);
    }
  }

  async function handleSignOut() {
    await fetch("/api/wallet/logout", { method: "POST" });
    onWalletUpdated(null, []);
  }

  return (
    <>
      {confettiDeposit && (
        <div
          className="cw-modal-root"
          role="dialog"
          aria-modal="true"
          style={{ zIndex: 120 }}
        >
          <div className="cw-modal-backdrop" onClick={onDismissConfetti} />
          <div
            className="cw-modal-card"
            style={{ maxWidth: "390px", textAlign: "center" }}
          >
            <div className="cw-hero-header" style={{ padding: "24px 20px" }}>
              <div style={{ fontSize: "2.4rem", lineHeight: 1 }}>🎉</div>
              <h2 style={{ margin: "10px 0 4px", fontSize: "1.25rem", fontWeight: 800 }}>
                Deposit Confirmed!
              </h2>
              <p style={{ margin: 0, fontSize: "0.84rem", color: "#cbd5e1" }}>
                Your SwiftHub Wallet is ready for 1-Tap checkout.
              </p>
            </div>
            <div className="cw-body">
              <div
                className="stat-box"
                style={{
                  background: "#fef9c3",
                  borderColor: "#fde047",
                  padding: "16px",
                }}
              >
                <div className="stat-label" style={{ color: "#854d0e" }}>
                  Amount Credited
                </div>
                <div
                  className="stat-val mono"
                  style={{
                    fontVariantNumeric: "slashed-zero tabular-nums",
                    color: "#0b1120",
                    marginTop: "4px",
                  }}
                >
                  +GHS {(confettiDeposit.creditedPesewas / 100).toFixed(2)}
                </div>
                <div
                  className="mono"
                  style={{
                    fontSize: "0.84rem",
                    marginTop: "6px",
                    color: "#334155",
                    fontVariantNumeric: "slashed-zero tabular-nums",
                  }}
                >
                  New Balance: GHS {(confettiDeposit.newBalancePesewas / 100).toFixed(2)}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-dark btn-full whitespace-nowrap"
                onClick={onDismissConfetti}
              >
                Continue Shopping
              </button>
            </div>
          </div>
        </div>
      )}

      {open && (
        <div className="cw-modal-root" role="dialog" aria-modal="true">
          <div className="cw-modal-backdrop" onClick={onClose} />
          <div className="cw-modal-card">
            {/* Dark Fintech Header */}
            <div className="cw-hero-header">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: "12px",
                  position: "relative",
                  zIndex: 2,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
                  <div
                    style={{
                      width: "38px",
                      height: "38px",
                      borderRadius: "11px",
                      background: "rgba(255, 204, 0, 0.18)",
                      border: "1px solid rgba(255, 204, 0, 0.45)",
                      color: "#FFCC00",
                      display: "grid",
                      placeItems: "center",
                      flexShrink: 0,
                    }}
                  >
                    <svg
                      width="19"
                      height="19"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.1"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" />
                      <path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" />
                    </svg>
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <h2
                      style={{
                        margin: 0,
                        fontSize: "1.08rem",
                        fontWeight: 800,
                        letterSpacing: "-0.01em",
                      }}
                    >
                      SwiftHub Wallet
                    </h2>
                    <p
                      style={{
                        margin: "2px 0 0",
                        fontSize: "0.76rem",
                        color: "#cbd5e1",
                      }}
                    >
                      {wallet
                        ? `${wallet.full_name} · ${wallet.phone_number}`
                        : "Instant 1-Tap MoMo & Card Checkout"}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  className="cw-close-btn"
                  onClick={onClose}
                  aria-label="Close wallet modal"
                >
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M18 6 6 18" />
                    <path d="m6 6 12 12" />
                  </svg>
                </button>
              </div>
            </div>

            <div className="cw-body">
              {!wallet ? (
                <>
                  {/* Segmented Auth Tabs */}
                  <div className="cw-seg" role="tablist">
                    {(
                      [
                        { id: "login", label: "Sign In" },
                        { id: "register", label: "Create Wallet" },
                        { id: "forgot", label: "Forgot PIN" },
                      ] as const
                    ).map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        role="tab"
                        aria-selected={authView === v.id}
                        className={`cw-seg-btn ${authView === v.id ? "active" : ""}`}
                        onClick={() => {
                          setAuthView(v.id);
                          setAuthError(null);
                        }}
                      >
                        {v.label}
                      </button>
                    ))}
                  </div>

                  {authSuccess && <div className="alert-warn">{authSuccess}</div>}
                  {authError && <div className="alert-error">{authError}</div>}

                  {authView === "forgot" ? (
                    <div style={{ display: "grid", gap: "12px" }}>
                      <div>
                        <label htmlFor="cw-rec-phone" className="field-label">
                          Wallet Phone Number
                        </label>
                        <input
                          id="cw-rec-phone"
                          className="input mono"
                          placeholder="0241234567"
                          maxLength={10}
                          value={phoneInput}
                          onChange={(e) => setPhoneInput(e.target.value.replace(/\D/g, ""))}
                        />
                      </div>
                      {!recoveryQuestion ? (
                        <button
                          type="button"
                          className="btn btn-dark btn-full whitespace-nowrap"
                          onClick={handleFetchQuestion}
                          disabled={authBusy}
                        >
                          {authBusy ? "Checking..." : "Find Recovery Question"}
                        </button>
                      ) : (
                        <form onSubmit={handleResetPin} style={{ display: "grid", gap: "12px" }}>
                          <div className="stat-box" style={{ padding: "12px" }}>
                            <div className="stat-label">Security Question</div>
                            <div style={{ fontWeight: 600, marginTop: "4px", fontSize: "0.88rem" }}>
                              {recoveryQuestion}
                            </div>
                          </div>
                          <div>
                            <label htmlFor="cw-rec-ans" className="field-label">
                              Your Answer
                            </label>
                            <input
                              id="cw-rec-ans"
                              className="input"
                              value={recoveryAnswer}
                              onChange={(e) => setRecoveryAnswer(e.target.value)}
                              required
                            />
                          </div>
                          <div>
                            <label htmlFor="cw-rec-pin" className="field-label">
                              New 4–6 Digit PIN
                            </label>
                            <input
                              id="cw-rec-pin"
                              type="password"
                              inputMode="numeric"
                              maxLength={6}
                              className="input mono"
                              value={recoveryNewPin}
                              onChange={(e) =>
                                setRecoveryNewPin(e.target.value.replace(/\D/g, ""))
                              }
                              required
                            />
                          </div>
                          <button
                            type="submit"
                            className="btn btn-primary btn-full whitespace-nowrap"
                            disabled={authBusy}
                          >
                            {authBusy ? "Resetting..." : "Reset PIN"}
                          </button>
                        </form>
                      )}
                    </div>
                  ) : (
                    <form
                      onSubmit={handleLoginOrRegister}
                      style={{ display: "grid", gap: "12px" }}
                    >
                      {authView === "register" && (
                        <>
                          <div>
                            <label htmlFor="cw-name" className="field-label">
                              Full Name
                            </label>
                            <input
                              id="cw-name"
                              className="input"
                              placeholder="Kwame Mensah"
                              value={nameInput}
                              onChange={(e) => setNameInput(e.target.value)}
                              required
                            />
                          </div>
                          <div>
                            <label htmlFor="cw-email" className="field-label">
                              Email (optional, for receipts)
                            </label>
                            <input
                              id="cw-email"
                              type="email"
                              className="input"
                              placeholder="you@example.com"
                              value={emailInput}
                              onChange={(e) => setEmailInput(e.target.value)}
                            />
                          </div>
                        </>
                      )}

                      <div>
                        <label htmlFor="cw-phone" className="field-label">
                          Phone Number (10 digits)
                        </label>
                        <input
                          id="cw-phone"
                          className="input mono"
                          autoComplete="username webauthn"
                          placeholder="0241234567"
                          maxLength={10}
                          value={phoneInput}
                          onChange={(e) => setPhoneInput(e.target.value.replace(/\D/g, ""))}
                          required
                        />
                      </div>

                      <div>
                        <label htmlFor="cw-pin" className="field-label">
                          Wallet PIN (4–6 digits)
                        </label>
                        <input
                          id="cw-pin"
                          type="password"
                          inputMode="numeric"
                          maxLength={6}
                          className="input mono"
                          placeholder="••••"
                          value={pinInput}
                          onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ""))}
                          required
                        />
                      </div>

                      <button
                        type="submit"
                        className="btn btn-primary btn-full whitespace-nowrap"
                        disabled={authBusy}
                        style={{ marginTop: "4px" }}
                      >
                        {authBusy
                          ? "Please wait..."
                          : authView === "login"
                          ? "Sign In to Wallet"
                          : "Create Wallet"}
                      </button>

                      {authView === "login" && webAuthnSupported && (
                        <button
                          type="button"
                          className="btn btn-outline btn-full whitespace-nowrap"
                          onClick={handlePasskeySignIn}
                          disabled={authBusy}
                        >
                          <svg
                            width="15"
                            height="15"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.1"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <path d="M2 18v3c0 .6.4 1 1 1h4v-3h3v-3h2l1.4-1.4a6.5 6.5 0 1 0-4-4Z" />
                            <circle cx="16.5" cy="7.5" r=".5" fill="currentColor" />
                          </svg>
                          Sign in with Passkey
                        </button>
                      )}
                    </form>
                  )}

                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: "6px",
                      fontSize: "0.74rem",
                      color: "#64748b",
                      paddingTop: "4px",
                      borderTop: "1px solid #f1f5f9",
                    }}
                  >
                    <svg
                      width="13"
                      height="13"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
                      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                    </svg>
                    <span>Secured with Paystack &amp; encrypted PIN storage</span>
                  </div>
                </>
              ) : (
                <>
                  {/* Top Segmented Tabs */}
                  <div className="cw-seg cw-seg-2" role="tablist">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={tab === "wallet"}
                      className={`cw-seg-btn ${tab === "wallet" ? "active" : ""}`}
                      onClick={() => setTab("wallet")}
                    >
                      Wallet
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={tab === "security"}
                      className={`cw-seg-btn ${tab === "security" ? "active" : ""}`}
                      onClick={() => setTab("security")}
                    >
                      Security &amp; Settings
                    </button>
                  </div>

                  {tab === "wallet" ? (
                    <>
                      {/* Customer Profile Bar */}
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: "10px",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
                          <div
                            style={{
                              width: "36px",
                              height: "36px",
                              borderRadius: "999px",
                              background: "#ffcc00",
                              color: "#0b1120",
                              display: "grid",
                              placeItems: "center",
                              fontWeight: 800,
                              fontSize: "0.95rem",
                              flexShrink: 0,
                            }}
                          >
                            {wallet.full_name.charAt(0).toUpperCase()}
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 700, fontSize: "0.9rem", color: "#0f172a" }}>
                              {wallet.full_name}
                            </div>
                            <div className="mono" style={{ fontSize: "0.75rem", color: "#64748b" }}>
                              {wallet.phone_number}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm whitespace-nowrap"
                          onClick={handleSignOut}
                        >
                          Sign Out
                        </button>
                      </div>

                      {/* Virtual Fintech Balance Card */}
                      <div className="cw-balance-card">
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                          }}
                        >
                          <span
                            style={{
                              fontSize: "0.74rem",
                              fontWeight: 600,
                              textTransform: "uppercase",
                              letterSpacing: "0.06em",
                              color: "#cbd5e1",
                            }}
                          >
                            Available Balance
                          </span>
                          <button
                            type="button"
                            onClick={() => setHideBalance((v) => !v)}
                            style={{
                              border: "1px solid rgba(255,255,255,0.2)",
                              background: "rgba(255,255,255,0.1)",
                              color: "#ffffff",
                              borderRadius: "999px",
                              padding: "4px 10px",
                              fontSize: "0.72rem",
                              fontWeight: 600,
                              cursor: "pointer",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {hideBalance ? "Show" : "Hide"}
                          </button>
                        </div>

                        <div
                          className="mono"
                          style={{
                            fontSize: "1.85rem",
                            fontWeight: 800,
                            letterSpacing: "-0.02em",
                            color: "#FFCC00",
                            marginTop: "6px",
                            fontVariantNumeric: "slashed-zero tabular-nums",
                          }}
                        >
                          {hideBalance
                            ? "GHS •••••"
                            : `GHS ${(wallet.balance_pesewas / 100).toFixed(2)}`}
                        </div>

                        <div
                          style={{
                            fontSize: "0.75rem",
                            color: "#94a3b8",
                            marginTop: "6px",
                            display: "flex",
                            alignItems: "center",
                            gap: "6px",
                          }}
                        >
                          <span
                            style={{
                              width: "7px",
                              height: "7px",
                              borderRadius: "999px",
                              background: "#22c55e",
                              display: "inline-block",
                            }}
                          />
                          Instant 1-Tap payments enabled
                        </div>
                      </div>

                      {/* 2-Column Summary */}
                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "1fr 1fr",
                          gap: "10px",
                        }}
                      >
                        <div className="stat-box" style={{ padding: "12px", background: "#f8fafc" }}>
                          <div className="stat-label">Total Deposited</div>
                          <div
                            className="mono"
                            style={{
                              fontWeight: 800,
                              fontSize: "0.98rem",
                              marginTop: "2px",
                              fontVariantNumeric: "slashed-zero tabular-nums",
                            }}
                          >
                            GHS {(wallet.total_deposited_pesewas / 100).toFixed(2)}
                          </div>
                        </div>
                        <div className="stat-box" style={{ padding: "12px", background: "#f8fafc" }}>
                          <div className="stat-label">Total Spent</div>
                          <div
                            className="mono"
                            style={{
                              fontWeight: 800,
                              fontSize: "0.98rem",
                              marginTop: "2px",
                              fontVariantNumeric: "slashed-zero tabular-nums",
                            }}
                          >
                            GHS {(wallet.total_spent_pesewas / 100).toFixed(2)}
                          </div>
                        </div>
                      </div>

                      {/* Deposit Funds Card */}
                      <form
                        onSubmit={handleDepositSubmit}
                        className="stat-box"
                        style={{ display: "grid", gap: "10px", padding: "14px" }}
                      >
                        <div style={{ fontWeight: 700, fontSize: "0.9rem", color: "#0f172a" }}>
                          Deposit Funds via MoMo / Card
                        </div>
                        <div className="cw-chip-grid">
                          {[10, 20, 50, 100, 200].map((amt) => (
                            <button
                              key={amt}
                              type="button"
                              className={`cw-chip mono ${
                                depositGhs === String(amt) ? "active" : ""
                              }`}
                              onClick={() => setDepositGhs(String(amt))}
                            >
                              ₵{amt}
                            </button>
                          ))}
                        </div>
                        <input
                          type="number"
                          min={5}
                          max={5000}
                          step="1"
                          className="input mono"
                          placeholder="Custom amount (GHS)"
                          value={depositGhs}
                          onChange={(e) => setDepositGhs(e.target.value)}
                        />
                        {walletMsg && (
                          <div
                            className={
                              walletMsg.type === "error" ? "alert-error" : "alert-warn"
                            }
                          >
                            {walletMsg.text}
                          </div>
                        )}
                        <button
                          type="submit"
                          className="btn btn-primary btn-full whitespace-nowrap"
                          disabled={depositBusy}
                        >
                          {depositBusy ? "Redirecting to Paystack..." : "Deposit into Wallet"}
                        </button>
                      </form>

                      {/* Transactions Ledger */}
                      <div>
                        <div
                          style={{
                            fontWeight: 700,
                            fontSize: "0.88rem",
                            color: "#0f172a",
                            marginBottom: "8px",
                          }}
                        >
                          Wallet Transactions
                        </div>
                        <div
                          style={{
                            maxHeight: "220px",
                            overflowY: "auto",
                            display: "grid",
                            gap: "8px",
                          }}
                        >
                          {transactions.map((tx) => {
                            const isCredit = tx.amount_pesewas >= 0;
                            return (
                              <div key={tx.id} className="cw-tx-row">
                                <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
                                  <div
                                    className="cw-tx-badge"
                                    style={{
                                      background: isCredit ? "#dcfce7" : "#fee2e2",
                                      color: isCredit ? "#15803d" : "#dc2626",
                                    }}
                                  >
                                    {isCredit ? "↓" : "↑"}
                                  </div>
                                  <div style={{ minWidth: 0 }}>
                                    <div
                                      style={{
                                        fontSize: "0.82rem",
                                        fontWeight: 600,
                                        color: "#0f172a",
                                        overflow: "hidden",
                                        textOverflow: "ellipsis",
                                        whiteSpace: "nowrap",
                                      }}
                                    >
                                      {tx.description}
                                    </div>
                                    <div
                                      className="mono"
                                      style={{ fontSize: "0.7rem", color: "#64748b" }}
                                    >
                                      {tx.reference} ·{" "}
                                      {new Date(tx.created_at).toLocaleDateString()}
                                    </div>
                                  </div>
                                </div>
                                <div
                                  className="mono"
                                  style={{
                                    fontWeight: 800,
                                    fontSize: "0.86rem",
                                    color: isCredit ? "#15803d" : "#dc2626",
                                    whiteSpace: "nowrap",
                                    fontVariantNumeric: "slashed-zero tabular-nums",
                                  }}
                                >
                                  {isCredit ? "+" : "-"}₵
                                  {(Math.abs(tx.amount_pesewas) / 100).toFixed(2)}
                                </div>
                              </div>
                            );
                          })}
                          {transactions.length === 0 && (
                            <div
                              style={{
                                textAlign: "center",
                                padding: "18px",
                                color: "#64748b",
                                fontSize: "0.82rem",
                                background: "#f8fafc",
                                borderRadius: "12px",
                                border: "1px dashed #cbd5e1",
                              }}
                            >
                              No transactions yet. Top up to start 1-Tap checkout.
                            </div>
                          )}
                        </div>
                      </div>
                    </>
                  ) : (
                    <div style={{ display: "grid", gap: "14px" }}>
                      {secMsg && (
                        <div
                          className={secMsg.type === "error" ? "alert-error" : "alert-warn"}
                        >
                          {secMsg.text}
                        </div>
                      )}

                      <div
                        className="stat-box"
                        style={{ padding: "14px", display: "grid", gap: "10px" }}
                      >
                        <div style={{ fontWeight: 700, fontSize: "0.92rem" }}>
                          Passkeys (Face ID / Touch ID)
                        </div>
                        {!webAuthnSupported ? (
                          <p style={{ margin: 0, fontSize: "0.8rem", color: "#64748b" }}>
                            Passkeys are not supported on this browser.
                          </p>
                        ) : (
                          <>
                            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                              <input
                                className="input"
                                style={{ flex: 1, minWidth: "150px" }}
                                placeholder="Device label (e.g. My iPhone)"
                                value={passkeyLabel}
                                onChange={(e) => setPasskeyLabel(e.target.value)}
                              />
                              <button
                                type="button"
                                className="btn btn-dark btn-sm whitespace-nowrap"
                                onClick={handleAddPasskey}
                                disabled={passkeyBusy}
                              >
                                {passkeyBusy ? "Adding..." : "Add Passkey"}
                              </button>
                            </div>
                            {passkeys.map((pk) => (
                              <div
                                key={pk.id}
                                style={{
                                  display: "flex",
                                  justifyContent: "space-between",
                                  alignItems: "center",
                                  gap: "8px",
                                  padding: "8px 10px",
                                  border: "1px solid #e2e8f0",
                                  borderRadius: "10px",
                                  background: "#f8fafc",
                                }}
                              >
                                <div>
                                  <div style={{ fontSize: "0.84rem", fontWeight: 600 }}>
                                    {pk.device_name}
                                  </div>
                                  <div className="mono" style={{ fontSize: "0.72rem", color: "#64748b" }}>
                                    Added {new Date(pk.created_at).toLocaleDateString()}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  className="btn btn-outline btn-sm whitespace-nowrap"
                                  onClick={() => handleDeletePasskey(pk.id)}
                                >
                                  Delete
                                </button>
                              </div>
                            ))}
                          </>
                        )}
                      </div>

                      <form
                        onSubmit={handleSaveSecuritySettings}
                        className="stat-box"
                        style={{ padding: "14px", display: "grid", gap: "10px" }}
                      >
                        <div style={{ fontWeight: 700, fontSize: "0.92rem" }}>
                          Recovery Question &amp; PIN
                        </div>
                        <div>
                          <label htmlFor="cw-sq" className="field-label">
                            Security Question
                          </label>
                          <input
                            id="cw-sq"
                            className="input"
                            placeholder="e.g. What is your mother's maiden name?"
                            value={secQuestion || wallet.security_question || ""}
                            onChange={(e) => setSecQuestion(e.target.value)}
                          />
                        </div>
                        <div>
                          <label htmlFor="cw-sa" className="field-label">
                            Security Answer
                          </label>
                          <input
                            id="cw-sa"
                            className="input"
                            placeholder="Enter answer to update"
                            value={secAnswer}
                            onChange={(e) => setSecAnswer(e.target.value)}
                          />
                        </div>
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: "1fr 1fr",
                            gap: "8px",
                          }}
                        >
                          <div>
                            <label htmlFor="cw-cpin" className="field-label">
                              Current PIN
                            </label>
                            <input
                              id="cw-cpin"
                              type="password"
                              inputMode="numeric"
                              maxLength={6}
                              className="input mono"
                              value={currentPin}
                              onChange={(e) =>
                                setCurrentPin(e.target.value.replace(/\D/g, ""))
                              }
                            />
                          </div>
                          <div>
                            <label htmlFor="cw-npin" className="field-label">
                              New PIN
                            </label>
                            <input
                              id="cw-npin"
                              type="password"
                              inputMode="numeric"
                              maxLength={6}
                              className="input mono"
                              value={newPin}
                              onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ""))}
                            />
                          </div>
                        </div>
                        <button
                          type="submit"
                          className="btn btn-primary btn-full whitespace-nowrap"
                          disabled={secBusy}
                        >
                          {secBusy ? "Saving..." : "Save Security Settings"}
                        </button>
                      </form>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

