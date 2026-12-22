"use client";

import React, { useState } from "react";
import { CheckCircle2, Copy, KeyRound, Mail, Phone, RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";
import { apiFetch } from "@/lib/api";

export function SecurityMfaPanel({
  currentUser,
  onUserUpdated,
  onNotify,
}: {
  currentUser: any;
  onUserUpdated: () => void;
  onNotify: (msg: string) => void;
}) {
  // Opt-in 2FA / MFA state
  const [mfaSetup, setMfaSetup] = useState<{ secret: string; otpauthUri: string } | null>(null);
  const [mfaEnableCode, setMfaEnableCode] = useState("");
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [mfaPassword, setMfaPassword] = useState("");
  const [mfaActionCode, setMfaActionCode] = useState("");
  const [mfaBusy, setMfaBusy] = useState(false);

  // Change Email (OTP) state
  const [newEmail, setNewEmail] = useState("");
  const [emailChangePw, setEmailChangePw] = useState("");
  const [emailChangeOtpSent, setEmailChangeOtpSent] = useState(false);
  const [emailChangeOtp, setEmailChangeOtp] = useState("");

  // Verify Email / Phone OTP state
  const [verifyEmailCode, setVerifyEmailCode] = useState("");
  const [verifyPhoneCode, setVerifyPhoneCode] = useState("");

  const copyText = async (txt: string, label: string) => {
    try {
      await navigator.clipboard.writeText(txt);
      onNotify(`${label} kopyalandı!`);
    } catch {
      onNotify(txt);
    }
  };

  const handleMfaSetup = async () => {
    setMfaBusy(true);
    try {
      const res = await apiFetch<any>("/api/v1/auth/me/mfa/setup", { method: "POST" });
      setMfaSetup({
        secret: res.secret || res.totpSecret || "",
        otpauthUri: res.otpauthUri || res.otpauth_uri || "",
      });
      onNotify("2FA açarı yaradıldı. Authenticator tətbiqinə əlavə edib 6 rəqəmli kodu daxil edin.");
    } catch (e: any) {
      onNotify(`MFA xətası: ${e?.message}`);
    } finally {
      setMfaBusy(false);
    }
  };

  const handleMfaEnable = async (e: React.FormEvent) => {
    e.preventDefault();
    setMfaBusy(true);
    try {
      const res = await apiFetch<any>("/api/v1/auth/me/mfa/enable", {
        method: "POST",
        body: JSON.stringify({ code: mfaEnableCode.trim() }),
      });
      const codes = res.backupCodes || res.backup_codes || [];
      setBackupCodes(codes);
      setMfaSetup(null);
      setMfaEnableCode("");
      onUserUpdated();
      onNotify("2FA / MFA aktivləşdirildi! 8 ehtiyat (backup) kodunuzu təhlükəsiz yerdə saxlayın.");
    } catch (e: any) {
      onNotify(`MFA aktivləşmə xətası: ${e?.message}`);
    } finally {
      setMfaBusy(false);
    }
  };

  const handleMfaDisable = async () => {
    if (!mfaPassword || !mfaActionCode) {
      onNotify("Cari şifrəni və 6 rəqəmli MFA kodunu daxil edin.");
      return;
    }
    setMfaBusy(true);
    try {
      await apiFetch("/api/v1/auth/me/mfa/disable", {
        method: "POST",
        body: JSON.stringify({ current_password: mfaPassword, code: mfaActionCode.trim() }),
      });
      setMfaPassword("");
      setMfaActionCode("");
      setBackupCodes([]);
      onUserUpdated();
      onNotify("2FA / MFA deaktiv edildi.");
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    } finally {
      setMfaBusy(false);
    }
  };

  const handleRegenBackupCodes = async () => {
    if (!mfaPassword || !mfaActionCode) {
      onNotify("Backup kodları yeniləmək üçün cari şifrə və TOTP kodunu daxil edin.");
      return;
    }
    setMfaBusy(true);
    try {
      const res = await apiFetch<any>("/api/v1/auth/me/mfa/backup-codes/regenerate", {
        method: "POST",
        body: JSON.stringify({ current_password: mfaPassword, code: mfaActionCode.trim() }),
      });
      setBackupCodes(res.backupCodes || res.backup_codes || []);
      setMfaPassword("");
      setMfaActionCode("");
      onNotify("8 yeni backup kodu yaradıldı (köhnələr ləğv edildi).");
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    } finally {
      setMfaBusy(false);
    }
  };

  return (
    <>
      {/* Opt-in 2FA / MFA Card */}
      <div className="uyol-card p-5 space-y-3.5 text-[12.5px]">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[15px] font-semibold text-[#1E1E1E] flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4" /> İki Faktorlu Doğrulama (2FA / MFA — Opt-in)
          </h3>
          <span
            className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold ${
              currentUser?.mfa_enabled ? "bg-emerald-100 text-emerald-800" : "bg-[#EFEFF5] text-[#555555]"
            }`}
          >
            {currentUser?.mfa_enabled ? "Aktiv ✓" : "Deaktiv"}
          </span>
        </div>

        <p className="text-[11.5px] text-[#555555]">
          Google Authenticator, Microsoft Authenticator və ya Authy tətbiqi ilə hesabınızı qoruyun (<b>accounts.uyol.app</b> v2.0.0).
        </p>

        {!currentUser?.mfa_enabled ? (
          mfaSetup ? (
            <form onSubmit={handleMfaEnable} className="space-y-3 p-3.5 rounded-[10px] bg-[#F7F7FB] border border-[#E6E6EE]">
              <div className="text-[11.5px] font-semibold text-[#1E1E1E]">
                Addım 1: Bu gizli açarı Authenticator tətbiqinə əlavə edin:
              </div>
              <div className="flex items-center gap-2">
                <code className="flex-1 px-2.5 py-1.5 rounded bg-white border border-[#E0E0E8] font-mono text-[11.5px] break-all">
                  {mfaSetup.secret}
                </code>
                <button
                  type="button"
                  onClick={() => copyText(mfaSetup.secret, "MFA Secret")}
                  className="uyol-btn-secondary px-2.5 py-1.5 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Copy className="w-3 h-3" /> Kopyala
                </button>
              </div>
              {mfaSetup.otpauthUri && (
                <button
                  type="button"
                  onClick={() => copyText(mfaSetup.otpauthUri, "otpauth URI")}
                  className="text-[11px] text-[#1E1E1E] underline cursor-pointer"
                >
                  otpauth:// URI linkini kopyala
                </button>
              )}
              <div>
                <label className="block text-[11px] font-semibold mb-1">Addım 2: Tətbiqdəki 6 rəqəmli TOTP kodu *</label>
                <div className="flex gap-2">
                  <input
                    value={mfaEnableCode}
                    onChange={(e) => setMfaEnableCode(e.target.value)}
                    placeholder="123456"
                    className="uyol-input flex-1 px-3 py-2 font-mono tracking-widest"
                    required
                  />
                  <button type="submit" disabled={mfaBusy} className="uyol-btn-primary px-4 py-2 text-[12px] cursor-pointer">
                    Aktivləşdir
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <button
              type="button"
              onClick={handleMfaSetup}
              disabled={mfaBusy}
              className="uyol-btn-primary px-4 py-2 text-[12.5px] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" /> 2FA / MFA Quraşdır
            </button>
          )
        ) : (
          <div className="space-y-3 p-3.5 rounded-[10px] bg-[#F7F7FB] border border-[#E6E6EE]">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="password"
                value={mfaPassword}
                onChange={(e) => setMfaPassword(e.target.value)}
                placeholder="Cari şifrəniz *"
                className="uyol-input px-3 py-2"
              />
              <input
                value={mfaActionCode}
                onChange={(e) => setMfaActionCode(e.target.value)}
                placeholder="6 rəqəmli TOTP / backup kod *"
                className="uyol-input px-3 py-2 font-mono"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={mfaBusy}
                onClick={handleRegenBackupCodes}
                className="uyol-btn-secondary px-3 py-1.5 text-[11.5px] inline-flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" /> 8 Yeni Backup Kodu Yarat
              </button>
              <button
                type="button"
                disabled={mfaBusy}
                onClick={handleMfaDisable}
                className="px-3 py-1.5 rounded-[8px] bg-red-50 hover:bg-red-100 text-red-700 text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <ShieldAlert className="w-3 h-3" /> MFA-nı Deaktiv Et
              </button>
            </div>
          </div>
        )}

        {backupCodes.length > 0 && (
          <div className="p-3.5 rounded-[10px] bg-[#DDF32C]/25 border border-[#1E1E1E]/30 space-y-2">
            <div className="flex items-center justify-between text-[11.5px] font-bold text-[#1E1E1E]">
              <span>8 Ehtiyat (Backup) Kod — Yalnız 1 dəfə göstərilir!</span>
              <button
                type="button"
                onClick={() => copyText(backupCodes.join("\n"), "Backup kodları")}
                className="px-2 py-0.5 rounded bg-[#1E1E1E] text-[#DDF32C] text-[10.5px] cursor-pointer"
              >
                Hamısını Kopyala
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 font-mono text-[11.5px]">
              {backupCodes.map((c) => (
                <div key={c} className="px-2 py-1 rounded bg-white border border-[#E0E0E8] text-center">
                  {c}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Email Change (OTP) & Email/Phone Verification Card */}
      <div className="uyol-card p-5 space-y-3.5 text-[12.5px]">
        <h3 className="text-[15px] font-semibold text-[#1E1E1E] flex items-center gap-1.5">
          <Mail className="w-4 h-4" /> E-poçt Dəyişmə (OTP) &amp; Doğrulama
        </h3>

        <div className="flex flex-wrap gap-2 text-[11px]">
          <span
            className={`px-2.5 py-1 rounded-full font-semibold inline-flex items-center gap-1 ${
              currentUser?.email_verified ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"
            }`}
          >
            <CheckCircle2 className="w-3 h-3" /> E-poçt: {currentUser?.email_verified ? "Təsdiqlənib" : "Təsdiqlənməyib"}
          </span>
          <span
            className={`px-2.5 py-1 rounded-full font-semibold inline-flex items-center gap-1 ${
              currentUser?.phone_verified ? "bg-emerald-100 text-emerald-800" : "bg-[#EFEFF5] text-[#555555]"
            }`}
          >
            <Phone className="w-3 h-3" /> Telefon: {currentUser?.phone_verified ? "Təsdiqlənib" : "Təsdiqlənməyib"}
          </span>
        </div>

        {/* Change email with OTP */}
        {!emailChangeOtpSent ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await apiFetch("/api/v1/auth/me/change-email/request", {
                  method: "POST",
                  body: JSON.stringify({ new_email: newEmail.trim(), current_password: emailChangePw }),
                });
                setEmailChangeOtpSent(true);
                onNotify("Yeni e-poçt ünvanına 6 rəqəmli təsdiq OTP kodu göndərildi.");
              } catch (err: any) {
                onNotify(`Xəta: ${err?.message}`);
              }
            }}
            className="space-y-2 p-3 rounded-[10px] bg-[#F7F7FB]"
          >
            <div className="text-[11.5px] font-semibold text-[#1E1E1E]">E-poçt ünvanını dəyişdir (OTP ilə)</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="Yeni e-poçt ünvanı"
                className="uyol-input px-3 py-1.5"
                required
              />
              <input
                type="password"
                value={emailChangePw}
                onChange={(e) => setEmailChangePw(e.target.value)}
                placeholder="Cari şifrəniz"
                className="uyol-input px-3 py-1.5"
                required
              />
            </div>
            <button type="submit" className="uyol-btn-secondary px-3 py-1.5 text-[11.5px] cursor-pointer">
              OTP Kodu Göndər
            </button>
          </form>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await apiFetch("/api/v1/auth/me/change-email/confirm", {
                  method: "POST",
                  body: JSON.stringify({ code: emailChangeOtp.trim() }),
                });
                setEmailChangeOtpSent(false);
                setEmailChangeOtp("");
                setNewEmail("");
                setEmailChangePw("");
                onUserUpdated();
                onNotify("E-poçt ünvanınız OTP ilə təsdiqlənib yeniləndi!");
              } catch (err: any) {
                onNotify(`OTP xətası: ${err?.message}`);
              }
            }}
            className="flex gap-2 p-3 rounded-[10px] bg-[#DDF32C]/20"
          >
            <input
              value={emailChangeOtp}
              onChange={(e) => setEmailChangeOtp(e.target.value)}
              placeholder="6 rəqəmli OTP"
              className="uyol-input flex-1 px-3 py-1.5 font-mono"
              required
            />
            <button type="submit" className="uyol-btn-primary px-3 py-1.5 text-[11.5px] cursor-pointer">
              Təsdiqlə
            </button>
          </form>
        )}

        {/* Quick verify email / phone OTP */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
          {!currentUser?.email_verified && (
            <div className="p-2.5 rounded-[9px] border border-[#E6E6EE] space-y-1.5">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await apiFetch("/api/v1/auth/me/verify-email/request", { method: "POST" });
                    onNotify("E-poçt təsdiq OTP kodu göndərildi.");
                  } catch (err: any) {
                    onNotify(`Xəta: ${err?.message}`);
                  }
                }}
                className="text-[11px] font-semibold text-[#1E1E1E] underline cursor-pointer"
              >
                E-poçt OTP göndər
              </button>
              <div className="flex gap-1.5">
                <input
                  value={verifyEmailCode}
                  onChange={(e) => setVerifyEmailCode(e.target.value)}
                  placeholder="OTP"
                  className="uyol-input flex-1 px-2 py-1 text-[11px] font-mono"
                />
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await apiFetch("/api/v1/auth/me/verify-email/confirm", {
                        method: "POST",
                        body: JSON.stringify({ code: verifyEmailCode.trim() }),
                      });
                      setVerifyEmailCode("");
                      onUserUpdated();
                      onNotify("E-poçtunuz təsdiqləndi!");
                    } catch (err: any) {
                      onNotify(`Xəta: ${err?.message}`);
                    }
                  }}
                  className="uyol-btn-primary px-2.5 py-1 text-[11px] cursor-pointer"
                >
                  OK
                </button>
              </div>
            </div>
          )}

          {!currentUser?.phone_verified && (
            <div className="p-2.5 rounded-[9px] border border-[#E6E6EE] space-y-1.5">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await apiFetch("/api/v1/auth/me/verify-phone/request", { method: "POST" });
                    onNotify("Telefon təsdiq OTP kodu göndərildi.");
                  } catch (err: any) {
                    onNotify(`Xəta: ${err?.message}`);
                  }
                }}
                className="text-[11px] font-semibold text-[#1E1E1E] underline cursor-pointer"
              >
                Telefon OTP göndər
              </button>
              <div className="flex gap-1.5">
                <input
                  value={verifyPhoneCode}
                  onChange={(e) => setVerifyPhoneCode(e.target.value)}
                  placeholder="OTP"
                  className="uyol-input flex-1 px-2 py-1 text-[11px] font-mono"
                />
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await apiFetch("/api/v1/auth/me/verify-phone/confirm", {
                        method: "POST",
                        body: JSON.stringify({ code: verifyPhoneCode.trim() }),
                      });
                      setVerifyPhoneCode("");
                      onUserUpdated();
                      onNotify("Telefonunuz təsdiqləndi!");
                    } catch (err: any) {
                      onNotify(`Xəta: ${err?.message}`);
                    }
                  }}
                  className="uyol-btn-primary px-2.5 py-1 text-[11px] cursor-pointer"
                >
                  OK
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
