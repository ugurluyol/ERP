"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound, Lock, ShieldCheck } from "lucide-react";
import { UYolLogo } from "@/design-system/UYolLogo";
import { apiFetch, setAuthToken } from "@/lib/api";

function SetPasswordFormContent() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get("token") || "";

  const [info, setInfo] = useState<any>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [loadingInfo, setLoadingInfo] = useState(true);

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitErr, setSubmitErr] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setLoadErr("Dəvət tokeni tapılmadı. E-poçtunuza göndərilən linkdən istifadə edin.");
      setLoadingInfo(false);
      return;
    }
    apiFetch<any>(`/api/v1/auth/invite-info?token=${encodeURIComponent(token)}`)
      .then((res) => setInfo(res))
      .catch((e: any) => setLoadErr(e?.message || "Link etibarsızdır və ya vaxtı bitib."))
      .finally(() => setLoadingInfo(false));
  }, [token]);

  const strongEnough = password.length >= 8;
  const matches = password.length > 0 && password === confirm;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitErr(null);
    if (!strongEnough) {
      setSubmitErr("Şifrə ən azı 8 simvoldan ibarət olmalıdır.");
      return;
    }
    if (!matches) {
      setSubmitErr("Şifrələr uyğun gəlmir.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<any>("/api/v1/auth/set-password", {
        method: "POST",
        body: JSON.stringify({ token, new_password: password }),
      });
      setAuthToken(res.access_token);
      router.replace("/app");
    } catch (e: any) {
      setSubmitErr(e?.message || "Şifrə təyin edilə bilmədi.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F2F2F7] flex items-center justify-center p-5">
      <div className="w-full max-w-md bg-[#FCFCFC] rounded-[16px] border border-[#E6E6E6] overflow-hidden shadow-sm">
        <div className="p-6 bg-[#1E1E1E] text-[#F2F2F2]">
          <UYolLogo variant="dark" size="md" subtitle="Hesab Aktivləşdirmə & Şifrə Təyini" />
        </div>

        <div className="p-6 space-y-4">
          {loadingInfo ? (
            <div className="py-8 text-center text-[13px] text-[#555555]">Dəvət linki yoxlanılır...</div>
          ) : loadErr ? (
            <div className="space-y-4">
              <div className="p-4 rounded-[10px] bg-red-50 border border-red-300 text-red-900 text-[12.5px] flex items-start gap-2">
                <AlertCircle className="w-5 h-5 shrink-0" />
                <div>
                  <div className="font-semibold">Link Etibarsızdır</div>
                  <p className="mt-0.5">{loadErr}</p>
                </div>
              </div>
              <button
                onClick={() => router.push("/login")}
                className="uyol-btn-primary w-full py-2.5 text-[13px] cursor-pointer"
              >
                Giriş Səhifəsinə Qayıt
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="p-4 rounded-[12px] bg-[#F2F2F7] border border-[#E2E2EA] space-y-1">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase text-[#1E1E1E]">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {info.purpose === "reset" ? "Şifrə Yeniləmə" : "Xoş Gəldiniz! Hesabınız Hazırdır"}
                </div>
                <div className="text-[16px] font-bold text-[#1E1E1E]">{info.full_name}</div>
                <div className="text-[12px] text-[#555555]">
                  {info.company_name} · <b>{info.role_name}</b>
                </div>
                <div className="text-[11.5px] font-mono text-[#333333]">{info.email}</div>
              </div>

              {submitErr && (
                <div className="p-3 rounded-[10px] bg-red-50 border border-red-300 text-red-900 text-[12px]">
                  {submitErr}
                </div>
              )}

              <div>
                <label className="block text-[12px] font-semibold text-[#1E1E1E] mb-1">Yeni Şifrə Təyin Edin *</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#666666] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPass ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Ən azı 8 simvol"
                    className="uyol-input w-full pl-9 pr-10 py-2.5 text-[13px]"
                    required
                    minLength={8}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#666666] cursor-pointer"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-semibold text-[#1E1E1E] mb-1">Şifrəni Təsdiqləyin *</label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[#666666] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPass ? "text" : "password"}
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    placeholder="Şifrəni təkrar daxil edin"
                    className="uyol-input w-full pl-9 pr-3 py-2.5 text-[13px]"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1 text-[11.5px]">
                <div className={`flex items-center gap-1.5 ${strongEnough ? "text-emerald-700 font-medium" : "text-[#666666]"}`}>
                  <CheckCircle2 className="w-3.5 h-3.5" /> Ən azı 8 simvol
                </div>
                <div className={`flex items-center gap-1.5 ${matches ? "text-emerald-700 font-medium" : "text-[#666666]"}`}>
                  <CheckCircle2 className="w-3.5 h-3.5" /> Şifrə təkrarı uyğundur
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || !strongEnough || !matches}
                className="uyol-btn-primary w-full py-3 text-[13.5px] font-semibold disabled:opacity-45 cursor-pointer"
              >
                {submitting ? "Aktivləşdirilir..." : "Şifrəni Təsdiqlə və Sistemə Daxil Ol"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export default function SetPasswordPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-[#F2F2F7] text-[13px]">Yüklənir...</div>}>
      <SetPasswordFormContent />
    </Suspense>
  );
}
