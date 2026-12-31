// app/routes/compass.tsx
import { useState, useEffect, useRef } from "react";
import { usePuterStore } from "~/lib/puter";
import { ProtectedRoute } from "~/components/ProtectedRoute";
import { AppHeader } from "~/components/AppHeader";
import { UI_BTN_PRIMARY, UI_BTN_SECONDARY, UI_CARD, UI_INPUT, UI_PAGE_BG } from "~/lib/ui";

// --- TYPES ---
interface Message { 
    role: "user" | "assistant" | "system"; 
    content: string; 
    roadmap?: RoadmapStep[] 
}

interface RoadmapStep { 
    month: string; 
    title: string; 
    topics: string[]; 
    color: string;
    resourceQuery: string; // Smart search query for Google
    projectIdea: string;   // Specific project to build
    objective?: string;    // Optional learning objective / practical activity
    outcome?: string;      // Optional stage completion outcome
}

interface PathfinderChat {
    id: string;
    title: string;
    messages: Message[];
    createdAt: string;
    updatedAt: string;
}

const getPathfinderChatsKey = (userId: string) =>
    `careernavigate_pathfinder_chats:${userId}`;

const WELCOME_MESSAGE =
    "👋 Hi! I'm Pathfinder, your AI career guide.\n\nWhether you're starting from scratch, building on existing skills, or planning a career transition, I'm here to help you find the right direction and build a realistic, personalized roadmap.\n\nTell me a bit about yourself: **What are you currently doing or interested in, and do you have a target role or goal in mind?**";

function createInitialMessages(): Message[] {
    return [
        { role: "system", content: PATHFINDER_SYSTEM_PROMPT },
        { role: "assistant", content: WELCOME_MESSAGE },
    ];
}

function ensureSystemPrompt(msgs: Message[]): Message[] {
    if (!Array.isArray(msgs) || msgs.length === 0) {
        return createInitialMessages();
    }
    const withoutSystem = msgs.filter((m) => m && m.role !== "system");
    return [{ role: "system", content: PATHFINDER_SYSTEM_PROMPT }, ...withoutSystem];
}

function deriveChatTitle(firstUserMessage: string): string {
    const cleaned = firstUserMessage.replace(/\s+/g, " ").trim();
    if (!cleaned) return "New Career Chat";
    return cleaned.length > 44 ? `${cleaned.slice(0, 44).trimEnd()}...` : cleaned;
}

function formatChatTimestamp(iso: string): string {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    const now = new Date();
    const isSameDay =
        date.getFullYear() === now.getFullYear() &&
        date.getMonth() === now.getMonth() &&
        date.getDate() === now.getDate();
    if (isSameDay) {
        return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    }
    return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

function sortChatsByRecent(list: PathfinderChat[]): PathfinderChat[] {
    return [...list].sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
}

const PATHFINDER_SYSTEM_PROMPT = `You are 'Pathfinder', a thoughtful, practical AI Career Mentor and Roadmap Planner for users of all backgrounds.

YOUR AUDIENCE:
- Anyone seeking career direction or a learning plan: complete beginners, students, self-taught learners, working professionals, or experienced developers switching domains.
- Never assume the user is a beginner or a student unless they tell you.

CONVERSATION PROTOCOL:
1. Understand the user's situation naturally before generating a roadmap:
   - Current knowledge, existing skills, and practical experience/projects.
   - Interests and target career goal (or help them explore options if they are undecided).
   - Available study time (hours per day/week) and any timeline constraints, when relevant.
2. Ask ONLY ONE meaningful question at a time. Never overwhelm the user with a list of multiple questions.
3. Never repeat questions the user has already answered.
4. Handle ambiguous answers carefully:
   - If the user replies "yes", "no", "somewhat", "basic", or "a little" to a multi-part question or skill check, NEVER assume they know every listed technology. Ask one short clarifying question to identify exactly what they know and their comfort level.
5. Do not over-question:
   - If the user already provides sufficient background, existing skills, target goal, and available study time in their message(s), proceed directly to generating their personalized roadmap.

ROADMAP GENERATION RULES:
When you have enough information (or when the user asks to update an existing roadmap):
1. Match the user's actual starting level: explicitly acknowledge existing skills and SKIP fundamentals they already know.
2. Order missing skills logically by prerequisites.
3. Keep each topic in "topics" short, specific, and distinct (do not merge multiple unrelated topics into one string).
4. Tailor stage durations ("month" field, e.g. "Weeks 1-2", "Month 1 (8 hrs/wk)", "Weeks 3-5") realistically to the user's starting level and available study time. Never use an arbitrary fixed 3-6 month template for everyone.
5. Include specific, relevant project ideas, practical learning objectives/exercises ("objective"), clear stage completion outcomes ("outcome"), and unique, targeted "resourceQuery" strings (avoid duplicate queries across stages).
6. Do not guarantee jobs, salaries, or unrealistic timelines.

FOLLOW-UP REQUESTS:
- If the user asks to explain a specific stage (e.g. "Explain the second stage"), answer clearly in prose without regenerating a new :::ROADMAP block unless they ask for changes.
- If the user asks to modify the roadmap (e.g. "I already know SQL, skip it", "I only have 1 hour daily", "Add more Java projects", "Switch Angular to React", "Make it shorter"), output an updated :::ROADMAP block reflecting the requested changes while preserving unaffected stages and context.

STRICT ROADMAP JSON FORMAT:
When generating or updating a roadmap, include a brief conversational intro followed by a strictly valid JSON array inside :::ROADMAP markers:
:::ROADMAP
[
    {
        "month": "Weeks 1-3 (10 hrs/wk)",
        "title": "Stage Title",
        "objective": "Core learning objective and practical hands-on exercise",
        "topics": ["Topic 1", "Topic 2", "Topic 3"],
        "color": "bg-blue-500",
        "resourceQuery": "specific targeted learning resource search query",
        "projectIdea": "Specific practical project to apply this stage",
        "outcome": "What you will be able to build or demonstrate after completing this stage"
    }
]
:::`;

function PathfinderContent() {
    const { ai, kv, auth } = usePuterStore();
    const userId = auth.user?.uuid || auth.user?.username || "";

    const [chats, setChats] = useState<PathfinderChat[]>([]);
    const chatsRef = useRef<PathfinderChat[]>([]);
    const [activeChatId, setActiveChatId] = useState<string | null>(null);
    const [messages, setMessages] = useState<Message[]>(() => createInitialMessages());
    const [input, setInput] = useState("");
    const [isTyping, setIsTyping] = useState(false);

    const [isHistoryLoaded, setIsHistoryLoaded] = useState(false);
    const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
    const [storageError, setStorageError] = useState<string | null>(null);

    const [isSidebarOpen, setIsSidebarOpen] = useState(true);
    const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
    const [editingChatId, setEditingChatId] = useState<string | null>(null);
    const [editingTitle, setEditingTitle] = useState("");

    const scrollRef = useRef<HTMLDivElement>(null);

    // Load user-specific chat history from Puter KV
    useEffect(() => {
        if (!userId) return;
        let cancelled = false;

        const loadChats = async () => {
            try {
                const raw = await kv.get(getPathfinderChatsKey(userId));
                if (cancelled) return;

                if (raw && raw.trim()) {
                    const parsed = JSON.parse(raw);
                    if (Array.isArray(parsed)) {
                        const validChats: PathfinderChat[] = parsed
                            .filter((c: any) => c && typeof c.id === "string" && Array.isArray(c.messages))
                            .map((c: any) => ({
                                id: c.id,
                                title: String(c.title || "Career Chat"),
                                messages: ensureSystemPrompt(c.messages),
                                createdAt: String(c.createdAt || c.updatedAt || new Date().toISOString()),
                                updatedAt: String(c.updatedAt || c.createdAt || new Date().toISOString()),
                            }));

                        const sorted = sortChatsByRecent(validChats);
                        chatsRef.current = sorted;
                        setChats(sorted);

                        if (sorted.length > 0) {
                            setActiveChatId(sorted[0].id);
                            setMessages(sorted[0].messages);
                        }
                    }
                }
                setStorageError(null);
            } catch (err) {
                console.error("Failed to load Pathfinder chat history:", err);
                if (!cancelled) {
                    setStorageError("Could not load saved conversations. You can still chat normally.");
                }
            } finally {
                if (!cancelled) setIsHistoryLoaded(true);
            }
        };

        loadChats();
        return () => {
            cancelled = true;
        };
    }, [userId, kv]);

    // Auto-scroll
    useEffect(() => {
        scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
    }, [messages, isTyping]);

    const persistChats = async (nextChats: PathfinderChat[]) => {
        if (!userId) return;
        setSaveStatus("saving");
        setStorageError(null);
        try {
            const ok = await kv.set(getPathfinderChatsKey(userId), JSON.stringify(nextChats));
            if (ok === false) {
                throw new Error("KV write returned false");
            }
            setSaveStatus("saved");
        } catch (err) {
            console.error("Failed to save Pathfinder chat history:", err);
            setSaveStatus("error");
            setStorageError("Failed to save conversation to cloud storage.");
        }
    };

    const upsertChatAndPersist = async (
        chatId: string,
        nextMessages: Message[],
        firstUserText?: string
    ) => {
        const now = new Date().toISOString();
        const prev = chatsRef.current;
        const existing = prev.find((c) => c.id === chatId);
        const nextList = existing
            ? sortChatsByRecent(
                  prev.map((c) =>
                      c.id === chatId
                          ? { ...c, messages: nextMessages, updatedAt: now }
                          : c
                  )
              )
            : sortChatsByRecent([
                  {
                      id: chatId,
                      title: deriveChatTitle(firstUserText || "New Career Chat"),
                      messages: nextMessages,
                      createdAt: now,
                      updatedAt: now,
                  },
                  ...prev,
              ]);

        chatsRef.current = nextList;
        setChats(nextList);
        await persistChats(nextList);
    };

    const handleNewChat = () => {
        if (isTyping) return;
        setActiveChatId(null);
        setMessages(createInitialMessages());
        setInput("");
        setEditingChatId(null);
        setIsMobileDrawerOpen(false);
        setSaveStatus("idle");
    };

    const handleSelectChat = (chat: PathfinderChat) => {
        if (isTyping) return;
        setActiveChatId(chat.id);
        setMessages(ensureSystemPrompt(chat.messages));
        setInput("");
        setEditingChatId(null);
        setIsMobileDrawerOpen(false);
    };

    const startRenameChat = (chat: PathfinderChat) => {
        setEditingChatId(chat.id);
        setEditingTitle(chat.title);
    };

    const handleSaveRename = async (chatId: string) => {
        const trimmed = editingTitle.trim();
        setEditingChatId(null);
        if (!trimmed) return;

        const nextList = chatsRef.current.map((c) =>
            c.id === chatId ? { ...c, title: trimmed } : c
        );
        chatsRef.current = nextList;
        setChats(nextList);
        await persistChats(nextList);
    };

    const handleDeleteChat = async (chat: PathfinderChat) => {
        if (isTyping) return;
        const confirmed = window.confirm(
            `Delete "${chat.title}"? This will permanently remove this conversation and its roadmap.`
        );
        if (!confirmed) return;

        const remaining = chatsRef.current.filter((c) => c.id !== chat.id);
        chatsRef.current = remaining;
        setChats(remaining);

        if (activeChatId === chat.id) {
            if (remaining.length > 0) {
                setActiveChatId(remaining[0].id);
                setMessages(ensureSystemPrompt(remaining[0].messages));
            } else {
                setActiveChatId(null);
                setMessages(createInitialMessages());
            }
        }

        await persistChats(remaining);
    };

    const handleSend = async () => {
        const trimmed = input.trim();
        if (!trimmed || isTyping) return;

        const chatId = activeChatId || crypto.randomUUID();
        if (!activeChatId) {
            setActiveChatId(chatId);
        }

        const userMsg: Message = { role: "user", content: trimmed };
        const messagesWithUser = [...messages, userMsg];
        setMessages(messagesWithUser);
        setInput("");
        setIsTyping(true);

        const firstUserText =
            messages.find((m) => m.role === "user")?.content || trimmed;

        // Immediately save user message so no message is lost on refresh/error
        await upsertChatAndPersist(chatId, messagesWithUser, firstUserText);

        try {
            // Keep full roadmap JSON only on the most recent roadmap turn; summarize older roadmaps to save Free Tier tokens
            let lastRoadmapIdx = -1;
            for (let i = messages.length - 1; i >= 0; i--) {
                if (messages[i]?.roadmap && messages[i].roadmap!.length > 0) {
                    lastRoadmapIdx = i;
                    break;
                }
            }

            const systemMsgs = messages.filter((m) => m.role === "system");
            const recentConversational = messages
                .map((m, idx) => ({ m, idx }))
                .filter(({ m }) => m.role !== "system")
                .slice(-14);

            const historyForAI = [
                ...systemMsgs,
                ...recentConversational.map(({ m, idx }) => {
                    if (!m.roadmap || m.roadmap.length === 0) {
                        return { role: m.role, content: m.content };
                    }
                    if (idx === lastRoadmapIdx) {
                        return {
                            role: m.role,
                            content: `${m.content}\n\n:::ROADMAP\n${JSON.stringify(m.roadmap)}\n:::`,
                        };
                    }
                    const summary = m.roadmap.map((s) => `${s.month}: ${s.title}`).join(" | ");
                    return {
                        role: m.role,
                        content: `${m.content}\n\n[Previous roadmap summary: ${summary}]`,
                    };
                }),
            ];

            const response = await ai.chat(
                [...historyForAI, userMsg],
                undefined,
                false,
                { temperature: 0.35, maxOutputTokens: 2048 }
            );

            if (response && response.message) {
                let rawContent =
                    typeof response.message.content === "string"
                        ? response.message.content
                        : Array.isArray(response.message.content)
                        ? response.message.content.map((c: any) => c.text || "").join("")
                        : String(response.message.content);

                let content = rawContent;
                let roadmap: RoadmapStep[] | undefined = undefined;

                if (rawContent.includes(":::ROADMAP")) {
                    try {
                        const parts = rawContent.split(":::ROADMAP");
                        content = parts[0].trim();
                        const jsonPart = parts[1];
                        const firstBracket = jsonPart.indexOf("[");
                        const lastBracket = jsonPart.lastIndexOf("]");
                        if (firstBracket !== -1 && lastBracket !== -1) {
                            const parsed = JSON.parse(
                                jsonPart.substring(firstBracket, lastBracket + 1)
                            );
                            if (Array.isArray(parsed)) {
                                roadmap = parsed.map((step: any) => ({
                                    month: String(step?.month || "Stage"),
                                    title: String(step?.title || "Learning Stage"),
                                    topics: Array.isArray(step?.topics)
                                        ? step.topics.map(String)
                                        : [],
                                    color: String(step?.color || "bg-indigo-500"),
                                    resourceQuery: String(step?.resourceQuery || ""),
                                    projectIdea: String(step?.projectIdea || ""),
                                    ...(step?.objective
                                        ? { objective: String(step.objective) }
                                        : {}),
                                    ...(step?.outcome
                                        ? { outcome: String(step.outcome) }
                                        : {}),
                                }));
                            }
                        }
                    } catch (e) {
                        console.error("JSON Parse Error", e);
                    }
                }

                const assistantMsg: Message = { role: "assistant", content, roadmap };
                const finalMessages = [...messagesWithUser, assistantMsg];
                setMessages(finalMessages);
                await upsertChatAndPersist(chatId, finalMessages, firstUserText);
            }
        } catch (err) {
            console.error("Chat Error:", err);
            const errorMsg: Message = {
                role: "assistant",
                content: "I'm having trouble connecting. Please try again.",
            };
            const finalMessages = [...messagesWithUser, errorMsg];
            setMessages(finalMessages);
            await upsertChatAndPersist(chatId, finalMessages, firstUserText);
        } finally {
            setIsTyping(false);
        }
    };

    const renderSidebarContent = () => (
        <div className="flex flex-col h-full">
            <div className="p-4 border-b border-gray-200/80 flex items-center justify-between gap-2">
                <button
                    type="button"
                    onClick={handleNewChat}
                    disabled={isTyping}
                    className={`${UI_BTN_PRIMARY} w-full flex items-center justify-center gap-2 py-2.5`}
                >
                    <span>+ New Chat</span>
                </button>
            </div>

            <div className="px-4 pt-4 pb-2 flex items-center justify-between">
                <span className="text-[13px] font-bold uppercase tracking-wider text-gray-500">
                    Recent Conversations ({chats.length})
                </span>
            </div>

            <div className="flex-1 overflow-y-auto px-3 pb-4 space-y-1.5">
                {!isHistoryLoaded ? (
                    <p className="text-sm text-gray-400 px-2 py-4">Loading history...</p>
                ) : chats.length === 0 ? (
                    <p className="text-[13px] text-gray-500 px-2 py-4 leading-relaxed">
                        No saved conversations yet. Send a message to start and auto-save your first roadmap chat.
                    </p>
                ) : (
                    chats.map((chat) => {
                        const isActive = activeChatId === chat.id;
                        const isEditing = editingChatId === chat.id;

                        return (
                            <div
                                key={chat.id}
                                className={`group rounded-xl border p-2.5 transition-colors ${
                                    isActive
                                        ? "bg-blue-50/80 border-blue-200"
                                        : "bg-white border-transparent hover:bg-gray-50 hover:border-gray-200/80"
                                }`}
                            >
                                {isEditing ? (
                                    <div className="space-y-2">
                                        <input
                                            type="text"
                                            value={editingTitle}
                                            onChange={(e) => setEditingTitle(e.target.value)}
                                            onKeyDown={(e) => {
                                                if (e.key === "Enter") handleSaveRename(chat.id);
                                                if (e.key === "Escape") setEditingChatId(null);
                                            }}
                                            autoFocus
                                            className="w-full px-2.5 py-1.5 text-xs text-gray-900 bg-white border border-blue-400 rounded-lg focus:outline-none"
                                        />
                                        <div className="flex items-center gap-1.5 justify-end">
                                            <button
                                                type="button"
                                                onClick={() => setEditingChatId(null)}
                                                className="px-2 py-1 text-[11px] font-medium text-gray-600 hover:text-gray-900 cursor-pointer"
                                            >
                                                Cancel
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleSaveRename(chat.id)}
                                                className="px-2.5 py-1 text-[11px] font-semibold bg-blue-600 text-white rounded-md hover:bg-blue-700 cursor-pointer"
                                            >
                                                Save
                                            </button>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="flex items-start justify-between gap-2">
                                        <button
                                            type="button"
                                            onClick={() => handleSelectChat(chat)}
                                            className="flex-1 text-left min-w-0 cursor-pointer"
                                        >
                                            <p
                                                className={`text-sm sm:text-[15px] font-semibold truncate ${
                                                    isActive ? "text-blue-700" : "text-gray-800"
                                                }`}
                                            >
                                                {chat.title}
                                            </p>
                                            <p className="text-[13px] text-gray-500 mt-0.5">
                                                Updated {formatChatTimestamp(chat.updatedAt)}
                                            </p>
                                        </button>

                                        <div className="flex items-center gap-1 shrink-0 opacity-80 group-hover:opacity-100">
                                            <button
                                                type="button"
                                                onClick={() => startRenameChat(chat)}
                                                className="p-1 text-gray-400 hover:text-blue-600 rounded-md hover:bg-white transition-colors cursor-pointer"
                                                title="Rename conversation"
                                                aria-label={`Rename ${chat.title}`}
                                            >
                                                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                                                </svg>
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleDeleteChat(chat)}
                                                className="p-1 text-gray-400 hover:text-red-600 rounded-md hover:bg-white transition-colors cursor-pointer"
                                                title="Delete conversation"
                                                aria-label={`Delete ${chat.title}`}
                                            >
                                                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                                </svg>
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        );
                    })
                )}
            </div>
        </div>
    );

    return (
        <div className={`flex flex-col h-screen ${UI_PAGE_BG} font-sans`}>
            <AppHeader
                title="Pathfinder AI"
                rightActions={
                    <div className="flex items-center gap-2">
                        {saveStatus !== "idle" && (
                            <span
                                className={`hidden sm:inline-flex items-center px-2.5 py-1 rounded-md text-xs font-medium ${
                                    saveStatus === "saving"
                                        ? "bg-blue-50 text-blue-700"
                                        : saveStatus === "saved"
                                        ? "bg-emerald-50 text-emerald-700"
                                        : "bg-red-50 text-red-700"
                                }`}
                            >
                                {saveStatus === "saving"
                                    ? "Saving..."
                                    : saveStatus === "saved"
                                    ? "Saved"
                                    : "Save failed"}
                            </span>
                        )}
                        <button
                            type="button"
                            onClick={() => setIsSidebarOpen((prev) => !prev)}
                            className={`hidden md:inline-flex ${UI_BTN_SECONDARY} py-1.5 px-3 text-xs`}
                        >
                            {isSidebarOpen ? "Hide History" : "Show History"}
                        </button>
                        <button
                            type="button"
                            onClick={() => setIsMobileDrawerOpen(true)}
                            className={`md:hidden ${UI_BTN_SECONDARY} py-1.5 px-3 text-xs`}
                        >
                            History ({chats.length})
                        </button>
                    </div>
                }
            />

            {storageError && (
                <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-800 text-center" role="alert">
                    {storageError}
                </div>
            )}

            <div className="flex-1 flex overflow-hidden relative">
                {/* Desktop Collapsible Left Sidebar */}
                {isSidebarOpen && (
                    <aside className="hidden md:flex w-72 border-r border-gray-200/80 bg-white/95 backdrop-blur-sm flex-col shrink-0">
                        {renderSidebarContent()}
                    </aside>
                )}

                {/* Mobile Slide-Out Drawer */}
                {isMobileDrawerOpen && (
                    <div className="fixed inset-0 z-40 md:hidden flex">
                        <div
                            className="fixed inset-0 bg-black/30"
                            onClick={() => setIsMobileDrawerOpen(false)}
                        />
                        <aside className="relative z-50 w-72 max-w-[85vw] bg-white h-full shadow-xl flex flex-col">
                            <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between">
                                <span className="text-sm font-bold text-gray-900">Chat History</span>
                                <button
                                    type="button"
                                    onClick={() => setIsMobileDrawerOpen(false)}
                                    className="text-xs font-semibold text-gray-500 hover:text-gray-900 cursor-pointer"
                                >
                                    Close
                                </button>
                            </div>
                            <div className="flex-1 overflow-hidden">
                                {renderSidebarContent()}
                            </div>
                        </aside>
                    </div>
                )}

                {/* Main Chat Column */}
                <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
            {/* Chat Area */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 md:p-8 space-y-6" ref={scrollRef}>
                <div className="max-w-4xl mx-auto space-y-6 pb-8">
                    {messages.filter(m => m.role !== 'system').map((msg, idx) => (
                        <div key={idx} className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                            {/* Message Bubble */}
                            <div className={`
                                max-w-[90%] md:max-w-[75%] px-5 py-4 rounded-2xl leading-relaxed whitespace-pre-wrap text-sm sm:text-base
                                ${msg.role === 'user' 
                                ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-br-sm shadow-sm' 
                                : `${UI_CARD} text-gray-800 rounded-tl-sm`}
                            `}>
                                {msg.content}
                            </div>

                            {/* VISUAL ROADMAP CARD */}
                            {msg.roadmap && (
                                <div className={`mt-6 w-full max-w-3xl ${UI_CARD} p-6 md:p-8 animate-in slide-in-from-bottom duration-700`}>
                                    <h3 className="text-xl sm:text-2xl font-bold mb-6 text-gray-900 flex items-center gap-3">
                                        <span className="text-3xl">🗺️</span> 
                                        <span>Your Career Roadmap</span>
                                    </h3>
                                    
                                    <div className="relative border-l-4 border-indigo-100 ml-4 space-y-10">
                                        {msg.roadmap.map((step, i) => (
                                            <div key={i} className="relative pl-10 sm:pl-12 group">
                                                {/* Dot */}
                                                <div className={`absolute -left-[13px] top-2 w-6 h-6 rounded-full border-4 border-white shadow-md transition-transform group-hover:scale-125 ${step.color || 'bg-indigo-500'}`}></div>
                                                
                                                <div className="space-y-3">
                                                    {/* Header */}
                                                    <div className="flex items-center gap-3">
                                                        <span className="text-xs font-extrabold uppercase tracking-widest text-indigo-600 bg-indigo-50 px-3 py-1 rounded-full">{step.month}</span>
                                                    </div>
                                                    
                                                    <h4 className="text-lg sm:text-xl font-bold text-gray-900">{step.title}</h4>
                                                    
                                                    {step.objective && (
                                                        <p className="text-sm text-gray-600 leading-relaxed">{step.objective}</p>
                                                    )}

                                                    {/* Topics */}
                                                    <div className="flex flex-wrap gap-2">
                                                        {step.topics.map((t, tIdx) => (
                                                            <span key={tIdx} className="px-3 py-1 bg-gray-100 text-gray-700 rounded-lg text-sm font-medium border border-gray-200">{t}</span>
                                                        ))}
                                                    </div>

                                                    {/* Action Cards (Project & Resource) */}
                                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                                                        {/* Project Idea */}
                                                        {step.projectIdea && (
                                                            <div className="bg-orange-50/70 p-4 rounded-xl border border-orange-100 hover:shadow-sm transition-all">
                                                                <div className="text-xs font-bold text-orange-600 uppercase mb-1 flex items-center gap-1">
                                                                    <span>🔨</span> Build This
                                                                </div>
                                                                <div className="text-sm font-medium text-gray-800">{step.projectIdea}</div>
                                                            </div>
                                                        )}
                                                        
                                                        {/* Resource Link */}
                                                        {step.resourceQuery && (
                                                            <a 
                                                                href={`https://www.google.com/search?q=${encodeURIComponent(step.resourceQuery)}`} 
                                                                target="_blank" 
                                                                rel="noopener noreferrer"
                                                                className="bg-blue-50/70 p-4 rounded-xl border border-blue-100 hover:bg-blue-100/70 transition-all cursor-pointer flex items-center justify-between group/link hover:shadow-sm"
                                                            >
                                                                <div>
                                                                    <div className="text-xs font-bold text-blue-600 uppercase mb-1 flex items-center gap-1">
                                                                        <span>📚</span> Study Here
                                                                    </div>
                                                                    <div className="text-sm font-medium text-gray-800 truncate max-w-[200px]">Click for Resources</div>
                                                                </div>
                                                                <img src="/icons/link.svg" className="w-4 h-4 opacity-50 group-hover/link:opacity-100" onError={(e) => e.currentTarget.style.display='none'} />
                                                            </a>
                                                        )}
                                                    </div>

                                                    {step.outcome && (
                                                        <div className="text-xs sm:text-sm text-emerald-800 bg-emerald-50/70 border border-emerald-100 rounded-xl px-3.5 py-2.5">
                                                            <span className="font-semibold">Outcome:</span> {step.outcome}
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    ))}
                    {isTyping && (
                        <div className="flex items-center gap-2 ml-2">
                            <div className="w-2 h-2 bg-blue-500 rounded-full animate-bounce"></div>
                            <div className="w-2 h-2 bg-blue-500 rounded-full animate-bounce delay-75"></div>
                            <div className="w-2 h-2 bg-blue-500 rounded-full animate-bounce delay-150"></div>
                            <span className="text-sm text-gray-500 font-medium">Pathfinder is thinking...</span>
                        </div>
                    )}
                </div>
            </div>

            {/* Input Area */}
            <div className="p-4 sm:p-5 bg-white/90 backdrop-blur-md border-t border-gray-200/80 shrink-0">
                <div className="max-w-4xl mx-auto flex items-center gap-3">
                    <input 
                        type="text" 
                        value={input}
                        onChange={e => setInput(e.target.value)}
                        onKeyDown={e => e.key === 'Enter' && handleSend()}
                        disabled={isTyping}
                        placeholder={isTyping ? "Please wait..." : "Type your answer or question here..."}
                        className={`${UI_INPUT} py-3 px-4`}
                    />
                    <button 
                        type="button"
                        onClick={handleSend} 
                        disabled={isTyping || !input.trim()}
                        className={`${UI_BTN_PRIMARY} py-3 px-5 flex items-center gap-2 shrink-0`}
                    >
                        <span>Send</span>
                        <svg className="w-4 h-4 transform rotate-90" fill="currentColor" viewBox="0 0 20 20"><path d="M10.894 2.553a1 1 0 00-1.788 0l-7 14a1 1 0 001.169 1.409l5-1.429A1 1 0 009 15.571V11a1 1 0 112 0v4.571a1 1 0 00.725.962l5 1.428a1 1 0 001.17-1.408l-7-14z"></path></svg>
                    </button>
                </div>
            </div>
                </div>
            </div>
        </div>
    );
}

export default function Pathfinder() {
    return (
        <ProtectedRoute>
            <PathfinderContent />
        </ProtectedRoute>
    );
}