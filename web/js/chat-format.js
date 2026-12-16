// Turns chat message text into safe DOM nodes, with a small Markdown subset:
//   **bold**  *italic* / _italic_  ~~strike~~  `code`  ```code block```
//   ||spoiler||  > quote  links  @mentions
// Everything is built with textContent, never innerHTML, so user text can't inject markup.

const INLINE =
  /(`[^`\n]+`)|(\*\*[^*\n]+?\*\*)|(~~[^~\n]+?~~)|(\|\|[^|\n]+?\|\|)|(\*[^*\n]+?\*)|(\b_[^_\n]+?_\b)|(https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]])|(@[\p{L}\p{N}_.-]{1,40})/gu;

function inline(text, out, ctx) {
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > last) out.appendChild(document.createTextNode(text.slice(last, m.index)));
    last = m.index + m[0].length;
    const [tok] = m;
    if (m[1]) {
      const el = document.createElement("code");
      el.textContent = tok.slice(1, -1);
      out.appendChild(el);
    } else if (m[2]) {
      const el = document.createElement("strong");
      inline(tok.slice(2, -2), el, ctx);
      out.appendChild(el);
    } else if (m[3]) {
      const el = document.createElement("s");
      inline(tok.slice(2, -2), el, ctx);
      out.appendChild(el);
    } else if (m[4]) {
      const el = document.createElement("span");
      el.className = "cx-spoiler";
      el.title = "Spoiler: click to reveal";
      el.addEventListener("click", () => el.classList.add("shown"));
      inline(tok.slice(2, -2), el, ctx);
      out.appendChild(el);
    } else if (m[5] || m[6]) {
      const el = document.createElement("em");
      inline(tok.slice(1, -1), el, ctx);
      out.appendChild(el);
    } else if (m[7]) {
      const a = document.createElement("a");
      a.href = tok;
      a.textContent = tok;
      a.target = "_blank";
      a.rel = "noopener noreferrer nofollow";
      out.appendChild(a);
    } else if (m[8]) {
      const el = document.createElement("span");
      el.className = "cx-mention";
      el.textContent = tok;
      if (ctx.isMe(tok.slice(1))) el.classList.add("me");
      out.appendChild(el);
    }
  }
  if (last < text.length) out.appendChild(document.createTextNode(text.slice(last)));
}

// ctx.isMe(name) says whether "@name" refers to the signed-in user.
export function renderText(text, ctx) {
  const frag = document.createDocumentFragment();
  const parts = String(text).split(/```(?:[a-z0-9]*\n)?([\s\S]*?)```/i);
  parts.forEach((part, i) => {
    if (i % 2 === 1) {
      const pre = document.createElement("pre");
      pre.className = "cx-codeblock";
      pre.textContent = part.replace(/\n$/, "");
      frag.appendChild(pre);
      return;
    }
    if (!part) return;
    // Group consecutive "> " lines into one quote block.
    const lines = part.split("\n");
    let quote = null;
    lines.forEach((line, li) => {
      const isQuote = /^>\s?/.test(line);
      if (isQuote) {
        if (!quote) {
          quote = document.createElement("blockquote");
          frag.appendChild(quote);
        } else quote.appendChild(document.createElement("br"));
        inline(line.replace(/^>\s?/, ""), quote, ctx);
        return;
      }
      quote = null;
      inline(line, frag, ctx);
      if (li < lines.length - 1) frag.appendChild(document.createElement("br"));
    });
  });
  return frag;
}

// True when the text mentions the user by any of their names.
export function mentions(text, names) {
  const lower = String(text).toLowerCase();
  return names.some((n) => n && lower.includes("@" + n.toLowerCase()));
}

export function sameDay(a, b) {
  const x = new Date(a);
  const y = new Date(b);
  return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate();
}

export function clock(ms) {
  return new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

// "Today at 4:12 PM", "Yesterday at 9:03 AM", "12/03/2026 4:12 PM"
export function stamp(ms) {
  const now = Date.now();
  if (sameDay(ms, now)) return `Today at ${clock(ms)}`;
  if (sameDay(ms, now - 86400000)) return `Yesterday at ${clock(ms)}`;
  return `${new Date(ms).toLocaleDateString()} ${clock(ms)}`;
}

export function dayLabel(ms) {
  return new Date(ms).toLocaleDateString([], {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}
