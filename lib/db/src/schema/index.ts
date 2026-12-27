// PATH IN YOUR REPO: lib/db/src/schema/index.ts
// This replaces the empty boilerplate. Built from the real data you exported
// from the "production" Neon branch (submissions.csv, newsletter.json, featured.json).
//
// NOTE: column TYPES (text vs uuid, timestamp precision, defaults) are inferred
// from the exported data, not introspected directly from Postgres. They should
// work fine for reading/writing, but if you ever get a chance to run
// `drizzle-kit pull` against the real DATABASE_URL, do that once to confirm
// exact types/defaults match 100%.

import {
  pgTable,
  text,
  timestamp,
  boolean,
  integer,
  jsonb,
} from "drizzle-orm/pg-core";

export const submissions = pgTable("submissions", {
  ownerId: text("owner_id"),
  reviewHistory: jsonb("review_history").$type<{status:string; at:string}[]>().default([]).notNull(),
  id: text("id").primaryKey(),
  name: text("name"),
  email: text("email"),
  instagram: text("instagram"),
  series: text("series"),
  credits: text("credits"),
  story: text("story"),
  issue: text("issue"),
  status: text("status"), // e.g. "received", "reviewing", "accepted", "declined"
  notes: text("notes"),
  isRead: boolean("is_read").default(false),
  files: text("files").array().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  rating: integer("rating").default(0),
  // Proof the submitter agreed to the Terms of Service and Privacy Policy. Null on submissions made before this was recorded.
  consentAt: timestamp("consent_at", { withTimezone: true }),
  consentVersion: text("consent_version"),
});

export const newsletter = pgTable("newsletter", {
  discordSent: timestamp("discord_sent", { withTimezone: true }),
  discordAttempt: timestamp("discord_attempt", { withTimezone: true }),
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const featured = pgTable("featured", {
  id: text("id").primaryKey(),
  series: text("series"),
  photographer: text("photographer"),
  instagram: text("instagram"),
  issue: text("issue"),
  story: text("story"),
  credits: text("credits"),
  status: text("status"), // e.g. "draft", "published"
  submissionId: text("submission_id"),
  images: text("images").array().default([]),
  sortOrder: integer("sort_order").default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const settings = pgTable("settings", {
  site: jsonb("site").$type<Record<string, unknown>>().notNull().default({}),
  revision: integer("revision").notNull().default(0),
  homePicks: jsonb("home_picks").$type<{ storyId: string; key: string }[]>().notNull().default([]),
  hiddenPages: text("hidden_pages").array().notNull().default(["mood"]),
  id: text("id").primaryKey(),
  deadline: timestamp("deadline", { withTimezone: true }),
});
