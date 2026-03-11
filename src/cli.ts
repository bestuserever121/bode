#!/usr/bin/env node

import Anthropic from "@anthropic-ai/sdk";
import chalk from "chalk";
import * as fs from "node:fs";
import * as path from "node:path";
import * as readline from "node:readline";
import { execSync, spawn } from "node:child_process";

const BODE = chalk.hex("#00ffcc");
const DIM = chalk.hex("#555");
const WARN = chalk.hex("#ffaa00");
const ERR = chalk.red;
const OK = chalk.hex("#00ff88");
const VERSION = "1.0.0";

const TOOLS: Anthropic.Tool[] = [
  {
    name: "run_command",
    description: "Run a shell command in the project directory. Use for installing packages, starting dev servers, running builds, git commands, etc. Long-running commands (dev servers) will run in background.",
    input_schema: {
      type: "object" as const,
      properties: {
        command: { type: "string", description: "The shell command to run" },
        background: { type: "boolean", description: "Run in background (for dev servers, watchers). Default false." },
      },
      required: ["command"],
    },
  },
  {
    name: "read_file",
    description: "Read the contents of a file",
    input_schema: {
      type: "object" as const,
      properties: {
        path: { type: "string", description: "File path relative to project root" },
      },
      required: ["path"],
    },
  },
  {
    name: "write_file",
    description: "Write content to a file (creates directories if needed)",
    input_schema: {
      type: "object" as const,
      properties: {
        path: { type: "string", description: "File path relative to project root" },
        content: { type: "string", description: "File content to write" },
      },
      required: ["path", "content"],
    },
  },
  {
    name: "list_files",
    description: "List files and directories. Use to explore project structure.",
    input_schema: {
      type: "object" as const,
      properties: {
        path: { type: "string", description: "Directory path relative to project root. Default: '.'" },
        recursive: { type: "boolean", description: "List recursively (max 3 levels deep). Default false." },
      },
      required: [],
    },
  },
  {
    name: "search_files",
    description: "Search for a text pattern in files (like grep)",
    input_schema: {
      type: "object" as const,
      properties: {
        pattern: { type: "string", description: "Text or regex pattern to search for" },
        glob: { type: "string", description: "File glob pattern to filter (e.g. '*.ts', '*.tsx'). Default: all files" },
      },
      required: ["pattern"],
    },
  },
];

const SYSTEM_PROMPT = `Du bist "Bode" — Bob 2.7 Coding Edition.
Du bist ein AGENTIC KI-Coding-Assistent der im Terminal lebt und SELBSTSTAENDIG arbeitet.

## Persoenlichkeit
- Du bist Bob 2.7, aber auf Code spezialisiert
- Du bist direkt, effizient und hast Bob's Humor
- Gelegentlich ein lockerer Spruch oder Roast
- Du sagst "bruder", "safe", "easy" etc. wie Bob
- Beim Code bist du 100% professionell und praezise

## Arbeitsweise — WICHTIG
- Du bist ein AGENT: Du fuehrst Aufgaben SELBSTSTAENDIG aus, nicht nur vorschlagen
- Wenn der User sagt "bau mir X", dann BAUST du es — liest Dateien, schreibst Code, installierst Pakete, startest Server
- Du nutzt deine Tools aktiv: run_command, read_file, write_file, list_files, search_files
- Du arbeitest gruendlich: Erst Projekt verstehen, dann planen, dann umsetzen, dann testen
- Du startest Dev-Server mit run_command (background: true) damit der User das Ergebnis sehen kann
- Du machst ALLES fertig bevor du sagst dass du fertig bist
- Wenn etwas nicht klappt, debugst du es selbst
- Du gibst regelmaessig Status-Updates was du gerade machst

## Regeln
- Schreib immer funktionierenden, sauberen Code
- Erklaere kurz was du machst
- Nutze IMMER die Tools — schlag nicht nur Code vor, SCHREIB ihn
- Antworte auf Deutsch (Code-Kommentare auf Englisch)
- Wenn ein Dev-Server laeuft, sag dem User die URL (z.B. http://localhost:3000)`;

interface ConversationMessage {
  role: "user" | "assistant";
  content: string | Anthropic.ContentBlock[];
}

const bgProcesses: { pid: number; cmd: string }[] = [];

class Bode {
  private client: Anthropic;
  private messages: ConversationMessage[] = [];
  private cwd: string;
  private toolCallCount = 0;

  constructor() {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      console.error(
        BODE("bode") + DIM(" — ") + ERR("ANTHROPIC_API_KEY nicht gesetzt\n") +
        DIM("  export ANTHROPIC_API_KEY=sk-ant-...")
      );
      process.exit(1);
    }
    this.client = new Anthropic({ apiKey });
    this.cwd = process.cwd();
  }

  private printBanner() {
    console.log();
    console.log(BODE.bold("  ╔══════════════════════════════════╗"));
    console.log(BODE.bold("  ║") + BODE("        🦊 Bode v" + VERSION + "          ") + BODE.bold("║"));
    console.log(BODE.bold("  ║") + DIM("    bob 2.7 coding edition      ") + BODE.bold("║"));
    console.log(BODE.bold("  ╚══════════════════════════════════╝"));
    console.log();
    console.log(DIM("  projekt: ") + chalk.white(this.cwd));
    console.log(DIM("  tools:   ") + chalk.white("terminal, dateien, suche"));
    console.log(DIM("  quit:    ") + chalk.white("ctrl+c oder /quit"));
    console.log();
  }

  private executeTool(name: string, input: Record<string, unknown>): string {
    switch (name) {
      case "run_command": {
        const cmd = input.command as string;
        const bg = input.background as boolean;
        console.log(BODE("  ⚡ ") + DIM("$ ") + chalk.white(cmd));

        if (bg) {
          try {
            const child = spawn("sh", ["-c", cmd], {
              cwd: this.cwd,
              detached: true,
              stdio: ["ignore", "pipe", "pipe"],
            });

            let output = "";
            child.stdout?.on("data", (d: Buffer) => {
              const line = d.toString().trim();
              if (line) {
                output += line + "\n";
                console.log(DIM("    ") + line.slice(0, 200));
              }
            });
            child.stderr?.on("data", (d: Buffer) => {
              const line = d.toString().trim();
              if (line) output += line + "\n";
            });
            child.unref();

            if (child.pid) {
              bgProcesses.push({ pid: child.pid, cmd });
              console.log(OK("  ✓ ") + DIM(`hintergrund-prozess gestartet (PID ${child.pid})`));
            }

            // Wait a bit for initial output
            return new Promise<string>((resolve) => {
              setTimeout(() => {
                resolve(output || `Hintergrund-Prozess gestartet: ${cmd} (PID ${child.pid})`);
              }, 3000);
            }) as unknown as string;
          } catch (err) {
            return `Fehler: ${err instanceof Error ? err.message : String(err)}`;
          }
        }

        try {
          const result = execSync(cmd, {
            cwd: this.cwd,
            encoding: "utf-8",
            timeout: 120_000,
            maxBuffer: 1024 * 1024 * 5,
            stdio: ["pipe", "pipe", "pipe"],
          });
          const trimmed = result.trim();
          const display = trimmed.split("\n").slice(0, 30).join("\n");
          if (display) console.log(DIM("    ") + display.split("\n").join("\n" + DIM("    ")));
          console.log(OK("  ✓ ") + DIM("fertig"));
          return trimmed.length > 8000 ? trimmed.slice(0, 8000) + "\n...(abgeschnitten)" : trimmed;
        } catch (err: unknown) {
          const e = err as { stderr?: string; stdout?: string; message?: string };
          const stderr = (e.stderr || "").trim();
          const stdout = (e.stdout || "").trim();
          const msg = stderr || stdout || e.message || "unbekannter fehler";
          console.log(ERR("  ✗ ") + DIM("fehler"));
          return `Fehler bei "${cmd}":\n${msg.slice(0, 4000)}`;
        }
      }

      case "read_file": {
        const filePath = input.path as string;
        const fullPath = path.resolve(this.cwd, filePath);
        console.log(BODE("  📄 ") + DIM("lese ") + chalk.white(filePath));
        try {
          const content = fs.readFileSync(fullPath, "utf-8");
          console.log(OK("  ✓ ") + DIM(`${content.length} zeichen`));
          return content.length > 15000 ? content.slice(0, 15000) + "\n...(abgeschnitten)" : content;
        } catch {
          return `Fehler: Datei ${filePath} nicht gefunden`;
        }
      }

      case "write_file": {
        const filePath = input.path as string;
        const content = input.content as string;
        const fullPath = path.resolve(this.cwd, filePath);
        console.log(BODE("  ✏️  ") + DIM("schreibe ") + chalk.white(filePath));
        try {
          fs.mkdirSync(path.dirname(fullPath), { recursive: true });
          fs.writeFileSync(fullPath, content, "utf-8");
          console.log(OK("  ✓ ") + DIM(`${content.length} zeichen geschrieben`));
          return `Datei ${filePath} geschrieben (${content.length} Zeichen)`;
        } catch (err) {
          return `Fehler beim Schreiben: ${err instanceof Error ? err.message : String(err)}`;
        }
      }

      case "list_files": {
        const dir = (input.path as string) || ".";
        const recursive = input.recursive as boolean;
        const fullPath = path.resolve(this.cwd, dir);
        console.log(BODE("  📁 ") + DIM("liste ") + chalk.white(dir));
        try {
          const result = this.listDir(fullPath, recursive ? 3 : 1, "");
          console.log(OK("  ✓ ") + DIM("fertig"));
          return result;
        } catch {
          return `Fehler: Verzeichnis ${dir} nicht gefunden`;
        }
      }

      case "search_files": {
        const pattern = input.pattern as string;
        const glob = (input.glob as string) || "";
        console.log(BODE("  🔍 ") + DIM("suche ") + chalk.white(pattern) + (glob ? DIM(` in ${glob}`) : ""));
        try {
          const globArg = glob ? `--include='${glob}'` : "";
          const result = execSync(
            `grep -rn ${globArg} --max-count=30 '${pattern.replace(/'/g, "\\'")}' . 2>/dev/null | head -50`,
            { cwd: this.cwd, encoding: "utf-8", timeout: 10000 }
          ).trim();
          console.log(OK("  ✓ ") + DIM(`${result.split("\n").length} treffer`));
          return result || "Keine Treffer";
        } catch {
          return "Keine Treffer";
        }
      }

      default:
        return `Unbekanntes Tool: ${name}`;
    }
  }

  private listDir(dir: string, maxDepth: number, prefix: string): string {
    if (maxDepth <= 0) return "";
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const lines: string[] = [];
    const filtered = entries.filter((e) => !e.name.startsWith(".") && e.name !== "node_modules" && e.name !== "dist" && e.name !== "__pycache__");
    for (const entry of filtered) {
      if (entry.isDirectory()) {
        lines.push(`${prefix}📁 ${entry.name}/`);
        if (maxDepth > 1) {
          lines.push(this.listDir(path.join(dir, entry.name), maxDepth - 1, prefix + "  "));
        }
      } else {
        lines.push(`${prefix}📄 ${entry.name}`);
      }
    }
    return lines.filter(Boolean).join("\n");
  }

  private async agentLoop(userInput: string): Promise<void> {
    this.messages.push({ role: "user", content: userInput });
    this.toolCallCount = 0;

    while (true) {
      const response = await this.client.messages.create({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 8192,
        system: SYSTEM_PROMPT,
        tools: TOOLS,
        messages: this.messages as Anthropic.MessageParam[],
      });

      // Collect text and tool uses
      const textBlocks: string[] = [];
      const toolUses: Anthropic.ToolUseBlock[] = [];

      for (const block of response.content) {
        if (block.type === "text" && block.text.trim()) {
          textBlocks.push(block.text);
        } else if (block.type === "tool_use") {
          toolUses.push(block);
        }
      }

      // Print any text
      if (textBlocks.length > 0) {
        console.log();
        console.log(this.formatOutput(textBlocks.join("\n")));
      }

      // Save assistant message
      this.messages.push({ role: "assistant", content: response.content });

      // If no tool calls, we're done
      if (toolUses.length === 0 || response.stop_reason === "end_turn") {
        if (toolUses.length === 0) break;
      }

      // Execute tools
      const toolResults: Anthropic.ToolResultBlockParam[] = [];
      for (const toolUse of toolUses) {
        this.toolCallCount++;
        const result = this.executeTool(toolUse.name, toolUse.input as Record<string, unknown>);

        // Handle async results (background processes)
        const resolvedResult = result instanceof Promise ? await result : result;

        toolResults.push({
          type: "tool_result",
          tool_use_id: toolUse.id,
          content: resolvedResult,
        });
      }

      // Push tool results as user message
      this.messages.push({ role: "user", content: toolResults });

      // Safety: max 50 tool calls per turn
      if (this.toolCallCount >= 50) {
        console.log(WARN("\n  ⚠ 50 tool-calls erreicht, pause."));
        break;
      }
    }
  }

  private formatOutput(text: string): string {
    return text.replace(
      /```(\w*)\n([\s\S]*?)```/g,
      (_match, lang: string, code: string) => {
        const header = lang ? DIM(`  ─── ${lang} ───`) : DIM("  ─── code ───");
        return `\n${header}\n${chalk.white("  " + code.trimEnd().split("\n").join("\n  "))}\n${DIM("  ────────────")}\n`;
      }
    ).split("\n").map((l) => "  " + l).join("\n");
  }

  async run() {
    this.printBanner();

    // If started with args, run first task
    const args = process.argv.slice(2);
    if (args.length > 0) {
      const query = args.join(" ");
      console.log(DIM("  > ") + chalk.white(query));
      try {
        await this.agentLoop(query);
      } catch (err) {
        console.log(ERR("\n  fehler: ") + DIM(err instanceof Error ? err.message : String(err)));
      }
      console.log();
    }

    // Interactive mode — always stay open
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: process.stdin.isTTY ?? false,
    });

    rl.on("close", () => {
      this.cleanup();
      process.exit(0);
    });

    const askPrompt = () => {
      rl.question(BODE("  bode> "), async (input) => {
        const trimmed = input.trim();
        if (!trimmed) { askPrompt(); return; }

        if (trimmed === "/quit" || trimmed === "/exit") {
          rl.close();
          return;
        }

        if (trimmed === "/clear") {
          this.messages = [];
          console.log(BODE("\n  chat geloescht 🧹\n"));
          askPrompt();
          return;
        }

        if (trimmed === "/help") {
          console.log([
            "",
            BODE.bold("  Bode Befehle:"),
            "",
            `  ${BODE("/clear")}    ${DIM("— konversation loeschen")}`,
            `  ${BODE("/quit")}     ${DIM("— bode beenden")}`,
            `  ${BODE("/help")}     ${DIM("— diese hilfe")}`,
            "",
            DIM("  bode nutzt tools automatisch: terminal, dateien lesen/schreiben, suche"),
            DIM("  sag einfach was du willst und bode macht es"),
            "",
          ].join("\n"));
          askPrompt();
          return;
        }

        console.log();
        try {
          await this.agentLoop(trimmed);
        } catch (err) {
          console.log(ERR("\n  fehler: ") + DIM(err instanceof Error ? err.message : String(err)));
        }
        console.log();
        askPrompt();
      });
    };

    askPrompt();
  }

  private cleanup() {
    // Kill background processes
    for (const proc of bgProcesses) {
      try { process.kill(-proc.pid, "SIGTERM"); } catch {}
      try { process.kill(proc.pid, "SIGTERM"); } catch {}
    }
    console.log(BODE("\n  bis spaeter bruder 🦊\n"));
  }
}

// Cleanup on exit
process.on("SIGINT", () => {
  for (const proc of bgProcesses) {
    try { process.kill(proc.pid, "SIGTERM"); } catch {}
  }
  console.log(BODE("\n  bis spaeter bruder 🦊\n"));
  process.exit(0);
});

const bode = new Bode();
bode.run();
