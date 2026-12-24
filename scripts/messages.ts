interface Message {
  message: string;
  placeholders?: Record<string, { content: string }>;
}

/**
 * Turns { key: "Hi $1" } into the format of chrome.i18n. Every $1 becomes a
 * named placeholder, because browsers treat a bare "$1" inside other text in
 * different ways.
 */
export function toChromeMessages(messages: Record<string, string>): Record<string, Message> {
  return Object.fromEntries(
    Object.entries(messages).map(([key, text]) => {
      const used = [...new Set(text.match(/\$[1-9]/g))];
      const message = text.replace(/\$([1-9])/g, '$$v$1$$');
      const placeholders = Object.fromEntries(used.map((name) => [`v${name[1]}`, { content: name }]));
      return [key, used.length > 0 ? { message, placeholders } : { message }];
    }),
  );
}
