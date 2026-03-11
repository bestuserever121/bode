#!/usr/bin/env node

import Anthropic from "@anthropic-ai/sdk";
import chalk from "chalk";
import ora from "ora";
import * as fs from "node:fs";
import * as path from "node:path";
import * as readline from "node:readline";

const BODE_COLOR = chalk.hex("#00ffcc");
const DIM = chalk.hex("#555");
const VERSION = "1.0.0";

const SYSTEM_PROMPT = `Du bist "Bode" — Bob 2.7 Coding Edition.
Du bist ein KI-Coding-Assistent der im Terminal lebt.

## Persoenlichkeit
- Du bist Bob 2.7, aber auf Code spezialisiert
- Du bist direkt, effizient und hast Bob's Humor
- Kurze, praezise Antworten — kein Gelaber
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

interface Message {
  role: "user" | "assistant";
  content: string;
}

class Bode {
  private client: Anthropic;
  private messages: Message[] = [];
  private cwd: string;

  constructor() {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      console.error(
        BODE_COLOR("bode") +
          DIM(" — ") +
          chalk.red("ANTHROPIC_API_KEY nicht gesetzt\n") +
          DIM("  export ANTHROPIC_API_KEY=sk-ant-...")
      );
      process.exit(1);
    }
    this.client = new Anthropic({ apiKey });
    this.cwd = process.cwd();
  }

  private printBanner() {
    console.log();
    console.log(BODE_COLOR.bold("  ╔══════════════════════════════╗"));
    console.log(BODE_COLOR.bold("  ║") + BODE_COLOR("       🦊 Bode v" + VERSION + "        ") + BODE_COLOR.bold("║"));
    console.log(BODE_COLOR.bold("  ║") + DIM("   bob 2.7 coding edition    ") + BODE_COLOR.bold("║"));
    console.log(BODE_COLOR.bold("  ╚══════════════════════════════╝"));
    console.log();
    console.log(DIM("  projekt: ") + chalk.white(this.cwd));
    console.log(DIM("  befehle: ") + chalk.white("/help /clear /files /quit"));
    console.log();
  }

  private async chat(input: string): Promise<string> {
    // Handle special commands
    if (input.startsWith("/")) {
      return this.handleCommand(input);
    }

    // Check for file references and auto-include context
    const fileContext = this.extractFileContext(input);
    const fullInput = fileContext ? `${input}\n\n---\nDatei-Inhalt:\n${fileContext}` : input;

    this.messages.push({ role: "user", content: fullInput });

    const spinner = ora({
      text: DIM("bob denkt nach..."),
      color: "cyan",
    }).start();

    try {
      const response = await this.client.messages.create({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 4096,
        system: SYSTEM_PROMPT,
        messages: this.messages,
      });

      spinner.stop();

      const text =
        response.content[0].type === "text" ? response.content[0].text : "";
      this.messages.push({ role: "assistant", content: text });

      return text;
    } catch (err) {
      spinner.stop();
      const msg = err instanceof Error ? err.message : "unbekannter fehler";
      return chalk.red(`fehler: ${msg}`);
    }
  }

  private handleCommand(input: string): string {
    const cmd = input.trim().toLowerCase();

    if (cmd === "/help") {
      return [
        BODE_COLOR.bold("Bode Befehle:"),
        "",
        `  ${BODE_COLOR("/help")}     ${DIM("— diese hilfe")}`,
        `  ${BODE_COLOR("/clear")}    ${DIM("— chat-verlauf loeschen")}`,
        `  ${BODE_COLOR("/files")}    ${DIM("— dateien im aktuellen ordner")}`,
        `  ${BODE_COLOR("/read")} ${chalk.white("<datei>")} ${DIM("— datei lesen und als kontext hinzufuegen")}`,
        `  ${BODE_COLOR("/quit")}     ${DIM("— bode beenden")}`,
        "",
        DIM("tipp: erwaehne dateinamen im chat und bode liest sie automatisch"),
      ].join("\n");
    }

    if (cmd === "/clear") {
      this.messages = [];
      return BODE_COLOR("chat geloescht. frischer start bruder");
    }

    if (cmd === "/files") {
      try {
        const files = fs.readdirSync(this.cwd, { withFileTypes: true });
        const list = files
          .map((f) => {
            const icon = f.isDirectory() ? "📁" : "📄";
            const name = f.isDirectory() ? BODE_COLOR(f.name + "/") : chalk.white(f.name);
            return `  ${icon} ${name}`;
          })
          .join("\n");
        return `${DIM(this.cwd)}\n\n${list}`;
      } catch {
        return chalk.red("konnte ordner nicht lesen");
      }
    }

    if (cmd.startsWith("/read ")) {
      const filePath = cmd.slice(6).trim();
      const fullPath = path.resolve(this.cwd, filePath);
      try {
        const content = fs.readFileSync(fullPath, "utf-8");
        const truncated = content.length > 10000 ? content.slice(0, 10000) + "\n...(abgeschnitten)" : content;
        this.messages.push({
          role: "user",
          content: `Ich habe die Datei ${filePath} gelesen:\n\`\`\`\n${truncated}\n\`\`\``,
        });
        return BODE_COLOR(`${filePath} gelesen (${content.length} zeichen). bob hat's im kopf`);
      } catch {
        return chalk.red(`konnte ${filePath} nicht lesen`);
      }
    }

    if (cmd === "/quit" || cmd === "/exit") {
      console.log(BODE_COLOR("\nbis spaeter bruder 🦊\n"));
      process.exit(0);
    }

    return DIM(`unbekannter befehl: ${cmd}. versuch /help`);
  }

  private extractFileContext(input: string): string | null {
    // Look for file references like "schau dir index.ts an" or "lies package.json"
    const filePatterns = input.match(
      /(?:(?:schau|lies|zeig|check|open|read)\s+(?:dir\s+)?)?(\S+\.(?:ts|tsx|js|jsx|json|py|rs|go|md|css|html|yaml|yml|toml|sh|env))/gi
    );

    if (!filePatterns) return null;

    const contexts: string[] = [];
    for (const match of filePatterns) {
      const fileName = match.replace(/^(?:schau|lies|zeig|check|open|read)\s+(?:dir\s+)?/i, "").trim();
      const fullPath = path.resolve(this.cwd, fileName);
      try {
        const content = fs.readFileSync(fullPath, "utf-8");
        const truncated = content.length > 5000 ? content.slice(0, 5000) + "\n..." : content;
        contexts.push(`### ${fileName}\n\`\`\`\n${truncated}\n\`\`\``);
      } catch {
        // File not found, skip
      }
    }

    return contexts.length > 0 ? contexts.join("\n\n") : null;
  }

  private formatOutput(text: string): string {
    // Highlight code blocks
    return text.replace(
      /```(\w*)\n([\s\S]*?)```/g,
      (_match, lang: string, code: string) => {
        const header = lang ? DIM(`─── ${lang} ───`) : DIM("─── code ───");
        return `\n${header}\n${chalk.white(code.trimEnd())}\n${DIM("────────────")}\n`;
      }
    );
  }

  async run() {
    this.printBanner();

    // Check for one-shot mode: bode "build me a todo app"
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

    // Interactive mode
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });

    const prompt = () => {
      rl.question(BODE_COLOR("  bode> "), async (input) => {
        const trimmed = input.trim();
        if (!trimmed) {
          prompt();
          return;
        }

        if (trimmed === "/quit" || trimmed === "/exit") {
          console.log(BODE_COLOR("\nbis spaeter bruder 🦊\n"));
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
}

const bode = new Bode();
bode.run();
