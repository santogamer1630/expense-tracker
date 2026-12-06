import { useEffect, useRef, useState } from 'react';
import { Bot, MessageSquare, Minimize2, Send, Sparkles, X } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import type { ChatMessage } from '../types/finance';
import { streamGeminiCfo } from '../utils/financeEngine';

const QUICK_CHIPS = [
  'Brief me on my money',
  'Cash runway status?',
  'Can I afford ₹25k?',
  'My 2026–2030 plan',
];

export function RealtimeAiChatbot({ onOpenSettings }: { onOpenSettings: () => void }) {
  const { state, authEnv } = useFinance();
  const geminiEnabled = Boolean(authEnv?.geminiConfigured);
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'rt_welcome',
      role: 'assistant',
      content: `Hey ${state.settings.userName}! I'm your realtime AI finance assistant.${
        state.settings.referredBy ? ` (Welcome via ${state.settings.referredBy}!)` : ''
      } Ask me anything about your balances, spending, runway, or 2030 plan.`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      mode: geminiEnabled ? 'gemini' : 'local',
    },
  ]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, isOpen]);

  const handleSend = async (rawText: string) => {
    const q = rawText.trim();
    if (!q || streaming) return;

    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const userMsg: ChatMessage = {
      id: `rt_u_${Date.now()}`,
      role: 'user',
      content: q,
      timestamp: nowTime,
    };

    const botId = `rt_a_${Date.now() + 1}`;
    const placeholderBot: ChatMessage = {
      id: botId,
      role: 'assistant',
      content: 'Thinking...',
      timestamp: nowTime,
      mode: geminiEnabled ? 'gemini' : 'local',
    };

    setMessages((prev) => [...prev, userMsg, placeholderBot]);
    setInput('');
    setStreaming(true);

    const final = await streamGeminiCfo(q, state, (partial, mode) => {
      setMessages((prev) =>
        prev.map((m) => (m.id === botId ? { ...m, content: partial, mode } : m))
      );
    });

    setMessages((prev) =>
      prev.map((m) => (m.id === botId ? { ...m, content: final.text, mode: final.mode } : m))
    );
    setStreaming(false);
  };

  if (!isOpen) {
    return (
      <button
        onClick={() => setIsOpen(true)}
        className="fixed bottom-[4.75rem] lg:bottom-6 right-3 sm:right-6 z-40 flex items-center gap-2 px-3.5 sm:px-4 py-2.5 sm:py-3 rounded-2xl bg-zinc-200 hover:bg-white text-black font-bold text-xs shadow-2xl shadow-black/80 border border-white/20 transition transform hover:scale-[1.02]"
        title="Open Realtime AI Chatbot"
      >
        <span className="relative flex h-2.5 w-2.5">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-75" />
          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-600" />
        </span>
        <MessageSquare className="w-4 h-4" />
        <span>AI Chatbot</span>
      </button>
    );
  }

  return (
    <div className="fixed bottom-[4.75rem] lg:bottom-6 right-2 sm:right-6 z-50 w-[calc(100vw-1rem)] sm:w-[395px] h-[68dvh] sm:h-[520px] max-h-[78dvh] rounded-2xl bg-zinc-950 border border-zinc-700 shadow-2xl shadow-black flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 bg-black border-b border-zinc-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-zinc-900 border border-zinc-700 flex items-center justify-center shrink-0">
            <Bot className="w-4 h-4 text-zinc-100" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-white flex items-center gap-1.5 truncate">
              <span>Realtime AI Chatbot</span>
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            </div>
            <div className="text-[10px] text-zinc-400 truncate">
              Hi {state.settings.userName} • {geminiEnabled ? 'Gemini Live Stream' : 'Local Realtime AI'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1">
          {!geminiEnabled && (
            <button
              onClick={onOpenSettings}
              className="px-2 py-1 rounded-lg bg-zinc-900 border border-zinc-800 hover:border-zinc-600 text-[10px] text-zinc-300 flex items-center gap-1"
              title="View AI Engine Settings"
            >
              <Sparkles className="w-3 h-3" /> AI Status
            </button>
          )}
          <button
            onClick={() => setIsOpen(false)}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-900"
            title="Minimize"
          >
            <Minimize2 className="w-4 h-4" />
          </button>
          <button
            onClick={() => setIsOpen(false)}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-900"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Quick Chips */}
      <div className="px-3 py-2 border-b border-zinc-800/80 flex gap-1.5 overflow-x-auto no-scrollbar bg-black/60">
        {QUICK_CHIPS.map((chip) => (
          <button
            key={chip}
            onClick={() => handleSend(chip)}
            className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[11px] text-zinc-200 whitespace-nowrap shrink-0"
          >
            {chip}
          </button>
        ))}
      </div>

      {/* Message Feed */}
      <div ref={scrollRef} className="flex-1 p-3.5 space-y-3 overflow-y-auto bg-black/40">
        {messages.map((m) => (
          <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs whitespace-pre-line leading-relaxed ${
                m.role === 'user'
                  ? 'bg-zinc-200 text-black font-medium'
                  : 'bg-zinc-950 border border-zinc-800 text-zinc-200'
              }`}
            >
              {m.content}
              <div className="text-[9.5px] opacity-60 mt-1 flex items-center justify-between gap-2">
                <span>{m.timestamp}</span>
                {m.mode && <span>{m.mode === 'gemini' ? 'Gemini Stream' : 'Realtime Local'}</span>}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend(input);
        }}
        className="p-3 border-t border-zinc-800 bg-black flex gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={`Ask anything, ${state.settings.userName}...`}
          className="flex-1 px-3 py-2 text-xs rounded-xl bg-zinc-950 border border-zinc-800 text-white focus:outline-none focus:border-zinc-500"
        />
        <button
          type="submit"
          disabled={streaming || !input.trim()}
          className="px-3.5 py-2 rounded-xl bg-zinc-200 hover:bg-white disabled:opacity-40 text-black font-bold text-xs flex items-center gap-1"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>
    </div>
  );
}
