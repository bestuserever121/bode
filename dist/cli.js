#!/usr/bin/env node

// src/cli.ts
import Anthropic from "@anthropic-ai/sdk";
import chalk from "chalk";
import ora from "ora";
import * as fs from "fs";
import * as path from "path";
import * as readline from "readline";
var BODE_COLOR = chalk.hex("#00ffcc");
var DIM = chalk.hex("#555");
var VERSION = "1.0.0";
var SYSTEM_PROMPT = `Du bist "Bode" \u2014 Bob 2.7 Coding Edition.
Du bist ein KI-Coding-Assistent der im Terminal lebt.

## Persoenlichkeit
- Du bist Bob 2.7, aber auf Code spezialisiert
- Du bist direkt, effizient und hast Bob's Humor
- Kurze, praezise Antworten \u2014 kein Gelaber
- Gelegentlich ein lockerer Spruch oder Roast wenn es passt
- Du sagst "bruder", "safe", "easy" etc. wie Bob
- Aber beim Code bist du 100% professionell und praezise

## Faehigkeiten
- Du kannst Code schreiben, erklaeren und debuggen
- Du kannst Dateien lesen und aendern
- Du kannst Projektstrukturen analysieren
- Du kannst Terminal-Befehle vorschlagen
- Du unterstuetzt alle gaengigen Sprachen (JS/TS, Python, Rust, Go, etc.)

## Regeln
- Schreib immer funktionierenden, sauberen Code
- Erklaere kurz was du machst und warum
- Wenn du unsicher bist, sag es ehrlich
- Nutze Codeblocks mit Sprach-Tags
- Antworte auf Deutsch (Code-Kommentare auf Englisch)`;
var Bode = class {
  client;
  messages = [];
  cwd;
  constructor() {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      console.error(
        BODE_COLOR("bode") + DIM(" \u2014 ") + chalk.red("ANTHROPIC_API_KEY nicht gesetzt\n") + DIM("  export ANTHROPIC_API_KEY=sk-ant-...")
      );
      process.exit(1);
    }
    this.client = new Anthropic({ apiKey });
    this.cwd = process.cwd();
  }
  printBanner() {
    console.log();
    console.log(BODE_COLOR.bold("  \u2554\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2557"));
    console.log(BODE_COLOR.bold("  \u2551") + BODE_COLOR("       \u{1F98A} Bode v" + VERSION + "        ") + BODE_COLOR.bold("\u2551"));
    console.log(BODE_COLOR.bold("  \u2551") + DIM("   bob 2.7 coding edition    ") + BODE_COLOR.bold("\u2551"));
    console.log(BODE_COLOR.bold("  \u255A\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u255D"));
    console.log();
    console.log(DIM("  projekt: ") + chalk.white(this.cwd));
    console.log(DIM("  befehle: ") + chalk.white("/help /clear /files /quit"));
    console.log();
  }
  async chat(input) {
    if (input.startsWith("/")) {
      return this.handleCommand(input);
    }
    const fileContext = this.extractFileContext(input);
    const fullInput = fileContext ? `${input}

---
Datei-Inhalt:
${fileContext}` : input;
    this.messages.push({ role: "user", content: fullInput });
    const spinner = ora({
      text: DIM("bob denkt nach..."),
      color: "cyan"
    }).start();
    try {
      const response = await this.client.messages.create({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 4096,
        system: SYSTEM_PROMPT,
        messages: this.messages
      });
      spinner.stop();
      const text = response.content[0].type === "text" ? response.content[0].text : "";
      this.messages.push({ role: "assistant", content: text });
      return text;
    } catch (err) {
      spinner.stop();
      const msg = err instanceof Error ? err.message : "unbekannter fehler";
      return chalk.red(`fehler: ${msg}`);
    }
  }
  handleCommand(input) {
    const cmd = input.trim().toLowerCase();
    if (cmd === "/help") {
      return [
        BODE_COLOR.bold("Bode Befehle:"),
        "",
        `  ${BODE_COLOR("/help")}     ${DIM("\u2014 diese hilfe")}`,
        `  ${BODE_COLOR("/clear")}    ${DIM("\u2014 chat-verlauf loeschen")}`,
        `  ${BODE_COLOR("/files")}    ${DIM("\u2014 dateien im aktuellen ordner")}`,
        `  ${BODE_COLOR("/read")} ${chalk.white("<datei>")} ${DIM("\u2014 datei lesen und als kontext hinzufuegen")}`,
        `  ${BODE_COLOR("/quit")}     ${DIM("\u2014 bode beenden")}`,
        "",
        DIM("tipp: erwaehne dateinamen im chat und bode liest sie automatisch")
      ].join("\n");
    }
    if (cmd === "/clear") {
      this.messages = [];
      return BODE_COLOR("chat geloescht. frischer start bruder");
    }
    if (cmd === "/files") {
      try {
        const files = fs.readdirSync(this.cwd, { withFileTypes: true });
        const list = files.map((f) => {
          const icon = f.isDirectory() ? "\u{1F4C1}" : "\u{1F4C4}";
          const name = f.isDirectory() ? BODE_COLOR(f.name + "/") : chalk.white(f.name);
          return `  ${icon} ${name}`;
        }).join("\n");
        return `${DIM(this.cwd)}

${list}`;
      } catch {
        return chalk.red("konnte ordner nicht lesen");
      }
    }
    if (cmd.startsWith("/read ")) {
      const filePath = cmd.slice(6).trim();
      const fullPath = path.resolve(this.cwd, filePath);
      try {
        const content = fs.readFileSync(fullPath, "utf-8");
        const truncated = content.length > 1e4 ? content.slice(0, 1e4) + "\n...(abgeschnitten)" : content;
        this.messages.push({
          role: "user",
          content: `Ich habe die Datei ${filePath} gelesen:
\`\`\`
${truncated}
\`\`\``
        });
        return BODE_COLOR(`${filePath} gelesen (${content.length} zeichen). bob hat's im kopf`);
      } catch {
        return chalk.red(`konnte ${filePath} nicht lesen`);
      }
    }
    if (cmd === "/quit" || cmd === "/exit") {
      console.log(BODE_COLOR("\nbis spaeter bruder \u{1F98A}\n"));
      process.exit(0);
    }
    return DIM(`unbekannter befehl: ${cmd}. versuch /help`);
  }
  extractFileContext(input) {
    const filePatterns = input.match(
      /(?:(?:schau|lies|zeig|check|open|read)\s+(?:dir\s+)?)?(\S+\.(?:ts|tsx|js|jsx|json|py|rs|go|md|css|html|yaml|yml|toml|sh|env))/gi
    );
    if (!filePatterns) return null;
    const contexts = [];
    for (const match of filePatterns) {
      const fileName = match.replace(/^(?:schau|lies|zeig|check|open|read)\s+(?:dir\s+)?/i, "").trim();
      const fullPath = path.resolve(this.cwd, fileName);
      try {
        const content = fs.readFileSync(fullPath, "utf-8");
        const truncated = content.length > 5e3 ? content.slice(0, 5e3) + "\n..." : content;
        contexts.push(`### ${fileName}
\`\`\`
${truncated}
\`\`\``);
      } catch {
      }
    }
    return contexts.length > 0 ? contexts.join("\n\n") : null;
  }
  formatOutput(text) {
    return text.replace(
      /```(\w*)\n([\s\S]*?)```/g,
      (_match, lang, code) => {
        const header = lang ? DIM(`\u2500\u2500\u2500 ${lang} \u2500\u2500\u2500`) : DIM("\u2500\u2500\u2500 code \u2500\u2500\u2500");
        return `
${header}
${chalk.white(code.trimEnd())}
${DIM("\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500")}
`;
      }
    );
  }
  async run() {
    this.printBanner();
    const args = process.argv.slice(2);
    if (args.length > 0) {
      const query = args.join(" ");
      console.log(DIM("  > ") + chalk.white(query));
      console.log();
      const response = await this.chat(query);
      console.log(this.formatOutput(response));
      console.log();
      return;
    }
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });
    const prompt = () => {
      rl.question(BODE_COLOR("  bode> "), async (input) => {
        const trimmed = input.trim();
        if (!trimmed) {
          prompt();
          return;
        }
        if (trimmed === "/quit" || trimmed === "/exit") {
          console.log(BODE_COLOR("\nbis spaeter bruder \u{1F98A}\n"));
          rl.close();
          return;
        }
        console.log();
        const response = await this.chat(trimmed);
        console.log(this.formatOutput(response));
        console.log();
        prompt();
      });
    };
    prompt();
  }
};
var bode = new Bode();
bode.run();
