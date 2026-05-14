/**
 * Phase 2 migration: lift the markdown Visual Direction from
 * agent_configs.creative-director.instructions into the new structured
 * brandbook.visualIdentity field.
 *
 * Idempotent: re-running with --force overwrites; default skips brandbooks
 * that already have a populated visualIdentity.photographyStyle.
 *
 * Usage:
 *   tsx scripts/migrate-visual-identity.ts          # migrate all active brandbooks (skip populated)
 *   tsx scripts/migrate-visual-identity.ts --force  # overwrite even if populated
 *   tsx scripts/migrate-visual-identity.ts --id ID  # target one brandbook
 */

import "dotenv/config";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq } from "drizzle-orm";
import { brandbookTable, agentConfigsTable } from "../shared/pg-schema";
import type { VisualIdentity, PaletteEntry } from "../shared/schema";

const FORCE = process.argv.includes("--force");
const ID_ARG_IDX = process.argv.indexOf("--id");
const TARGET_ID = ID_ARG_IDX > -1 ? process.argv[ID_ARG_IDX + 1] : undefined;

function extractSection(markdown: string, header: string): string {
  // Match "**Header:** content" or "## Header\ncontent"
  const inlineMatch = markdown.match(new RegExp(`\\*\\*${header}:?\\*\\*\\s*([^\\n]+(?:\\n(?!\\*\\*|##|$)[^\\n]+)*)`, "i"));
  if (inlineMatch) return inlineMatch[1].trim();

  const blockMatch = markdown.match(new RegExp(`##\\s+${header}\\s*\\n([\\s\\S]*?)(?=\\n##\\s|\\n\\*\\*|$)`, "i"));
  if (blockMatch) return blockMatch[1].trim();

  return "";
}

function extractListItems(markdown: string, header: string): string[] {
  const block = extractSection(markdown, header);
  if (!block) return [];
  return block
    .split("\n")
    .map((l) => l.replace(/^\s*[-*•]\s*/, "").trim())
    .filter(Boolean);
}

function buildPalette(colors: Record<string, string> | undefined): PaletteEntry[] {
  if (!colors || typeof colors !== "object") return [];
  const ROLE_HINTS: Record<string, string> = {
    primary: "primary brand color",
    secondary: "secondary brand color",
    accent: "highlight / call-to-action",
    background: "neutral background",
    text: "body text",
    success: "success state",
    warning: "warning state",
    error: "error state",
  };
  return Object.entries(colors)
    .filter(([, hex]) => typeof hex === "string" && /^#[0-9a-fA-F]{6}$/.test(hex))
    .map(([name, hex]) => ({
      name,
      hex: hex as string,
      role: ROLE_HINTS[name] ?? name,
    }));
}

function buildVisualIdentity(
  visualDirectionMd: string,
  colors: Record<string, string> | undefined,
): VisualIdentity {
  return {
    photographyStyle: extractSection(visualDirectionMd, "Photography Style"),
    colorMood: extractSection(visualDirectionMd, "Color Mood"),
    lighting: "",
    subjectGuidance: extractSection(visualDirectionMd, "Brand Visual Identity"),
    composition: { square: "", portrait: "", story: "", landscape: "" },
    palette: buildPalette(colors),
    doList: [],
    dontList: extractListItems(visualDirectionMd, "Visual Don'ts"),
  };
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");

  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const db = drizzle({ client: pool });

  // Pull the source markdown from creative-director's agent_configs row
  const [creativeDirector] = await db
    .select()
    .from(agentConfigsTable)
    .where(eq(agentConfigsTable.agentId, "creative-director"))
    .limit(1);

  if (!creativeDirector?.instructions) {
    console.log("No creative-director instructions found — nothing to extract from.");
    await pool.end();
    process.exit(0);
  }

  const vdMatch = creativeDirector.instructions.match(/##\s+Visual Direction\s*\n([\s\S]*?)(?=\n##\s|$)/);
  if (!vdMatch) {
    console.log("No '## Visual Direction' section in creative-director instructions.");
    await pool.end();
    process.exit(0);
  }
  const visualDirectionMd = vdMatch[1];

  const brandbooks = TARGET_ID
    ? await db.select().from(brandbookTable).where(eq(brandbookTable.id, TARGET_ID))
    : await db.select().from(brandbookTable).where(eq(brandbookTable.isActive, true));

  console.log(`Found ${brandbooks.length} brandbook(s) to consider.`);

  let migrated = 0;
  let skipped = 0;

  for (const bb of brandbooks) {
    const existing = bb.visualIdentity as VisualIdentity | null;
    const isPopulated = !!existing?.photographyStyle;

    if (isPopulated && !FORCE) {
      console.log(`  skip ${bb.id} (${bb.name}) — already populated, pass --force to overwrite`);
      skipped++;
      continue;
    }

    const visualIdentity = buildVisualIdentity(
      visualDirectionMd,
      bb.colors as Record<string, string> | undefined,
    );

    await db
      .update(brandbookTable)
      .set({ visualIdentity, updatedAt: new Date() })
      .where(eq(brandbookTable.id, bb.id));

    console.log(`  migrate ${bb.id} (${bb.name})`);
    console.log(`    photographyStyle: ${visualIdentity.photographyStyle.slice(0, 80)}${visualIdentity.photographyStyle.length > 80 ? "…" : ""}`);
    console.log(`    colorMood: ${visualIdentity.colorMood.slice(0, 80)}${visualIdentity.colorMood.length > 80 ? "…" : ""}`);
    console.log(`    palette: ${visualIdentity.palette.length} entries`);
    console.log(`    dontList: ${visualIdentity.dontList.length} items`);
    migrated++;
  }

  console.log(`\nDone. Migrated: ${migrated}, skipped: ${skipped}.`);
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
