"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound, Lock, Mail, ShieldCheck, X } from "lucide-react";
import { UYolLogo } from "@/design-system/UYolLogo";
import { apiFetch, setAuthToken } from "@/lib/api";

export default function LoginPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // 2FA / MFA Challenge state (accounts.uyol.app)
  const [mfaChallengeToken, setMfaChallengeToken] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState("");

  // Registration OTP Activation state (accounts.uyol.app v2.0.0 — mandatory for ERP_BUSINESS_ADMIN & ERP_USER)
  const [otpMode, setOtpMode] = useState(false);
  const [otpEmail, setOtpEmail] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpInfo, setOtpInfo] = useState<string | null>(null);

  // Forgot password modal (Owner-approved OR Central primaryEmail OTP)
  const [showForgot, setShowForgot] = useState(false);
  const [forgotTab, setForgotTab] = useState<"otp" | "owner">("otp");
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotPersonalEmail, setForgotPersonalEmail] = useState("");
  const [forgotReason, setForgotReason] = useState("");
  const [resetOtpSent, setResetOtpSent] = useState(false);
  const [resetOtpCode, setResetOtpCode] = useState("");
  const [resetNewPw, setResetNewPw] = useState("");
  const [forgotRes, setForgotRes] = useState<{
    message: string;
    approval_required?: boolean;
  } | null>(null);
  const [forgotLoading, setForgotLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setLoading(true);
    try {
      const idTrim = identifier.trim();
      const res = await apiFetch<any>("/api/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({ identifier: idTrim, email: idTrim, password }),
      });
      if (res.mfa_required && res.mfa_challenge_token) {
        setMfaChallengeToken(res.mfa_challenge_token);
        setMfaCode("");
        return;
      }
      setAuthToken(res.access_token);
      router.replace("/app");
    } catch (e: any) {
      const msg = e?.message || "Giriş uğursuz oldu.";
      if (msg.includes("OTP") || msg.includes("təsdiqlənməyib")) {
        setOtpMode(true);
        setOtpEmail(identifier.includes("@") ? identifier.trim() : "");
        setOtpInfo(msg);
      } else {
        setErr(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyRegistrationOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setOtpInfo(null);
    setLoading(true);
    try {
      const res = await apiFetch<any>("/api/v1/auth/registration/verify-otp", {
        method: "POST",
        body: JSON.stringify({ email: otpEmail.trim(), code: otpCode.trim() }),
      });
      if (res.access_token) {
        setAuthToken(res.access_token);
        router.replace("/app");
      } else {
        setOtpMode(false);
        setOtpCode("");
        setOtpInfo(null);
        setErr(null);
        setIdentifier(otpEmail.trim());
      }
    } catch (e: any) {
      setErr(e?.message || "OTP kodu yanlışdır və ya vaxtı bitib.");
    } finally {
      setLoading(false);
    }
  };

  const handleResendRegistrationOtp = async () => {
    if (!otpEmail.trim()) {
      setErr("OTP göndərmək üçün primaryEmail ünvanınızı daxil edin.");
      return;
    }
    setErr(null);
    setLoading(true);
    try {
      const res = await apiFetch<any>("/api/v1/auth/registration/resend-otp", {
        method: "POST",
        body: JSON.stringify({ email: otpEmail.trim() }),
      });
      setOtpInfo(res.message || "Yeni 6 rəqəmli OTP kodu göndərildi.");
    } catch (e: any) {
      setErr(e?.message || "OTP yenidən göndərilə bilmədi.");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaChallengeToken) return;
    setErr(null);
    setLoading(true);
    try {
      const res = await apiFetch<any>("/api/v1/auth/login/mfa", {
        method: "POST",
        body: JSON.stringify({ mfa_challenge_token: mfaChallengeToken, code: mfaCode.trim() }),
      });
      setAuthToken(res.access_token);
      router.replace("/app");
    } catch (e: any) {
      setErr(e?.message || "MFA təsdiqləmə kodu yanlışdır.");
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotLoading(true);
    setForgotRes(null);
    try {
      const res = await apiFetch<any>("/api/v1/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({
          email: forgotEmail.trim(),
          personal_email: forgotPersonalEmail.trim(),
          reason: forgotReason.trim(),
        }),
      });
      setForgotRes(res);
    } catch (e: any) {
      setForgotRes({ message: e?.message || "Xəta baş verdi." });
    } finally {
      setForgotLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F2F2F7] flex flex-col lg:flex-row">
      {/* Left Brand Panel (#1E1E1E) */}
      <div className="lg:w-[46%] bg-[#1E1E1E] text-[#F2F2F2] p-8 lg:p-14 flex flex-col justify-between">
        <div>
          <Link href="/" className="inline-block hover:opacity-90 transition-opacity">
            <UYolLogo variant="dark" size="lg" subtitle="Lojistika ERP Platforması" />
          </Link>
          <div className="mt-10 space-y-4 max-w-md">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#DDF32C] text-[#1E1E1E] text-[11px] font-bold">
              <ShieldCheck className="w-3.5 h-3.5" /> U YOL MƏRKƏZİ HESAB (SSO &amp; MFA)
            </span>
            <h1 className="text-[28px] lg:text-[34px] font-bold leading-tight text-white">
              11 Mikroservisli Lojistika ERP İdarəetmə Mərkəzi
            </h1>
            <p className="text-[13.5px] text-[#CCCCCC] leading-relaxed">
              Giriş birbaşa <b>accounts.uyol.app</b> Mərkəzi Hesab sistemi (v2.0) üzərindən doğrulanır. Yalnız <b>ERP_BUSINESS_ADMIN</b> və <b>ERP_USER</b> rollarına sahib hesablar platformaya daxil ola bilər.
            </p>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-white/10 grid grid-cols-1 sm:grid-cols-3 gap-3 text-[11.5px]">
          <div className="p-3 rounded-[10px] bg-white/5 border border-white/10">
            <div className="font-bold text-[#DDF32C]">Mərkəzi İdentifikasiya</div>
            <div className="text-[#BDBDBD] mt-1">accounts.uyol.app üzərindən OTP aktivləşdirmə, 2FA/MFA və sessiya nəzarəti.</div>
          </div>
          <div className="p-3 rounded-[10px] bg-white/5 border border-white/10">
            <div className="font-bold text-[#DDF32C]">Korporativ E-mail</div>
            <div className="text-[#BDBDBD] mt-1">Vahid girişlə mail.uyol.app poçt qutunuz avtomatik aktiv olur.</div>
          </div>
          <div className="p-3 rounded-[10px] bg-white/5 border border-white/10">
            <div className="font-bold text-[#DDF32C]">Rol Əsaslı İcazə</div>
            <div className="text-[#BDBDBD] mt-1">Hər əməkdaş yalnız öz şöbəsinin modullarını görür.</div>
          </div>
        </div>
      </div>

      {/* Right Login Card */}
      <div className="flex-1 flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-md bg-[#FCFCFC] rounded-[16px] border border-[#E6E6E6] shadow-sm p-7 space-y-5">
          <div className="flex items-center justify-between">
            <Link
              href="/"
              className="inline-flex items-center gap-1 text-[12px] font-medium text-[#555555] hover:text-[#1E1E1E] transition-colors"
            >
              ← Ana səhifəyə qayıt
            </Link>
          </div>
          <div>
            <h2 className="text-[22px] font-bold text-[#1E1E1E]">
              {mfaChallengeToken
                ? "2FA / MFA Təsdiqləmə"
                : otpMode
                  ? "Hesabı OTP ilə Aktivləşdirin"
                  : "U YOL Hesabınızla Daxil Olun"}
            </h2>
            <p className="text-[12.5px] text-[#555555] mt-1">
              {mfaChallengeToken ? (
                <>Authenticator tətbiqinizdəki 6 rəqəmli kodu və ya ehtiyat (backup) kodunuzu daxil edin.</>
              ) : otpMode ? (
                <>
                  <b>primaryEmail</b> ünvanınıza göndərilən 6 rəqəmli qeydiyyat OTP kodunu daxil edərək hesabınızı aktivləşdirin.
                </>
              ) : (
                <>
                  <b>accounts.uyol.app</b> e-poçtunuz, istifadəçi adınız və ya telefon nömrənizlə daxil olun.
                </>
              )}
            </p>
          </div>

          {otpInfo && (
            <div className="p-3 rounded-[10px] bg-amber-50 border border-amber-300 text-amber-950 text-[12px]">
              {otpInfo}
            </div>
          )}

          {err && (
            <div className="p-3 rounded-[10px] bg-red-50 border border-red-300 text-red-900 text-[12px] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{err}</span>
            </div>
          )}

          {mfaChallengeToken ? (
            <form onSubmit={handleVerifyMfa} className="space-y-4">
              <div>
                <label className="block text-[12px] font-semibold text-[#1E1E1E] mb-1.5">Təsdiqləmə Kodu (MFA)</label>
                <div className="relative">
                  <ShieldCheck className="w-4 h-4 text-[#666666] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    placeholder="123456"
                    className="uyol-input w-full pl-10 pr-3.5 py-2.5 text-[14px] font-mono tracking-widest"
                    required
                    autoFocus
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="uyol-btn-primary w-full py-3 text-[13.5px] font-semibold cursor-pointer disabled:opacity-50"
              >
                {loading ? "Təsdiqlənir..." : "Kodu Təsdiqlə və Daxil Ol"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMfaChallengeToken(null);
                  setMfaCode("");
                  setErr(null);
                }}
                className="w-full py-2 text-[12px] text-[#555555] hover:text-[#1E1E1E] cursor-pointer"
              >
                ← Geri qayıt
              </button>
            </form>
          ) : otpMode ? (
            <form onSubmit={handleVerifyRegistrationOtp} className="space-y-4">
              <div>
                <label className="block text-[12px] font-semibold text-[#1E1E1E] mb-1.5">Əsas E-poçt (primaryEmail)</label>
                <input
                  type="email"
                  value={otpEmail}
                  onChange={(e) => setOtpEmail(e.target.value)}
                  placeholder="ad@uyol.app"
                  className="uyol-input w-full px-3.5 py-2.5 text-[13px]"
                  required
                />
              </div>
              <div>
                <label className="block text-[12px] font-semibold text-[#1E1E1E] mb-1.5">6 Rəqəmli OTP Kodu</label>
                <input
                  type="text"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  placeholder="482910"
                  className="uyol-input w-full px-3.5 py-2.5 text-[14px] font-mono tracking-widest"
                  required
                  autoFocus
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="uyol-btn-primary w-full py-3 text-[13.5px] font-semibold cursor-pointer disabled:opacity-50"
              >
                {loading ? "Təsdiqlənir..." : "OTP Kodu Təsdiqlə və Aktivləşdir"}
              </button>
              <div className="flex items-center justify-between text-[12px]">
                <button
                  type="button"
                  onClick={handleResendRegistrationOtp}
                  disabled={loading}
                  className="font-semibold text-[#1E1E1E] hover:underline cursor-pointer"
                >
                  OTP kodunu yenidən göndər
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOtpMode(false);
                    setOtpInfo(null);
                    setErr(null);
                  }}
                  className="text-[#555555] hover:text-[#1E1E1E] cursor-pointer"
                >
                  ← Girişə qayıt
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-[12px] font-semibold text-[#1E1E1E] mb-1.5">
                  E-poçt, İstifadəçi Adı və ya Telefon
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#666666] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="ad@uyol.app və ya istifadeci.adi"
                    className="uyol-input w-full pl-10 pr-3.5 py-2.5 text-[13px]"
                    required
                    autoFocus
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[12px] font-semibold text-[#1E1E1E]">Şifrə</label>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotEmail(identifier.includes("@") ? identifier : "");
                      setForgotPersonalEmail("");
                      setForgotReason("");
                      setResetOtpSent(false);
                      setResetOtpCode("");
                      setResetNewPw("");
                      setForgotRes(null);
                      setShowForgot(true);
                    }}
                    className="text-[11.5px] font-medium text-[#1E1E1E] hover:underline cursor-pointer"
                  >
                    Şifrə yeniləmə / Unutmusunuz?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#666666] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPass ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="uyol-input w-full pl-10 pr-10 py-2.5 text-[13px]"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#666666] hover:text-[#1E1E1E] cursor-pointer"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="uyol-btn-primary w-full py-3 text-[13.5px] font-semibold cursor-pointer disabled:opacity-50"
              >
                {loading ? "Yoxlanılır..." : "Daxil Ol"}
              </button>

              <button
                type="button"
                onClick={() => {
                  setOtpMode(true);
                  setOtpEmail(identifier.includes("@") ? identifier.trim() : "");
                  setErr(null);
                }}
                className="w-full py-1.5 text-[11.5px] font-medium text-[#555555] hover:text-[#1E1E1E] cursor-pointer"
              >
                Yeni hesabınız var? 6 rəqəmli OTP kodu ilə aktivləşdirin →
              </button>
            </form>
          )}

          <div className="pt-4 border-t border-[#ECECF2] text-[11.5px] text-[#555555] flex items-start gap-2">
            <KeyRound className="w-4 h-4 text-[#1E1E1E] shrink-0 mt-0.5" />
            <span>
              Hesabınız yeni yaradılıbsa, e-poçtunuza göndərilən <b>şifrə təyin etmə linkinə</b> klikləyərək hesabınızı aktivləşdirin.
            </span>
          </div>
        </div>
      </div>

      {/* Forgot Password Modal (primaryEmail OTP OR Owner-Approved Reset) */}
      {showForgot && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[14.5px] font-semibold">Şifrə Bərpası / Yeniləmə</h4>
              <button type="button" onClick={() => setShowForgot(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-5 pt-4 flex gap-1.5 text-[11.5px]">
              <button
                type="button"
                onClick={() => {
                  setForgotTab("otp");
                  setForgotRes(null);
                }}
                className={`flex-1 py-2 rounded-[8px] font-semibold cursor-pointer ${
                  forgotTab === "otp" ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-[#F2F2F7] text-[#555555]"
                }`}
              >
                primaryEmail OTP ilə (v2.0)
              </button>
              <button
                type="button"
                onClick={() => {
                  setForgotTab("owner");
                  setForgotRes(null);
                }}
                className={`flex-1 py-2 rounded-[8px] font-semibold cursor-pointer ${
                  forgotTab === "owner" ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-[#F2F2F7] text-[#555555]"
                }`}
              >
                Sahibkar Təsdiqi ilə
              </button>
            </div>

            {forgotTab === "otp" ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setForgotLoading(true);
                  setForgotRes(null);
                  try {
                    if (!resetOtpSent) {
                      const res = await apiFetch<any>("/api/v1/auth/central/forgot-password", {
                        method: "POST",
                        body: JSON.stringify({ identifier: forgotEmail.trim() }),
                      });
                      setResetOtpSent(true);
                      setForgotRes({ message: res.message || "6 rəqəmli OTP kodu primaryEmail ünvanına göndərildi." });
                    } else {
                      const res = await apiFetch<any>("/api/v1/auth/central/reset-password", {
                        method: "POST",
                        body: JSON.stringify({
                          email: forgotEmail.trim(),
                          otp: resetOtpCode.trim(),
                          new_password: resetNewPw,
                        }),
                      });
                      setForgotRes({ message: res.message || "Şifrəniz yeniləndi! İndi daxil ola bilərsiniz." });
                      setResetOtpSent(false);
                      setResetOtpCode("");
                      setResetNewPw("");
                    }
                  } catch (err: any) {
                    setForgotRes({ message: err?.message || "Xəta baş verdi.", approval_required: true });
                  } finally {
                    setForgotLoading(false);
                  }
                }}
                className="p-5 space-y-3 text-[12.5px]"
              >
                <div className="p-3 rounded-[10px] bg-[#DDF32C]/25 border border-[#1E1E1E]/20 text-[#1E1E1E] text-[11.5px]">
                  <b>accounts.uyol.app</b> hesabınızın <b>primaryEmail</b> ünvanına 6 rəqəmli OTP kodu göndərilir.
                </div>
                <div>
                  <label className="block text-[11.5px] font-semibold text-[#1E1E1E] mb-1">E-poçt / İstifadəçi adı *</label>
                  <input
                    type="text"
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    placeholder="ad@uyol.app"
                    className="uyol-input w-full px-3 py-2"
                    required
                  />
                </div>
                {resetOtpSent && (
                  <>
                    <div>
                      <label className="block text-[11.5px] font-semibold text-[#1E1E1E] mb-1">6 Rəqəmli OTP Kodu *</label>
                      <input
                        type="text"
                        value={resetOtpCode}
                        onChange={(e) => setResetOtpCode(e.target.value)}
                        placeholder="654321"
                        className="uyol-input w-full px-3 py-2 font-mono tracking-widest"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-[11.5px] font-semibold text-[#1E1E1E] mb-1">Yeni Şifrə *</label>
                      <input
                        type="password"
                        value={resetNewPw}
                        onChange={(e) => setResetNewPw(e.target.value)}
                        placeholder="Min. 8 simvol"
                        minLength={6}
                        className="uyol-input w-full px-3 py-2"
                        required
                      />
                    </div>
                  </>
                )}
                {forgotRes && (
                  <div
                    className={`p-3 rounded-[10px] border text-[12px] ${
                      forgotRes.approval_required
                        ? "bg-amber-50 border-amber-300 text-amber-950"
                        : "bg-emerald-50 border-emerald-200 text-emerald-900"
                    }`}
                  >
                    <div className="flex items-start gap-1.5 font-medium">
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" /> <span>{forgotRes.message}</span>
                    </div>
                  </div>
                )}
                <button
                  type="submit"
                  disabled={forgotLoading}
                  className="uyol-btn-primary w-full py-2.5 text-[13px] cursor-pointer"
                >
                  {forgotLoading ? "Gözləyin..." : resetOtpSent ? "OTP ilə Şifrəni Yenilə" : "primaryEmail-ə OTP Göndər"}
                </button>
              </form>
            ) : (
              <form onSubmit={handleForgot} className="p-5 space-y-3 text-[12.5px]">
                <div className="p-3 rounded-[10px] bg-[#DDF32C]/25 border border-[#1E1E1E]/20 text-[#1E1E1E] text-[11.5px] leading-relaxed">
                  <b>Təhlükəsizlik qaydası:</b> Şifrə yeniləməyə basdıqda əvvəlcə <b>Şirkət Admininə (ERP_BUSINESS_ADMIN)</b> bildiriş gedir. İcazə verildikdən sonra yeniləmə linki şəxsi e-poçtunuza göndərilir.
                </div>
                <div>
                  <label className="block text-[11.5px] font-semibold text-[#1E1E1E] mb-1">Korporativ E-poçt *</label>
                  <input
                    type="email"
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    placeholder="kamran@uyol.app"
                    className="uyol-input w-full px-3 py-2"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11.5px] font-semibold text-[#1E1E1E] mb-1">
                    Şəxsi E-poçt (profilinizdə qeyd olunmayıbsa)
                  </label>
                  <input
                    type="email"
                    value={forgotPersonalEmail}
                    onChange={(e) => setForgotPersonalEmail(e.target.value)}
                    placeholder="ad.soyad@gmail.com (istəyə bağlı)"
                    className="uyol-input w-full px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-[11.5px] font-semibold text-[#1E1E1E] mb-1">Qısa Qeyd (istəyə bağlı)</label>
                  <input
                    type="text"
                    value={forgotReason}
                    onChange={(e) => setForgotReason(e.target.value)}
                    placeholder="Məs: Şifrəmi unutdum, yeniləmək istəyirəm"
                    className="uyol-input w-full px-3 py-2"
                  />
                </div>
                {forgotRes && (
                  <div
                    className={`p-3 rounded-[10px] border text-[12px] space-y-2 ${
                      forgotRes.approval_required
                        ? "bg-amber-50 border-amber-300 text-amber-950"
                        : "bg-emerald-50 border-emerald-200 text-emerald-900"
                    }`}
                  >
                    <div className="flex items-start gap-1.5 font-medium">
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" /> <span>{forgotRes.message}</span>
                    </div>
                  </div>
                )}
                <button
                  type="submit"
                  disabled={forgotLoading}
                  className="uyol-btn-primary w-full py-2.5 text-[13px] cursor-pointer"
                >
                  {forgotLoading ? "Göndərilir..." : "Sahibkara Təsdiq Bildirişi Göndər"}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
