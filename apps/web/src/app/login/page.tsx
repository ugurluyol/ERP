"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound, Lock, Mail, ShieldCheck, X } from "lucide-react";
import { UYolLogo } from "@/design-system/UYolLogo";
import { apiFetch, setAuthToken } from "@/lib/api";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // Forgot password modal (Owner-approved flow for employees)
  const [showForgot, setShowForgot] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotPersonalEmail, setForgotPersonalEmail] = useState("");
  const [forgotReason, setForgotReason] = useState("");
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
      const res = await apiFetch<any>("/api/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: email.trim(), password }),
      });
      setAuthToken(res.access_token);
      router.replace("/");
    } catch (e: any) {
      setErr(e?.message || "Giriş uğursuz oldu.");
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
          <UYolLogo variant="dark" size="lg" subtitle="Lojistika ERP Platforması" />
          <div className="mt-10 space-y-4 max-w-md">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#DDF32C] text-[#1E1E1E] text-[11px] font-bold">
              <ShieldCheck className="w-3.5 h-3.5" /> QAPALI KORPORATİV GİRİŞ (YALNIZ DƏVƏT İLƏ)
            </span>
            <h1 className="text-[28px] lg:text-[34px] font-bold leading-tight text-white">
              10 Mikroservisli Lojistika ERP İdarəetmə Mərkəzi
            </h1>
            <p className="text-[13.5px] text-[#CCCCCC] leading-relaxed">
              Giriş birbaşa <b>mail.uyol.app</b> korporativ mail serveriniz üzərindən doğrulanır. Şirkət (business) hesabları əsas admin paneldən, əməkdaş (user) hesabları və vəzifə rolları isə ERP daxilindən idarə olunur.
            </p>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-white/10 grid grid-cols-1 sm:grid-cols-3 gap-3 text-[11.5px]">
          <div className="p-3 rounded-[10px] bg-white/5 border border-white/10">
            <div className="font-bold text-[#DDF32C]">Dəvət Əsaslı Giriş</div>
            <div className="text-[#BDBDBD] mt-1">Hesablar yalnız Admin və Şirkət Sahibkarı tərəfindən açılır.</div>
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
          <div>
            <h2 className="text-[22px] font-bold text-[#1E1E1E]">mail.uyol.app ilə Daxil Olun</h2>
            <p className="text-[12.5px] text-[#555555] mt-1">
              <b>mail.uyol.app</b> korporativ e-poçt ünvanınız və şifrənizlə daxil olun.
            </p>
          </div>

          {err && (
            <div className="p-3 rounded-[10px] bg-red-50 border border-red-300 text-red-900 text-[12px] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{err}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-[12px] font-semibold text-[#1E1E1E] mb-1.5">Korporativ E-poçt</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#666666] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ad.soyad@sirket.az"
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
                    setForgotEmail(email);
                    setForgotPersonalEmail("");
                    setForgotReason("");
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
          </form>

          <div className="pt-4 border-t border-[#ECECF2] text-[11.5px] text-[#555555] flex items-start gap-2">
            <KeyRound className="w-4 h-4 text-[#1E1E1E] shrink-0 mt-0.5" />
            <span>
              Hesabınız yeni yaradılıbsa, e-poçtunuza göndərilən <b>şifrə təyin etmə linkinə</b> klikləyərək hesabınızı aktivləşdirin.
            </span>
          </div>
        </div>
      </div>

      {/* Forgot Password Modal */}
      {showForgot && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <form
            onSubmit={handleForgot}
            className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[14.5px] font-semibold">Şifrə Yeniləmə Tələbi (Sahibkar Təsdiqi)</h4>
              <button type="button" onClick={() => setShowForgot(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-[12.5px]">
              <div className="p-3 rounded-[10px] bg-[#DDF32C]/25 border border-[#1E1E1E]/20 text-[#1E1E1E] text-[11.5px] leading-relaxed">
                <b>Təhlükəsizlik qaydası:</b> Şifrə yeniləməyə basdıqda əvvəlcə <b>Şirkət Sahibkarına bildiriş</b> gedir. Sahibkar icazə verdikdən sonra yeniləmə linki <b>şəxsi e-poçt ünvanınıza</b> göndərilir.
              </div>
              <div>
                <label className="block text-[11.5px] font-semibold text-[#1E1E1E] mb-1">Korporativ E-poçt *</label>
                <input
                  type="email"
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder="kamran@uyol.az"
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
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
