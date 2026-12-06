#!/usr/bin/env node
/**
 * Build The Black Paper page from docs/WHITEPAPER.md.
 *
 * Usage (from the repository root):
 *   node apps/site/scripts/build-black-paper.mjs
 *   npm run build:black-paper
 *
 * Writes apps/site/black-paper/index.html. That file is checked in so
 * GitHub Pages can serve it with no extra build step. Re-run this
 * script whenever the paper changes, then commit the updated HTML.
 *
 * Smoke textures: python3 apps/site/scripts/make-smoke.py
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const SOURCE = resolve(ROOT, "docs/WHITEPAPER.md");
const OUTPUT = resolve(ROOT, "apps/site/black-paper/index.html");
const DOCS_BLOB = "https://github.com/Kshot3000/Shade-Wallet/blob/main/docs/";
const SOURCE_HREF = "https://github.com/Kshot3000/Shade-Wallet/blob/main/docs/WHITEPAPER.md";

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function slugify(text) {
  return text
    .toLowerCase()
    .replace(/<[^>]+>/g, "")
    .replace(/&[a-z]+;/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function rewriteHref(href) {
  if (!href) return href;
  if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("#") || href.startsWith("/")) {
    return href;
  }
  return DOCS_BLOB + href.replace(/^\.\//, "");
}

function inline(text) {
  const out = [];
  let i = 0;
  while (i < text.length) {
    if (text.startsWith("`", i)) {
      const end = text.indexOf("`", i + 1);
      if (end !== -1) {
        out.push(`<code>${escapeHtml(text.slice(i + 1, end))}</code>`);
        i = end + 1;
        continue;
      }
    }
    if (text.startsWith("<http", i)) {
      const end = text.indexOf(">", i);
      if (end !== -1) {
        const url = text.slice(i + 1, end);
        out.push(`<a href="${escapeHtml(url)}">${escapeHtml(url)}</a>`);
        i = end + 1;
        continue;
      }
    }
    if (text[i] === "[") {
      const close = text.indexOf("]", i + 1);
      if (close !== -1 && text[close + 1] === "(") {
        const endParen = text.indexOf(")", close + 2);
        if (endParen !== -1) {
          const label = inline(text.slice(i + 1, close));
          const href = rewriteHref(text.slice(close + 2, endParen));
          out.push(`<a href="${escapeHtml(href)}">${label}</a>`);
          i = endParen + 1;
          continue;
        }
      }
    }
    if (text.startsWith("**", i)) {
      const end = text.indexOf("**", i + 2);
      if (end !== -1) {
        out.push(`<strong>${inline(text.slice(i + 2, end))}</strong>`);
        i = end + 2;
        continue;
      }
    }
    if (text[i] === "*" && text[i + 1] !== " ") {
      const end = text.indexOf("*", i + 1);
      if (end !== -1) {
        out.push(`<em>${inline(text.slice(i + 1, end))}</em>`);
        i = end + 1;
        continue;
      }
    }
    const next = text.slice(i).search(/(`|\*\*|\[|<http)/);
    const take = next === -1 ? text.length - i : next === 0 ? 1 : next;
    const chunk = text.slice(i, i + take);
    // Don't let a lone * for italics search eat plain asterisks mid-word poorly;
    // remaining text is escaped, then we still try * on the next loop if present.
    if (chunk.includes("*") && next !== 0) {
      out.push(renderWithItalic(chunk));
      i += take;
      continue;
    }
    out.push(escapeHtml(chunk));
    i += take;
  }
  return out.join("");
}

function renderWithItalic(chunk) {
  const parts = [];
  let i = 0;
  while (i < chunk.length) {
    if (chunk[i] === "*" && chunk[i + 1] && chunk[i + 1] !== " " && chunk[i + 1] !== "*") {
      const end = chunk.indexOf("*", i + 1);
      if (end !== -1) {
        parts.push(`<em>${escapeHtml(chunk.slice(i + 1, end))}</em>`);
        i = end + 1;
        continue;
      }
    }
    const next = chunk.indexOf("*", i);
    const end = next === -1 ? chunk.length : next;
    parts.push(escapeHtml(chunk.slice(i, end)));
    if (next === -1) break;
    if (end === i) {
      parts.push("*");
      i += 1;
    } else {
      i = end;
    }
  }
  return parts.join("");
}

function parseNodeToken(input) {
  const idMatch = input.match(/^([A-Za-z][A-Za-z0-9_]*)/);
  if (!idMatch) return null;
  const id = idMatch[1];
  let rest = input.slice(id.length);
  let text = id;
  let shape = "rect";
  if (rest.startsWith('["')) {
    const end = rest.indexOf('"]');
    if (end === -1) return null;
    text = rest.slice(2, end).replaceAll("<br/>", " ").replaceAll("<br>", " ");
    shape = "rect";
    rest = rest.slice(end + 2);
  } else if (rest.startsWith("[")) {
    const end = rest.indexOf("]");
    if (end === -1) return null;
    text = rest.slice(1, end).replaceAll("<br/>", " ").replaceAll("<br>", " ");
    shape = "rect";
    rest = rest.slice(end + 1);
  } else if (rest.startsWith("{")) {
    const end = rest.indexOf("}");
    if (end === -1) return null;
    text = rest.slice(1, end).replaceAll("<br/>", " ").replaceAll("<br>", " ");
    shape = "decision";
    rest = rest.slice(end + 1);
  }
  return { id, text, shape, rest };
}

function mermaidToHtml(source) {
  const lines = source
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const header = lines[0] ?? "";
  const dir = /flowchart\s+(\w+)/.exec(header)?.[1] ?? "TD";
  const clusters = [];
  const loose = [];
  const nodes = new Map();
  const edges = [];
  let current = null;

  const remember = (node, clusterId) => {
    const existing = nodes.get(node.id);
    if (!existing) {
      nodes.set(node.id, { ...node, cluster: clusterId });
    } else {
      if (node.text !== node.id) existing.text = node.text;
      if (node.shape && node.text !== node.id) existing.shape = node.shape;
      if (clusterId && !existing.cluster) existing.cluster = clusterId;
    }
  };

  for (const line of lines.slice(1)) {
    const sub = /^subgraph\s+(\w+)(?:\s+\["(.*)"\]|\s+"([^"]+)")?/.exec(line);
    if (sub) {
      current = { id: sub[1], title: sub[2] || sub[3] || sub[1], nodeIds: [] };
      clusters.push(current);
      continue;
    }
    if (line === "end") {
      current = null;
      continue;
    }
    const parts = line.split(/\s*-->\s*/);
    if (parts.length >= 2) {
      let previous = null;
      for (let p = 0; p < parts.length; p += 1) {
        let chunk = parts[p];
        let label = "";
        const labeled = /^\|([^|]+)\|(.*)$/.exec(chunk);
        if (labeled) {
          label = labeled[1];
          chunk = labeled[2].trim();
        }
        const node = parseNodeToken(chunk);
        if (!node) continue;
        remember(node, current?.id ?? null);
        if (current && !current.nodeIds.includes(node.id)) current.nodeIds.push(node.id);
        if (!current) loose.push(node.id);
        if (previous) edges.push({ from: previous, to: node.id, label });
        previous = node.id;
      }
      continue;
    }
    const node = parseNodeToken(line);
    if (node) {
      remember(node, current?.id ?? null);
      if (current && !current.nodeIds.includes(node.id)) current.nodeIds.push(node.id);
      if (!current) loose.push(node.id);
    }
  }

  const renderNode = (id) => {
    const node = nodes.get(id);
    if (!node) return "";
    const cls = node.shape === "decision" ? "decision" : "node";
    return `<p class="${cls}">${escapeHtml(node.text)}</p>`;
  };

  const edgesFrom = (ids) =>
    edges
      .filter((edge) => ids.includes(edge.from) && ids.includes(edge.to))
      .map((edge) => {
        const to = nodes.get(edge.to);
        const label = edge.label ? `<span class="edge">${escapeHtml(edge.label)}</span>` : `<span class="edge">then</span>`;
        return `${label}${renderNode(edge.to)}`;
      })
      .join("");

  if (clusters.length) {
    const body = clusters
      .map((cluster) => {
        const targets = [...new Set(edges.filter((e) => cluster.nodeIds.includes(e.to)).map((e) => e.to))];
        const sources = cluster.nodeIds.filter((id) => !targets.includes(id));
        const sourceHtml = sources.map(renderNode).join("");
        const mid = sources.length && targets.length
          ? `<span class="edge">${sources.length > 1 ? "then a zone score" : "then"}</span>`
          : "";
        const targetHtml = targets.map(renderNode).join("");
        const leftover = cluster.nodeIds
          .filter((id) => !sources.includes(id) && !targets.includes(id))
          .map(renderNode)
          .join("");
        return `<div class="cluster"><h3>${escapeHtml(cluster.title)}</h3><div class="flow">${sourceHtml}${mid}${targetHtml}${leftover}</div></div>`;
      })
      .join("");
    return `<figure class="diagram clusters">${body}</figure>`;
  }

  const order = [];
  const seen = new Set();
  const starts = [...nodes.keys()].filter((id) => !edges.some((e) => e.to === id));
  const walk = (id) => {
    if (seen.has(id)) return;
    seen.add(id);
    order.push(id);
    for (const edge of edges.filter((e) => e.from === id)) walk(edge.to);
  };
  for (const id of starts) walk(id);
  for (const id of nodes.keys()) walk(id);

  const isPhases = dir === "LR" || dir === "RL";
  const items = [];
  for (let i = 0; i < order.length; i += 1) {
    const id = order[i];
    if (i > 0) {
      const edge = edges.find((e) => e.to === id && order.includes(e.from));
      if (edge?.label) items.push(`<li class="edge">${escapeHtml(edge.label)}</li>`);
    }
    const node = nodes.get(id);
    items.push(`<li class="${node.shape === "decision" ? "decision" : "node"}">${escapeHtml(node.text)}</li>`);
  }
  return `<figure class="diagram ${isPhases ? "phases" : "steps"}"><ol class="flow">${items.join("")}</ol></figure>`;
}

function parseTable(lines, start) {
  const rows = [];
  let i = start;
  while (i < lines.length && lines[i].trim().startsWith("|")) {
    rows.push(lines[i]);
    i += 1;
  }
  const parseRow = (line) =>
    line
      .trim()
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((cell) => cell.trim());
  const header = parseRow(rows[0]);
  const bodyRows = rows.slice(1).filter((row) => !/^\s*\|?\s*:?-{3,}/.test(row));
  const thead = `<thead><tr>${header.map((cell) => `<th>${inline(cell)}</th>`).join("")}</tr></thead>`;
  const tbody = `<tbody>${bodyRows
    .map((row) => `<tr>${parseRow(row).map((cell) => `<td>${inline(cell)}</td>`).join("")}</tr>`)
    .join("")}</tbody>`;
  return { html: `<div class="table-wrap"><table>${thead}${tbody}</table></div>`, next: i };
}

function parseList(lines, start, bullet) {
  const items = [];
  let i = start;
  const re = bullet === "ol" ? /^\d+\.\s+(.*)$/ : /^[-*]\s+(.*)$/;
  while (i < lines.length) {
    const match = re.exec(lines[i]);
    if (!match) break;
    items.push(`<li>${inline(match[1])}</li>`);
    i += 1;
  }
  const tag = bullet === "ol" ? "ol" : "ul";
  return { html: `<${tag}>${items.join("")}</${tag}>`, next: i };
}

function renderMarkdown(markdown) {
  const lines = markdown.replaceAll("\r\n", "\n").split("\n");
  const out = [];
  let i = 0;
  let skippedTitle = false;
  const usedIds = new Set();

  const headingId = (text) => {
    let id = slugify(text);
    if (!id) id = "section";
    let unique = id;
    let n = 2;
    while (usedIds.has(unique)) {
      unique = `${id}-${n}`;
      n += 1;
    }
    usedIds.add(unique);
    return unique;
  };

  while (i < lines.length) {
    const line = lines[i];

    if (line.startsWith("```")) {
      const lang = line.slice(3).trim();
      const body = [];
      i += 1;
      while (i < lines.length && !lines[i].startsWith("```")) {
        body.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      if (lang === "mermaid") {
        out.push(mermaidToHtml(body.join("\n")));
      } else {
        out.push(`<pre><code>${escapeHtml(body.join("\n"))}</code></pre>`);
      }
      continue;
    }

    if (/^---+$/.test(line.trim())) {
      out.push("<hr>");
      i += 1;
      continue;
    }

    if (line.startsWith("|")) {
      const table = parseTable(lines, i);
      out.push(table.html);
      i = table.next;
      continue;
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      let level = heading[1].length;
      let title = heading[2].trim();
      if (level === 1 && !skippedTitle) {
        skippedTitle = true;
        title = "The Black Paper";
        out.push(`<p class="kicker">Shade Wallet · Preview testnet</p>`);
        out.push(`<h1 id="${headingId("the-black-paper")}">${escapeHtml(title)}</h1>`);
        i += 1;
        continue;
      }
      if (level === 1) level = 2;
      const id = headingId(title);
      out.push(`<h${level} id="${id}">${inline(title)}</h${level}>`);
      i += 1;
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      const list = parseList(lines, i, "ul");
      out.push(list.html);
      i = list.next;
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const list = parseList(lines, i, "ol");
      out.push(list.html);
      i = list.next;
      continue;
    }

    if (line.startsWith("> ")) {
      const quote = [];
      while (i < lines.length && lines[i].startsWith(">")) {
        quote.push(lines[i].replace(/^>\s?/, ""));
        i += 1;
      }
      const joined = quote.join(" ").trim();
      // The filename note is already represented by the page title.
      if (/Published on the Shade site as \*\*The Black Paper\*\*/.test(joined)) {
        continue;
      }
      out.push(`<blockquote><p>${inline(joined)}</p></blockquote>`);
      continue;
    }

    if (line.trim() === "") {
      i += 1;
      continue;
    }

    const para = [];
    while (i < lines.length && lines[i].trim() !== "" && !/^(#{1,6}\s+|```|---+\s*$|\||[-*]\s+|\d+\.\s+|> )/.test(lines[i])) {
      para.push(lines[i]);
      i += 1;
    }
    const html = para
      .map((part, idx) => {
        const text = part.replace(/ {2}$/, "");
        const br = part.endsWith("  ") && idx < para.length - 1 ? "<br>" : idx < para.length - 1 ? " " : "";
        return inline(text) + br;
      })
      .join("");
    const cls = /A crypto vault tied to a location you choose/.test(para.join(" ")) ? ' class="tagline"' : "";
    out.push(`<p${cls}>${html}</p>`);
  }

  return out.join("\n");
}

function template(article) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="The Black Paper — how Shade Wallet’s Location Vault works. A crypto vault tied to a location you choose. Midnight Preview testnet.">
  <meta name="color-scheme" content="dark">
  <title>The Black Paper | Shade Wallet</title>
  <link rel="icon" href="../../../design/shady.png" type="image/png">
  <link rel="stylesheet" href="black-paper.css">
</head>
<body>
  <div class="smoke" aria-hidden="true">
    <div class="smoke-layer a"></div>
    <div class="smoke-layer b"></div>
    <div class="smoke-layer c"></div>
    <div class="vignette"></div>
  </div>
  <a class="skip" href="#main">Skip to content</a>
  <header class="mast">
    <a href="../" class="brand"><span>SHADE</span> WALLET</a>
    <nav aria-label="Main navigation">
      <a href="../">Home</a>
      <a href="./" aria-current="page">The Black Paper</a>
      <a href="../#shade-zone">Shade Zone</a>
      <a href="../#security">Security</a>
      <a href="../#faq">FAQ</a>
    </nav>
    <label class="motion"><input type="checkbox" id="pause-smoke"> Pause smoke</label>
  </header>
  <main id="main" class="paper">
${article}
    <p class="source-note">Source: <a href="${SOURCE_HREF}">docs/WHITEPAPER.md</a>. This page is generated from that file.</p>
  </main>
  <footer class="site-foot">
    <a href="../" class="brand"><span>SHADE</span> WALLET</a>
    <p>@kshot9000</p>
    <p>Independent builder — not affiliated with the Midnight Foundation or IOG.</p>
    <p><a href="https://github.com/Kshot3000/Shade-Wallet">GitHub</a> · <a href="${SOURCE_HREF}">The Black Paper source</a></p>
  </footer>
  <script>
    (function () {
      var box = document.getElementById("pause-smoke");
      if (!box) return;
      box.addEventListener("change", function () {
        document.body.classList.toggle("is-paused", box.checked);
      });
    })();
  </script>
</body>
</html>
`;
}

const markdown = readFileSync(SOURCE, "utf8");
const html = template(renderMarkdown(markdown));
writeFileSync(OUTPUT, html);
console.log(`Wrote ${OUTPUT} (${html.length} bytes) from ${SOURCE}`);
