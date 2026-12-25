"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Cake,
  Check,
  Hash,
  Megaphone,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  User,
  UserMinus,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { TelegramDriverChatPanel } from "@/telegram/TelegramDriverChatPanel";

const QUICK_EMOJIS = ["🎉", "🎂", "👍", "❤️", "✅"];

export function TasksChatView({ onNotify }: { onNotify: (msg: string) => void }) {
  const [chatChannel, setChatChannel] = useState<"team" | "telegram">("team");
  const [tgUnread, setTgUnread] = useState<number>(0);
  const [directory, setDirectory] = useState<any[]>([]);
  const [todayBirthdays, setTodayBirthdays] = useState<any[]>([]);
  const [upcomingBirthdays, setUpcomingBirthdays] = useState<any[]>([]);
  const [rooms, setRooms] = useState<any[]>([]);
  const [activeRoomId, setActiveRoomId] = useState<string>("");
  const [activeRoomData, setActiveRoomData] = useState<any>(null);
  const [messages, setMessages] = useState<any[]>([]);

  const [currentUser, setCurrentUser] = useState<string>("Elşən Məmmədov");
  const [roomFilter, setRoomFilter] = useState<"all" | "group" | "direct">("all");
  const [roomSearch, setRoomSearch] = useState("");
  const [draftBody, setDraftBody] = useState("");
  const [linkedTaskCode, setLinkedTaskCode] = useState("");
  const [sending, setSending] = useState(false);

  // Modals
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [groupDesc, setGroupDesc] = useState("");
  const [groupMembers, setGroupMembers] = useState<string[]>([]);

  const [showNewDm, setShowNewDm] = useState(false);
  const [dmSearch, setDmSearch] = useState("");

  const [showMembersPanel, setShowMembersPanel] = useState(false);
  const [addMemberSelect, setAddMemberSelect] = useState("");

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const loadDirectoryAndRooms = useCallback(
    async (syncBdays = true) => {
      try {
        const [dirRes, roomsRes] = await Promise.all([
          apiFetch<any>("/api/v1/tasks/chat/directory"),
          apiFetch<any>(
            `/api/v1/tasks/chat/rooms?member_name=${encodeURIComponent(currentUser)}&auto_sync_birthdays=${syncBdays}`
          ),
        ]);
        setDirectory(dirRes.members || []);
        setTodayBirthdays(dirRes.today_birthdays || []);
        setUpcomingBirthdays(dirRes.upcoming_birthdays || []);
        const list = roomsRes.rooms || [];
        setRooms(list);
        setActiveRoomId((prev) => (prev && list.some((r: any) => r.id === prev) ? prev : list[0]?.id || ""));
      } catch (e: any) {
        onNotify(`Çat yüklənmə xətası: ${e?.message}`);
      }
    },
    [currentUser, onNotify]
  );

  const loadMessages = useCallback(async (roomId: string) => {
    if (!roomId) return;
    try {
      const res = await apiFetch<any>(`/api/v1/tasks/chat/rooms/${roomId}/messages`);
      setActiveRoomData(res.room || null);
      setMessages(res.messages || []);
    } catch {
      // ignore transient
    }
  }, []);

  useEffect(() => {
    loadDirectoryAndRooms(true);
    // Peek Telegram driver unread count (gracefully ignored if Telegram license is off)
    apiFetch<any>("/api/v1/telegram/drivers")
      .then((res) => {
        const total = (res?.drivers || []).reduce(
          (acc: number, d: any) => acc + Number(d?.unread_count || 0),
          0
        );
        setTgUnread(total);
      })
      .catch(() => {});
  }, [loadDirectoryAndRooms]);

  useEffect(() => {
    if (!activeRoomId) return;
    loadMessages(activeRoomId);
    const timer = setInterval(() => loadMessages(activeRoomId), 5000);
    return () => clearInterval(timer);
  }, [activeRoomId, loadMessages]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, activeRoomId]);

  const currentUserInfo = useMemo(
    () => directory.find((m) => m.full_name === currentUser),
    [directory, currentUser]
  );

  const filteredRooms = useMemo(() => {
    const q = roomSearch.trim().toLowerCase();
    return rooms.filter((r) => {
      if (roomFilter === "direct" && r.room_type !== "direct") return false;
      if (roomFilter === "group" && r.room_type === "direct") return false;
      if (q && !String(r.display_name || r.name).toLowerCase().includes(q)) return false;
      return true;
    });
  }, [rooms, roomFilter, roomSearch]);

  const sendMessage = async (e?: React.FormEvent, customText?: string, targetRoomId?: string) => {
    if (e) e.preventDefault();
    const rId = targetRoomId || activeRoomId;
    const text = (customText ?? draftBody).trim();
    if (!rId || !text) return;
    setSending(true);
    try {
      await apiFetch(`/api/v1/tasks/chat/rooms/${rId}/messages`, {
        method: "POST",
        body: JSON.stringify({
          sender_name: currentUser,
          sender_role: currentUserInfo?.position || "Əməkdaş",
          body: text,
          linked_task_code: linkedTaskCode.trim(),
        }),
      });
      if (!customText) {
        setDraftBody("");
        setLinkedTaskCode("");
      }
      await Promise.all([loadMessages(rId), loadDirectoryAndRooms(false)]);
    } catch (err: any) {
      onNotify(`Mesaj göndərilmədi: ${err?.message}`);
    } finally {
      setSending(false);
    }
  };

  const openDirectChat = async (targetName: string, prefill?: string) => {
    if (targetName === currentUser) {
      onNotify("Özünüzlə şəxsi yazışma aça bilməzsiniz; digər əməkdaşı seçin.");
      return;
    }
    try {
      const room = await apiFetch<any>("/api/v1/tasks/chat/rooms/direct", {
        method: "POST",
        body: JSON.stringify({ me: currentUser, target_member: targetName }),
      });
      setShowNewDm(false);
      await loadDirectoryAndRooms(false);
      setActiveRoomId(room.id);
      if (prefill) setDraftBody(prefill);
    } catch (err: any) {
      onNotify(`Xəta: ${err?.message}`);
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim()) return;
    try {
      const room = await apiFetch<any>("/api/v1/tasks/chat/rooms/group", {
        method: "POST",
        body: JSON.stringify({
          name: groupName.trim(),
          description: groupDesc.trim(),
          created_by: currentUser,
          members: groupMembers,
        }),
      });
      setShowNewGroup(false);
      setGroupName("");
      setGroupDesc("");
      setGroupMembers([]);
      await loadDirectoryAndRooms(false);
      setActiveRoomId(room.id);
      onNotify(`«${room.name}» qrupu yaradıldı!`);
    } catch (err: any) {
      onNotify(`Xəta: ${err?.message}`);
    }
  };

  const handleAddMemberToGroup = async () => {
    if (!activeRoomId || !addMemberSelect) return;
    await apiFetch(`/api/v1/tasks/chat/rooms/${activeRoomId}/members`, {
      method: "POST",
      body: JSON.stringify({ member_name: addMemberSelect }),
    });
    setAddMemberSelect("");
    await Promise.all([loadMessages(activeRoomId), loadDirectoryAndRooms(false)]);
    onNotify(`${addMemberSelect} qrupa əlavə edildi.`);
  };

  const handleRemoveMemberFromGroup = async (memberName: string) => {
    if (!activeRoomId) return;
    await apiFetch(`/api/v1/tasks/chat/rooms/${activeRoomId}/members/${encodeURIComponent(memberName)}`, {
      method: "DELETE",
    });
    await Promise.all([loadMessages(activeRoomId), loadDirectoryAndRooms(false)]);
    onNotify(`${memberName} qrupdan çıxarıldı.`);
  };

  const toggleReaction = async (messageId: string, emoji: string) => {
    await apiFetch(`/api/v1/tasks/chat/messages/${messageId}/react`, {
      method: "POST",
      body: JSON.stringify({ emoji, actor_name: currentUser }),
    });
    await loadMessages(activeRoomId);
  };

  const congratulateInGeneral = async (fullName: string) => {
    const annRoom = rooms.find((r) => r.is_announcements_channel) || rooms[0];
    if (!annRoom) return;
    setActiveRoomId(annRoom.id);
    await sendMessage(
      undefined,
      `🎂🎉 Ad günün mübarək, ${fullName}! Yeni yaşında bol uğur, sağlamlıq və sevinc arzulayıram!`,
      annRoom.id
    );
    onNotify(`${fullName} üçün təbrik mesajı ümumi çata göndərildi!`);
  };

  const activeRoomMembers = (activeRoomData?.members || []).map((m: any) => m.member_name);
  const availableToAdd = directory.filter((d) => !activeRoomMembers.includes(d.full_name));

  return (
    <div className="space-y-4">
      {/* CHANNEL SWITCHER: Daxili Komanda Çatı vs Telegram Sürücü Çatı */}
      <div className="uyol-card p-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setChatChannel("team")}
            className={`px-4 py-2 rounded-[10px] text-[12.5px] font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
              chatChannel === "team"
                ? "bg-[#1E1E1E] text-[#DDF32C]"
                : "bg-[#F2F2F7] text-[#333333] hover:bg-[#E7E7F0]"
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Komanda Çatı (Daxili)</span>
          </button>
          <button
            type="button"
            onClick={() => setChatChannel("telegram")}
            className={`px-4 py-2 rounded-[10px] text-[12.5px] font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
              chatChannel === "telegram"
                ? "bg-[#1E1E1E] text-[#DDF32C]"
                : "bg-[#F2F2F7] text-[#333333] hover:bg-[#E7E7F0]"
            }`}
          >
            <Send className="w-4 h-4" />
            <span>Sürücülər (Telegram)</span>
            {tgUnread > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-[#DDF32C] text-[#1E1E1E] text-[10px] font-bold">
                {tgUnread}
              </span>
            )}
          </button>
        </div>
        <div className="text-[11px] text-[#666666] px-2">
          {chatChannel === "telegram"
            ? "Sürücülərdən gələn sənədlər və səsli mesajlar avtomatik Sənədlər Bazasında saxlanır, istənilən əməkdaşa yönləndirilə bilər."
            : "Daxili şöbə qrupları, şəxsi mesajlar və Telegram-dan yönləndirilən sürücü bildirişləri."}
        </div>
      </div>

      {chatChannel === "telegram" ? (
        <TelegramDriverChatPanel onNotify={onNotify} onUnreadChange={setTgUnread} />
      ) : (
        <>
      {/* LIVE HR BIRTHDAY CELEBRATION BANNER */}
      {todayBirthdays.length > 0 && (
        <div className="rounded-[14px] bg-[#1E1E1E] text-[#F2F2F2] p-4 border-2 border-[#DDF32C] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-[12px] bg-[#DDF32C] text-[#1E1E1E] flex items-center justify-center shrink-0">
              <Cake className="w-6 h-6" />
            </div>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#DDF32C]">
                🎂 Bu gün şirkətimizdə ad günü var! (HR Servisindən canlı bildiriş)
              </div>
              <div className="text-[14px] font-semibold mt-0.5">
                {todayBirthdays
                  .map((b) => `${b.full_name} (${b.position}${b.age_turning ? ` · ${b.age_turning} yaş` : ""})`)
                  .join("  ·  ")}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {todayBirthdays.map((b) => (
              <React.Fragment key={b.employee_id}>
                <button
                  onClick={() => congratulateInGeneral(b.full_name)}
                  className="uyol-btn-primary px-3.5 py-2 text-[12px] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" /> Ümumi Çatda Təbrik Et 🎉
                </button>
                <button
                  onClick={() =>
                    openDirectChat(
                      b.full_name,
                      `🎂 Ad günün mübarək, ${b.full_name}! Sənə uğurlar və gözəl gün arzulayıram! 🎉`
                    )
                  }
                  className="bg-white/10 hover:bg-white/20 text-white px-3 py-2 rounded-[10px] text-[12px] font-medium cursor-pointer"
                >
                  Şəxsi Təbrik Yaz
                </button>
              </React.Fragment>
            ))}
          </div>
        </div>
      )}

      {/* Active User Switcher + Quick Actions Bar */}
      <div className="uyol-card p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 text-[12.5px]">
          <span className="font-semibold text-[#1E1E1E]">Aktiv İstifadəçi:</span>
          <select
            value={currentUser}
            onChange={(e) => setCurrentUser(e.target.value)}
            className="uyol-input px-3 py-1.5 text-[12.5px] font-medium bg-white"
          >
            {directory.map((m) => (
              <option key={m.full_name} value={m.full_name}>
                {m.full_name} {m.is_birthday_today ? "🎂" : ""} ({m.department || "Komanda"})
              </option>
            ))}
          </select>
          {upcomingBirthdays.length > 0 && (
            <span className="text-[11px] px-2.5 py-1 rounded-full bg-[#F2F2F7] text-[#3A3A3A] inline-flex items-center gap-1">
              <Cake className="w-3 h-3 text-amber-600" />
              Növbəti ad günü: <b>{upcomingBirthdays[0].full_name}</b> ({upcomingBirthdays[0].days_until_birthday} gün)
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowNewGroup(true)}
            className="uyol-btn-primary px-3.5 py-1.5 text-[12px] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Users className="w-3.5 h-3.5" /> + Yeni Qrup Qur
          </button>
          <button
            onClick={() => setShowNewDm(true)}
            className="bg-[#1E1E1E] text-[#F2F2F2] hover:bg-[#333333] px-3.5 py-1.5 rounded-[10px] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <MessageCircle className="w-3.5 h-3.5 text-[#DDF32C]" /> + Şəxsi Yazışma
          </button>
          <button
            onClick={() => loadDirectoryAndRooms(true)}
            className="uyol-btn-secondary p-2 cursor-pointer"
            title="Çatı və ad günlərini yenilə"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main Split Chat Container */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[620px]">
        {/* LEFT COLUMN: Rooms & Direct Messages List */}
        <div className="lg:col-span-4 uyol-card flex flex-col overflow-hidden">
          <div className="p-3 border-b border-[#E6E6E6] space-y-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#777777] absolute left-3 top-2.5" />
              <input
                value={roomSearch}
                onChange={(e) => setRoomSearch(e.target.value)}
                placeholder="Çat və ya qrup axtar..."
                className="uyol-input w-full pl-8 pr-3 py-1.5 text-[12px]"
              />
            </div>
            <div className="grid grid-cols-3 gap-1">
              {[
                { id: "all", label: `Hamısı (${rooms.length})` },
                { id: "group", label: "Qruplar" },
                { id: "direct", label: "Şəxsi (DM)" },
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setRoomFilter(t.id as any)}
                  className={`py-1.5 rounded-[8px] text-[11px] font-semibold cursor-pointer ${
                    roomFilter === t.id ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-[#F2F2F7] text-[#333333]"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[#F0F0F5]">
            {filteredRooms.map((r) => {
              const isSelected = r.id === activeRoomId;
              const isAnn = r.is_announcements_channel || r.room_type === "announcements";
              const isDm = r.room_type === "direct";
              return (
                <button
                  key={r.id}
                  onClick={() => {
                    setActiveRoomId(r.id);
                    setShowMembersPanel(false);
                  }}
                  className={`w-full p-3.5 text-left transition-colors cursor-pointer ${
                    isSelected ? "bg-[#1E1E1E] text-[#F2F2F2]" : "hover:bg-[#F7F7FB] text-[#1E1E1E]"
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <div
                      className={`w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0 ${
                        isSelected
                          ? "bg-[#DDF32C] text-[#1E1E1E]"
                          : isAnn
                            ? "bg-amber-100 text-amber-900"
                            : isDm
                              ? "bg-[#EFEFF5] text-[#1E1E1E]"
                              : "bg-[#1E1E1E] text-[#DDF32C]"
                      }`}
                    >
                      {isAnn ? (
                        <Megaphone className="w-4 h-4" />
                      ) : isDm ? (
                        <User className="w-4 h-4" />
                      ) : (
                        <Users className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12.5px] font-semibold truncate">{r.display_name || r.name}</span>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded-full shrink-0 ${
                            isSelected ? "bg-white/15 text-[#DDF32C]" : "bg-[#EFEFF5] text-[#555555]"
                          }`}
                        >
                          {isDm ? "DM" : `${r.member_count} üzv`}
                        </span>
                      </div>
                      <div
                        className={`text-[11px] truncate mt-0.5 ${
                          isSelected ? "text-[#CCCCCC]" : "text-[#666666]"
                        }`}
                      >
                        {r.last_message
                          ? `${r.last_message.sender_name.split(" ")[0]}: ${r.last_message.body}`
                          : r.description || "Yazışma başlanmayıb"}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* RIGHT COLUMN: Active Chat Conversation */}
        <div className="lg:col-span-8 uyol-card flex flex-col overflow-hidden">
          {!activeRoomData ? (
            <div className="flex-1 flex items-center justify-center text-[13px] text-[#666666]">
              Yazışmağa başlamaq üçün sol tərəfdən çat seçin.
            </div>
          ) : (
            <>
              {/* Room Header */}
              <div className="px-5 py-3.5 border-b border-[#E6E6E6] bg-[#FCFCFC] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-[15px] font-semibold text-[#1E1E1E]">
                      {activeRoomData.room_type === "direct"
                        ? (activeRoomMembers.find((n: string) => n !== currentUser) || activeRoomData.name)
                        : activeRoomData.name}
                    </h3>
                    <span className="px-2 py-0.5 rounded-full bg-[#F2F2F7] text-[#333333] text-[10.5px] font-medium">
                      {activeRoomData.room_type === "direct"
                        ? "Şəxsi Yazışma"
                        : activeRoomData.is_announcements_channel
                          ? "Ümumi Kanal & Ad Günləri"
                          : `Qrup · ${activeRoomData.member_count} üzv`}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#555555]">{activeRoomData.description}</p>
                </div>

                {activeRoomData.room_type !== "direct" && (
                  <button
                    onClick={() => setShowMembersPanel((v) => !v)}
                    className="uyol-btn-secondary px-3 py-1.5 text-[11.5px] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Üzvlər ({activeRoomData.member_count})
                  </button>
                )}
              </div>

              {/* Group Members Management Bar */}
              {showMembersPanel && activeRoomData.room_type !== "direct" && (
                <div className="px-5 py-3 bg-[#F6F6FA] border-b border-[#E6E6E6] space-y-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    {activeRoomMembers.map((mname: string) => (
                      <span
                        key={mname}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-[#E2E2EA] text-[11.5px]"
                      >
                        <span>{mname}</span>
                        {mname !== currentUser && (
                          <button
                            onClick={() => handleRemoveMemberFromGroup(mname)}
                            className="text-[#888888] hover:text-red-600 cursor-pointer"
                            title="Qrupdan çıxar"
                          >
                            <UserMinus className="w-3 h-3" />
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                  {availableToAdd.length > 0 && (
                    <div className="flex items-center gap-2">
                      <select
                        value={addMemberSelect}
                        onChange={(e) => setAddMemberSelect(e.target.value)}
                        className="uyol-input px-2.5 py-1.5 text-[12px] bg-white flex-1 max-w-xs"
                      >
                        <option value="">Qrupa əməkdaş əlavə et...</option>
                        {availableToAdd.map((d) => (
                          <option key={d.full_name} value={d.full_name}>
                            {d.full_name} ({d.department})
                          </option>
                        ))}
                      </select>
                      <button
                        onClick={handleAddMemberToGroup}
                        disabled={!addMemberSelect}
                        className="uyol-btn-primary px-3 py-1.5 text-[11.5px] disabled:opacity-40 cursor-pointer"
                      >
                        Əlavə et
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Messages Feed */}
              <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-[#F2F2F7]/65 max-h-[460px]">
                {messages.length === 0 ? (
                  <div className="text-center py-12 text-[12.5px] text-[#666666]">
                    Hələ mesaj yoxdur. İlk mesajı göndərin!
                  </div>
                ) : (
                  messages.map((m) => {
                    if (m.message_type === "system") {
                      return (
                        <div key={m.id} className="text-center">
                          <span className="inline-block px-3 py-1 rounded-full bg-white border border-[#E4E4EC] text-[11px] text-[#555555]">
                            {m.body}
                          </span>
                        </div>
                      );
                    }

                    if (m.message_type === "birthday") {
                      return (
                        <div
                          key={m.id}
                          className="rounded-[14px] bg-[#1E1E1E] text-[#F2F2F2] border-2 border-[#DDF32C] p-4 shadow-sm space-y-2.5"
                        >
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-semibold text-[#DDF32C] inline-flex items-center gap-1.5">
                              <Cake className="w-4 h-4" /> {m.sender_name}
                            </span>
                            <span className="text-[#AAAAAA]">{String(m.created_at || "").slice(11, 16)}</span>
                          </div>
                          <div className="text-[13px] whitespace-pre-line leading-relaxed">{m.body}</div>
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            {QUICK_EMOJIS.map((em) => {
                              const usersList: string[] = m.reactions?.[em] || [];
                              const iReacted = usersList.includes(currentUser);
                              return (
                                <button
                                  key={em}
                                  onClick={() => toggleReaction(m.id, em)}
                                  className={`px-2 py-0.5 rounded-full text-[11px] inline-flex items-center gap-1 cursor-pointer ${
                                    iReacted
                                      ? "bg-[#DDF32C] text-[#1E1E1E] font-semibold"
                                      : "bg-white/10 text-white hover:bg-white/20"
                                  }`}
                                >
                                  <span>{em}</span>
                                  {usersList.length > 0 && <span>{usersList.length}</span>}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    }

                    const isMe = m.sender_name.trim().toLowerCase() === currentUser.trim().toLowerCase();
                    return (
                      <div key={m.id} className={`flex flex-col ${isMe ? "items-end" : "items-start"}`}>
                        <div
                          className={`max-w-[78%] rounded-[13px] px-4 py-2.5 shadow-xs ${
                            isMe
                              ? "bg-[#1E1E1E] text-[#F2F2F2]"
                              : "bg-[#FCFCFC] text-[#1E1E1E] border border-[#E6E6E6]"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-4 text-[10.5px] mb-1">
                            <span className={`font-semibold ${isMe ? "text-[#DDF32C]" : "text-[#1E1E1E]"}`}>
                              {m.sender_name}
                            </span>
                            <span className={isMe ? "text-[#AAAAAA]" : "text-[#777777]"}>
                              {String(m.created_at || "").slice(11, 16)}
                            </span>
                          </div>
                          {m.linked_task_code && (
                            <div className="mb-1">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#DDF32C] text-[#1E1E1E] text-[10px] font-bold">
                                <Hash className="w-2.5 h-2.5" /> {m.linked_task_code}
                              </span>
                            </div>
                          )}
                          <div className="text-[12.5px] whitespace-pre-wrap leading-relaxed">{m.body}</div>
                          {/* Reactions row */}
                          <div className="mt-2 flex flex-wrap items-center gap-1">
                            {Object.entries(m.reactions || {}).map(([em, arr]: [string, any]) => (
                              <button
                                key={em}
                                onClick={() => toggleReaction(m.id, em)}
                                className={`px-1.5 py-0.5 rounded-full text-[10.5px] cursor-pointer ${
                                  arr.includes(currentUser)
                                    ? "bg-[#DDF32C] text-[#1E1E1E] font-semibold"
                                    : isMe
                                      ? "bg-white/15 text-white"
                                      : "bg-[#F2F2F7] text-[#333333]"
                                }`}
                              >
                                {em} {arr.length}
                              </button>
                            ))}
                            <button
                              onClick={() => toggleReaction(m.id, "👍")}
                              className={`px-1.5 py-0.5 rounded-full text-[10px] opacity-60 hover:opacity-100 cursor-pointer ${
                                isMe ? "text-white" : "text-[#555555]"
                              }`}
                              title="Bəyən"
                            >
                              +👍
                            </button>
                            <button
                              onClick={() => toggleReaction(m.id, "🎉")}
                              className={`px-1.5 py-0.5 rounded-full text-[10px] opacity-60 hover:opacity-100 cursor-pointer ${
                                isMe ? "text-white" : "text-[#555555]"
                              }`}
                              title="Təbrik"
                            >
                              +🎉
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Message Composer */}
              <form onSubmit={(e) => sendMessage(e)} className="p-3.5 border-t border-[#E6E6E6] bg-[#FCFCFC] space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={linkedTaskCode}
                    onChange={(e) => setLinkedTaskCode(e.target.value)}
                    placeholder="Tapşırıq kodu (məs: TSK-101) — istəyə bağlı"
                    className="uyol-input px-2.5 py-1 text-[11px] w-60"
                  />
                  <div className="flex items-center gap-1 ml-auto">
                    {QUICK_EMOJIS.map((em) => (
                      <button
                        type="button"
                        key={em}
                        onClick={() => setDraftBody((prev) => `${prev}${em}`)}
                        className="px-1.5 py-0.5 rounded hover:bg-[#F2F2F7] text-[13px] cursor-pointer"
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    value={draftBody}
                    onChange={(e) => setDraftBody(e.target.value)}
                    placeholder={`${currentUser} olaraq mesaj yazın...`}
                    className="uyol-input flex-1 px-3.5 py-2.5 text-[13px]"
                  />
                  <button
                    type="submit"
                    disabled={sending || !draftBody.trim()}
                    className="uyol-btn-primary px-5 py-2.5 text-[13px] inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
                  >
                    <Send className="w-4 h-4" /> Göndər
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>

      {/* MODAL 1: CREATE GROUP CHAT */}
      {showNewGroup && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateGroup}
            className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-lg overflow-hidden"
          >
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[15px] font-semibold">Yeni Qrup Çatı Yarat</h4>
              <button type="button" onClick={() => setShowNewGroup(false)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-[12.5px]">
              <div>
                <label className="block font-semibold mb-1">Qrupun Adı *</label>
                <input
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="Məs: İstanbul Reysi Komandası"
                  className="uyol-input w-full px-3 py-2"
                  required
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Açıqlama</label>
                <input
                  value={groupDesc}
                  onChange={(e) => setGroupDesc(e.target.value)}
                  placeholder="Qrupun məqsədi..."
                  className="uyol-input w-full px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1.5">
                  Qrup Üzvlərini Seçin ({groupMembers.length} seçilib + siz)
                </label>
                <div className="max-h-52 overflow-y-auto border border-[#E2E2EA] rounded-[10px] divide-y divide-[#F0F0F5]">
                  {directory
                    .filter((m) => m.full_name !== currentUser)
                    .map((m) => {
                      const picked = groupMembers.includes(m.full_name);
                      return (
                        <button
                          type="button"
                          key={m.full_name}
                          onClick={() =>
                            setGroupMembers((prev) =>
                              picked ? prev.filter((x) => x !== m.full_name) : [...prev, m.full_name]
                            )
                          }
                          className={`w-full px-3.5 py-2.5 flex items-center justify-between text-left cursor-pointer ${
                            picked ? "bg-[#DDF32C]/25" : "hover:bg-[#F7F7FB]"
                          }`}
                        >
                          <div>
                            <div className="font-medium text-[#1E1E1E]">
                              {m.full_name} {m.is_birthday_today ? "🎂" : ""}
                            </div>
                            <div className="text-[11px] text-[#666666]">{m.department}</div>
                          </div>
                          <div
                            className={`w-5 h-5 rounded flex items-center justify-center ${
                              picked ? "bg-[#1E1E1E] text-[#DDF32C]" : "border border-[#CCCCCC]"
                            }`}
                          >
                            {picked && <Check className="w-3.5 h-3.5" />}
                          </div>
                        </button>
                      );
                    })}
                </div>
              </div>
              <button type="submit" className="uyol-btn-primary w-full py-2.5 text-[13px] cursor-pointer">
                Qrupu Yarat
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 2: START DIRECT 1-ON-1 CHAT */}
      {showNewDm && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[15px] font-semibold">Şəxsi Yazışma Başlat (1-ə-1)</h4>
              <button onClick={() => setShowNewDm(false)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <input
                value={dmSearch}
                onChange={(e) => setDmSearch(e.target.value)}
                placeholder="Əməkdaş adı axtar..."
                className="uyol-input w-full px-3 py-2 text-[12.5px]"
              />
              <div className="max-h-72 overflow-y-auto divide-y divide-[#F0F0F5] border border-[#E6E6E6] rounded-[10px]">
                {directory
                  .filter(
                    (m) =>
                      m.full_name !== currentUser &&
                      m.full_name.toLowerCase().includes(dmSearch.trim().toLowerCase())
                  )
                  .map((m) => (
                    <button
                      key={m.full_name}
                      onClick={() => openDirectChat(m.full_name)}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between hover:bg-[#F7F7FB] text-left cursor-pointer"
                    >
                      <div>
                        <div className="text-[12.5px] font-semibold text-[#1E1E1E]">
                          {m.full_name} {m.is_birthday_today ? "🎂" : ""}
                        </div>
                        <div className="text-[11px] text-[#666666]">
                          {m.position} · {m.department}
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-[8px] bg-[#DDF32C] text-[#1E1E1E] text-[11px] font-semibold">
                        Yazış
                      </span>
                    </button>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
}
