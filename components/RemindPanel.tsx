"use client";

import { useId, useState } from "react";
import {
  buildReminderText,
  buildWhatsAppLink,
  normalizePhone,
  type Language,
} from "@/lib/reminder";

const buttonClass =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border px-4 py-2 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-300";

const LANGUAGES: { id: Language; label: string }[] = [
  { id: "ms", label: "Bahasa Melayu" },
  { id: "en", label: "English" },
];

/**
 * Drafts a reminder the owner can edit, then links to WhatsApp. The app never
 * sends anything: the owner taps the link and presses send in WhatsApp.
 * The phone number lives only in this component's state and is never stored.
 */
export default function RemindPanel({
  name,
  balanceSen,
  onClose,
}: {
  name: string;
  balanceSen: number;
  onClose: () => void;
}) {
  const ids = useId();
  const [language, setLanguage] = useState<Language>("ms");
  const [text, setText] = useState(() => buildReminderText({ name, balanceSen, language: "ms" }));
  const [phone, setPhone] = useState("");

  const phoneDigits = phone.trim() === "" ? null : normalizePhone(phone);
  const phoneBad = phone.trim() !== "" && phoneDigits === null;
  const textBlank = text.trim() === "";
  const disabledReason = textBlank
    ? "The message is empty. Write something to send."
    : phoneBad
      ? "Fix the phone number, or clear it to pick the chat in WhatsApp."
      : null;
  const href = disabledReason ? null : buildWhatsAppLink(text, phoneDigits);

  function chooseLanguage(next: Language) {
    setLanguage(next);
    setText(buildReminderText({ name, balanceSen, language: next }));
  }

  return (
    <section aria-label="Reminder" className="flex flex-col gap-4 rounded-xl border border-zinc-600 p-4">
      <div className="flex flex-col gap-2">
        <p id={`${ids}-lang`} className="text-sm font-medium">
          Language
        </p>
        <div role="group" aria-labelledby={`${ids}-lang`} className="flex gap-2">
          {LANGUAGES.map((l) => (
            <button
              key={l.id}
              type="button"
              aria-pressed={language === l.id}
              onClick={() => chooseLanguage(l.id)}
              className={`${buttonClass} flex-1 ${
                language === l.id ? "border-violet-300 bg-violet-700 text-white" : "border-zinc-500"
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-zinc-300">Switching language writes a fresh draft and replaces any edits.</p>
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor={`${ids}-text`} className="text-sm font-medium">
          Message (you can edit it)
        </label>
        <textarea
          id={`${ids}-text`}
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={7}
          className="w-full rounded-lg border border-zinc-500 bg-transparent p-3 text-base"
        />
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor={`${ids}-phone`} className="text-sm font-medium">
          WhatsApp number (optional)
        </label>
        <input
          id={`${ids}-phone`}
          type="tel"
          inputMode="tel"
          autoComplete="off"
          placeholder="012-345 6789"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          aria-invalid={phoneBad}
          aria-describedby={`${ids}-phone-help`}
          className="min-h-11 w-full rounded-lg border border-zinc-500 bg-transparent px-3 text-base"
        />
        <p id={`${ids}-phone-help`} className={`text-xs ${phoneBad ? "text-red-300" : "text-zinc-300"}`}>
          {phoneBad
            ? "That number does not look right. Use digits like 012-345 6789."
            : "Without a number, WhatsApp opens with only the message and you pick the chat. The number is not saved."}
        </p>
      </div>

      <p className="text-sm text-zinc-200">
        WhatsApp opens with this message ready. You press send yourself. Ghost Debts never sends anything.
      </p>

      <div className="flex flex-col gap-2">
        {href ? (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className={`${buttonClass} border-violet-300 bg-violet-700 text-white`}
          >
            Open WhatsApp
          </a>
        ) : (
          <>
            <span
              role="link"
              aria-disabled="true"
              className={`${buttonClass} cursor-not-allowed border-zinc-600 opacity-50`}
            >
              Open WhatsApp
            </span>
            <p role="alert" className="text-sm text-red-300">
              {disabledReason}
            </p>
          </>
        )}
        <button type="button" onClick={onClose} className={`${buttonClass} border-zinc-500`}>
          Close
        </button>
      </div>
    </section>
  );
}
